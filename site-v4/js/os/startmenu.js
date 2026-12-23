// startmenu.js — the Start menu.
//
// The desktop metaphor taken literally: a panel that grows out of its
// trigger, an expandable rail of folders down one side, a search box that
// filters everything at once, and the ten businesses sitting in there as
// ordinary applications alongside the system ones.
//
// Contracts this file keeps with its neighbours, per site-v4/CONTRACTS.md:
//   ctx.apps        the registry is the only source of what exists. The worlds
//                   manifest is never re-read here, so an app added to the
//                   registry appears in the menu with no edit to this file.
//   ctx.wm          opens the app that was picked. This file never opens a
//                   window itself, and never scans the DOM to find out what is
//                   open — that is the window manager's single truth.
//   ctx.a11y        owns the focus trap and the live region when it is present;
//                   this file degrades to its own wrap rather than throwing.
//   css/os/chrome.css  owns every pixel: `.startmenu`, `.start-item`,
//                   `.startmenu__sidebar.is-expanded` and `.is-open` are its
//                   selectors, and the panel is anchored inside the chrome
//                   layer. The only inline styles here are the header row and
//                   the glow layer, which chrome.css does not describe yet, plus
//                   the spotlight gradient — which is written from script
//                   because it tracks the pointer and no stylesheet can.
//                   `.startmenu__glow` is the only element script touches the
//                   box of, and only to paint into it.
//
// Two keyboard paths open the menu, because a menu only reachable by mouse is
// a decoration: the Meta key on its own, and Shift+Escape, with Ctrl+Escape as
// a third path. Ownership of those chords is claimed in the capture phase, so
// this menu and the shortcut table can both publish them without either one
// ending up toggling twice — see the claim() helper below.

import { listApps } from './apps.js';
import { iconMarkup } from '../os-shell.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// Reduced motion has two mechanisms and this honours both, because they answer
// different questions (see site-v4/CONTRACTS.md):
//   * the media query is the REAL user preference. It must always be honoured,
//     even if every other script on the page has thrown — which is exactly why
//     css/os/chrome.css keys its own reduced-motion rules off it directly.
//   * [data-reduce-motion] is the in-OS manual override, for the settings toggle
//     and for forcing the state in a test without changing an OS setting.
// Animate only when neither is asking for stillness.
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  || document.documentElement.hasAttribute('data-reduce-motion');

const motionOK = () => !reducedMotion();

// The one live instance, so a re-entrant mount() can replace it rather than
// leaving a second panel and a second set of key listeners behind. Assigned at
// the end of mount(); declared here so the latch inside it can see it.
let live = null;

const PANEL_ID = 'start-menu';

// ── folders ─────────────────────────────────────────────────────────────────
// A start menu without folders is a list. These group the ten businesses by
// what they are, purely as a way in; the canonical order is still apps.js, and
// "All apps" always shows every one of them flat. Membership is a Set built
// once at module load so a folder render is a lookup rather than a scan.

const FOLDERS = [
  { id: 'stays-and-surf',      name: 'Stays & surf',      members: ['soluna-house', 'tide'] },
  { id: 'food-and-drink',       name: 'Food & drink',      members: ['neon-noodle-club', 'miel-market'] },
  { id: 'studios-and-press',    name: 'Studios & press',   members: ['moss-and-form', 'pomelo-studios', 'paper-moon-press'] },
  { id: 'makers-and-radio',     name: 'Makers & radio',    members: ['vanta-cycleworks', 'orbital-common', 'aerie-radio'] },
];

const folderOf = new Map();
for (const f of FOLDERS) for (const id of f.members) folderOf.set(id, f);

const FOLDER_VIEWS = new Set([...FOLDERS.map((f) => `folder:${f.id}`), 'folders']);

// ── glyphs ──────────────────────────────────────────────────────────────────
// Drawn here rather than imported: the business icons belong to the manifest,
// but the menu's own furniture — a grid, a folder, a shopfront, a power switch
// — has no world behind it. 24×24, drawn in currentColor so the chrome decides
// the ink.

const GLYPHS = {
  grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6"/>',
  folder: '<path d="M3 8a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  shop: '<path d="M3.5 10.5h17V20a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 20z"/><path d="M3.5 10.5 5 4.5h14l1.5 6"/><path d="M9.5 21.5v-5h5v5"/>',
  gear: '<circle cx="12" cy="12" r="3.4"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>',
  power: '<path d="M12 3.5v7.5"/><path d="M7 6.6a7.6 7.6 0 1 0 10 0"/>',
  index: '<path d="M4 6h16M4 12h16M4 18h9"/>',
};

const glyph = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[name] ?? GLYPHS.grid}</svg>`;

/**
 * Art for one app: the manifest's own icon when it has one, a drawn glyph
 * otherwise. System apps are described by the registry, not by a picture, so
 * `glyph` is the only thing they can carry.
 */
function artFor(app) {
  const inner = iconMarkup(app.id);
  if (inner) {
    return `<svg viewBox="0 0 96 112" focusable="false" aria-hidden="true">${inner}</svg>`;
  }
  return glyph(app.glyph ?? 'grid');
}

// ── views ───────────────────────────────────────────────────────────────────
// A view is what the list is currently showing. Sidebar buttons set one by
// name; folders carry the same names as the buttons so there is no second
// vocabulary to keep in step.

const VIEWS = [
  { id: 'all',        name: 'All apps',    glyph: 'grid' },
  { id: 'businesses', name: 'Businesses',  glyph: 'shop' },
  { id: 'folders',    name: 'Folders',     glyph: 'folder' },
  { id: 'system',     name: 'System',      glyph: 'gear' },
];

const viewName = (id) => {
  if (id === 'all') return 'All apps';
  if (id === 'businesses') return 'Businesses';
  if (id === 'folders') return 'Folders';
  if (id === 'system') return 'System';
  const f = FOLDERS.find((x) => `folder:${x.id}` === id);
  return f ? f.name : 'All apps';
};

// ── panel construction ──────────────────────────────────────────────────────

function buildPanel(host) {
  const el = document.createElement('div');
  el.className = 'startmenu';
  el.id = PANEL_ID;
  el.dataset.start = '';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Start menu');
  el.tabIndex = -1;

  // No positioning here. css/os/chrome.css anchors the panel to the top edge
  // of the chrome layer with `bottom: calc(100% + …)`, which only lands
  // correctly if this element is a child of that layer — so it is mounted into
  // it rather than into the page, and no coordinate is ever measured in script.
  // The one inline guard is max-width: a menu must never be able to cause a
  // horizontal scrollbar at 390px, whatever the stylesheet has not yet decided.
  el.style.maxWidth = '100vw';

  el.innerHTML = `
    <div class="startmenu__glow" data-start-glow aria-hidden="true"></div>

    <nav class="startmenu__sidebar" data-start-sidebar aria-label="Start menu sections">
      ${VIEWS.map((v) => `
        <button type="button" data-start-view="${v.id}" aria-current="false">
          ${glyph(v.glyph)}<span class="startmenu__label">${v.name}</span>
        </button>`).join('')}
      <button type="button" data-start-index>
        ${glyph('index')}<span class="startmenu__label">Plain list</span>
      </button>
    </nav>

    <div class="startmenu__main">
      <div class="startmenu__head">
        <h2 class="startmenu__title" data-start-title>All apps</h2>
        <button type="button" class="startmenu__close" data-start-close aria-label="Close the start menu">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>

      <div class="startmenu__search">
        <input data-start-search type="search" autocomplete="off"
               spellcheck="false" placeholder="Search apps" aria-label="Search apps"
               aria-controls="start-menu-list">
      </div>

      <ul class="startmenu__list" id="start-menu-list" data-start-list role="list"></ul>

      <p class="os-sr" data-start-status role="status" aria-live="polite"></p>
    </div>`;

  // Nothing is positioned from script except the spotlight gradient itself,
  // which is painted onto this element on open and follows the pointer — no
  // stylesheet can know where the cursor is. The layer's geometry, and the
  // header row and close button beside it, are all css/os/chrome.css's now.

  return el;
}

function buildTrigger(host) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'startmenu-trigger';
  b.dataset.startToggle = '';
  b.setAttribute('aria-haspopup', 'dialog');
  b.setAttribute('aria-controls', PANEL_ID);
  b.setAttribute('aria-expanded', 'false');
  b.setAttribute('aria-label', 'Start menu');
  b.innerHTML = glyph('grid');
  b.style.cssText = 'position:fixed;left:.6rem;bottom:.6rem;z-index:71;width:2.6rem;height:2.6rem;';
  host.append(b);
  return b;
}

// ── the menu ────────────────────────────────────────────────────────────────

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Mount the Start menu. See site-v4/CONTRACTS.md — this is the whole entry
 * point, and it takes the shared ctx rather than importing a sibling.
 *
 * Degradation is the design rule here, not an afterthought. Every field of ctx
 * is allowed to be undefined and this must never throw, because a missing
 * subsystem is somebody else's crash and must not take the OS down with it:
 *
 *   ctx.root      where the panel is mounted. The chrome layer inside it is
 *                 preferred, because chrome.css anchors the menu to that
 *                 layer's top edge with a percentage; without the layer the
 *                 menu still opens, just without that anchoring.
 *   ctx.bus       used to announce opens, closes and launches. Optional: the
 *                 same three are dispatched as DOM events when it is absent.
 *   ctx.apps      the registry. Optional: falls back to the imported one.
 *   ctx.wm        how a picked app is opened. Optional: falls back to the bus.
 *   ctx.a11y      the shared focus trap, when there is one.
 */
export function mount(ctx = {}) {
  const bus = ctx.bus ?? null;

  // Where the panel is mounted decides whether it can be positioned at all.
  // css/os/chrome.css anchors it with `bottom: calc(100% + …)`, which only
  // resolves correctly against the chrome layer's box — so the layer is
  // strongly preferred. Its degraded rule covers `body > .startmenu` and
  // `.os-root > .startmenu`, and NOT an arbitrary ctx.root, so without a layer
  // the body is the one host that is guaranteed to land on screen. Mounting
  // into an unlayered ctx.root instead measured against that element's box and
  // put the panel 481px above the viewport.
  const chromeLayer = (ctx.root ?? document).querySelector?.('.os-chrome, [data-chrome]')
    ?? document.querySelector('.os-chrome, [data-chrome]');

  // Re-entry latch. A second mount without a destroy() would otherwise leave
  // two panels carrying the same id, and — worse — two sets of capture-phase
  // document listeners, so one keypress would toggle the menu twice and it
  // would appear to do nothing at all. Mounting again replaces the previous
  // instance, which is what makes a re-boot or a hot reload safe.
  live?.destroy();
  const host = chromeLayer ?? document.body;

  const apps = ctx.apps?.list?.() ?? ctx.apps?.all ?? listApps();

  // The registry may hand back a promise-free array or an API object; anything
  // that is not a usable array leaves us with no apps rather than a throw.
  const catalogue = Array.isArray(apps) ? apps : listApps();

  const el = buildPanel(host);
  const listEl = $('[data-start-list]', el);
  const titleEl = $('[data-start-title]', el);
  const input = $('[data-start-search]', el);
  const glowEl = $('[data-start-glow]', el);
  const statusEl = $('[data-start-status]', el);
  const sideBtns = $$('[data-start-view]', el);

  host.append(el);

  // The taskbar owns the trigger — it carries [data-start-toggle]. When the
  // taskbar has not built one yet the menu is unreachable by mouse, so one is
  // made here and remembered as ours: destroy() must never remove a trigger
  // that belongs to another module.
  const existing = $(`[data-start-toggle]`, host) ?? $('[data-start-toggle]');
  const owned = !existing;
  const trigger = existing ?? buildTrigger(host);
  trigger.setAttribute('aria-controls', PANEL_ID);
  if (!trigger.hasAttribute('aria-expanded')) trigger.setAttribute('aria-expanded', 'false');

  let open = false;
  let view = 'all';
  let query = '';
  let opener = null;    // who had focus before the menu opened
  let cursor = 0;       // roving position inside the current list

  // Opening goes through the window manager, which is the single owner of what
  // is open. With no wm — a degraded OS — the pick is announced on the bus and
  // as a DOM event, so whoever is listening can still act on it.
  function launchApp(app, from) {
    try {
      if (typeof ctx.wm?.open === 'function') return ctx.wm.open(app.id, { trigger: from });
    } catch { /* a window manager that throws must not eat the click */ }

    bus?.emit?.('os:launch', { app, trigger: from });
    document.dispatchEvent(new CustomEvent('os:launch', {
      detail: { app, trigger: from }, cancelable: true, bubbles: true,
    }));
    return null;
  }

  const say = (text) => {
    statusEl.textContent = text;
    // One live region for the whole OS: announce through a11y when it exists so
    // there is a single polite region rather than one per module.
    ctx.a11y?.announce?.(text);
  };


  // ── the list ──────────────────────────────────────────────────────────────

  const matches = (app, q) => {
    if (!q) return true;
    // Every text field the registry carries, not just the ones I happened to
    // think of: `line` and `description` are real prose the registry supplies
    // per app, and someone typing "satellite" to find Orbital Common must not
    // be told nothing matches when the word is sitting in its description.
    const hay = [app.id, app.name, app.trade, app.line, app.description, ...(app.keywords ?? [])]
      .filter(Boolean).join(' ').toLowerCase();
    return hay.includes(q);
  };

  function items() {
    const worlds = catalogue.filter((a) => a.kind === 'world');
    const systems = catalogue.filter((a) => a.kind !== 'world');

    if (query) return catalogue.filter((a) => matches(a, query));

    switch (view) {
      case 'businesses': return worlds;
      case 'system': return systems;
      case 'folders': return FOLDERS.map((f) => ({
        id: `folder:${f.id}`, name: f.name, kind: 'folder', glyph: 'folder',
        trade: `${f.members.length} apps`, folder: f.id,
      }));
      default:
        if (view.startsWith('folder:')) {
          const f = FOLDERS.find((x) => `folder:${x.id}` === view);
          return catalogue.filter((a) => folderOf.get(a.id)?.id === f?.id);
        }
        return null; // "All apps" is grouped, handled by render()
    }
  }

  // css/os/chrome.css styles `.start-item > button`, sizes any `svg` inside it,
  // and sets the name/description from `b`/`strong`/`h3` and `small`/`p`. The
  // markup follows those hooks exactly, so no parallel naming has to be kept
  // in step. The icon wrapper carries --accent, which the registry supplies.
  const groupHeading = (label) =>
    `<li class="startmenu__group"><h3>${label}</h3></li>`;

  function rowFor(app) {
    const isFolder = app.kind === 'folder';
    const attrs = isFolder
      ? `data-start-folder="${app.folder}"`
      : `data-start-app="${app.id}"`;
    const name = isFolder
      ? `${app.name} folder, ${app.trade}. Open folder.`
      : `${app.name} — ${app.trade}. Open app.`;
    return `<li class="start-item">
      <button type="button" ${attrs} tabindex="-1" style="--accent:${app.accent ?? 'inherit'}" aria-label="${name}">
        ${artFor(app)}
        <span><b>${app.name}</b><small>${app.trade}</small></span>
      </button></li>`;
  }

  function render() {
    titleEl.textContent = query ? 'Search' : viewName(view);
    sideBtns.forEach((b) => b.setAttribute('aria-current', String(!query && b.dataset.startView === view)));

    let html;
    if (query) {
      const found = items();
      html = found.length
        ? found.map(rowFor).join('')
        : `<li class="startmenu__group"><h3>Nothing here called “${query}”.</h3></li>`;
    } else if (view === 'all') {
      const worlds = catalogue.filter((a) => a.kind === 'world');
      const systems = catalogue.filter((a) => a.kind !== 'world');
      html = groupHeading('Businesses');
      html += worlds.length ? worlds.map(rowFor).join('') : '';
      html += groupHeading('System');
      html += systems.length ? systems.map(rowFor).join('') : '';
    } else {
      const list = items();
      html = list.length ? list.map(rowFor).join('') : `<li class="startmenu__group"><h3>Empty folder.</h3></li>`;
    }

    listEl.innerHTML = html;
    const rows = rowEls();
    cursor = Math.min(cursor, Math.max(0, rows.length - 1));
    rows.forEach((r, i) => { r.tabIndex = i === cursor ? 0 : -1; });
    say(query ? `${rows.length} ${rows.length === 1 ? 'app' : 'apps'} match.` : '');
  }

  const rowEls = () => $$('[data-start-app], [data-start-folder]', listEl);

  function moveRow(step) {
    const rows = rowEls();
    if (!rows.length) return;
    cursor = Math.max(0, Math.min(rows.length - 1, cursor + step));
    rows.forEach((r, i) => { r.tabIndex = i === cursor ? 0 : -1; });
    rows[cursor].focus();
  }

  function stepRow(to) {
    const rows = rowEls();
    if (!rows.length) return;
    cursor = Math.max(0, Math.min(rows.length - 1, to));
    rows.forEach((r, i) => { r.tabIndex = i === cursor ? 0 : -1; });
    rows[cursor].focus();
  }

  function goBack() {
    setView('all');
    say('Back to all apps.');
  }

  function setView(next) {
    view = next;
    query = '';
    input.value = '';
    cursor = 0;
    render();
  }

  // ── opening and closing ───────────────────────────────────────────────────

  function show(from) {
    if (open) return;
    open = true;
    opener = from ?? document.activeElement;

    el.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');

    // `.is-open` is what makes the panel visible, so it must never depend on a
    // single callback being delivered. requestAnimationFrame gives the browser
    // a frame to paint the closed state first — without it the panel would
    // appear with no entrance animation — but a throttled renderer (a
    // backgrounded tab, a low-power device, a paused bfcache page) can withhold
    // that frame indefinitely, and the result is a menu that reports itself
    // open, takes focus, and is completely invisible. The timeout is the same
    // work on a second path; whichever lands first wins and the other is a
    // no-op. Visibility never waits on animation frames.
    const reveal = () => {
      if (!open || el.classList.contains('is-open')) return;
      el.classList.add('is-open');
      spotlight(from);
    };
    requestAnimationFrame(reveal);
    window.setTimeout(reveal, 60);

    // The panel itself takes focus first so the menu is announced as a whole,
    // and Tab from there reaches the close button, the search box, the rail and
    // the list in that order.
    el.focus({ preventScroll: true });
    bus?.emit?.('os:startmenu', { open: true });
  }

  function hide() {
    if (!open) return;
    open = false;
    el.classList.remove('is-open');
    el.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');

    // Focus goes back where it came from. `body` is what activeElement reports
    // when nothing was focused, and focusing it is a no-op that strands the
    // keyboard on a dead element, so that case falls back to the trigger.
    const usable = opener instanceof HTMLElement
      && opener.isConnected
      && opener !== document.body
      && opener !== document.documentElement;
    (usable ? opener : trigger)?.focus({ preventScroll: true });
    opener = null;
    bus?.emit?.('os:startmenu', { open: false });
  }

  // ── the spotlight ─────────────────────────────────────────────────────────
  // Drawn from script because it tracks the pointer: a radial highlight that
  // blooms out of the trigger on open and then follows the cursor, the way a
  // real one does. Not decoration to CSS — CSS cannot know where the mouse is.
  // Reduced motion skips the bloom and paints the settled state directly.

  function paintSpotlight(x, y, radius, strength) {
    const box = el.getBoundingClientRect();
    glowEl.style.background =
      `radial-gradient(circle ${Math.max(1, Math.round(radius))}px at ${Math.round(x - box.left)}px ${Math.round(y - box.top)}px, rgba(255,255,255,${strength.toFixed(3)}), rgba(255,255,255,0) 72%)`;
  }

  function spotlight(from) {
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const far = Math.hypot(box.width, box.height) / 2 + 40;

    const t = from instanceof HTMLElement ? from.getBoundingClientRect() : null;
    const ox = t ? t.left + t.width / 2 : cx;
    const oy = t ? t.top + t.height / 2 : cy;

    if (!motionOK()) { paintSpotlight(cx, cy, far, 0.06); return; }

    const started = performance.now();
    const DURATION = 260;
    const frame = (now) => {
      const p = Math.min(1, (now - started) / DURATION);
      const eased = 1 - (1 - p) ** 3;
      paintSpotlight(
        ox + (cx - ox) * eased,
        oy + (cy - oy) * eased,
        24 + (far - 24) * eased,
        0.5 + (0.06 - 0.5) * eased,
      );
      if (p < 1 && open) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  const onPointerMove = (e) => {
    if (!open || !motionOK()) return;
    const box = el.getBoundingClientRect();
    if (!box.width) return;
    paintSpotlight(e.clientX, e.clientY, Math.hypot(box.width, box.height) / 2 + 40, 0.22);
  };

  const resetSpotlight = () => {
    if (!open) return;
    const box = el.getBoundingClientRect();
    paintSpotlight(box.left + box.width / 2, box.top + box.height / 2,
      Math.hypot(box.width, box.height) / 2 + 40, 0.06);
  };

  // ── wiring ────────────────────────────────────────────────────────────────

  trigger.addEventListener('click', () => (open ? hide() : show(trigger)));

  sideBtns.forEach((b) => b.addEventListener('click', () => {
    setView(b.dataset.startView);
    stepRow(0);
  }));

  // The rail expands to show its captions. Hover is how a real one behaves, but
  // hover alone would leave the captions permanently invisible to a keyboard,
  // so keyboard focus expands it too — and touching it sticks it open, which is
  // what lets someone read the labels without a pointer to move away.
  const sidebar = $('[data-start-sidebar]', el);
  let pinned = false;

  const expand = () => sidebar.classList.add('is-expanded');
  const collapse = () => { if (!pinned) sidebar.classList.remove('is-expanded'); };

  sidebar.addEventListener('pointerenter', expand);
  sidebar.addEventListener('pointerleave', collapse);
  sidebar.addEventListener('focusin', expand);
  sidebar.addEventListener('focusout', (e) => {
    if (!sidebar.contains(e.relatedTarget)) collapse();
  });
  // Scoped to the buttons: the rail itself is a <nav> and clicking its padding
  // should not toggle anything.
  sidebar.addEventListener('click', (e) => {
    if (!e.target.closest('button')) return;
    pinned = !pinned;
    if (pinned) expand();
    else collapse();
  });

  $('[data-start-index]', el).addEventListener('click', () => {
    hide();
    bus?.emit?.('os:show-index', {});
    document.dispatchEvent(new CustomEvent('os:show-index', { cancelable: true }));
  });

  // The shared trap, registered once for the panel's whole life rather than per
  // open: it is a property of the dialog, not of a moment.
  const trap = typeof ctx.a11y?.trap === 'function' ? ctx.a11y.trap(el, { initialFocus: false }) : null;

  $('[data-start-close]', el).addEventListener('click', () => hide());

  listEl.addEventListener('click', (e) => {
    const folderBtn = e.target.closest('[data-start-folder]');
    if (folderBtn) {
      setView(`folder:${folderBtn.dataset.startFolder}`);
      stepRow(0);
      return;
    }
    const appBtn = e.target.closest('[data-start-app]');
    if (!appBtn) return;
    const app = catalogue.find((a) => a.id === appBtn.dataset.startApp);
    if (!app) return;
    hide();
    launchApp(app, trigger);
  });

  input.addEventListener('input', () => {
    query = input.value.trim().toLowerCase();
    cursor = 0;
    render();
  });

  // Search box stays out of the tab ring while it has nothing to say: typing a
  // printable character lands there from anywhere in the menu, which is how a
  // real start menu behaves, and Tab still reaches it in order.
  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      // Stop here rather than at document: the desktop's own Escape closes the
      // app window, and one key press must not close both.
      e.preventDefault();
      e.stopPropagation();
      hide();
      return;
    }

    // Focus stays inside while the menu is open. The shared trap from ctx.a11y
    // owns this when it is there; the inline wrap is the degraded path, and
    // the two must agree — otherwise Tab escapes to the desktop behind and the
    // dialog is only modal in its markup.
    if (e.key === 'Tab') {
      if (trap) return;
      const stops = $$(FOCUSABLE, el).filter((n) => n.offsetParent !== null || n === document.activeElement);
      if (!stops.length) return;
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      return;
    }

    const side = e.target.closest?.('[data-start-view], [data-start-index]');
    if (side) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const all = $$('[data-start-view], [data-start-index]', el);
        const i = all.indexOf(side);
        all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus();
      }
      return;
    }

    const onRow = e.target.closest?.('[data-start-app], [data-start-folder]');
    if (onRow) {
      const rows = rowEls();
      const i = rows.indexOf(onRow);
      if (e.key === 'ArrowDown') { e.preventDefault(); moveRow(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); moveRow(-1); }
      else if (e.key === 'Home') { e.preventDefault(); stepRow(0); }
      else if (e.key === 'End') { e.preventDefault(); stepRow(rows.length - 1); }
      else if (e.key === 'PageDown') { e.preventDefault(); moveRow(5); }
      else if (e.key === 'PageUp') { e.preventDefault(); moveRow(-5); }
      else if (e.key === 'ArrowLeft' && FOLDER_VIEWS.has(view)) { e.preventDefault(); goBack(); }
      else if (e.key === 'i' && i >= 0 && !query) { e.preventDefault(); input.focus(); }
      return;
    }

    // Any printable character from anywhere else in the menu opens search, and
    // the character itself is kept.
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.target !== input) {
      input.focus();
      input.value = e.key;
      query = e.key.trim().toLowerCase();
      cursor = 0;
      render();
      e.preventDefault();
    }
  };

  el.addEventListener('keydown', onKeyDown);
  el.addEventListener('pointermove', onPointerMove, { passive: true });
  el.addEventListener('pointerleave', resetSpotlight);
  // ── the two keyboard paths that open it ───────────────────────────────────
  // js/os/shortcuts.js publishes the same chords (id 'start', solo). Two
  // owners would mean the menu opens and closes in one keypress, and which
  // listener runs first is registration order — not something either file
  // controls. So the chord is claimed rather than assumed:
  //
  //   * these handlers run in the capture phase at document, bail if the event
  //     was already prevented, and stop propagation immediately after acting,
  //     so a layer registered earlier cannot also answer it;
  //   * the `os:shortcut` listener is the mirror image, for the case where the
  //     shortcut table got there first. Preventing that event suppresses its
  //     default action, so again only one toggle happens.
  //
  // Either registration order, exactly one owner, no cross-module handshake.

  let metaHeld = false;
  let metaImplied = false;
  const claimed = new WeakSet();

  const claim = (event, toggleNow) => {
    if (!event || claimed.has(event)) return false;
    claimed.add(event);
    if (!toggleNow) return true;
    event.preventDefault();
    // Immediate, not plain: a plain stopPropagation still lets listeners on
    // this same node run, which is precisely the layer being raced.
    event.stopImmediatePropagation();
    toggle(document.activeElement);
    return true;
  };

  const onDocKeyDown = (e) => {
    if (e.key === 'Meta' || e.key === 'OS') {
      metaHeld = true;
      metaImplied = !e.ctrlKey && !e.altKey && !e.shiftKey;
      return;
    }
    // Any other key under the modifier means the chord was a combination:
    // Meta+D opens the desktop, so it must not also open this.
    if (metaHeld) metaImplied = false;

    if (e.defaultPrevented) return;
    if (!(e.key === 'Escape' && (e.shiftKey || e.ctrlKey))) return;
    claim(e, true);
  };

  // Meta is a shortcut only when pressed alone, and it resolves on release.
  // That is what keeps Meta+D from also opening a menu: the keyup arrives with
  // metaImplied already false.
  const onDocKeyUp = (e) => {
    if (e.key !== 'Meta' && e.key !== 'OS') return;
    const solo = metaHeld && metaImplied && !e.ctrlKey && !e.altKey && !e.shiftKey;
    metaHeld = false;
    metaImplied = false;
    if (!solo || e.defaultPrevented) return;
    claim(e, true);
  };

  // The mirror path: the shortcut table dispatched this chord and will run its
  // own default action unless we take it here.
  const onShortcut = (e) => {
    if (e.detail?.id !== 'start') return;
    e.preventDefault();
    claim(e.detail.event, true);
  };

  const onDocPointerDown = (e) => {
    if (!open) return;
    if (el.contains(e.target) || trigger.contains(e.target)) return;
    hide();
  };

  const onWindowBlur = () => hide();

  function toggle(from) {
    if (open) hide();
    else show(from === trigger ? null : from);
  }

  // Capture, so the claim above is real. The shortcut mirror hangs off window
  // because that is where js/os/shortcuts.js dispatches from.
  document.addEventListener('keydown', onDocKeyDown, true);
  document.addEventListener('keyup', onDocKeyUp, true);
  document.addEventListener('pointerdown', onDocPointerDown, true);
  window.addEventListener('os:shortcut', onShortcut);
  window.addEventListener('blur', onWindowBlur);

  render();

  // The contract's shape: destroy() is the contract, and the rest is what the
  // taskbar and the shortcut layer need in order to drive this without reaching
  // into it. open/close/toggle are deliberately on the returned object — a
  // menu with no way to ask it to open is not a module, it is a decoration.
  // Named rather than returned inline because destroy() has to compare itself
  // against the live instance, and an anonymous object literal cannot.
  const api = {
    element: el,
    trigger,
    open: (from) => show(from),
    close: hide,
    toggle: (from) => toggle(from),
    isOpen: () => open,
    /** Jump straight to a named view, opening the menu if it is closed. */
    showView: (id) => { if (!open) show(trigger); setView(id); stepRow(0); },
    destroy() {
      hide();
      document.removeEventListener('keydown', onDocKeyDown, true);
      document.removeEventListener('keyup', onDocKeyUp, true);
      document.removeEventListener('pointerdown', onDocPointerDown, true);
      trap?.destroy?.();
      window.removeEventListener('os:shortcut', onShortcut);
      window.removeEventListener('blur', onWindowBlur);
      el.remove();
      if (owned) trigger.remove();
      // Clear the latch only when this really is the live instance. A
      // re-entrant mount calls destroy() from inside its own mount(), before
      // it installs its replacement, so this clears the latch and nothing
      // more — but a destroy() called on a stale handle must not be allowed to
      // unhook the instance that replaced it.
      if (live === api) live = null;
    },
  };

  live = api;
  return api;
}

export { FOLDERS, VIEWS };
