// os/shortcuts.js — the keyboard layer for the Works OS.
//
// One table, one dispatcher, one help overlay. BINDINGS is the only place a
// chord is written down: the dispatcher matches against it, the help sheet
// renders from it, and every other module consumes it rather than binding keys
// of its own. `defineBinding()` enforces that — a second claim on a chord
// already claimed throws instead of silently shadowing the first, so "no two
// modules answer the same key" is a property of the code, not a review comment.
//
// Three rules keep the layer out of everyone's way:
//
//   1. Two phases. Escape is matched in the capture phase, because the window
//      manager and any module with its own document-level Escape listener would
//      otherwise run first and close the window behind an open overlay.
//      Everything else is matched in the bubble phase, where a component's own
//      listener has already had first refusal — a grid that handles its own
//      arrows keeps them, and a panel that already answered a chord is left
//      alone. Only a chord this layer actually handled is consumed.
//
//   2. It never speaks while someone is typing. Key events originating in a
//      field, a select, or a contenteditable pass through untouched. Escape is
//      the single exception, because Escape should still dismiss an overlay
//      opened on top of a search field.
//
//   3. Windows come from ctx.wm, never from the DOM. Scanning for
//      [data-window] would be a second source of truth next to the window
//      manager's own registry, which is precisely the bug this contract exists
//      to prevent.
//
// Every ctx field may be undefined. Each one is treated as "this subsystem is
// not here", the dependent binding degrades to a no-op, and the OS keeps
// booting.

const MOD_ORDER = ['ctrl', 'alt', 'shift', 'meta'];

// ── the table ───────────────────────────────────────────────────────────────
//
// keys    the chords that fire this binding, in the order they are documented
// solo    the chord is a modifier on its own and only fires on release, so
//         Meta+D does not also pop the Start menu
// grid    scoped to a container of icons or files
// repeat  false swallows the key on first press and ignores it while held
// typing  true still fires while a text field has focus

const GROUPS = ['System', 'Windows', 'Desktop', 'Apps'];

export const BINDINGS = [
  {
    id: 'start', group: 'System', solo: true, repeat: false,
    keys: ['Meta', 'Shift+Escape', 'Ctrl+Escape'],
    label: 'Open or close the Start menu',
  },
  {
    id: 'help', group: 'System', repeat: false,
    keys: ['?', 'F1'],
    label: 'Open this list of shortcuts',
  },
  {
    id: 'escape', group: 'System', repeat: false, typing: true,
    keys: ['Escape'],
    label: 'Close the topmost window, menu or overlay',
  },
  {
    id: 'desktop', group: 'System', repeat: false,
    keys: ['Meta+D'],
    label: 'Move focus to the desktop icons',
  },
  {
    id: 'showDesktop', group: 'System', repeat: false,
    keys: ['Meta+ArrowDown'],
    label: 'Put every window away',
  },
  {
    id: 'search', group: 'System', repeat: false,
    keys: ['Alt+Q'],
    label: 'Search apps, files and settings',
  },
  {
    id: 'context', group: 'System', repeat: false,
    keys: ['ContextMenu', 'Shift+F10'],
    label: 'Open the context menu for whatever has focus',
  },

  {
    id: 'cycleWindow', group: 'Windows', repeat: true,
    keys: ['Alt+Tab'],
    label: 'Bring the next window forward',
  },
  {
    id: 'cycleWindowPrev', group: 'Windows', repeat: true,
    keys: ['Alt+Shift+Tab'],
    label: 'Bring the previous window forward',
  },
  {
    id: 'cycleWindowNext', group: 'Windows', repeat: true,
    keys: ['Ctrl+Alt+ArrowRight', 'Alt+ArrowRight'],
    label: 'Bring the next window forward',
  },
  {
    id: 'cycleWindowPrevAlt', group: 'Windows', repeat: true,
    keys: ['Ctrl+Alt+ArrowLeft', 'Alt+ArrowLeft'],
    label: 'Bring the previous window forward',
  },
  {
    id: 'windowClose', group: 'Windows', repeat: false,
    keys: ['Alt+W'],
    label: 'Close the focused window',
  },
  {
    id: 'windowMinimize', group: 'Windows', repeat: false,
    keys: ['Alt+M'],
    label: 'Minimise the focused window',
  },
  {
    id: 'windowToggleMax', group: 'Windows', repeat: false,
    keys: ['Alt+X'],
    label: 'Maximise or restore the focused window',
  },

  {
    id: 'gridMove', group: 'Desktop', grid: true,
    keys: ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'],
    label: 'Move between icons and files',
  },
  {
    id: 'gridEdge', group: 'Desktop', grid: true,
    keys: ['Home', 'End'],
    label: 'Jump to the first or last item',
  },
  {
    id: 'launch', group: 'Desktop', grid: true,
    keys: ['Enter'],
    label: 'Open whatever is selected',
  },

  {
    id: 'appFullscreen', group: 'Apps', repeat: false,
    keys: ['Alt+Enter'],
    label: 'Enter the open app full screen',
  },
  {
    id: 'appCase', group: 'Apps', repeat: false,
    keys: ['Alt+I'],
    label: 'Read how the open app was made',
  },
  {
    id: 'appNext', group: 'Apps', repeat: false,
    keys: ['Alt+Shift+ArrowRight'],
    label: 'Open the next app',
  },
  {
    id: 'appPrev', group: 'Apps', repeat: false,
    keys: ['Alt+Shift+ArrowLeft'],
    label: 'Open the previous app',
  },
  {
    id: 'toggleView', group: 'Apps', repeat: false,
    keys: ['Alt+T'],
    label: 'Switch between the desktop and the plain index',
  },
];

export const BINDING_INDEX = new Map(BINDINGS.map((b) => [b.id, b]));

// The entries are frozen; the list is not, because defineBinding() extends it
// so a module can own a chord without editing this file.
BINDINGS.forEach(Object.freeze);

// ── chords ──────────────────────────────────────────────────────────────────
//
// A single printable character is case-folded, because the table may spell a
// chord 'Meta+D' while the event reports 'd'. Shift is implied by the character
// itself on most layouts, so '?' matches a Shift+/ press and '/' does not;
// named keys carry Shift explicitly.

const IMPLIES_SHIFT = (key) => key.length === 1 && /[A-Z~!@#$%^&*()_+{}|:"<>?]/.test(key);

function normalise(chord) {
  const raw = String(chord).trim();
  if (!raw) return '';
  if (/^(meta|ctrl|alt|shift)$/i.test(raw)) return raw.toLowerCase();

  const parts = raw.split('+').map((p) => p.trim());
  const key = parts.pop();
  const mods = new Set(parts.map((p) => p.toLowerCase()));

  if (key === '/' && mods.has('shift')) { mods.delete('shift'); return '?'; }
  if (IMPLIES_SHIFT(key)) mods.delete('shift');

  const ordered = MOD_ORDER.filter((m) => mods.has(m));
  const folded = key.length === 1 ? key.toLowerCase() : key;
  return [...ordered, folded].join('+');
}

function chordOf(event) {
  const mods = [];
  if (event.ctrlKey) mods.push('ctrl');
  if (event.altKey) mods.push('alt');
  if (event.shiftKey) mods.push('shift');
  if (event.metaKey) mods.push('meta');
  const key = event.key === ' ' ? 'Space' : event.key;
  return normalise([...mods, key].join('+'));
}

// ── the chord → binding map ────────────────────────────────────────────────
//
// Two bindings claiming one chord is a build-time error, not a silent override.
// That is the whole point of centralising: the collision surfaces when the
// second module loads, not when a user finds the key does nothing.

const CHORDS = new Map();

function claim(binding) {
  for (const chord of binding.keys) {
    const norm = normalise(chord);
    if (!norm) continue;
    const taken = CHORDS.get(norm);
    if (taken && taken.id !== binding.id) {
      throw new Error(`[os/shortcuts] "${chord}" is claimed by both "${taken.id}" and "${binding.id}".`);
    }
    CHORDS.set(norm, binding);
  }
}

BINDINGS.forEach(claim);

/**
 * Publish an extra binding at runtime so a module can own a chord without
 * editing this file. Throws if the chord or the id is already spoken for.
 */
export function defineBinding(binding) {
  if (!binding?.id) throw new Error('[os/shortcuts] a binding needs an id.');
  if (BINDING_INDEX.has(binding.id)) {
    throw new Error(`[os/shortcuts] binding "${binding.id}" already exists.`);
  }
  const full = { group: 'System', repeat: true, keys: [], ...binding };
  claim(full);
  BINDINGS.push(Object.freeze(full));
  BINDING_INDEX.set(full.id, full);
  if (listening) renderHelp();
  return full;
}

/** Remove a binding published with defineBinding. The built-ins are permanent. */
export function undefineBinding(id) {
  const i = BINDINGS.findIndex((b) => b.id === id);
  if (i < 0) return false;
  BINDINGS.splice(i, 1);
  BINDING_INDEX.delete(id);
  for (const [chord, b] of CHORDS) if (b.id === id) CHORDS.delete(chord);
  if (listening) renderHelp();
  return true;
}

/** The binding a KeyboardEvent maps to, or null. */
export function match(event) {
  return CHORDS.get(chordOf(event)) ?? null;
}

// ── overlay stack ───────────────────────────────────────────────────────────
//
// The only model of "what is on top" this layer has. A module pushes its
// dismissible surface here and Escape pops the newest entry whose isOpen() still
// says yes. An overlay that closed itself between the push and the keypress is
// pruned on the way rather than closed a second time. A module that prefers to
// handle its own Escape simply does not push — that is a supported choice, not
// a violation.

const overlays = [];

/**
 * Register a dismissible surface. Push on open, and either pop on close or let
 * the `isOpen` predicate retire it — both are honoured.
 * @param {{id:string, close:()=>void, isOpen?:()=>boolean}} handle
 */
export function pushOverlay(handle) {
  if (!handle?.close) throw new Error('[os/shortcuts] an overlay needs a close().');
  const entry = { id: handle.id ?? `overlay-${overlays.length}`, ...handle };
  const at = overlays.findIndex((o) => o.id === entry.id);
  if (at >= 0) overlays.splice(at, 1);
  overlays.push(entry);
  return entry;
}

export function popOverlay(id) {
  if (id != null) {
    const i = overlays.findIndex((o) => o.id === id);
    return i >= 0 ? overlays.splice(i, 1)[0] : null;
  }
  while (overlays.length) {
    const entry = overlays.pop();
    if (entry.isOpen && entry.isOpen() === false) continue;
    return entry;
  }
  return null;
}

export function overlayStack() {
  return overlays.filter((o) => !o.isOpen || o.isOpen() !== false);
}

export function clearOverlays() {
  overlays.length = 0;
}

// ── context ─────────────────────────────────────────────────────────────────

let ctx = null;
let actions = {};
let listening = false;
let soloArmed = false;

// The OS root is #os-desktop (.os / [data-os-root] per the contract). ctx.root is
// authoritative when it arrives; this only covers a mount with no ctx at all, so
// the layer is inert rather than broken on a bare page.
const root = () => ctx?.root ?? document.querySelector('#os-desktop, [data-os-root]') ?? document.body;

const bus = {
  emit(type, detail) {
    try { ctx?.bus?.emit?.(type, detail); } catch { /* the bus is optional */ }
  },
};

const windows = () => {
  try {
    return ctx?.wm?.list?.() ?? [];
  } catch {
    return [];
  }
};

const focusedWindow = () => windows().find((w) => w.focused) ?? null;

const isOpenWin = (w) => w && w.state !== 'minimized';

function cycleWindows(dir) {
  const list = windows().filter(isOpenWin);
  if (list.length < 2) return false;
  const here = list.findIndex((w) => w.focused);
  // No window focused yet means "the first one" is the next thing to bring up.
  const next = list[(Math.max(here, -1) + dir + list.length) % list.length];
  if (!next) return false;
  ctx?.wm?.focus?.(next.id);
  return true;
}

// ── containers ──────────────────────────────────────────────────────────────
//
// Icons and files live in whatever container the desktop or the explorer marks
// up. This is a focus walk within one container, not a registry, so reading the
// DOM here is not a second source of truth.

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), '
  + 'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const GRID_SELECTOR = '[data-grid], [role="grid"], [role="listbox"], [data-file-list]';

const onScreen = (el) => el && !el.hidden && el.getClientRects().length > 0;

/** Focus order honours an explicit CSS `order`, so a shuffled grid shuffles too. */
function ordered(container) {
  return Array.from(container.querySelectorAll(FOCUSABLE))
    .filter(onScreen)
    .map((el, i) => ({ el, i, order: Number(getComputedStyle(el).order) || 0 }))
    .sort((a, b) => a.order - b.order || a.i - b.i)
    .map((x) => x.el);
}

const gridOf = (node) => (node instanceof Element ? node.closest(GRID_SELECTOR) : null);

// ── defaults ────────────────────────────────────────────────────────────────
//
// Each of these is a best-effort behaviour against the markup conventions
// already in the page, and each one degrades to false when the thing it needs
// is not there — which is how "this subsystem did not load" becomes an inert
// key rather than an exception.

function press(selector) {
  const el = root().querySelector(selector) ?? document.querySelector(selector);
  if (!el) return false;
  el.click();
  return true;
}

const defaults = {
  escape() {
    const top = popOverlay();
    if (top) { top.close(); return true; }
    // Nothing on the stack: the window manager owns the next layer down.
    const win = focusedWindow();
    if (!win) return false;
    ctx?.wm?.close?.(win.id);
    return true;
  },

  desktop() {
    const grid = root().querySelector(GRID_SELECTOR);
    if (!grid) return false;
    const items = ordered(grid);
    const target = grid.contains(document.activeElement) ? document.activeElement : items[0];
    if (!target) return false;
    target.focus({ preventScroll: true });
    return true;
  },

  showDesktop() {
    for (const w of windows().filter(isOpenWin)) ctx?.wm?.minimize?.(w.id);
    bus.emit('os:show-desktop', {});
    return true;
  },

  context() {
    const el = document.activeElement;
    if (!el || el === document.body) return false;
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true,
      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
    }));
    return true;
  },

  gridMove(ctx0) {
    const grid = gridOf(ctx0.event.target);
    if (!grid) return false;
    const items = ordered(grid);
    if (!items.length) return false;
    const here = items.indexOf(document.activeElement);
    const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ctx0.event.key];
    if (!dir) return false;
    items[(Math.max(here, 0) + dir + items.length) % items.length].focus({ preventScroll: true });
    return true;
  },

  gridEdge(ctx0) {
    const grid = gridOf(ctx0.event.target);
    if (!grid) return false;
    const items = ordered(grid);
    if (!items.length) return false;
    items[ctx0.event.key === 'Home' ? 0 : items.length - 1].focus({ preventScroll: true });
    return true;
  },

  launch() {
    const el = document.activeElement;
    if (!el || el === document.body) return false;
    // A real button or link activates on Enter by itself. Returning false
    // leaves the event alone so the browser does it exactly once.
    if (el.tagName === 'BUTTON') return false;
    if (el.tagName === 'A' && el.hasAttribute('href')) return false;
    el.click();
    return true;
  },

  cycleWindow: () => cycleWindows(1),
  cycleWindowPrev: () => cycleWindows(-1),
  cycleWindowNext: () => cycleWindows(1),
  cycleWindowPrevAlt: () => cycleWindows(-1),

  windowClose() {
    const win = focusedWindow();
    if (!win) return false;
    ctx?.wm?.close?.(win.id);
    return true;
  },

  windowMinimize() {
    const win = focusedWindow();
    if (!win) return false;
    ctx?.wm?.minimize?.(win.id);
    return true;
  },

  windowToggleMax() {
    const win = focusedWindow();
    if (!win) return false;
    ctx?.wm?.toggleMaximize?.(win.id);
    return true;
  },

  appFullscreen: () => press('[data-app-enter], [data-window-full]'),
  appCase: () => press('[data-app-case], [data-window-case]'),
  appNext: () => press('[data-app-next], [data-window-next]'),
  appPrev: () => press('[data-app-prev], [data-window-prev]'),
  toggleView: () => press('[data-view]:not([aria-pressed="true"])'),

  start() { return press('[data-start-toggle], [data-start-button]'); },
  search() { return press('[data-search-open], [data-start-search]'); },
  help: () => toggleHelp(),
};

// ── dispatcher ──────────────────────────────────────────────────────────────
//
// Consumption is decided by what the handler returns. `true` means handled: the
// default is cancelled and nothing downstream sees the event. `false` means not
// mine: the event is left completely alone. That is what lets a native Enter
// reach a real <button>, lets the Start menu keep its own Escape, and lets the
// window manager's own handlers stay first in line.

function typing(target) {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

const isModifierChord = (event) => event.key === 'Meta' || event.key === 'Control'
  || event.key === 'Alt' || event.key === 'Shift' || event.key === 'AltGraph';

function announce(text) {
  try {
    if (ctx?.a11y?.announce) { ctx.a11y.announce(text); return; }
  } catch { /* fall through to the local region */ }
  localRegion().textContent = text;
}

let region = null;
function localRegion() {
  if (region?.isConnected) return region;
  region = document.createElement('p');
  region.setAttribute('role', 'status');
  region.setAttribute('aria-live', 'polite');
  region.className = 'sr-only';
  document.body.append(region);
  return region;
}

function run(binding, event) {
  const detail = { id: binding.id, keys: binding.keys, event };
  const observed = new CustomEvent('os:shortcut', { detail, cancelable: true });
  window.dispatchEvent(observed);
  if (observed.defaultPrevented) return true;
  bus.emit('os:shortcut', detail);

  const action = actions[binding.id] ?? defaults[binding.id];
  if (typeof action !== 'function') return false;
  return action({ event, os: actions, binding, ctx }) !== false;
}

/** Capture, for Escape alone: it must beat every other Escape listener. */
function onCaptureKeyDown(event) {
  if (listening === false || event.isComposing || event.defaultPrevented) return;
  const binding = match(event);
  if (binding?.id !== 'escape') return;
  if (!run(binding, event)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}

/** Bubble, for everything else: components got first refusal. */
function onKeyDown(event) {
  if (!listening || event.isComposing || event.defaultPrevented) return;

  // A modifier held on its own is a chord that only resolves on release, so
  // Meta+D opens the desktop and never also opens the Start menu.
  if (isModifierChord(event)) { soloArmed = true; return; }

  const binding = match(event);
  if (!binding || binding.id === 'escape') return;
  if (typing(event.target) && !binding.typing) return;
  // `solo` defers only the bare modifier, so Shift+Esc still opens Start even
  // though Meta is listed first.
  if (binding.solo && isModifierChord(event)) return;
  if (!binding.repeat && event.repeat) { event.preventDefault(); return; }
  if (binding.grid && !gridOf(event.target)) return;

  if (!run(binding, event)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}

function onKeyUp(event) {
  if (!listening) return;
  if (!isModifierChord(event)) { soloArmed = false; return; }
  if (!soloArmed) return;
  soloArmed = false;
  if (typing(event.target)) return;

  const binding = CHORDS.get(event.key.toLowerCase());
  if (!binding || binding.solo !== true) return;
  if (!run(binding, event)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}

// ── the help sheet ──────────────────────────────────────────────────────────
//
// Built here rather than in markup so the list can only ever be as true as the
// table it is generated from. A row that says a chord exists means that chord
// is in CHORDS; the table and the keyboard cannot drift apart.

let helpEl = null;
let helpReturn = null;
let launcher = null;

const STYLE_ID = 'os-shortcuts-style';

const CSS = `
.hkeys-host {
  position: fixed; inset: 0; z-index: 950;
  display: grid; place-items: center;
  padding: clamp(.6rem, 3vw, 2rem);
  background: rgba(11, 10, 16, .74);
  color: var(--ink, #17151F);
  font-family: var(--sans, ui-sans-serif, system-ui, sans-serif);
}
.hkeys-host[hidden] { display: none !important; }
.hkeys {
  width: min(780px, 100%); max-height: 100%;
  overflow: auto; overscroll-behavior: contain;
  border: 3px solid var(--ink, #17151F); border-radius: 16px;
  background: var(--paper, #F6F1E7); color: var(--ink, #17151F);
  box-shadow: 0 24px 60px -18px rgba(0, 0, 0, .6);
}
.hkeys__bar {
  position: sticky; top: 0; z-index: 1;
  display: flex; align-items: center; justify-content: space-between; gap: 1rem;
  padding: .8rem clamp(.9rem, 3vw, 1.6rem);
  border-bottom: 2px solid var(--ink, #17151F); background: var(--paper-2, #EFE7D9);
}
.hkeys__title {
  margin: 0; font-family: var(--serif, Georgia, serif);
  font-size: clamp(1.05rem, 3vw, 1.4rem); line-height: 1.2;
}
.hkeys__close {
  flex: none; padding: .4rem .8rem;
  border: 1.5px solid var(--ink, #17151F); border-radius: 999px;
  background: var(--ink, #17151F); color: var(--paper, #F6F1E7);
  font: inherit; font-size: .76rem; font-weight: 700; cursor: pointer;
}
.hkeys__body { padding: clamp(.9rem, 3vw, 1.6rem) clamp(.9rem, 3vw, 1.6rem) 0; }
.hkeys__group {
  margin: 0 0 .9rem;
  font-family: var(--mono, monospace); font-size: .64rem;
  letter-spacing: .16em; text-transform: uppercase;
  color: rgba(23, 21, 31, .62);
}
.hkeys__row {
  display: grid; gap: .15rem 1rem;
  grid-template-columns: minmax(8.5rem, 13rem) 1fr;
  align-items: baseline;
  padding: .5rem 0; border-top: 1px dashed var(--line, rgba(23,21,31,.16));
}
.hkeys__row:first-of-type { border-top: 0; }
.hkeys__keys {
  display: flex; flex-wrap: wrap; gap: .25rem;
  font-family: var(--mono, monospace); font-size: .72rem; font-weight: 700;
}
.hkeys__keys span {
  padding: .15rem .45rem;
  border: 1.5px solid var(--ink, #17151F); border-radius: 6px;
  background: #FFF3D6; white-space: nowrap;
}
.hkeys__what { margin: 0; font-size: .88rem; overflow-wrap: anywhere; }
.hkeys__foot {
  margin: 1.2rem 0 0; padding: .8rem 0 1.2rem;
  border-top: 1px dashed var(--line, rgba(23,21,31,.16));
  font-size: .74rem; color: rgba(23, 21, 31, .62);
}
.hkeys-launch {
  position: fixed; left: clamp(.5rem, 2vw, 1.2rem); bottom: clamp(.5rem, 2vw, 1.2rem);
  z-index: 550;
  display: inline-flex; align-items: center; gap: .35rem;
  padding: .4rem .7rem;
  border: 2px solid var(--ink, #17151F); border-radius: 999px;
  background: var(--paper, #F6F1E7); color: var(--ink, #17151F);
  font-family: var(--sans, ui-sans-serif, system-ui, sans-serif);
  font-size: .74rem; font-weight: 700; cursor: pointer;
}
.hkeys-launch:hover { background: var(--ink, #17151F); color: var(--paper, #F6F1E7); }
.hkeys-launch:focus-visible,
.hkeys__close:focus-visible { outline: 3px solid var(--violet, #6D5BD0); outline-offset: 3px; }
@media (max-width: 520px) {
  .hkeys__row { grid-template-columns: 1fr; }
}
/* Two mechanisms, both honoured, neither replacing the other: the media query
   is the real user preference and must work with no JS at all, while
   [data-reduce-motion] is the in-OS manual override for testing and for a
   future settings toggle. Written as one selector list so they cannot drift. */
@media (prefers-reduced-motion: no-preference) {
  html:not([data-reduce-motion]) .hkeys-host { animation: hkeys-in .2s ease both; }
  .hkeys-host { animation: hkeys-in .2s ease both; }
  @keyframes hkeys-in { from { opacity: 0; } }
}
`;

const GLYPHS = {
  meta: 'Meta', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift',
  contextmenu: 'Menu', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→',
  enter: 'Enter', escape: 'Esc', space: 'Space', tab: 'Tab', home: 'Home', end: 'End',
};

function styleOnce() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.append(style);
}

function renderHelp() {
  if (!helpEl?.isConnected) return;
  const body = helpEl.querySelector('.hkeys__body');
  if (!body) return;

  const sheet = document.createDocumentFragment();
  const seen = new Set();
  for (const group of [...GROUPS, ...BINDINGS.map((b) => b.group)]) {
    if (seen.has(group)) continue;
    seen.add(group);
    const rows = BINDINGS.filter((b) => b.group === group);
    if (!rows.length) continue;

    const h = document.createElement('h4');
    h.className = 'hkeys__group';
    h.textContent = group;
    sheet.append(h);

    for (const b of rows) {
      const row = document.createElement('div');
      row.className = 'hkeys__row';

      const keys = document.createElement('span');
      keys.className = 'hkeys__keys';
      for (const chord of b.keys) {
        // Meta+ArrowDown reads as two chips, "Meta" and "↓".
        for (const part of String(chord).split('+')) {
          const chip = document.createElement('span');
          chip.textContent = GLYPHS[part.toLowerCase()] ?? part;
          keys.append(chip);
        }
      }

      const what = document.createElement('p');
      what.className = 'hkeys__what';
      what.textContent = b.label;

      row.append(keys, what);
      sheet.append(row);
    }
  }

  const foot = document.createElement('p');
  foot.className = 'hkeys__foot';
  foot.textContent = `${BINDINGS.length} bindings. Escape closes whatever is on top, including this sheet.`;
  sheet.append(foot);

  body.replaceChildren(sheet);
}

function buildHelp() {
  if (helpEl?.isConnected) return helpEl;
  styleOnce();

  const host = document.createElement('div');
  host.className = 'hkeys-host';
  host.hidden = true;

  const sheet = document.createElement('div');
  sheet.className = 'hkeys';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'hkeys-title');

  const bar = document.createElement('div');
  bar.className = 'hkeys__bar';
  const title = document.createElement('h3');
  title.className = 'hkeys__title';
  title.id = 'hkeys-title';
  title.textContent = 'Keyboard';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'hkeys__close';
  close.textContent = 'close';
  bar.append(title, close);

  const body = document.createElement('div');
  body.className = 'hkeys__body';

  sheet.append(bar, body);
  host.append(sheet);
  root().append(host);

  close.addEventListener('click', () => closeHelp());
  host.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    // Focus stays inside the dialog, or it is not a dialog.
    const stops = Array.from(sheet.querySelectorAll(FOCUSABLE));
    if (!stops.length) return;
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  host.addEventListener('pointerdown', (e) => { if (e.target === host) closeHelp(); });

  helpEl = host;
  renderHelp();
  return host;
}

export const helpOpen = () => Boolean(helpEl && !helpEl.hidden);

export function openHelp() {
  const host = buildHelp();
  helpReturn = document.activeElement;
  host.hidden = false;
  pushOverlay({
    id: 'shortcuts-help',
    isOpen: helpOpen,
    close: () => closeHelp(),
  });
  host.querySelector('.hkeys__close')?.focus({ preventScroll: true });
  announce(`${BINDINGS.length} keyboard shortcuts`);
  return host;
}

export function closeHelp() {
  if (!helpOpen()) return false;
  popOverlay('shortcuts-help');
  helpEl.hidden = true;
  (helpReturn && document.contains(helpReturn) ? helpReturn : launcher ?? document.body)
    .focus?.({ preventScroll: true });
  return true;
}

export function toggleHelp() {
  return helpOpen() ? closeHelp() : Boolean(openHelp());
}

/**
 * The discoverable way in: a keyboard button that the Start menu and taskbar
 * cannot be expected to know about. Self-styled and namespaced, so it collides
 * with nothing. Skipped when the page already offers one.
 */
export function mountLauncher(host = root()) {
  if (!host || launcher?.isConnected || host.querySelector('.hkeys-launch')) return null;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'hkeys-launch';
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.innerHTML = '<span aria-hidden="true">⌨</span><span>keys</span>';
  btn.addEventListener('click', () => toggleHelp());
  host.append(btn);
  launcher = btn;
  return btn;
}

// ── mount ───────────────────────────────────────────────────────────────────

/**
 * The contract entry point. Safe to call more than once: the second call
 * re-points the action map rather than adding a second listener.
 * @param {object} [context] shared OS context; every field may be undefined
 * @param {Record<string, (ctx:{event:KeyboardEvent, os:object}) => boolean|void>} [overrides]
 * @returns {{destroy: () => void, openHelp: () => void, toggleHelp: () => void,
 *            setActions: (map: object) => void, bindings: object[]}}
 */
export function mount(context, overrides = {}) {
  ctx = context ?? null;
  actions = { ...overrides };
  soloArmed = false;

  // The guard is the mounted state, never the stylesheet: attach() is what
  // makes this layer live, and destroy() is the only thing that undoes it. A
  // second mount after a destroy re-attaches, and a second mount without one
  // re-points the action map instead of doubling every keystroke.
  if (!listening) {
    listening = true;
    document.addEventListener('keydown', onCaptureKeyDown, true);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
  }
  if (!launcher?.isConnected) mountLauncher();
  bus.emit('os:shortcuts:ready', { bindings: BINDINGS });

  return {
    bindings: BINDINGS,
    openHelp,
    closeHelp,
    toggleHelp,
    /** Re-point the action map without re-attaching a listener. */
    setActions: (map = {}) => { actions = { ...map }; },
    destroy() {
      document.removeEventListener('keydown', onCaptureKeyDown, true);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      listening = false;
      soloArmed = false;
      actions = {};
      clearOverlays();
      closeHelp();
      helpEl?.remove();
      helpEl = null;
      launcher?.remove();
      launcher = null;
      region?.remove();
      region = null;
      ctx = null;
    },
  };
}

/**
 * Standalone entry point for a page with no OS around it — the works index, or
 * the harness. Returns the same handle as mount().
 */
export function initShortcuts(overrides = {}) {
  return mount({ root: document.body }, overrides);
}
