// state.js — the one place that knows what is open, and the bus everything
// else talks through.
//
// Every other module in the OS is a view: the window manager draws windows, the
// taskbar draws indicators, the start menu lists apps, the file explorer lists
// files. None of them may hold their own idea of what is open, or they will
// disagree — a taskbar showing a window the manager has already closed is the
// classic desktop bug, and it is precisely what this file exists to prevent.
//
// This module also BUILDS the shared context. `createContext()` is the one
// place ctx is assembled; every other module is handed ctx and mounts against
// it. Nineteen modules importing each other is nineteen import cycles; nineteen
// modules importing this one is a single edge.
//
// Dependency-free on purpose: no imports at all, no globals, no side effects on
// load beyond constructing the shared store. It runs unchanged in a browser and
// in bare Node, which is why the geometry helpers are exported pure functions
// and can be tested directly.
//
// ── the two contracts this file keeps ──────────────────────────────────────
// 1. CONTRACTS.md: the ctx shape (`bus`, `store`, …), the window data shape,
//    and the event names. Those names are what nineteen modules subscribe to,
//    so they are the vocabulary, not a suggestion.
// 2. Internal, here: records are frozen and only actions mutate them, so the
//    bus fires exactly once per real change and views never poll.
//
// Degrade, do not throw. A missing or hostile subsystem must never white-screen
// the desktop, so every entry point is written to absorb failure.

// ── events ───────────────────────────────────────────────────────────────────
// One frozen table so nobody has to remember a string literal. The nine names
// below are the ones CONTRACTS.md pins; the rest are additive detail that
// modules may subscribe to but are not required to know.
// Subscribing to an unknown name is silently inert — there is no typo crash.

export const EVENTS = Object.freeze({
  // ── pinned by CONTRACTS.md ──
  /** A window entered the registry. `{ id, appId, window }` */
  WIN_OPEN: 'win:open',
  /** A window left the registry. `{ id, appId, window }` (last known record) */
  WIN_CLOSE: 'win:close',
  /** The focused window changed. `{ id, previous }` — id is null when none. */
  WIN_FOCUS: 'win:focus',
  /** A window was minimised or restored. `{ id, minimized }` */
  WIN_MINIMIZE: 'win:minimize',
  /** A window was maximised or restored. `{ id, maximized }` */
  WIN_MAXIMIZE: 'win:maximize',
  /** The app registry changed — install state, pin order, whatever it owns. */
  APPS_CHANGED: 'apps:changed',
  /** The filesystem changed. `{ path }` */
  FS_CHANGED: 'fs:changed',
  /** The theme changed. `{ accent, mode }` */
  THEME_CHANGED: 'theme:changed',
  /** The OS finished booting. `{}` */
  OS_READY: 'os:ready',
  /** A module failed to mount. `{ module, error }` */
  OS_ERROR: 'os:error',

  // ── additive ──
  /** The z-order changed. `{ order: string[] }` — index 0 is the bottom. */
  WIN_STACK: 'win:stack',
  /** A window's geometry or flags changed. `{ id, window, changed, previous }` */
  WIN_CHANGE: 'win:change',
  /** A snapshot was rehydrated. `{ snapshot, source }` */
  STATE_RESTORE: 'state:restore',
  /** The snapshot was written. `{ snapshot, ok }` */
  STATE_SAVE: 'state:save',
  /** Everything was cleared. `{}` */
  STATE_RESET: 'state:reset',
});

/** The event names CONTRACTS.md requires every module to understand. */
export const CORE_EVENTS = Object.freeze([
  EVENTS.WIN_OPEN, EVENTS.WIN_CLOSE, EVENTS.WIN_FOCUS, EVENTS.WIN_MINIMIZE,
  EVENTS.WIN_MAXIMIZE, EVENTS.APPS_CHANGED, EVENTS.FS_CHANGED,
  EVENTS.THEME_CHANGED, EVENTS.OS_READY, EVENTS.OS_ERROR,
]);


// ── geometry ─────────────────────────────────────────────────────────────────
// Plain maths, exported because the window manager needs it to clamp a drag
// against the viewport before handing the result here.

const num = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);
const clamp = (v, lo, hi) => (hi < lo ? lo : Math.min(Math.max(v, lo), hi));

/** The smallest a window is allowed to be, in CSS pixels. */
export const MIN_SIZE = Object.freeze({ width: 240, height: 160 });

/** How much of a window must stay reachable after a drag, in CSS pixels. */
export const KEEP_VISIBLE = 80;

/** Coerce anything into `{x, y, width, height}` of finite numbers. */
export function normaliseRect(rect = {}) {
  const r = rect && typeof rect === 'object' ? rect : {};
  return {
    x: num(r.x),
    y: num(r.y),
    width: Math.max(1, num(r.width, 1)),
    height: Math.max(1, num(r.height, 1)),
  };
}

/**
 * Keep a rect inside `bounds` (the desktop's `{width, height}`) while never
 * making it smaller than MIN_SIZE. With no bounds — before the first resize,
 * or in a headless test — the rect is only normalised.
 */
export function clampRect(rect, bounds) {
  const r = normaliseRect(rect);
  if (!bounds || !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) {
    return {
      x: r.x,
      y: r.y,
      width: Math.max(r.width, MIN_SIZE.width),
      height: Math.max(r.height, MIN_SIZE.height),
    };
  }
  // A rect is never smaller than the floor and never larger than the desktop it
  // sits in. One remembered from a bigger viewport is shrunk to fit rather than
  // left hanging past the edge, which is what a window that was open when the
  // browser was resized needs.
  const width = Math.max(MIN_SIZE.width, Math.min(r.width, Math.max(bounds.width, MIN_SIZE.width)));
  const height = Math.max(MIN_SIZE.height, Math.min(r.height, Math.max(bounds.height, MIN_SIZE.height)));
  return {
    x: clamp(r.x, KEEP_VISIBLE - width, Math.max(bounds.width - KEEP_VISIBLE, 0)),
    y: clamp(r.y, 0, Math.max(bounds.height - KEEP_VISIBLE, 0)),
    width,
    height,
  };
}

/** True when two rects would land on the same desktop position. */
export function sameRect(a, b) {
  const x = normaliseRect(a);
  const y = normaliseRect(b);
  return x.x === y.x && x.y === y.y && x.width === y.width && x.height === y.height;
}


// ── storage adapters ─────────────────────────────────────────────────────────
// An adapter is three functions: `read(key)`, `write(key, value) -> boolean`,
// `remove(key) -> boolean`. Swapping in `memoryStorage()` is how the store is
// tested without touching the visitor's real desktop, and how fs.js can persist
// the virtual filesystem instead of a string later.

/** An in-memory adapter. Nothing survives the page — for tests and for opt-out. */
export function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    read: (key) => (map.has(key) ? map.get(key) : null),
    write: (key, value) => { map.set(key, value); return true; },
    remove: (key) => map.delete(key),
  };
}

/**
 * The real one. Every call is wrapped: Safari in private mode and a full disk
 * both throw on `setItem`, and a desktop that cannot save must still boot.
 */
export function localStorageAdapter(key) {
  const backing = (() => {
    try {
      const ls = globalThis.localStorage;
      const probe = `${key}::probe`;
      ls.setItem(probe, '1');
      ls.removeItem(probe);
      return ls;
    } catch {
      return null;
    }
  })();
  return {
    available: backing !== null,
    read: (k = key) => {
      if (!backing) return null;
      try { return backing.getItem(k); } catch { return null; }
    },
    write: (k, value) => {
      if (!backing) return false;
      try { backing.setItem(k, value); return true; } catch { return false; }
    },
    remove: (k = key) => {
      if (!backing) return false;
      try { backing.removeItem(k); return true; } catch { return false; }
    },
  };
}


// ── the store ────────────────────────────────────────────────────────────────

const SCHEMA = 1;
const DEFAULT_KEY = 'aarav.os.desktop.v1';

/** Flags that survive a reload. Everything else on a record is runtime-only. */
const PERSISTED_FLAGS = ['minimized', 'maximized'];

/**
 * Build an isolated store. Modules import the shared `store`; this factory
 * exists for tests and for anyone who needs a second, disposable desktop.
 *
 * @param {object}  [options]
 * @param {string}  [options.key]           storage key for the snapshot
 * @param {object}  [options.storage]       adapter: localStorageAdapter/memoryStorage
 * @param {boolean} [options.autosave]      write after every change (default true)
 * @param {number}  [options.debounce]      autosave delay in ms (default 250)
 * @param {object}  [options.initialBounds] starting desktop `{width, height}`
 * @param {object}  [options.state]         seed for the shared state slice
 */
export function createStore(initial = {}) {
  const {
    key = DEFAULT_KEY,
    storage: initialStorage = localStorageAdapter(key),
    autosave: initialAutosave = true,
    debounce: initialDebounce = 250,
    initialBounds = null,
    state: seedState = {},
  } = initial;

  /** @type {Map<string, object>} window id -> frozen internal record */
  const registry = new Map();
  /** z-order, bottom first. Always the same set as the registry. */
  let order = [];
  /** focus history, least recent first. The last non-minimised entry has focus. */
  let focusOrder = [];
  /** the generic shared state slice behind get/set/patch */
  let slice = { ...seedState };
  /** desktop size for geometry clamping; null means "do not clamp" */
  let viewport = initialBounds;

  // Reconfigurable so the ONE shared store can be retuned at boot (a different
  // storage key, a test adapter) without anyone constructing a second store and
  // quietly forking the truth about what is open.
  let storeKey = key;
  let storage = initialStorage;
  let autosave = initialAutosave;
  let debounce = initialDebounce;

  const listeners = new Map();   // event -> Set<fn>
  let timer = null;
  let suspended = 0;             // autosave nesting guard, for batch()


  // ── event bus ─────────────────────────────────────────────────────────────

  /**
   * Listen. Returns the unsubscribe function, so a view tears itself down
   * without holding a reference to its own callback.
   * @param {string} event one of EVENTS
   * @param {(detail: object) => void} fn
   * @returns {() => void} unsubscribe
   */
  function on(event, fn) {
    if (typeof fn !== 'function') return () => {};
    let set = listeners.get(event);
    if (!set) listeners.set(event, set = new Set());
    set.add(fn);
    return () => off(event, fn);
  }

  /** Listen for exactly one delivery. */
  function once(event, fn) {
    const dispose = on(event, (detail) => { dispose(); fn(detail); });
    return dispose;
  }

  /** Remove one listener, or every listener for an event. */
  function off(event, fn) {
    const set = listeners.get(event);
    if (!set) return;
    if (fn) set.delete(fn);
    else set.clear();
    if (!set.size) listeners.delete(event);
  }

  /**
   * Publish. Listener exceptions are contained: one broken view must not stop
   * the others from repainting, and must never abort the action that fired.
   */
  function emit(event, detail = {}) {
    const set = listeners.get(event);
    if (!set || !set.size) return;
    // Copy: a listener may unsubscribe itself, or a sibling, mid-dispatch.
    for (const fn of Array.from(set)) {
      try {
        fn(detail);
      } catch (err) {
        console.warn(`[os/state] listener for "${event}" threw`, err);
      }
    }
  }

  /** Live listener count for an event. Used by the audit pass. */
  const listenerCount = (event) => (listeners.get(event)?.size ?? 0);

  /** Drop every listener. Only for teardown. */
  function clearListeners() { listeners.clear(); }


  // ── internals ─────────────────────────────────────────────────────────────

  const without = (list, id) => list.filter((x) => x !== id);

  /**
   * Storage calls are the one place a foreign adapter can throw into us, and a
   * desktop that cannot save still has to boot. This is that boundary: it turns
   * any throw into the adapter's "nothing happened" answer.
   */
  function io(what, fallback, ...args) {
    try {
      return storage[what]?.(...args) ?? fallback;
    } catch (err) {
      console.warn(`[os/state] storage.${what} threw`, err);
      return fallback;
    }
  }

  /** Build a frozen, complete internal record from a partial spec. */
  function build(spec = {}) {
    const rect = spec.reduced
      ? { x: 0, y: 0, width: 0, height: 0 }
      : clampRect(spec.rect, viewport);
    return Object.freeze({
      id: String(spec.id ?? ''),
      // `app` is the slug from worlds.js, or a `sys:` id. Internally `app`,
      // publicly `appId`, because that is the name CONTRACTS.md pins.
      app: spec.appId ?? spec.app ?? null,
      title: String(spec.title ?? ''),
      // `icon` is an inline SVG string, per the window contract.
      icon: spec.icon == null ? null : String(spec.icon),
      rect,
      // geometry to return to when un-maximising
      restoreRect: spec.restoreRect ? clampRect(spec.restoreRect, viewport) : null,
      minimized: !!spec.minimized,
      maximized: !!spec.maximized,
      resizable: spec.resizable !== false,
      closable: spec.closable !== false,
      // single-instance apps are the norm: reopening focuses, never duplicates
      singleton: spec.singleton !== false,
      openedAt: Number.isFinite(spec.openedAt) ? spec.openedAt : Date.now(),
    });
  }

  /**
   * The public window shape from CONTRACTS.md:
   *   { id, title, icon, state, focused, appId }
   * plus `rect`/`restoreRect`, which the window manager needs to place a window
   * and cannot derive them. Additive fields, not a replacement shape.
   */
  function project(w, focusId) {
    if (!w) return null;
    const focus = focusId === undefined ? focusedId() : focusId;
    return Object.freeze({
      id: w.id,
      title: w.title,
      icon: w.icon,
      state: w.minimized ? 'minimized' : w.maximized ? 'maximized' : 'open',
      focused: w.id === focus,
      appId: w.app,
      rect: Object.freeze({ ...w.rect }),
      restoreRect: w.restoreRect ? Object.freeze({ ...w.restoreRect }) : null,
      resizable: w.resizable,
      closable: w.closable,
      singleton: w.singleton,
      openedAt: w.openedAt,
    });
  }

  /** Replace a record and publish WIN_CHANGE. */
  function write(next, changed) {
    const previous = registry.get(next.id);
    registry.set(next.id, next);
    emit(EVENTS.WIN_CHANGE, {
      id: next.id, window: project(next), previous: project(previous), changed,
    });
    return next;
  }

  /**
   * Recompute who has focus and publish if it moved. `previous` is passed by
   * callers that mutated `focusOrder` first — otherwise it would be read after
   * the change and the event would never fire.
   */
  function reflowFocus(previous = focusedId()) {
    const focus = focusedId();
    focusOrder = focusOrder.filter((id) => {
      const r = registry.get(id);
      return r && !r.minimized;
    });
    const current = focusOrder.length ? focusOrder[focusOrder.length - 1] : null;
    if (current !== previous) emit(EVENTS.WIN_FOCUS, { id: current, previous });
    return current;
  }

  /** Queue an autosave. Repeated calls collapse into one write. */
  function scheduleSave() {
    if (!autosave || suspended > 0) return;
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; save(); }, debounce);
  }


  // ── reads ─────────────────────────────────────────────────────────────────

  /** Every open window, bottom of the stack first, in the contract shape. */
  function windows() {
    const focus = focusedId();
    return order.map((id) => registry.get(id)).filter(Boolean).map((w) => project(w, focus));
  }

  /** Window ids in z-order, index 0 = the bottom. */
  const zOrder = () => order.slice();

  /** The focused window id, or null when nothing has focus. */
  function focusedId() {
    for (let i = focusOrder.length - 1; i >= 0; i--) {
      const r = registry.get(focusOrder[i]);
      if (r && !r.minimized) return r.id;
    }
    return null;
  }

  /** The focused window in contract shape, or null. */
  const focusedWindow = () => project(registry.get(focusedId()));

  /** The topmost window id — the one the taskbar marks as on top. */
  const topId = () => (order.length ? order[order.length - 1] : null);

  /** The focus history, least recent first. */
  const focusStack = () => focusOrder.slice();

  /** One window in contract shape, or null. */
  function window(id) { return project(registry.get(String(id))); }

  const has = (id) => registry.has(String(id));
  const size = () => registry.size;

  /** The window already bound to an app slug, or null. */
  function findByApp(appId) {
    const a = String(appId);
    const found = order.map((id) => registry.get(id)).find((w) => w && w.app === a);
    return project(found);
  }

  /** Current desktop bounds used for clamping, or null. */
  const bounds = () => (viewport ? { ...viewport } : null);

  /** Point the clamp at the real desktop. Call on load and on resize. */
  function setBounds(next) {
    if (!next || !Number.isFinite(next.width) || !Number.isFinite(next.height)) return bounds();
    viewport = { width: next.width, height: next.height };
    return bounds();
  }


  // ── the shared state slice: get / set / patch ──────────────────────────────
  // CONTRACTS.md gives ctx.store exactly { get, set, patch }. That is the
  // generic scratch space every module reads its own settings out of, and it is
  // persisted alongside the window registry.

  /** Read one key from the shared state slice. */
  function get(key, fallback) {
    return Object.prototype.hasOwnProperty.call(slice, key) ? slice[key] : fallback;
  }

  /** Write one key. Emits STATE_SAVE-worthy change via autosave. */
  function set(key, value) {
    if (slice[key] === value) return value;
    slice = { ...slice, [key]: value };
    scheduleSave();
    return value;
  }

  /** Merge several keys at once, then one save. */
  function patch(partial) {
    if (!partial || typeof partial !== 'object') return slice;
    slice = { ...slice, ...partial };
    scheduleSave();
    return slice;
  }

  /** The whole state slice. A copy — mutating it does nothing. */
  const state = () => ({ ...slice });


  // ── writes ────────────────────────────────────────────────────────────────

  /**
   * Add a window. Re-opening a singleton app focuses what is already there
   * instead of making a second copy — pass `force` to replace it outright.
   * `force` is read from the options OR from the spec, because every caller
   * reaching for "open this again, fresh" writes it into the object they
   * already hold, and a silently-ignored flag there is an invisible bug.
   * @returns the window record in contract shape
   */
  function openWindow(spec = {}, options = {}) {
    const force = options.force === true || spec.force === true;
    const id = String(spec.id ?? '');
    if (!id) throw new TypeError('[os/state] openWindow needs an id');

    const existing = registry.get(id);
    if (existing) {
      if (force) closeWindow(id, { silent: true });
      else return focusWindow(id);
    }

    // Single-instance apps are the norm: a launcher that opens "Tide" twice
    // gets one window, focused, instead of two fighting over the same slug.
    const appId = spec.appId ?? spec.app ?? null;
    const dup = appId != null && spec.singleton !== false ? findByApp(appId) : null;
    if (dup && !force) return focusWindow(dup.id);

    const previous = focusedId();
    const next = build(spec);
    registry.set(id, next);
    order = [...order, id];
    focusOrder = [...without(focusOrder, id), id];
    emit(EVENTS.WIN_OPEN, { id, appId: next.app, window: project(next) });
    emit(EVENTS.WIN_STACK, { order: order.slice() });
    reflowFocus(previous);
    scheduleSave();
    return project(next);
  }

  /** Remove a window. Returns the last known record, or null. */
  function closeWindow(id, { silent = false } = {}) {
    const key = String(id);
    const prev = registry.get(key);
    if (!prev) return null;
    const previousFocus = focusedId();
    registry.delete(key);
    order = without(order, key);
    focusOrder = without(focusOrder, key);
    if (!silent) emit(EVENTS.WIN_CLOSE, { id: key, appId: prev.app, window: project(prev) });
    emit(EVENTS.WIN_STACK, { order: order.slice() });
    reflowFocus(previousFocus);
    scheduleSave();
    return project(prev);
  }

  /** Close every window except those named in `keep`. Returns the closed ones. */
  function closeAll({ keep = [] } = {}) {
    const survivors = new Set(keep.map(String));
    const ids = order.filter((id) => !survivors.has(id));
    if (!ids.length) return [];
    const closed = [];
    for (const id of ids) {
      const record = closeWindow(id, { silent: true });
      if (!record) continue;
      closed.push(record);
      emit(EVENTS.WIN_CLOSE, { id, appId: record.appId, window: record });
    }
    scheduleSave();
    return closed;
  }

  /** Bring a window to the front of the z-order. Returns the new order. */
  function raiseWindow(id) {
    const key = String(id);
    if (!registry.has(key)) return order.slice();
    order = [...without(order, key), key];
    emit(EVENTS.WIN_STACK, { order: order.slice() });
    scheduleSave();
    return order.slice();
  }

  /** Send a window to the bottom of the z-order. */
  function lowerWindow(id) {
    const key = String(id);
    if (!registry.has(key)) return order.slice();
    order = [key, ...without(order, key)];
    emit(EVENTS.WIN_STACK, { order: order.slice() });
    scheduleSave();
    return order.slice();
  }

  /**
   * Give a window focus. Focus implies raise, and restores it if minimised —
   * that is what every OS does, and what makes a taskbar button work.
   * Pass `null` to drop focus entirely.
   */
  function focusWindow(id) {
    const key = id == null ? null : String(id);
    const previous = focusedId();
    if (key !== null) {
      if (!registry.has(key)) return project(registry.get(previous));
      if (registry.get(key).minimized) toggleMinimize(key, false);
      focusOrder = [...without(focusOrder, key), key];
      raiseWindow(key);
    } else {
      focusOrder = [];
    }
    reflowFocus(previous);
    scheduleSave();
    return window(focusedId());
  }

  /**
   * Merge a patch into a window. `rect` is clamped to the desktop, and
   * `maximized: false` restores `restoreRect` when one is remembered.
   * Unknown keys are ignored; this is not a generic setter.
   */
  function updateWindow(id, patchIn = {}) {
    const key = String(id);
    const prev = registry.get(key);
    if (!prev) return null;

    const changed = [];
    const next = { ...prev };
    for (const f of ['title', 'icon']) {
      if (patchIn[f] != null && String(patchIn[f]) !== prev[f]) {
        next[f] = String(patchIn[f]);
        changed.push(f);
      }
    }
    const appId = patchIn.appId ?? patchIn.app;
    if (appId != null && String(appId) !== prev.app) { next.app = String(appId); changed.push('appId'); }

    const rectWanted = patchIn.reduced
      ? null
      : patchIn.maximized === false && prev.restoreRect
        ? prev.restoreRect
        : patchIn.rect;
    if (rectWanted && !sameRect(rectWanted, prev.rect)) {
      next.rect = clampRect(rectWanted, viewport);
      changed.push('rect');
    }
    if (patchIn.restoreRect && !sameRect(patchIn.restoreRect, prev.restoreRect)) {
      next.restoreRect = clampRect(patchIn.restoreRect, viewport);
      changed.push('restoreRect');
    }
    for (const f of PERSISTED_FLAGS) {
      if (patchIn[f] != null && !!patchIn[f] !== prev[f]) {
        if (f === 'maximized' && patchIn[f]) {
          next.restoreRect = prev.rect;
          if (!changed.includes('restoreRect')) changed.push('restoreRect');
        }
        next[f] = !!patchIn[f];
        changed.push(f);
      }
    }
    if (!changed.length) return project(prev);

    const written = write(Object.freeze(next), changed);
    // Flags are announced on their own pinned events too, so a taskbar can bind
    // to 'win:minimize' without also parsing WIN_CHANGE payloads.
    if (changed.includes('minimized')) {
      emit(EVENTS.WIN_MINIMIZE, { id: key, minimized: written.minimized });
    }
    if (changed.includes('maximized')) {
      emit(EVENTS.WIN_MAXIMIZE, { id: key, maximized: written.maximized });
    }
    scheduleSave();
    return project(written);
  }

  /** Minimise, restore, or flip. Returns the window in contract shape. */
  function toggleMinimize(id, force) {
    const w = registry.get(String(id));
    if (!w) return null;
    const want = force == null ? !w.minimized : !!force;
    if (want === w.minimized) return project(w);
    const previousFocus = focusedId();
    const next = updateWindow(id, { minimized: want });
    reflowFocus(previousFocus);
    scheduleSave();
    return next;
  }

  /** Maximise, restore, or flip. */
  function toggleMaximize(id, force) {
    const w = registry.get(String(id));
    if (!w) return null;
    const want = force == null ? !w.maximized : !!force;
    if (want === w.maximized) return project(w);
    return updateWindow(id, { maximized: want });
  }

  /** Re-seat every window inside the current bounds. Called on resize. */
  function reflowToBounds(next) {
    setBounds(next);
    const box = viewport;
    const known = !!box && Number.isFinite(box.width) && Number.isFinite(box.height);
    for (const w of windows()) {
      // A maximised window IS the desktop, so it takes the desktop's new shape
      // instead of being clamped into it and left at the size it had before.
      const rect = w.maximized && known
        ? { x: 0, y: 0, width: box.width, height: box.height }
        : clampRect(w.rect, box);
      if (sameRect(rect, w.rect)) continue;
      write(Object.freeze({ ...registry.get(w.id), rect }), ['rect']);
    }
    scheduleSave();
    return windows();
  }

  /** Empty the desktop: registry, z-order, focus, state slice, and storage. */
  function reset() {
    registry.clear();
    order = [];
    focusOrder = [];
    slice = {};
    emit(EVENTS.WIN_STACK, { order: [] });
    emit(EVENTS.WIN_FOCUS, { id: null, previous: null });
    emit(EVENTS.STATE_RESET, {});
    save({ silent: true });
    return snapshot();
  }


  // ── persistence ───────────────────────────────────────────────────────────

  /** The plain object a snapshot is made of. Stable shape, safe to JSON. */
  function snapshot() {
    const win = {};
    for (const w of windows()) {
      win[w.id] = {
        appId: w.appId,
        title: w.title,
        icon: w.icon,
        rect: { ...w.rect },
        minimized: w.state === 'minimized',
        maximized: w.state === 'maximized',
        resizable: w.resizable,
        closable: w.closable,
        singleton: w.singleton,
        ...(w.restoreRect ? { restoreRect: { ...w.restoreRect } } : {}),
      };
    }
    return {
      v: SCHEMA,
      savedAt: Date.now(),
      order: order.slice(),
      focus: focusOrder.slice(),
      windows: win,
      state: { ...slice },
      bounds: viewport ? { ...viewport } : null,
    };
  }

  /** Snapshot as a JSON string. */
  const serialize = (snap = snapshot()) => JSON.stringify(snap);

  /**
   * Rehydrate. Accepts a snapshot object or a JSON string.
   *
   * Nothing is trusted verbatim: a foreign schema version is ignored, ids are
   * coerced to strings, rects go through the same clamp as a live drag, and
   * z-order entries naming no window are skipped while duplicates collapse. A
   * corrupt string is a no-op, never a thrown boot.
   *
   * @returns the applied snapshot, or null
   */
  function restore(input, { source = 'memory' } = {}) {
    let data = input;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch { return null; }
    }
    if (!data || typeof data !== 'object' || Number(data.v) !== SCHEMA) return null;

    // Bounds first: a record must be clamped against the desktop it is being
    // restored onto, not against whatever bounds happened to be live before.
    setBounds(data.bounds);

    const rawWindows = (data.windows && typeof data.windows === 'object') ? data.windows : {};
    const next = new Map();
    for (const [rawId, raw] of Object.entries(rawWindows)) {
      const id = String(rawId).trim();
      if (!id || !raw || typeof raw !== 'object') continue;
      if (raw.reduced) continue; // a placeholder, never restored
      next.set(id, build({ ...raw, id }));
    }
    if (!next.size) return null;

    const restoredOrder = [];
    const seen = new Set();
    for (const id of Array.isArray(data.order) ? data.order : []) {
      const key = String(id);
      if (next.has(key) && !seen.has(key)) { seen.add(key); restoredOrder.push(key); }
    }
    for (const id of next.keys()) if (!seen.has(id)) restoredOrder.push(id);

    const restoredFocus = [];
    const seenFocus = new Set();
    for (const id of Array.isArray(data.focus) ? data.focus : []) {
      const key = String(id);
      if (next.has(key) && !seenFocus.has(key)) { seenFocus.add(key); restoredFocus.push(key); }
    }

    registry.clear();
    for (const [id, w] of next) registry.set(id, w);
    order = restoredOrder;
    focusOrder = restoredFocus;
    slice = { ...(data.state && typeof data.state === 'object' ? data.state : {}) };

    // Opens first, then the stacks, then the focus they imply: a view that
    // rebuilds itself on WIN_STACK must already have the windows.
    for (const w of windows()) emit(EVENTS.WIN_OPEN, { id: w.id, appId: w.appId, window: w });
    emit(EVENTS.WIN_STACK, { order: order.slice() });
    reflowFocus();
    emit(EVENTS.STATE_RESTORE, { snapshot: snapshot(), source });
    return snapshot();
  }

  /** Read the snapshot out of storage. Does not apply it — call restore. */
  function load() {
    const raw = io('read', null, storeKey);
    if (!raw) return null;
    try {
      const data = JSON.parse(raw);
      return data && Number(data.v) === SCHEMA ? data : null;
    } catch {
      return null;
    }
  }

  /** Write the snapshot to storage. Never throws; reports success. */
  function save({ silent = false } = {}) {
    const snap = snapshot();
    clearTimeout(timer);
    timer = null;
    const ok = io('write', false, storeKey, serialize(snap));
    if (!silent) emit(EVENTS.STATE_SAVE, { snapshot: snap, ok });
    return ok;
  }

  /** load() + restore() in one call, for boot. */
  function hydrate() {
    const data = load();
    return data ? restore(data, { source: 'storage' }) : null;
  }

  /** Forget the saved desktop. In-memory windows are left alone. */
  function forget() {
    clearTimeout(timer);
    timer = null;
    return io('remove', false, storeKey);
  }

  /**
   * Group several writes into one save. Everything inside still publishes its
   * events normally — only the disk write is deferred to the end.
   */
  function batch(fn) {
    suspended++;
    try {
      return fn();
    } finally {
      suspended--;
      scheduleSave();
    }
  }


  // ── public surface ────────────────────────────────────────────────────────

  return {
    // bus
    on, once, off, emit, listenerCount, clearListeners,
    EVENTS, CORE_EVENTS,

    // ctx.store: { get, set, patch } plus the whole slice
    get, set, patch, state,

    // window registry
    windows, window, zOrder, focusStack, has, size, focusedId, focusedWindow,
    topId, findByApp, bounds, setBounds,
    isTop: (id) => topId() === String(id),

    // window actions
    openWindow, closeWindow, closeAll, updateWindow, raiseWindow, lowerWindow,
    focusWindow, toggleMinimize, toggleMaximize, reflowToBounds, reset, batch,

    // persistence
    snapshot, serialize, serialise: serialize, save, load, hydrate, restore, forget,
    get key() { return storeKey; },
    get autosave() { return autosave; },

    /**
     * Retune this store in place — `{ key, storage, autosave, debounce }`.
     * Boot uses this to point the shared store at its storage adapter without
     * anyone constructing a second store and forking the truth.
     */
    configure(next = {}) {
      if (next.key != null) storeKey = String(next.key);
      if (next.storage && typeof next.storage.read === 'function') storage = next.storage;
      if (next.autosave != null) autosave = !!next.autosave;
      if (Number.isFinite(next.debounce)) debounce = next.debounce;
      clearTimeout(timer);
      timer = null;
      return storeKey;
    },
  };
}

// ── the shared instance ──────────────────────────────────────────────────────
// Every module imports this one. A second live store would be a second truth,
// which is the exact bug this file exists to prevent — createStore() above is
// for tests, and createContext() hands this singleton back so that nobody can
// accidentally make another.
export const store = createStore();

/**
 * Build the shared context. Boot calls this once and hands the result to every
 * module's `mount(ctx)`. Later subsystems (wm, fs, apps, theme…) are attached
 * to the returned object by boot as each one mounts — a module may therefore
 * find `ctx.wm` unset on first run, and must degrade rather than throw.
 *
 * This hands back the SAME singleton that `export const store` exposes, so a
 * module importing `{ store }` and a module reading `ctx.store` can never end
 * up with two different truths about what is open — which is the exact failure
 * this whole file exists to prevent. Store options retune that singleton in
 * place rather than replacing it. Pass `{ isolated: true }` for a private
 * store: tests only.
 *
 * @param {object}  [options] `{ root, store, isolated, ...storeOptions }`
 * @returns {object} ctx
 */
export function createContext(options = {}) {
  const { root = null, isolated = false, store: given, ...storeOptions } = options;

  let shared;
  if (given && typeof given.on === 'function') {
    shared = given;
  } else if (isolated) {
    shared = createStore(storeOptions);
  } else {
    // The default is ALWAYS the singleton, even when the caller configures
    // storage. Boot passing `{ key }` must retune the one shared store, not
    // silently hand every module a second truth that nobody else can see.
    shared = store;
    if (typeof shared.configure === 'function') shared.configure(storeOptions);
  }
  // Rehydration is a one-shot latch. Boot may call ready() late and a module may
  // re-mount, and restoring the desktop twice would emit every window twice.
  let rehydrated = false;

  const ctx = {
    root,
    // The bus and the store's bus are the same object, so `ctx.bus.on(...)` and
    // `ctx.store.on(...)` observe one event stream. That aliasing is deliberate:
    // two buses would be two truths about what is open.
    bus: { on: shared.on, once: shared.once, off: shared.off, emit: shared.emit },
    store: shared,
    fs: null, wm: null, apps: null, theme: null, shortcuts: null, a11y: null,

    /**
     * Boot mounts LAST and calls this at its beat to lift the splash. Integration
     * replaces it with the assembled desktop. The default is a no-op so a boot
     * that never gets one still settles instead of throwing.
     */
    ready: () => {},

    /** Restore the saved desktop exactly once. Safe to call repeatedly. */
    hydrate: () => {
      if (rehydrated) return null;
      rehydrated = true;
      return shared.hydrate();
    },
  };
  return ctx;
}

/**
 * CONTRACTS.md entry point, so this module composes like every other.
 *
 * This module mounts FIRST, so its one real job is to hydrate the saved desktop
 * before anything reads the store. Otherwise the taskbar mounts against an
 * empty desktop and the restored windows arrive with nothing listening.
 *
 * @param {object} ctx
 * @returns {{ destroy(): void }}
 */
export function mount(ctx) {
  // Named `target`, not `shared`: there IS a module-level `store` singleton and
  // reusing the old name here invited exactly the confusion of it being a second
  // one. This is whatever store the boot context handed us.
  const target = ctx?.store;
  if (!target || typeof target.hydrate !== 'function') {
    // Nothing to attach to. Degrade — never throw into boot.
    return { destroy() {} };
  }
  if (ctx && !ctx.bus) {
    ctx.bus = { on: target.on, once: target.once, off: target.off, emit: target.emit };
  }
  try {
    (ctx.hydrate ?? target.hydrate)();
  } catch (err) {
    // A corrupt saved desktop must never stop the OS booting.
    console.warn('[os/state] rehydrate failed', err);
  }
  return {
    // Deliberately does NOT clear the bus. This module registers no listeners
    // of its own, and the bus carries every other module's subscriptions —
    // wiping it here would tear down eighteen modules on teardown.
    destroy() {},
  };
}

export default store;
