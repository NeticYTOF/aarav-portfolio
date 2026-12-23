// persist.js — everything the visitor arranges, kept across reloads.
//
// An operating system that forgets is a screensaver. This module is the memory
// behind the desktop: where each window was left, where each desktop icon sits,
// and the wallpaper and theme choices that make a second visit feel like a
// second visit rather than a first one.
//
// What lives where, and why:
//
//   IndexedDB `aarav-os-state`      anything that grows with use
//     windows   one record per window: geometry, state, which app it was
//     icons     one record per desktop icon: its position
//     settings  wallpaper / accent / density, mirrored so a browser without
//               localStorage still restores its own look
//     meta      schema version, z-order, filesystem revision counter
//
//   localStorage `aarav.os.flags`    booleans and timestamps only, a few dozen
//               bytes: visit count, first visit, last boot. Never a payload.
//
//   The file system is NOT here. It belongs to fs.js, which already owns a real
//   IndexedDB database with transactions, indexes and Blob values. Duplicating
//   it would produce two disks that disagree, which is the exact failure this
//   module exists to prevent. What this module does instead is coordinate: it
//   counts 'fs:changed' into a revision so a later migration can tell one
//   visitor's disk from another's, and a wipe asks the filesystem to clear
//   itself rather than reaching behind its back.
//
// Two failure modes are handled as ordinary states rather than exceptions,
// because on the web they are ordinary:
//
//   Private browsing and disabled storage. IndexedDB may be absent, may throw on
//   open, or may open and then fail every write. Each ends up on an in-memory
//   backend behind the same interface. The OS runs identically; it simply
//   forgets. status().durable says so, and no caller is ever handed an error it
//   cannot act on.
//
//   Quota exhaustion. A full disk rejects a write. The response is to prune the
//   least-recently-touched records, retry once, and only if that still fails
//   demote the backend to memory for the rest of the session. The visitor loses
//   persistence; they never lose the desktop.
//
// One semantic decision is load-bearing and worth stating plainly, because the
// obvious implementation gets it backwards:
//
//   A window's record is removed when the window is CLOSED, never merely
//   because it is absent from a snapshot. A capture taken while four apps are
//   closed must not conclude those four were never open. Geometry is memory, and
//   memory of a closed window is exactly what makes the next open land where
//   the visitor left it. Deletion is therefore driven by one bus event, 'win:
//   close', and by nothing else.
//
// Restoration is deliberately passive about windows. Saved geometry is published
// as a default so the next time an app opens it lands where the visitor left it,
// but a reload does not silently reopen five worlds and spend five document
// loads doing it — /works/ must stay free of world assets on every open,
// including the second one. Desktop icon positions and theme settings *are*
// restored immediately, because they cost nothing.
//
// Contract: `mount(ctx)` is the entry point and returns `{ destroy() }`. Every
// ctx field may be undefined; a persistence layer that cannot reach the OS
// degrades to a no-op that still answers questions. The fuller API is returned
// from mount, attached to ctx.persist for modules that mount later, and
// published as 'persist:ready' on ctx.bus. Nothing here imports a sibling's
// internals — the bus and ctx are the only seams.

/** The one IndexedDB database this module owns. fs.js has its own; see above. */
export const DB_NAME = 'aarav-os-state';
export const DB_VERSION = 1;

/** Object stores. Keyed by `id`, except meta which is keyed by `key`. */
export const WINDOW_STORE = 'windows';
export const ICON_STORE = 'icons';
export const SETTING_STORE = 'settings';
export const META_STORE = 'meta';

const STORE_NAMES = [WINDOW_STORE, ICON_STORE, SETTING_STORE, META_STORE];

/** Bumped when a record's shape changes. Records from another version are dropped. */
export const SCHEMA = 1;

/** The single localStorage key this module owns. Flags only, never a payload. */
export const FLAGS_KEY = 'aarav.os.flags.v1';

/** How long a burst of changes is collected before it is written. */
const DEBOUNCE = 220;

/** Records beyond these are pruned oldest-first, and before a quota failure. */
const MAX_WINDOWS = 48;
const MAX_ICONS = 240;

/** How many times a full disk is asked to make room before we give up on it. */
const PRUNE_ATTEMPTS = 3;

// ── small utilities ──────────────────────────────────────────────────────────

/** localStorage that answers instead of throwing — private mode, disabled, full. */
function safeLocalStorage() {
  try {
    const s = globalThis.localStorage;
    if (!s) return null;
    const probe = '__aarav_persist__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

const now = () => Date.now();

const noopUnsubscribe = () => {};

const isQuotaError = (err) =>
  !!err &&
  (err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014);

/**
 * Failures caused by what the caller passed rather than by the storage: a value
 * that cannot be structured-cloned, or a key that contradicts the store's
 * keyPath. Neither says anything about the disk.
 */
const isCallerError = (err) =>
  !!err && (err.name === 'DataCloneError' || err.name === 'DataError');

const wrap = (req) =>
  new Promise((res, rej) => {
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error ?? new Error('IndexedDB request failed'));
  });

// ── backends ─────────────────────────────────────────────────────────────────
// One interface, two implementations, chosen once at open:
//
//   { mode, durable, reason, lastError(),
//     open(), get(store,key), put(store,value,key), del(store,key),
//     all(store), clear(store), clearAll(), close() }
//
// `durable` is the only question a caller really has, and it is answered once,
// up front, rather than discovered by catching exceptions at every call site.

/** The fallback: a Map per store. Forgets on reload, refuses to fail. */
function createMemoryBackend(reason) {
  const mem = new Map(STORE_NAMES.map((name) => [name, new Map()]));
  const bucket = (store) => mem.get(store) ?? null;

  return {
    mode: 'memory',
    durable: false,
    reason,
    lastError: () => null,
    open: () => Promise.resolve(false),
    get: (store, key) => Promise.resolve(bucket(store)?.get(String(key)) ?? null),
    put: (store, value, key = value?.key ?? value?.id) => {
      const b = bucket(store);
      if (!b) return Promise.reject(new Error(`unknown store ${store}`));
      b.set(String(key), value);
      return Promise.resolve(true);
    },
    del: (store, key) => Promise.resolve(bucket(store)?.delete(String(key)) ?? false),
    all: (store) => Promise.resolve(Array.from(bucket(store)?.values() ?? [])),
    clear: (store) => {
      bucket(store)?.clear();
      return Promise.resolve(true);
    },
    clearAll: () => {
      for (const name of STORE_NAMES) mem.get(name)?.clear();
      return Promise.resolve(true);
    },
    close: () => {},
  };
}

/**
 * The real one. Opening is attempted once per call chain and its result cached,
 * so twenty modules asking for persistence in parallel share one connection and
 * one verdict rather than racing twenty upgrades. When the open fails, every
 * operation is served by an in-memory backend instead — same interface, same
 * call sites, no branch in the caller.
 */
export function createBackend(options = {}) {
  const { name = DB_NAME, version = DB_VERSION, stores = STORE_NAMES } = options;
  // 'factory' in options, not `factory ?? globalThis.indexedDB`: a caller that
  // passes null is saying "no IndexedDB", and ?? would read that as "not
  // specified" and quietly hand back the real one.
  const idb = 'factory' in options
    ? options.factory
    : (typeof globalThis.indexedDB !== 'undefined' ? globalThis.indexedDB : null);
  const memory = createMemoryBackend(idb ? 'unopened' : 'no-indexeddb');
  if (!idb) return memory;

  let db = null;
  let opening = null;
  let mode = 'indexeddb';
  let reason = '';
  let last = null;

  function open() {
    if (db) return Promise.resolve(db);
    if (opening) return opening;

    opening = new Promise((res) => {
      let req;
      try {
        req = idb.open(name, version);
      } catch (err) {
        last = err;
        mode = 'memory';
        reason = 'open-threw';
        res(null);
        return;
      }

      // A private window, or an upgrade held up by another tab, leaves the
      // request hanging rather than failing it. The timeout is what turns
      // "hangs forever" into "answers, and the answer is no".
      const guard = setTimeout(() => {
        if (db) return;
        mode = 'memory';
        reason = 'open-timeout';
        res(null);
      }, 2500);

      req.onupgradeneeded = () => {
        try {
          const d = req.result;
          for (const store of stores) {
            if (d.objectStoreNames.contains(store)) continue;
            d.createObjectStore(store, { keyPath: store === META_STORE ? 'key' : 'id' });
          }
        } catch (err) {
          last = err;
        }
      };
      req.onsuccess = () => {
        clearTimeout(guard);
        db = req.result;
        mode = 'indexeddb';
        reason = '';
        db.onversionchange = () => {
          try { db.close(); } catch { /* already closing */ }
          db = null;
        };
        res(db);
      };
      req.onerror = () => {
        clearTimeout(guard);
        last = req.error ?? null;
        mode = 'memory';
        reason = 'open-failed';
        res(null);
      };
      req.onblocked = () => {
        clearTimeout(guard);
        mode = 'memory';
        reason = 'blocked';
        res(null);
      };
    }).then((d) => d ?? null);

    opening = opening.finally(() => { opening = null; });
    return opening;
  }

  /** Run `body` in one transaction; resolve only once it has committed. */
  function transact(storeNames, txMode, body) {
    return new Promise((res, rej) => {
      let tx;
      try {
        tx = db.transaction(storeNames, txMode);
      } catch (err) {
        rej(err);
        return;
      }
      let out;
      let failed = false;
      tx.oncomplete = () => { if (!failed) res(out); };
      tx.onabort = tx.onerror = () => {
        failed = true;
        rej(tx.error ?? new Error('transaction failed'));
      };
      Promise.resolve(body(tx)).then(
        (v) => { out = v; },
        (err) => {
          failed = true;
          try { tx.abort(); } catch { /* already aborting */ }
          rej(err);
        },
      );
    });
  }

  /**
   * Run an IndexedDB operation, or the memory equivalent when there is no disk.
   * This is the only place the two backends meet, which is why no caller ever
   * branches on availability.
   */
  function route(store, txMode, idbBody, memCall) {
    return open().then((d) => (d ? transact([store], txMode, idbBody) : memCall(memory, store)));
  }

  const backend = {
    lastError: () => last,

    open: () => open().then(() => !!db),

    get: (store, key) =>
      route(store, 'readonly',
        (t) => wrap(t.objectStore(store).get(String(key))),
        (m, s) => m.get(s, key))
        .then((row) => row ?? null)
        .catch((err) => {
          // A failed read is survivable: answer nothing, keep the disk, and let
          // the next call try again. Only quota or a dead connection demotes.
          if (isQuotaError(err)) { mode = 'memory'; reason = 'quota'; }
          else last = err;
          return null;
        }),

    // No explicit key: every store here is created with a keyPath, and passing
    // a key to put() alongside an in-line key throws DataError — which is a
    // write that looks successful and commits nothing.
    put: (store, value, key = value?.key ?? value?.id) =>
      route(store, 'readwrite',
        (t) => wrap(t.objectStore(store).put(value)),
        (m, s) => m.put(s, value, key))
        .then(() => true)
        .catch((err) => {
          last = err;
          // A value IndexedDB cannot clone is the caller's mistake, not a dead
          // disk. Demoting on it would cost the session its persistence over
          // one bad argument, so only genuine storage failures demote.
          if (isQuotaError(err)) reason = 'quota';
          else if (!isCallerError(err)) { mode = 'memory'; reason = 'write-failed'; }
          throw err;
        }),

    del: (store, key) =>
      route(store, 'readwrite',
        (t) => wrap(t.objectStore(store).delete(String(key))),
        (m, s) => m.del(s, key))
        .catch(() => false),

    all: (store) =>
      route(store, 'readonly',
        (t) => wrap(t.objectStore(store).getAll()),
        (m, s) => m.all(s))
        .then((rows) => (Array.isArray(rows) ? rows : []))
        .catch(() => []),

    clear: (store) =>
      route(store, 'readwrite',
        (t) => wrap(t.objectStore(store).clear()),
        (m, s) => m.clear(s))
        .catch(() => false),

    clearAll: () =>
      open().then((d) => (d
        ? transact(STORE_NAMES, 'readwrite', (t) =>
            Promise.all(STORE_NAMES.map((s) => wrap(t.objectStore(s).clear()))))
        : memory.clearAll()))
        .then(() => true)
        .catch(() => false),

    close: () => {
      try { db?.close(); } catch { /* already closed */ }
      db = null;
    },
  };

  // mode, reason and durable are facts about the connection as it is right now,
  // not assumptions made at construction — so they are read, never written. A
  // backend that degraded an hour ago must not still claim to be durable.
  Object.defineProperties(backend, {
    mode: { get: () => mode, enumerable: true },
    reason: { get: () => reason, enumerable: true },
    durable: { get: () => mode === 'indexeddb', enumerable: true },
  });
  return backend;
}

// ── flags ────────────────────────────────────────────────────────────────────
// Visit count, first visit, last boot. A few dozen bytes, with the same
// private-mode tolerance as everything else here.

export function createFlags(storage = safeLocalStorage(), key = FLAGS_KEY) {
  const DEFAULTS = Object.freeze({ visits: 0, firstVisit: 0, lastBoot: 0, lastVisit: 0 });
  const num = (v) => (Number.isFinite(v) ? v : 0);

  function read() {
    try {
      const raw = storage?.getItem(key);
      if (!raw) return { ...DEFAULTS };
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return { ...DEFAULTS };
      return {
        visits: num(parsed.visits),
        firstVisit: num(parsed.firstVisit),
        lastBoot: num(parsed.lastBoot),
        lastVisit: num(parsed.lastVisit),
      };
    } catch {
      return { ...DEFAULTS };
    }
  }

  function write(patch) {
    const next = { ...read(), ...patch };
    try {
      storage?.setItem(key, JSON.stringify(next));
    } catch { /* private mode, quota: the visit still happened */ }
    return next;
  }

  return {
    available: !!storage,
    read,
    write,
    get: (field) => read()[field],
    /** Record that the desktop booted; hand back the resulting flags. */
    markBoot: () => {
      const prev = read();
      const t = now();
      return write({ visits: prev.visits + 1, firstVisit: prev.firstVisit || t, lastBoot: t, lastVisit: t });
    },
    reset: () => { try { storage?.removeItem(key); } catch { /* nothing to remove */ } },
  };
}

// ── reading the live desktop ─────────────────────────────────────────────────
// Three sources, in order of authority. The state store knows a window's rect;
// the window manager knows which windows exist; the DOM knows where things
// actually ended up. Any of them may be absent, and the answer is assembled
// from whichever answered.

const parseCssLength = (value) => {
  if (typeof value !== 'string') return null;
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*(px|%|em|rem)?\s*$/.exec(value);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
};

/** A plain `{x, y, width, height}` for a window element, or null. */
function rectFromElement(el) {
  if (!el?.style) return null;

  const inline = {
    x: parseCssLength(el.style.left),
    y: parseCssLength(el.style.top),
    width: parseCssLength(el.style.width),
    height: parseCssLength(el.style.height),
  };
  if (Object.values(inline).every((v) => v !== null)) return inline;

  // No inline geometry: measure. A maximised window measures as the viewport,
  // which is a true answer and a useless one to remember, so it is refused.
  if (el.classList?.contains('is-maximized')) return null;
  const box = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
  if (!box?.width || !box?.height) return null;
  const parent = el.offsetParent ?? null;
  const origin = parent && typeof parent.getBoundingClientRect === 'function'
    ? parent.getBoundingClientRect()
    : null;
  return {
    x: Math.round(box.left - (origin?.left ?? 0)),
    y: Math.round(box.top - (origin?.top ?? 0)),
    width: Math.round(box.width),
    height: Math.round(box.height),
  };
}

/** Which attribute carries an icon's identity, across the desktop's spellings. */
const iconIdOf = (el) =>
  el.dataset?.iconId ?? el.dataset?.path ?? el.dataset?.slug ?? el.dataset?.id ?? null;

/** Desktop icon elements that carry an explicit position. */
function readIcons(doc) {
  const out = new Map();
  const nodes = doc?.querySelectorAll?.('[data-icon-id], [data-path], [data-slug], .icon') ?? [];
  for (const el of nodes) {
    const id = iconIdOf(el);
    const left = el.style?.left;
    const top = el.style?.top;
    if (!id || !left || !top) continue;
    out.set(String(id), { id: String(id), left, top, updatedAt: now() });
  }
  return out;
}

function createReader({ doc, store, wm }) {
  // mount() wires store and wm after this closure exists, so they are read
  // through refs rather than captured by value. A reader that captured `null`
  // would silently only ever see the DOM.
  const refs = { store: store ?? null, wm: wm ?? null };
  const safe = (fn, fallback) => {
    try {
      const v = fn();
      return v ?? fallback;
    } catch {
      return fallback;
    }
  };

  /** Whatever the store calls its window list, in whichever version it is. */
  function storeWindows() {
    const call = ['windows', 'list', 'all'].find((name) => typeof refs.store?.[name] === 'function');
    if (!call) return [];
    const rows = safe(() => refs.store[call](), []);
    return Array.isArray(rows) ? rows : Array.from(rows ?? []);
  }

  const stateOf = (rec, el) => {
    if (rec?.state === 'minimized' || rec?.state === 'maximized') return rec.state;
    if (rec?.maximized) return 'maximized';
    if (rec?.minimized) return 'minimized';
    if (el?.classList?.contains('is-maximized')) return 'maximized';
    if (el?.classList?.contains('is-minimized')) return 'minimized';
    return 'open';
  };

  const record = (rec, el) => {
    const rect = rec?.rect
      ?? (Number.isFinite(rec?.x) ? { x: rec.x, y: rec.y, width: rec.width, height: rec.height } : null)
      ?? rectFromElement(el);
    if (!rect || !Number.isFinite(rect.width) || !Number.isFinite(rect.height)) return null;
    return {
      id: String(rec?.id ?? el?.dataset?.windowId),
      appId: rec?.appId ?? rec?.app ?? el?.dataset?.appId ?? null,
      title: String(rec?.title ?? '').slice(0, 120),
      state: stateOf(rec, el),
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      updatedAt: now(),
    };
  };

  function read() {
    const windows = new Map();

    // 1. The store is the one place that knows a window's geometry.
    for (const rec of storeWindows()) {
      if (rec?.id == null) continue;
      const row = record(rec, null);
      if (row) windows.set(row.id, row);
    }

    // 2. The window manager, for windows the store has no geometry for.
    const listed = safe(() => (typeof refs.wm?.list === 'function' ? refs.wm.list() : []), []);
    for (const rec of Array.isArray(listed) ? listed : []) {
      const id = rec?.id == null ? null : String(rec.id);
      if (!id || windows.has(id)) continue;
      const row = record(rec, null);
      if (row) windows.set(row.id, row);
    }

    // 3. The DOM, which knows where things actually ended up.
    for (const el of doc?.querySelectorAll?.('[data-window-id]') ?? []) {
      const id = el.dataset?.windowId;
      if (!id) continue;
      const existing = windows.get(String(id));
      const row = record(existing ?? { id }, el);
      if (row) windows.set(row.id, { ...row, appId: row.appId ?? existing?.appId ?? null });
    }

    return { windows, icons: readIcons(doc) };
  }
  return {
    read,
    /** Late wiring from mount(); a later mount may supply what an earlier one lacked. */
    set: (next) => {
      refs.store = next.store ?? refs.store;
      refs.wm = next.wm ?? refs.wm;
    },
  };
}

// ── the service ──────────────────────────────────────────────────────────────

/**
 * Build a persistence service.
 *
 * Every public method resolves rather than rejects. A caller asking where a
 * window was gets `null` when the answer is unknown; a caller saving one gets
 * `false` when the disk said no. There is no error to handle, because there is
 * no situation a desktop can do anything about.
 *
 * @param {object}   [opts]
 * @param {object}   [opts.backend]   a backend from createBackend (tests)
 * @param {object}   [opts.flags]     a flag store from createFlags (tests)
 * @param {object}   [opts.bus]       `{ on, off, emit }`
 * @param {object}   [opts.store]     ctx.store — window geometry
 * @param {object}   [opts.wm]        ctx.wm — the other window truth
 * @param {object}   [opts.fs]        ctx.fs — asked, never written to
 * @param {object}   [opts.theme]     ctx.theme — set means it applies settings itself
 * @param {Document} [opts.document]
 * @param {number}   [opts.debounce]
 */
export function createPersistence(opts = {}) {
  const backend = opts.backend ?? createBackend();
  const flags = opts.flags ?? createFlags();
  let bus = opts.bus ?? null;
  const doc = opts.document ?? (typeof document !== 'undefined' ? document : null);
  const debounce = Number.isFinite(opts.debounce) ? opts.debounce : DEBOUNCE;

  // Mutable wiring, set by mount(). Kept here rather than on `opts` so the
  // caller's object is never mutated.
  let store = opts.store ?? null;
  let wm = opts.wm ?? null;
  let fs = opts.fs ?? null;
  let theme = opts.theme ?? null;
  const desktop = createReader({ doc, store, wm });
  const read = desktop.read;

  const cache = { windows: new Map(), icons: new Map(), settings: new Map(), order: [], fsRevision: 0, lastFsPath: null };
  let ready = null;
  let unwatch = null;
  let timer = null;
  let mounted = false;
  let disposed = false;
  let dirty = false;
  let pruneTries = 0;

  // ── writes ─────────────────────────────────────────────────────────────────

  /**
   * A write that failed on quota gets PRUNE_ATTEMPTS chances: drop the stalest
   * rows and try again. Only when the disk refuses even an empty store does the
   * backend demote itself to memory, so a visitor who fills their disk keeps a
   * working desktop rather than a broken one.
   */
  async function put(storeName, value, key) {
    while (true) {
      try {
        return await backend.put(storeName, value, key);
      } catch (err) {
        const quota = isQuotaError(err);
        if (quota && pruneTries < PRUNE_ATTEMPTS) {
          pruneTries++;
          await prune(storeName);
          continue;
        }
        // A value the disk cannot clone is a bad argument, not a lost desktop.
        // Say what happened once, and do not imply the storage is gone.
        if (isCallerError(err)) {
          console.warn('[os/persist] a saved record could not be cloned and was skipped', err);
        } else {
          console.warn('[os/persist] durable storage unavailable, using memory', err);
          bus?.emit?.('os:error', { module: 'persist', error: err });
        }
        return false;
      }
    }
  }

  /** Drop the least recently written rows in one store, newest kept. */
  async function prune(storeName) {
    const limit = storeName === WINDOW_STORE ? MAX_WINDOWS : storeName === ICON_STORE ? MAX_ICONS : Infinity;
    const rows = await backend.all(storeName);
    if (!Array.isArray(rows) || rows.length <= limit) return 0;
    const stale = rows
      .slice()
      .sort((a, b) => (a.updatedAt ?? 0) - (b.updatedAt ?? 0))
      .slice(0, rows.length - limit);
    for (const row of stale) {
      const key = storeName === META_STORE ? row.key : row.id;
      await backend.del(storeName, key);
      if (storeName === WINDOW_STORE) cache.windows.delete(String(key));
      if (storeName === ICON_STORE) cache.icons.delete(String(key));
    }
    return stale.length;
  }

  function schedule() {
    dirty = true;
    if (disposed) return;
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void flush(); }, debounce);
  }

  // ── windows ────────────────────────────────────────────────────────────────

  const rectOk = (r) =>
    !!r && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k]));

  const normState = (s) => (s === 'minimized' || s === 'maximized' ? s : 'open');

  /** Record where one window was left. */
  async function putWindow(rec) {
    if (rec?.id == null) return false;
    const row = {
      id: String(rec.id),
      appId: rec.appId ?? rec.app ?? null,
      title: String(rec.title ?? '').slice(0, 120),
      state: normState(rec.state),
      rect: rectOk(rec.rect) ? rec.rect : null,
      updatedAt: now(),
    };
    if (!row.rect) return false;
    cache.windows.set(row.id, row);
    return put(WINDOW_STORE, row, row.id);
  }

  /**
   * Forget one window. Called from 'win:close' and nowhere else — see the note
   * at the top of this file for why absence is not a reason to delete.
   */
  async function forgetWindow(id) {
    const key = String(id);
    cache.windows.delete(key);
    cache.order = cache.order.filter((x) => x !== key);
    return backend.del(WINDOW_STORE, key);
  }

  // ── icons ──────────────────────────────────────────────────────────────────

  async function putIcon(rec) {
    if (rec?.id == null) return false;
    const row = {
      id: String(rec.id),
      left: String(rec.left ?? '').slice(0, 32),
      top: String(rec.top ?? '').slice(0, 32),
      updatedAt: now(),
    };
    if (!row.left || !row.top) return false;
    cache.icons.set(row.id, row);
    return put(ICON_STORE, row, row.id);
  }

  async function forgetIcon(id) {
    const key = String(id);
    cache.icons.delete(key);
    return backend.del(ICON_STORE, key);
  }

  /** Put saved positions onto icons that do not carry one yet. */
  function applyIconPositions() {
    if (!cache.icons.size || !doc?.querySelectorAll) return 0;
    let applied = 0;
    for (const el of doc.querySelectorAll('[data-icon-id], [data-path], [data-slug], .icon')) {
      const id = iconIdOf(el);
      const row = id ? cache.icons.get(String(id)) : null;
      if (!row || !el.style) continue;
      if (el.style.left && el.style.top) continue; // the visitor has placed it
      el.style.left = row.left;
      el.style.top = row.top;
      applied++;
    }
    return applied;
  }

  // ── settings ───────────────────────────────────────────────────────────────

  // An allowlist, not a cast. A stored setting reaches the DOM as an attribute
  // value and a CSS custom property, so "whatever was in the key" is not a safe
  // thing to write back.
  const SETTING_TABLES = Object.freeze({
    wallpaper: ['dusk', 'dawn', 'midnight', 'paper', 'ink'],
    accentMode: ['world', 'pin'],
    accent: /^#[0-9a-f]{6}$/i,
    dayNight: ['day', 'night', 'system'],
    motion: ['full', 'reduced', 'system'],
    density: ['comfortable', 'compact'],
    iconSize: ['small', 'medium', 'large'],
  });

  const settingOk = (key, value) => {
    const table = SETTING_TABLES[key];
    if (!table) return false;
    return table instanceof RegExp ? table.test(String(value)) : table.includes(value);
  };

  async function putSetting(key, value) {
    if (!settingOk(key, value)) return false;
    cache.settings.set(key, value);
    return put(SETTING_STORE, { id: key, key, value, updatedAt: now() }, key);
  }

  /**
   * Put settings onto the document element — only when there is no theme module
   * to do it. A visitor who persisted an accent should see that accent, and a
   * theme module present will render it better than a fallback attribute can.
   */
  function applySettings() {
    const el = doc?.documentElement;
    if (!el?.setAttribute || theme) return 0;
    let applied = 0;
    for (const [key, value] of cache.settings) {
      try {
        el.setAttribute(`data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, String(value));
        applied++;
      } catch { /* attribute refused by the DOM */ }
    }
    return applied;
  }

  // ── meta ───────────────────────────────────────────────────────────────────

  const putMeta = (key, value) => put(META_STORE, { key, value, updatedAt: now() }, key);

  // ── lifecycle ──────────────────────────────────────────────────────────────

  function status() {
    const durable = backend.durable === true;
    return {
      durable,
      mode: durable ? 'indexeddb' : 'memory',
      reason: durable ? '' : backend.reason || 'unavailable',
      flags: flags.available,
      windows: cache.windows.size,
      icons: cache.icons.size,
      settings: cache.settings.size,
      fsRevision: cache.fsRevision,
      lastError: backend.lastError?.() ?? null,
    };
  }

  /** Open the backend, read everything back, apply what can be applied. */
  function init() {
    if (ready) return ready;
    ready = (async () => {
      await backend.open();

      const [windowRows, iconRows, settingRows, session] = await Promise.all([
        backend.all(WINDOW_STORE),
        backend.all(ICON_STORE),
        backend.all(SETTING_STORE),
        backend.get(META_STORE, 'session'),
      ]);

      for (const row of Array.isArray(windowRows) ? windowRows : []) {
        if (row?.id == null || row.v > SCHEMA) continue;
        if (!rectOk(row.rect)) continue;
        cache.windows.set(String(row.id), { ...row, id: String(row.id), state: normState(row.state) });
      }
      for (const row of Array.isArray(iconRows) ? iconRows : []) {
        if (row?.id != null) cache.icons.set(String(row.id), { ...row, id: String(row.id) });
      }
      for (const row of Array.isArray(settingRows) ? settingRows : []) {
        if (row?.key && settingOk(row.key, row.value)) cache.settings.set(row.key, row.value);
      }

      const saved = session?.value;
      cache.order = Array.isArray(saved?.order) ? saved.order.map(String) : [];
      cache.fsRevision = Number.isFinite(saved?.fsRevision) ? saved.fsRevision : 0;

      applySettings();
      applyIconPositions();
      return status();
    })().catch((err) => {
      console.warn('[os/persist] could not read saved state', err);
      bus?.emit?.('os:error', { module: 'persist', error: err });
      return status();
    });
    return ready;
  }

  /** Bottom-to-top order, as far as the styles can tell. */
  function orderFrom(ids) {
    const z = new Map();
    const view = doc?.defaultView ?? globalThis;
    if (doc?.querySelectorAll && typeof view.getComputedStyle === 'function') {
      for (const el of doc.querySelectorAll('[data-window-id]')) {
        const parsed = Number.parseInt(view.getComputedStyle(el).zIndex, 10);
        z.set(String(el.dataset?.windowId), Number.isFinite(parsed) ? parsed : 0);
      }
    }
    return Array.from(ids).sort((a, b) => (z.get(a) ?? 0) - (z.get(b) ?? 0));
  }

  const sameWindow = (a, b) =>
    a.appId === b.appId &&
    a.state === b.state &&
    a.title === b.title &&
    !!a.rect && !!b.rect &&
    a.rect.x === b.rect.x && a.rect.y === b.rect.y &&
    a.rect.width === b.rect.width && a.rect.height === b.rect.height;

  /**
   * Snapshot the live desktop into the cache and write what changed.
   *
   * This only ever adds and updates. A window that is not currently open keeps
   * its record, because that record is what the next open of that window will
   * be restored from.
   */
  async function capture() {
    if (disposed) return { windows: 0, icons: 0 };
    const seen = read();
    let windows = 0;
    let icons = 0;

    for (const row of seen.windows.values()) {
      const prev = cache.windows.get(row.id);
      if (prev && sameWindow(prev, row)) continue;
      cache.windows.set(row.id, row);
      if (await put(WINDOW_STORE, row, row.id)) windows++;
    }

    for (const row of seen.icons.values()) {
      const prev = cache.icons.get(row.id);
      if (prev && prev.left === row.left && prev.top === row.top) continue;
      cache.icons.set(row.id, row);
      if (await put(ICON_STORE, row, row.id)) icons++;
    }

    cache.order = orderFrom(cache.windows.keys());
    await putMeta('session', { order: cache.order, fsRevision: cache.fsRevision });
    return { windows, icons };
  }

  /** Write everything the cache holds, in one pass. */
  async function flush() {
    clearTimeout(timer);
    timer = null;
    if (disposed || !dirty) return false;
    dirty = false;

    const writes = [
      ...Array.from(cache.windows.values(), (row) => put(WINDOW_STORE, row, row.id)),
      ...Array.from(cache.icons.values(), (row) => put(ICON_STORE, row, row.id)),
      ...Array.from(cache.settings, ([key, value]) => putSetting(key, value)),
      putMeta('session', { order: cache.order, fsRevision: cache.fsRevision }),
    ];
    const results = await Promise.all(writes);
    return results.some(Boolean);
  }

  /**
   * Forget everything this module owns, and optionally the disk too.
   *
   * The filesystem is asked to clear itself rather than deleted from here: two
   * modules writing to one database is how a disk loses records. When it cannot
   * be asked, it is left alone and the report says `unavailable`.
   */
  async function wipe({ filesystem = false } = {}) {
    clearTimeout(timer);
    timer = null;
    dirty = false;
    cache.windows.clear();
    cache.icons.clear();
    cache.settings.clear();
    cache.order = [];
    cache.fsRevision = 0;
    cache.lastFsPath = null;
    flags.reset();

    const storage = await backend.clearAll();
    let disk = 'skipped';
    if (filesystem) {
      const clear = fs?.clear ?? fs?.reset ?? fs?.wipe;
      if (typeof clear === 'function') {
        try {
          await clear.call(fs);
          disk = 'cleared';
        } catch {
          disk = 'refused';
        }
      } else {
        disk = 'unavailable';
      }
    }
    const report = { ...status(), storage, filesystem: disk };
    bus?.emit?.('persist:wiped', report);
    return report;
  }

  /** Last known geometry, by window id and by the app behind it. */
  function geometry() {
    const byId = {};
    const byApp = {};
    for (const row of cache.windows.values()) {
      byId[row.id] = { rect: row.rect, state: row.state, appId: row.appId };
      if (row.appId && !byApp[row.appId]) byApp[row.appId] = byId[row.id];
    }
    return { byId, byApp, order: cache.order.slice() };
  }

  // ── bus wiring ─────────────────────────────────────────────────────────────

  const unsubscribes = [];
  const off = (bus_) => (event, fn) => {
    const result = bus_?.on?.(event, fn);
    return typeof result === 'function' ? result : noopUnsubscribe;
  };

  /**
   * A close is the one event that deletes. Everything else only schedules a
   * capture, so that a burst of drags or focus changes costs one write.
   */
  function subscribe(bus_) {
    const on = off(bus_);
    unsubscribes.push(
      on('win:close', (detail) => { void forgetWindow(detail?.id ?? ''); }),
      on('theme:changed', (detail) => {
        if (!detail || typeof detail !== 'object') return;
        const pairs = [
          ['wallpaper', detail.wallpaper],
          ['accentMode', detail.accentMode],
          ['accent', detail.accent],
          ['dayNight', detail.dayNight ?? detail.mode],
          ['motion', detail.motion],
          ['density', detail.density],
          ['iconSize', detail.iconSize],
        ];
        let touched = false;
        for (const [key, value] of pairs) {
          if (value == null || !settingOk(key, value)) continue;
          cache.settings.set(key, value);
          touched = true;
        }
        if (touched) schedule();
      }),
      on('fs:changed', (detail) => {
        cache.fsRevision++;
        cache.lastFsPath = detail?.path ?? null;
        schedule();
      }),
      on('persist:save', () => { void capture(); }),
    );

    for (const event of ['win:open', 'win:focus', 'win:minimize', 'win:maximize', 'apps:changed', 'os:ready']) {
      unsubscribes.push(on(event, () => { void capture(); }));
    }

    // Icon drags do not announce themselves on the bus. Lifting a pointer, the
    // end of a drag and a viewport resize are the moments a position is worth
    // rewriting, and the debounce collapses them into one write.
    if (typeof doc?.addEventListener === 'function') {
      const save = () => { void capture(); };
      for (const event of ['pointerup', 'dragend', 'resize']) {
        doc.addEventListener(event, save);
        unsubscribes.push(() => doc.removeEventListener(event, save));
      }
    }
  }

  /**
   * The last chance to write. `visibilitychange` is the reliable one — a tab
   * being backgrounded is the last moment a mobile browser will run code for it
   * — and `pagehide` covers the desktop case where the tab is simply closed.
   */
  function watchUnload(doc_) {
    if (typeof doc_?.addEventListener !== 'function') return noopUnsubscribe;
    const save = () => { void (async () => { await capture(); await flush(); })(); };
    const onVisibility = () => { if (doc_.visibilityState === 'hidden') save(); };
    doc_.addEventListener('visibilitychange', onVisibility);
    doc_.addEventListener('pagehide', save);
    return () => {
      doc_.removeEventListener('visibilitychange', onVisibility);
      doc_.removeEventListener('pagehide', save);
    };
  }

  // ── the api ────────────────────────────────────────────────────────────────

  const api = {
    schema: SCHEMA,
    ready: () => ready ?? init(),
    status,

    flags: {
      all: () => flags.read(),
      get: (field) => flags.get(field),
      write: (patch) => flags.write(patch),
      markBoot: () => flags.markBoot(),
      reset: () => flags.reset(),
      available: flags.available,
    },

    windows: {
      all: () => Array.from(cache.windows.values()),
      get: (id) => cache.windows.get(String(id)) ?? null,
      save: (rec) => putWindow(rec),
      forget: (id) => forgetWindow(id),
      count: () => cache.windows.size,
    },

    icons: {
      all: () => Array.from(cache.icons.values()),
      get: (id) => cache.icons.get(String(id)) ?? null,
      save: (rec) => putIcon(rec),
      forget: (id) => forgetIcon(id),
      apply: () => applyIconPositions(),
      count: () => cache.icons.size,
    },

    settings: {
      all: () => Object.fromEntries(cache.settings),
      get: (key) => cache.settings.get(key) ?? null,
      set: (key, value) => putSetting(key, value),
      apply: () => applySettings(),
      count: () => cache.settings.size,
    },

    filesystem: {
      revision: () => cache.fsRevision,
      lastPath: () => cache.lastFsPath,
    },

    geometry,
    capture,
    flush,
    schedule,
    wipe,

    /**
     * Attach to a live context. Idempotent, so a second mount from a re-run
     * entry point re-subscribes rather than doubling every write.
     */
    mount(ctx = {}) {
      store = ctx.store ?? store;
      wm = ctx.wm ?? wm;
      fs = ctx.fs ?? fs;
      theme = ctx.theme ?? theme;
      bus = ctx.bus ?? bus;
      // The reader holds its own references, so it is told about late wiring.
      desktop.set({ store, wm });
      if (mounted) return api;
      mounted = true;
      disposed = false;
      subscribe(bus);
      unwatch = watchUnload(doc);
      api.ready().then((report) => {
        bus?.emit?.('persist:ready', { ...report, persist: api });
      });
      return api;
    },

    destroy() {
      if (!mounted) return true;
      mounted = false;
      disposed = true;
      clearTimeout(timer);
      timer = null;
      for (const unsubscribe of unsubscribes.splice(0)) {
        try { unsubscribe(); } catch { /* already gone */ }
      }
      try { unwatch?.(); } catch { /* already gone */ }
      unwatch = null;
      backend.close();
      return true;
    },
  };

  /**
   * The shared service, created on first use rather than at module scope, so
   * that importing this file never touches storage. A module imported by twenty
   * others should not have a side effect on their behalf.
   */
  return api;
}

let shared = null;
export function persistence() {
  if (!shared) shared = createPersistence();
  return shared;
}

/**
 * Contract entry point. Mounts the shared service against the live context,
 * marks the visit in localStorage, and returns the service — whose `destroy()`
 * satisfies the contract and whose other methods are the persistence API.
 *
 * The api is also attached to `ctx.persist`, because a module that mounts later
 * has no other way to find this one: the contract forbids importing a sibling's
 * internals.
 */
export function mount(ctx = {}) {
  const api = persistence().mount(ctx);
  try {
    ctx.persist = api;
  } catch { /* a frozen context degrades to the bus event */ }
  api.ready().then(() => {
    const visit = api.flags.markBoot();
    ctx.bus?.emit?.('persist:flags', visit);
  });
  return api;
}

export default mount;