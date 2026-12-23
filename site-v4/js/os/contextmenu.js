// contextmenu.js — the right-click menu.
//
// A context menu is defined by what it is *for*: the same menu on four
// different things is four different menus. So this file is two halves. The
// first is generic — place a panel, move focus into it, walk it with the arrow
// keys, hand focus back exactly where it came from and never leave it in a
// dead place. The second is the five item sets, one per kind of thing that can
// be clicked.
//
// Contracts this file keeps, per site-v4/CONTRACTS.md:
//   mount(ctx)        the one entry point. Returns `{ destroy() }`.
//   ctx.wm            the window manager is the only truth about windows. This
//                     file imports no other module's internals and never scans
//                     the DOM for windows. A missing `ctx.wm` degrades the
//                     window rows to inert — it never throws.
//   ctx.bus           where a chosen row announces itself, as `ctx:action`.
//                     The same row is also dispatched as a cancellable DOM
//                     event on the target element, so the module that owns that
//                     target can handle it without this file knowing it exists.
//   css/os/chrome.css owns every pixel: `.ctxmenu`, `.ctxmenu__item`,
//                     `.ctxmenu__sep`, nothing else. The only inline style here
//                     is the floor that keeps the panel on screen and out of a
//                     horizontal scrollbar at 390px before that sheet loads.
//                     Reduced motion is a CSS concern; this file sets no
//                     motion attribute and asks for no animation.
//   js/os-shell.js    worldUrl() — a real URL for "open in a new tab", so the
//                     menu never invents a link. A pure data module rather than
//                     a peer OS module, so importing it breaks no cycle.
//   DOM contract      window roots are `[data-window][data-window-id]`; task
//                     buttons are `.taskbar__task`; desktop icons are `.icon`.
//                     Anything may opt in with `data-ctx="<kind>"`.
//
// Two keyboard paths open a menu, because a menu only reachable by mouse is a
// decoration: Shift+F10 and the dedicated ContextMenu key. Both are handled on
// the document rather than per target, so they work on anything focusable the
// same way the mouse does.

import { worldUrl } from '../os-shell.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** The five things a right click can land on. Exported so nothing has to guess. */
export const CONTEXT_KINDS = Object.freeze([
  'desktop-icon', 'file', 'taskbar-button', 'window', 'desktop',
]);

// The window keys that actually open on the real pages. Keying off user-facing
// names rather than arbitrary ids means a taskbar button and the window it
// names always produce the same menu, whichever module built them.
const WORLD_KEYS = new Set([
  'soluna-house', 'moss-and-form', 'neon-noodle-club', 'tide',
  'paper-moon-press', 'vanta-cycleworks', 'pomelo-studios', 'orbital-common',
  'miel-market', 'aerie-radio',
]);

// ── glyphs ──────────────────────────────────────────────────────────────────
// The menu's own furniture, drawn here in currentColor so the chrome decides
// the ink. Every row carries a visible text label too, so no row is identified
// by its shape alone.

const GLYPHS = {
  open: '<path d="M4 8.5h6l1.6 2H20a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 21.5H4A1.5 1.5 0 0 1 2.5 20V10A1.5 1.5 0 0 1 4 8.5Z"/>',
  tab: '<path d="M14 4.5h3.5A1.5 1.5 0 0 1 19 6v12a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M11 8.5 6.5 12 11 15.5M7 12h6"/>',
  expand: '<path d="M9 4.5H4.5V9M15 4.5h4.5V9M9 19.5H4.5V15M15 19.5h4.5V15"/>',
  case: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 8.5h8M8 12.5h8M8 16.5h5"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  min: '<path d="M5 12h14"/>',
  max: '<rect x="5" y="5" width="14" height="14" rx="1.6"/>',
  grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6"/>',
  list: '<path d="M4 6h16M4 12h16M4 18h9"/>',
  shuffle: '<path d="M4 6h4l8 12h4M4 18h4l2-3M16 6h4M18 4l2 2-2 2M18 14l2 2-2 2"/>',
  prop: '<circle cx="12" cy="12" r="2.6"/><path d="M12 3.2v3M12 17.8v3M3.2 12h3M17.8 12h3"/>',
  drive: '<rect x="3" y="5" width="18" height="6" rx="1.6"/><rect x="3" y="13" width="18" height="6" rx="1.6"/><path d="M6.5 8h.01M6.5 16h.01"/>',
  pen: '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/>',
  copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M15.5 5.5A1.5 1.5 0 0 0 14 4H5.5A1.5 1.5 0 0 0 4 5.5V14a1.5 1.5 0 0 0 1.5 1.5"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l1 13h9l1-13"/>',
};

const glyph = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[name] ?? GLYPHS.open}</svg>`;

// ── reading the target ──────────────────────────────────────────────────────
// Everything downstream needs the same few things: which world this is, what to
// call it, what path or slug it lives at, and what the window id is. Derived
// once here so the item sets never reach into the DOM again.

const textOf = (el, sel) => $(sel, el)?.textContent?.trim() ?? '';

// Placeholder names other modules use before they know the real one. A menu
// labelled "Actions for Window" is indistinguishable between windows, so these
// never win over an app id.
const GENERIC_NAMES = new Set(['window', 'application', 'app', 'untitled', 'window window']);

// The OS root, per the settled contract: #os-desktop, or .os / [data-os-root].
// Declared once because two call sites need it and they must not disagree.
const ROOT_SELECTOR = '#os-desktop, .os, [data-os-root]';

// A right click almost never lands on the element that identifies the thing.
// It lands on an <svg> circle inside an icon, a <span> inside a task button, a
// label inside a file row. Those children know nothing about what they belong
// to, so every attribute read has to come from the nearest ancestor that
// actually declares one. This is the single most important line in the file:
// without it a right click on the middle of a desktop icon produces a menu
// titled "Actions for this app" instead of the app's name.
const OWNER = '.icon, .taskbar__task, [data-window], [data-window-id], [data-ctx], [data-path], [data-file], [data-fs-path], [data-slug], [data-app]';

function ownerOf(el) {
  if (!(el instanceof Element)) return null;
  return el.closest(OWNER) ?? el;
}

function readTarget(hit, ctx = {}) {
  const empty = { slug: null, appId: null, id: null, title: '', path: '', fileName: '', isWorld: false, maximized: false, minimized: false };
  if (!(hit instanceof Element)) return empty;

  const el = ownerOf(hit);

  // The world a thing belongs to: an explicit attribute first, then the slug in
  // a path, then a name matching one of the ten. Anything else is a system file
  // with no world behind it, which is the normal case in a file explorer.
  const explicit = el.getAttribute('data-slug') || el.getAttribute('data-app');
  const path = el.getAttribute('data-path') || el.getAttribute('data-file')
    || el.getAttribute('data-fs-path') || el.getAttribute('data-ctx-path') || '';

  const fromPath = path.match(/\/worlds\/([^/]+)\/?/)?.[1] ?? '';
  // The accessible name is the last resort for the world, and it is the FIRST
  // resort for the title: a screen reader hears the aria-label, so a menu built
  // from any other string would not match what it just announced.
  const label = el.getAttribute('aria-label') || '';
  const hay = `${label} ${el.textContent || ''}`
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const byName = [...WORLD_KEYS].find((k) => hay.includes(k.replace(/-/g, ' ')));

  const slug = (explicit || fromPath || byName || '').replace(/[^a-z0-9-]/gi, '') || null;

  // The window this element lives in, per the DOM contract. A task button names
  // its window through data-window-id itself rather than by containment.
  const win = el.closest('[data-window]') ?? el;
  const id = el.getAttribute('data-window-id') || win.getAttribute('data-window-id') || null;

  // Window state is asked of ctx.wm, the one source of truth. Without a window
  // manager the classes are still legible, which keeps the labels honest
  // instead of guessing.
  const record = id && typeof ctx.wm?.list === 'function'
    ? (ctx.wm.list() ?? []).find((w) => w?.id === id) ?? null
    : null;
  const state = record?.state
    ?? (win.classList?.contains('is-minimized') ? 'minimized'
      : win.classList?.contains('is-maximized') ? 'maximized' : 'open');

  // The name the user sees, taken from the owning element's own label parts.
  // `textContent` is the last resort only: on an icon it concatenates the name
  // and the trade ("Tide / Tidesurf school & ocean club"), which is not a name.
  const aria = (el.getAttribute('aria-label') || '').trim();
  const title = (
    el.getAttribute('data-ctx-label')
    || textOf(win, '.win__title')
    || textOf(el, '.taskbar__task-label')
    || textOf(el, '.icon__name')
    // A window whose titlebar has not painted yet carries the manager's
    // placeholder ("Window") rather than a name. Treating that as a real name
    // would label every such window identically, so it is held back and the
    // app id below is preferred instead.
    || (GENERIC_NAMES.has(aria.toLowerCase()) ? '' : aria)
    || el.getAttribute('data-name')
    || el.textContent
    || ''
  ).trim().replace(/\s+/g, ' ');

  const appId = record?.appId ?? (slug && WORLD_KEYS.has(slug) ? slug : null);

  // Same reason as above: a label element can come back empty, and an empty
  // title plus a known app id is still enough to say what the menu is about.
  const named = title || (appId ? appId.replace(/^sys:/, '').replace(/-/g, ' ') : '');

  return {
    slug: appId,
    appId,
    title: named,
    path,
    isWorld: Boolean(appId),
    maximized: state === 'maximized',
    minimized: state === 'minimized',
    fileName: el.getAttribute('data-name') || path.split('/').filter(Boolean).pop() || '',
  };
}

// ── actions ─────────────────────────────────────────────────────────────────
// A row is a label and a verb. The verb leaves this file as a cancellable event
// on the target and a `ctx:action` on the bus, so whichever module owns the
// thing being acted on gets to answer it; only if nobody claims it does the
// fallback run. That ordering is the whole integration story — this file knows
// how to *ask*, not how to answer.

function claim(ctx, target, action, detail) {
  // The bus is the contract's channel; the DOM event is the escape hatch for a
  // module that owns the target node itself.
  const payload = { action, ...detail };
  let handled = false;
  try { handled = ctx.bus?.emit?.('ctx:action', payload) === true; } catch { handled = false; }

  const ev = new CustomEvent('os:context-action', {
    detail: payload, bubbles: true, cancelable: true,
  });
  const onNode = !(target instanceof Element) ? true : !target.dispatchEvent(ev);
  return handled || onNode;
}

/**
 * Run an action: ask first, fall back second.
 *
 * Window verbs go to `ctx.wm`, because that module is the only thing allowed
 * to decide whether a window closes. When there is no window manager the rows
 * are inert, which is the correct degradation: a menu that closes a window
 * behind a missing subsystem's back is worse than a row that does nothing.
 */
function run(ctx, target, action, data = {}, kind = null) {
  if (claim(ctx, target, action, { kind, target, ...data })) return true;

  const wm = ctx.wm;
  const can = (fn, ...args) => typeof wm?.[fn] === 'function' && (wm[fn](...args) ?? true) !== false;

  switch (action) {
    // ── window verbs: the window manager decides ──
    case 'close-window':
      if (data.id && can('close', data.id)) return true;
      return press('[data-window-close]') || press('[data-app-close]');
    case 'minimize':
      if (data.id && can('minimize', data.id)) return true;
      return press('[data-window-min]') || press('[data-app-min]');
    case 'maximize':
      if (data.id && can('toggleMaximize', data.id)) return true;
      return press('[data-window-max]') || press('[data-app-max]');
    case 'raise':
      if (data.id && can('focus', data.id)) return true;
      if (target instanceof HTMLElement && !ctx.wm) { target.click(); return true; }
      return false;

    // ── launching ──
    case 'open':
      if (data.appId && can('open', data.appId)) return true;
      if (target instanceof HTMLElement && target.matches('.icon, .taskbar__task')) { target.click(); return true; }
      return press('[data-os-open-explorer]') || press('[data-dock-toggle]');
    case 'open-new-tab':
      if (data.slug) { window.open(worldUrl(data.slug), '_blank', 'noopener,noreferrer'); return true; }
      if (data.path) { window.open(data.path, '_blank', 'noopener,noreferrer'); return true; }
      return false;
    case 'fullscreen':
      if (data.appId && can('open', data.appId, { fullscreen: true })) return true;
      return press('[data-app-enter]') || press('[data-full-enter]');

    // ── desktop verbs ──
    case 'shuffle': return press('[data-shuffle]');
    case 'plain-list': return press('[data-view="index"]');
    case 'explorer': return press('[data-os-open-explorer]') || press('[data-open-explorer]');
    case 'toggle-dock': return press('[data-dock-toggle]');
    case 'about': return press('[data-about]');
    case 'case-study': return press('[data-app-case]') || press('[data-full-case]');

    // Filesystem verbs have no window to press and no generic button; whoever
    // owns the filesystem claims them on the bus. Unclaimed, the row is inert.
    default: return false;
  }
}

// The one DOM fallback: press the button that already does this thing. It is why
// the menu is never a dead list of labels on the current markup, and it removes
// itself the moment a module claims the action on the bus.
function press(sel) {
  const btn = $(sel);
  if (!(btn instanceof HTMLElement) || btn.hidden || !btn.isConnected) return false;
  btn.click();
  return true;
}

// ── item sets ───────────────────────────────────────────────────────────────
// One per kind. Every set is a plain array so a caller can inspect it, assert on
// it, or hand a different one in — nothing here is baked into the renderer.

const item = (label, action, opts = {}) => ({ label, action, ...opts });
const sep = () => ({ sep: true });

function iconMenu(t) {
  const name = t.title || 'this app';
  return [
    item(`Open ${name}`, 'open', { glyph: 'open', hint: 'Enter' }),
    item('Enter experience', 'fullscreen', { glyph: 'expand' }),
    item('Open in a new tab', 'open-new-tab', { glyph: 'tab' }),
    sep(),
    item('How it was made', 'case-study', { glyph: 'case' }),
    sep(),
    item('Copy link', 'copy-link', { glyph: 'copy' }),
  ];
}

// The desktop icon: open, expand, share, read, then inspect. Delete is
// deliberately absent — an icon on the desktop is the app itself, and a menu
// offering to remove the app the whole desktop is built around is a lie.
function desktopIconMenu(t) {
  return [
    ...(t.isWorld
      ? iconMenu(t)
      : [item(`Open ${t.title || 'this item'}`, 'open', { glyph: 'open', hint: 'Enter' })]),
    sep(),
    item('Properties', 'properties', { glyph: 'prop' }),
  ];
}

// A file: the standard verbs, destructive one last and behind a separator, so
// it can never be reached by two Down presses from the top of the list.
function fileMenu(t) {
  if (t.isWorld) return desktopIconMenu(t);
  return [
    item(`Open ${t.fileName || t.title || 'this file'}`, 'open', { glyph: 'open', hint: 'Enter' }),
    sep(),
    item('Rename…', 'rename', { glyph: 'pen' }),
    item('Duplicate', 'duplicate', { glyph: 'copy' }),
    sep(),
    item('Properties', 'properties', { glyph: 'prop' }),
    sep(),
    item('Delete', 'delete', { glyph: 'trash', danger: true }),
  ];
}

function taskbarMenu(t, kind) {
  return [
    item(t.minimized ? `Show ${t.title || 'window'}` : `Raise ${t.title || 'window'}`,
      'raise', { glyph: 'open', kind }),
    item('Open in a new tab', 'open-new-tab', { glyph: 'tab', kind, disabled: !t.slug && !t.path }),
    sep(),
    item('Close window', 'close-window', { glyph: 'close', kind, danger: true }),
  ];
}

function windowMenu(t, kind) {
  return [
    item('Enter experience', 'fullscreen', { glyph: 'expand', kind, disabled: !t.slug }),
    item('Open in a new tab', 'open-new-tab', { glyph: 'tab', kind, disabled: !t.slug && !t.path }),
    sep(),
    item('How it was made', 'case-study', { glyph: 'case', kind }),
    sep(),
    item('Minimize', 'minimize', { glyph: 'min', kind }),
    item(t.maximized ? 'Restore' : 'Maximize', 'maximize', { glyph: 'max', kind }),
    item('Close window', 'close-window', { glyph: 'close', kind, danger: true }),
  ];
}

function desktopMenu(kind) {
  return [
    item('Open File Explorer', 'explorer', { glyph: 'drive', kind }),
    item('Rearrange icons', 'shuffle', { glyph: 'shuffle', kind }),
    item('Show dock', 'toggle-dock', { glyph: 'grid', kind }),
    sep(),
    item('Plain list of all ten', 'plain-list', { glyph: 'list', kind }),
    sep(),
    item('About this desktop', 'about', { glyph: 'prop', kind }),
  ];
}

/**
 * The rows for one kind. Exported so a test or the composition root can assert
 * on what a menu *would* say without opening it.
 */
export function menuFor(kind, context = {}, ctx = {}) {
  const t = { ...readTarget(context.target ?? null, ctx), ...context };
  switch (kind) {
    case 'desktop-icon': return desktopIconMenu(t);
    case 'file': return fileMenu(t);
    case 'taskbar-button': return taskbarMenu(t, kind);
    case 'window': return windowMenu(t, kind);
    case 'desktop': return desktopMenu(kind);
    default: return [];
  }
}

// ── target resolution ───────────────────────────────────────────────────────
// Innermost wins. A file row inside a window inside the desktop must read as a
// file, so the walk starts at the clicked element and only falls back as it
// climbs. Anything can opt in with `data-ctx="<kind>"` without importing this.

const BUILTIN_TARGETS = [
  { kind: 'desktop-icon', match: (el) => el.matches('.icon') },
  { kind: 'taskbar-button', match: (el) => el.matches('.taskbar__task, .task-btn') },
  { kind: 'file', match: (el) => el.matches('[data-ctx-file], [data-fs-path], [data-file], .fx-row, .fs-row') },
  { kind: 'window', match: (el) => el.matches('[data-window]') },
];

const registered = [];

/**
 * Teach the menu about a target this file has never heard of. Used by the file
 * explorer and anything else whose rows are not marked up the way the desktop's
 * are. `items` is a function of the read target, or omitted for the default set.
 */
export function registerTarget({ kind, match, items }) {
  if (!kind || typeof match !== 'function') return () => {};
  const entry = { kind, match, items: typeof items === 'function' ? items : null };
  registered.push(entry);
  return () => {
    const i = registered.indexOf(entry);
    if (i >= 0) registered.splice(i, 1);
  };
}

function kindOf(el, ctx) {
  for (let node = el; node instanceof Element; node = node.parentElement) {
    const declared = node.getAttribute?.('data-ctx');
    if (declared && CONTEXT_KINDS.includes(declared)) return declared;
    for (const t of registered) if (t.match(node)) return t.kind;
    for (const t of BUILTIN_TARGETS) if (t.match(node)) return t.kind;
  }
  // Nothing matched and we are inside the desktop: the background itself.
  // The boundary is the OS root when there is one — an Element, so `contains`,
  // not `closest`, which is handed a selector and would throw on an Element.
  // Without a root the named desktop classes are the fallback.
  return inDesktop(el, ctx) ? 'desktop' : null;
}

/** True when this element sits inside the desktop the OS is drawing. */
function inDesktop(el, ctx) {
  if (!(el instanceof Element)) return false;
  // ctx.root is the authority. The selector below is only for the case where a
  // caller mounted without one, and it names the settled root: #os-desktop, or
  // .os / [data-os-root]. `#os-view` and `.os-root` belong to the pre-contract
  // markup and match nothing here.
  if (ctx?.root instanceof Element) return ctx.root === el || ctx.root.contains(el);
  return Boolean(el.closest(ROOT_SELECTOR));
}

// A right click inside a text field or inside a world preview belongs to the
// browser and to that document, not to us.
const NATIVE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], iframe, [data-ctx-native]';

const MENU_ID = 'os-context-menu';

// ── the panel ───────────────────────────────────────────────────────────────

function buildPanel(announce) {
  const el = document.createElement('div');
  el.className = 'ctxmenu';
  el.id = MENU_ID;
  el.dataset.ctxMenu = '';
  el.tabIndex = -1;
  el.setAttribute('role', 'menu');

  // The floor, not the design: position, the layer chrome.css puts this on, and
  // the cap that guarantees no horizontal scrollbar at 390 before that sheet
  // arrives. Everything else — the frame, the paper, the shadow, the animation
  // and its reduced-motion behaviour — is the sheet's.
  el.style.cssText =
    'position:fixed;left:0;top:0;z-index:900;max-width:calc(100vw - 1rem);box-sizing:border-box;';

  el.innerHTML = '<p class="os-sr" data-ctx-status role="status" aria-live="polite"></p>';
  const status = $('[data-ctx-status]', el);

  const say = (text) => {
    status.textContent = text;
    if (typeof announce === 'function') announce(text);
  };

  return { el, status, say };
}

function escapeText(s) {
  const d = document.createElement('span');
  d.textContent = String(s ?? '');
  return d.innerHTML;
}

function rowNodes(rows) {
  return rows.flatMap((r) => {
    if (!r || r.sep) {
      const s = document.createElement('div');
      s.className = 'ctxmenu__sep';
      s.dataset.ctxKind = 'sep';
      s.setAttribute('role', 'separator');
      return [s];
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ctxmenu__item';
    if (r.danger) b.classList.add('is-danger');
    b.dataset.ctxId = r.id ?? r.action;
    b.dataset.ctxKind = 'item';
    b.dataset.ctxAction = r.action;
    b.setAttribute('role', r.checked === undefined ? 'menuitem' : 'menuitemcheckbox');
    if (r.checked !== undefined) b.setAttribute('aria-checked', String(Boolean(r.checked)));
    if (r.disabled) b.setAttribute('aria-disabled', 'true');
    b.tabIndex = -1;

    // The label is text, always. The glyph is decoration on top of it.
    b.innerHTML =
      `${r.glyph ? `<span class="ctxmenu__icon" aria-hidden="true">${glyph(r.glyph)}</span>` : ''}` +
      `<span class="ctxmenu__label">${escapeText(r.label)}</span>` +
      `${r.hint ? `<small>${escapeText(r.hint)}</small>` : ''}`;
    return [b];
  });
}

function labelFor(kind, t) {
  const name = t.title || t.fileName || '';
  switch (kind) {
    case 'desktop-icon': return name ? `Actions for ${name}` : 'Actions for this app';
    case 'file': return name ? `Actions for ${name}` : 'Actions for this file';
    case 'taskbar-button': return name ? `Actions for ${name}` : 'Actions for this window';
    case 'window': return name ? `Actions for ${name} window` : 'Window actions';
    default: return 'Desktop actions';
  }
}

// ── mount ───────────────────────────────────────────────────────────────────

/**
 * Mount the context menu.
 *
 * One call is the whole integration. Four document-level listeners (contextmenu,
 * keydown, pointerdown, blur) cover every target type, so no other module has to
 * bind to a right click.
 *
 * @param {object}  [ctx]      the shared OS context. Only `root`, `bus` and
 *   `wm` are read, and all three are optional.
 * @param {object}  [opts]     `{ root, anchor, announce }`. The composition root
 *   passes these as a second argument; `root` wins over `ctx.root` because it
 *   names the chrome layer, and a fixed-position panel belongs in the layer
 *   that owns the other chrome rather than loose on the body.
 * @returns {{destroy: () => void, open: Function, openFor: Function, close: Function, isOpen: Function}}
 */
export function mount(ctx = {}, opts = {}) {
  const hostEl = opts.root ?? ctx.root;
  const host = (hostEl instanceof Element ? hostEl : document.body);
  const anchor = opts.anchor ?? null;
  const { el, say } = buildPanel(opts.announce ?? ctx.announce);
  host.append(el);

  let rows = [];
  let cursor = 0;
  let opener = null;        // who had focus before the menu opened
  let openerTarget = null;  // the element the menu was opened on
  let openerData = null;    // what readTarget() said about that element
  let kindNow = null;
  let typeahead = '';
  let typeaheadAt = 0;
  let suppressNextContextMenu = false;  // ContextMenu key also fires a click

  const items = () => $$('.ctxmenu__item', el).filter((b) => !b.hasAttribute('aria-disabled'));

  function setCursor(to, { focus = true } = {}) {
    const list = items();
    if (!list.length) return;
    cursor = (to + list.length) % list.length;
    list.forEach((b, i) => { b.tabIndex = i === cursor ? 0 : -1; });
    if (focus) list[cursor].focus({ preventScroll: true });
  }

  const step = (delta) => setCursor(cursor + delta);

  // ── placement ─────────────────────────────────────────────────────────────
  // Measure, then clamp. A menu hanging off the right edge or below the fold is
  // a menu nobody can finish using, and at 390px the edge is very close.

  function place(x, y) {
    el.style.left = '0px';
    el.style.top = '0px';
    const box = el.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const pad = 8;

    let left = x;
    let top = y;
    if (left + box.width > vw - pad) left = Math.max(pad, x - box.width);
    if (top + box.height > vh - pad) top = Math.max(pad, y - box.height);
    left = Math.min(Math.max(pad, left), Math.max(pad, vw - box.width - pad));
    top = Math.min(Math.max(pad, top), Math.max(pad, vh - box.height - pad));

    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  // ── focus ─────────────────────────────────────────────────────────────────
  // Restoring is what decides whether this menu is usable. Two rules: it goes
  // back where it came from, and if that place no longer exists — the action
  // closed the window it was opened on — it goes somewhere real rather than
  // leaving the keyboard on the document body.

  const focusable = (node) =>
    node instanceof HTMLElement
    && node.isConnected
    && !node.hidden
    && node.getClientRects().length > 0
    && !node.disabled
    && node.tabIndex !== -1;

  const safeAnchor = () =>
    (openerTarget instanceof Element && openerTarget.isConnected ? openerTarget : null);

  function restoreFocus() {
    if (focusable(opener)) { opener.focus({ preventScroll: true }); return; }

    const dead = safeAnchor();
    if (dead) {
      // The opener is gone but its container may not be: focus the nearest live
      // focusable ancestor rather than dropping to the body.
      for (let n = dead; n instanceof HTMLElement; n = n.parentElement) {
        if (focusable(n)) { n.focus({ preventScroll: true }); return; }
        const inner = $$('[tabindex="0"], button:not([disabled]), a[href]', n).find(focusable);
        if (inner) { inner.focus({ preventScroll: true }); return; }
      }
    }

    // Last resort: the desktop itself, which is a real place in the OS and not
    // the document body. `anchor` is what the composition root passes for this.
    const where = anchor instanceof Element ? anchor
      : (ctx.root instanceof Element ? ctx.root
        : $(ROOT_SELECTOR) ?? document.body);
    if (where instanceof HTMLElement && !where.hasAttribute('tabindex')) where.tabIndex = -1;
    where.focus({ preventScroll: true });
  }

  // ── open / close ──────────────────────────────────────────────────────────

  function show(target, point, kind, given) {
    const t = readTarget(target, ctx);
    const list = (given ?? menuFor(kind, { ...t, target }, ctx)).filter(Boolean);

    // Nothing to act on means no menu. An empty panel that swallows a right
    // click is worse than the browser's own.
    if (!list.length) return false;

    if (el.contains(document.activeElement)) document.activeElement.blur();

    rows = list;
    kindNow = kind;
    // The owning element, not the child that was clicked: focus has to go back
    // to the icon or the button, since an <svg> node is not focusable and the
    // `os:context-action` event belongs on the thing that owns the identity.
    openerTarget = ownerOf(target);
    openerData = t;
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : openerTarget;

    const status = $('[data-ctx-status]', el);
    status.textContent = '';
    el.setAttribute('aria-label', labelFor(kind, t));
    el.replaceChildren(...rowNodes(rows), status);
    el.hidden = false;

    if (point) place(point.x, point.y);
    else if (openerTarget instanceof Element) {
      const r = openerTarget.getBoundingClientRect();
      place(r.left, r.bottom);
    } else place(8, 8);

    // The panel takes focus first, then the first row: the panel is what a screen
    // reader announces as the menu, and the row is what the arrow keys move from.
    // Focusing only the row would open the menu "on row 1 of 6".
    el.focus({ preventScroll: true });
    setCursor(0);
    say(labelFor(kind, t));
    return true;
  }

  /** Open a menu by hand. Omit `point` and it hangs off the target's bottom-left. */
  function open(kind, { target = openerTarget ?? anchor ?? ctx.root ?? document.body, point = null, items: given = null } = {}) {
    return show(target, point, kind, given);
  }

  /** Open the menu for a specific element, resolving the kind the way a click does. */
  function openFor(target, point = null) {
    const kind = kindOf(target, ctx);
    if (!kind) return false;
    return show(target, point, kind, null);
  }

  function close({ restore = true } = {}) {
    if (el.hidden) return;
    el.hidden = true;
    el.replaceChildren($('[data-ctx-status]', el));
    openerTarget = null;
    openerData = null;
    kindNow = null;
    rows = [];
    if (restore) restoreFocus();
    opener = null;
  }

  // ── activation ────────────────────────────────────────────────────────────
  // Focus is handed back BEFORE the action runs, so an action that opens
  // something new takes focus on its own terms and an action that does nothing
  // still leaves the keyboard exactly where the user left it.

  function activate(button) {
    const action = button?.dataset?.ctxAction;
    if (!action) return;

    // Snapshot first: close() clears the state the action needs, and the action
    // may well have removed the target by the time it runs.
    const target = openerTarget;
    const data = openerData;
    const kind = kindNow;
    close({ restore: true });

    if (action === 'copy-link') {
      const url = data?.slug ? worldUrl(data.slug) : data?.path;
      if (url && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(url).catch(() => {});
        say(`link copied — ${url}`);
        return;
      }
    }
    run(ctx, target, action, data ?? {}, kind);
  }

  // ── pointer ───────────────────────────────────────────────────────────────

  const onContextMenu = (e) => {
    // The echo of a keyboard open, already handled. Swallowing it here is what
    // keeps one keypress from producing two menus.
    if (suppressNextContextMenu) {
      suppressNextContextMenu = false;
      e.preventDefault();
      return;
    }
    if (e.defaultPrevented) return;
    if (e.target instanceof Element && e.target.closest(NATIVE)) return;

    // A real pointer open: any pending suppression has expired, because the
    // echo either already arrived or never will.
    suppressNextContextMenu = false;

    const kind = kindOf(e.target, ctx);
    if (!kind) return;

    e.preventDefault();
    show(e.target, { x: e.clientX, y: e.clientY }, kind, null);
  };

  const onDocPointerDown = (e) => {
    if (el.hidden) return;
    if (el.contains(e.target)) return;
    // A press elsewhere dismisses without reclaiming focus: the press is about
    // to move focus somewhere real, and yanking it back would fight it.
    close({ restore: false });
  };

  const onPanelClick = (e) => {
    const button = e.target.closest('.ctxmenu__item');
    if (!button || button.hasAttribute('aria-disabled')) return;
    activate(button);
  };

  const onPanelPointerMove = (e) => {
    const button = e.target.closest?.('.ctxmenu__item');
    if (!button || button.hasAttribute('aria-disabled')) return;
    const list = items();
    const i = list.indexOf(button);
    if (i >= 0) setCursor(i);
  };

  // ── keyboard ──────────────────────────────────────────────────────────────

  const isContextKey = (e) =>
    e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10' && !e.ctrlKey && !e.altKey && !e.metaKey);

  const onDocKeyDown = (e) => {
    // While a menu is up, the menu owns the keyboard outright. Marking the event
    // claimed is what stops the desktop's own Escape handler from also firing
    // and closing the window behind the menu that was just dismissed.
    if (!el.hidden) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close({ restore: true });
      }
      return; // everything else belongs to the panel's own handler
    }

    if (!isContextKey(e)) return;
    const from = document.activeElement;
    if (!(from instanceof HTMLElement) || from === document.body) return;
    // The keyboard path measures from what has focus, so the menu lands under
    // the very thing the user is on — same as a click on that thing.
    const kind = kindOf(from, ctx);
    if (!kind) return;

    e.preventDefault();
    show(from, null, kind, null);

    // The ContextMenu key also fires a native `contextmenu` event at the
    // element's own centre. Left alone it arrives a moment later and reopens
    // the menu as a pointer menu — which for a task button nowhere near the
    // pointer means landing on the desktop instead. One press, one menu.
    suppressNextContextMenu = true;
  };

  const onPanelKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close({ restore: true });
      return;
    }

    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); step(1); return;
      case 'ArrowUp': e.preventDefault(); step(-1); return;
      case 'Home': e.preventDefault(); setCursor(0); return;
      case 'End': e.preventDefault(); setCursor(items().length - 1); return;
      case 'Tab': {
        // Tab leaves the menu rather than cycling inside it. The anchor is
        // captured BEFORE close(), because close() releases the target — and
        // the tab order must continue from the thing the menu was opened on,
        // not from wherever focus happened to land.
        const from = safeAnchor();
        e.preventDefault();
        close({ restore: true });
        focusAfterTab(from, e.shiftKey ? -1 : 1);
        return;
      }
      case 'Enter':
      case ' ':
      case 'Spacebar': {
        const button = document.activeElement?.closest?.('.ctxmenu__item');
        if (button && !button.hasAttribute('aria-disabled')) { e.preventDefault(); activate(button); }
        return;
      }
      default: break;
    }

    // Typeahead: a letter jumps to the next row starting with it, because a list
    // of six rows should not need six Down presses.
    if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const now = performance.now();
      typeahead = now - typeaheadAt > 700 ? e.key.toLowerCase() : typeahead + e.key.toLowerCase();
      typeaheadAt = now;
      const list = items();
      const from = list.indexOf(document.activeElement);
      for (let i = 1; i <= list.length; i += 1) {
        const b = list[(from + i) % list.length];
        if (b.textContent.trim().toLowerCase().startsWith(typeahead)) {
          e.preventDefault();
          setCursor(list.indexOf(b));
          return;
        }
      }
    }
  };

  // Move the keyboard one stop past the element that opened the menu, so Tab out
  // of a context menu continues the page rather than stopping dead.
  function focusAfterTab(from, dir) {
    const SEL = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
    const stops = $$(SEL, document).filter((n) => focusable(n) && !n.closest('.ctxmenu'));
    if (!stops.length) return;
    const i = from ? stops.indexOf(from) : -1;
    // From an unknown anchor, forward lands on the first stop and back on the
    // last, which is what the browser does at the ends of the page.
    const next = i < 0
      ? (dir > 0 ? stops[0] : stops[stops.length - 1])
      : stops[Math.min(Math.max(i + dir, 0), stops.length - 1)];
    next.focus({ preventScroll: true });
  }

  const onWindowBlur = () => close({ restore: false });

  // ── wiring ────────────────────────────────────────────────────────────────

  document.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('keydown', onDocKeyDown, true);
  document.addEventListener('pointerdown', onDocPointerDown, true);
  window.addEventListener('blur', onWindowBlur);
  el.addEventListener('click', onPanelClick);
  el.addEventListener('pointermove', onPanelPointerMove);
  el.addEventListener('keydown', onPanelKeyDown);

  return {
    element: el,
    isOpen: () => !el.hidden,
    /** What the menu is currently showing — its kind, rows and target. */
    current: () => ({ kind: kindNow, rows, target: openerTarget }),
    open,
    openFor,
    close: () => close({ restore: true }),
    destroy() {
      close({ restore: false });
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('keydown', onDocKeyDown, true);
      document.removeEventListener('pointerdown', onDocPointerDown, true);
      window.removeEventListener('blur', onWindowBlur);
      el.remove();
    },
  };
}

export default mount;
