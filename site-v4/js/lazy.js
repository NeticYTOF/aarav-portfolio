// lazy.js — the boundary between the OS and the ten worlds.
//
// Ten complete websites sit behind this file, and the rule is that none of
// them is fetched until a visitor actually asks for one. The desktop draws its
// own icons and type; a world costs exactly one document load, on open, and
// nothing after close. That is the whole point of the design brief's warning
// that ten heavy sites rendering at once is the project's critical risk.
//
// What this module is responsible for:
//
//   mount(slug, frame)   put one world into one frame
//   promote/demote(frame) take a world full screen without moving its frame
//   close(frame)         tear the world down: media stops, loops die
//   warm(slug)           optional, opt-in, low-priority document prefetch
//
// The teardown is the load-bearing part. A world runs animation loops,
// IntersectionObservers, scroll and resize handlers, and sometimes audio. All
// of that lives in a child browsing context, so navigating the frame to
// about:blank destroys all of it at once — stronger and more complete than any
// list of individual teardown calls could be, and impossible to get out of sync
// as worlds gain new loops. Media is paused explicitly first, because the
// about:blank navigation only commits on the next task and a world playing
// sound would otherwise keep playing until it did.
//
// Integration is one line from js/os.js:
//
//   const world = createWorldLoader();
//   world.mount(slug, ui.appFrame);   // instead of ui.appFrame.src = url
//   world.promote(ui.appFrame);        // enter full screen
//   world.demote(ui.appFrame);         // back to the window
//   world.close(ui.appFrame);          // instead of ui.appFrame.src = 'about:blank'
//
// One frame serves both the window and full screen. That is not a saving, it is
// a requirement: see promote() for what happens if you try to move it.
//
// lazy.css is injected on first use rather than linked from the shell, so a
// visitor who never opens a world never downloads it. Callers who would rather
// have it in the document head may link ../css/lazy.css themselves; the guard
// below makes double-loading impossible either way.

import { worldUrl, WORLDS } from './os-shell.js';

// ── constants ───────────────────────────────────────────────────────────────

const CSS_ID = 'lz-css';
const MAX_WARM = 4;      // capped so a pointer sweeping the desktop cannot
                         // queue ten prefetches behind the visitor
const SLOW_AFTER = 8000; // a world that has not painted by now gets a link

const IDLE = 'idle';
const LOADING = 'loading';
const SLOW = 'slow';
const READY = 'ready';
const ERROR = 'error';

const info = (slug) => WORLDS.find((w) => w.slug === slug);

/** Stylesheet, fetched at most once and only when a loader exists. */
function ensureStylesheet(doc) {
  if (doc.getElementById(CSS_ID)) return;
  const link = doc.createElement('link');
  link.id = CSS_ID;
  link.rel = 'stylesheet';
  link.href = new URL('../css/lazy.css', import.meta.url).href;
  doc.head.append(link);
}

/**
 * Whether prefetching is a good idea here at all. On a metered or slow
 * connection a world is a document the visitor chose to open, not something
 * worth guessing they will want.
 */
function networkAllowsWarm() {
  const c = navigator.connection;
  if (!c) return true;
  if (c.saveData) return false;
  return !/^(slow-2g|2g)$/.test(c.effectiveType || '');
}

// ── frame teardown ──────────────────────────────────────────────────────────

/**
 * Kill everything a world is doing, without touching the frame element itself
 * so the caller can reuse it for the next world.
 */
function suspend(frame) {
  // Pause sound and video first: the about:blank navigation below only takes
  // effect on the next task, and until it does the old document is still live.
  try {
    const doc = frame.contentDocument;
    if (doc) for (const m of doc.querySelectorAll('audio, video')) m.pause();
  } catch { /* cross-origin or already gone — nothing to pause */ }

  try { frame.contentWindow?.stop(); } catch { /* detaching is fine too */ }

  // Navigating away is the teardown: the child browsing context is destroyed
  // along with every rAF loop, observer, timer, worker and listener it owned.
  frame.src = 'about:blank';
}

// ── the loading state ───────────────────────────────────────────────────────

/** The poster stands in for a world that has not painted yet. */
function makePoster(doc, slug) {
  const w = info(slug);
  const el = doc.createElement('div');
  el.className = 'lz-poster';
  el.setAttribute('aria-hidden', 'true'); // os.js announces the window; this
                                         // would only repeat it
  if (w?.accent) el.style.setProperty('--lz-accent', w.accent);

  const name = doc.createElement('p');
  name.className = 'lz-poster__name';
  name.textContent = w?.name ?? slug;

  const bar = doc.createElement('div');
  bar.className = 'lz-bar';
  bar.append(doc.createElement('i'));

  el.append(name, bar);
  return el;
}

/** Slow worlds and dead worlds both want one thing: the real URL. */
function offerLink(poster, doc, slug, label) {
  const a = doc.createElement('a');
  a.className = 'lz-poster__link';
  a.href = worldUrl(slug);
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = label;
  poster.append(a);
}

// ── the loader ──────────────────────────────────────────────────────────────

/**
 * One loader per page. It tracks a single live world at a time: opening a
 * second world tears the first one down before the second one starts, so no
 * matter how the visitor navigates, at most one set of loops is ever running.
 *
 * @param {object} [options]
 * @param {Document} [options.root]      document to hold prefetches (default: document)
 * @param {(s: {slug: string|null, status: string}) => void} [options.onChange]
 *        called on every state change, for status text or analytics
 * @param {boolean} [options.stylesheet] inject lazy.css (default: true)
 */
export function createWorldLoader({ root = document, onChange, stylesheet = true } = {}) {
  if (stylesheet) ensureStylesheet(root);

  const listeners = new Set();
  const warmed = new Map();   // slug -> <link rel=prefetch>, oldest first
  let live = null;            // { slug, frame, poster, timer, settle, promise }
  let state = { slug: null, status: IDLE };

  const emit = () => {
    const snapshot = { ...state };
    for (const fn of listeners) fn(snapshot);
    onChange?.(snapshot);
  };

  const setStatus = (status, slug = live?.slug ?? null) => {
    state = { slug, status };
    emit();
  };

  /** Resolve a caller's argument to the iframe element a world should live in. */
  const frameOf = (target) => {
    if (target instanceof HTMLIFrameElement) return target;
    const found = target?.querySelector?.('iframe');
    if (found) return found;
    const frame = root.createElement('iframe');
    frame.loading = 'eager';      // the loader owns the load strategy
    frame.referrerPolicy = 'no-referrer';
    frame.title = 'Business website';
    (target ?? root.body).append(frame);
    return frame;
  };

  // ── teardown ──────────────────────────────────────────────────────────────

  /** Tear down whatever is live, if anything is. */
  function teardown() {
    if (!live) return;
    const { slug, frame: f, poster, timer, settle } = live;
    live = null;
    clearTimeout(timer);
    f.removeEventListener('load', onLoad);
    f.removeEventListener('error', onError);
    f.classList.remove('is-lz-failed');
    suspend(f);
    poster?.remove();
    settle({ slug, status: IDLE });
    setStatus(IDLE, null);
  }

  /**
   * Close a world. With no argument that is the live one; with a frame, that
   * frame's world if it happens to be the live one, and not otherwise.
   */
  const close = (frame) => {
    if (!live) return;
    if (frame && frame !== live.frame) return;
    teardown();
  };

  // ── mount ─────────────────────────────────────────────────────────────────

  function onLoad() {
    if (!live || live.frame !== this) return;
    const { slug, poster, settle } = live;
    clearTimeout(live.timer);
    poster?.remove();
    live.poster = null;
    setStatus(READY);
    settle({ slug, status: READY });
  }

  function onError() {
    if (!live || live.frame !== this) return;
    const { slug, frame: f, settle } = live;
    clearTimeout(live.timer);
    f.classList.add('is-lz-failed');
    if (!live.poster) {
      live.poster = makePoster(root, slug);
      live.poster.classList.add('lz-poster--error');
      f.before(live.poster);
    }
    offerLink(live.poster, root, slug, 'open it directly');
    setStatus(ERROR);
    settle({ slug, status: ERROR });
  }

  /**
   * Put a world on screen. Returns a promise that settles when the world has
   * painted or failed to — the caller never has to await it to be correct, it
   * is there so a status line can say "loading" if it wants to.
   *
   * Re-mounting the world already in the frame is a no-op, so the OS can call
   * this from both its window-open path and its "raise the existing window"
   * path without the second call refetching anything.
   */
  function mount(slug, target) {
    // A slug the manifest does not know is a caller bug, not a network one.
    // Say so through the same channel as everything else so a status line
    // cannot be left showing "loading" forever.
    if (!info(slug)) {
      setStatus(ERROR, slug);
      return Promise.resolve({ slug, status: ERROR });
    }
    const frame = frameOf(target);

    if (live && live.slug === slug && live.frame === frame) {
      return live.promise;
    }

    teardown();   // never two worlds alive at once, however we got here

    const poster = makePoster(root, slug);
    frame.before(poster);

    let settle;
    const promise = new Promise((res) => { settle = res; });

    const timer = setTimeout(() => {
      if (!live || live.timer !== timer) return;
      // Not an error — a big world on a slow link. Keep waiting, but stop
      // staring at a striped rectangle with no way out of it.
      poster.classList.add('lz-poster--slow');
      offerLink(poster, root, slug, 'open it in a new tab instead');
      setStatus(SLOW);
    }, SLOW_AFTER);

    live = { slug, frame, poster, timer, settle, promise };

    frame.addEventListener('load', onLoad);
    frame.addEventListener('error', onError);
    frame.classList.remove('is-lz-failed');
    setStatus(LOADING);
    frame.src = worldUrl(slug);

    return promise;
  }

  // ── promote ───────────────────────────────────────────────────────────────

  /**
   * Take a world from windowed to full screen without touching its frame.
   *
   * The obvious implementation — append the frame into the full-screen layer —
   * does not work, and the reason is worth writing down because it is
   * invisible and expensive: moving a live iframe in the DOM unloads its
   * browsing context and refetches the document. Measured, a reparent costs a
   * second full load of the world and resets everything it had painted.
   *
   * So the frame stays exactly where it was and only its box changes. The
   * caller supplies the class its own full-screen CSS already knows about; if
   * it has none, the frame is pinned to the viewport directly, which is all
   * "full screen" actually requires of the DOM.
   *
   * @param {HTMLIFrameElement} frame
   * @param {string} [cls] class name for the expanded state
   */
  function promote(frame, cls = 'is-fullscreen') {
    frame.classList.add(cls);
    frame.style.position = 'fixed';
    frame.style.inset = '0';
    frame.style.zIndex = '70';
    frame.style.width = '100%';
    frame.style.height = '100%';
    return frame;
  }

  /** The inverse of promote: hand the world back to the window it came from. */
  function demote(frame, cls = 'is-fullscreen') {
    frame.classList.remove(cls);
    frame.style.position = '';
    frame.style.inset = '';
    frame.style.zIndex = '';
    frame.style.width = '';
    frame.style.height = '';
    return frame;
  }

  // ── warm ──────────────────────────────────────────────────────────────────

  /**
   * Ask the network for one world's document ahead of time, at low priority,
   * never during page load and only after the visitor has shown intent. This
   * is opt-in and off unless a caller asks for it: the acceptance bar for this
   * project is that opening the works page fetches no world at all, and a
   * speculative prefetch that fires on hover is how that quietly stops being
   * true.
   */
  function warm(slug) {
    if (!info(slug) || warmed.has(slug) || !networkAllowsWarm()) return false;
    const link = root.createElement('link');
    link.rel = 'prefetch';
    link.as = 'document';
    link.href = worldUrl(slug);
    root.head.append(link);
    warmed.set(slug, link);
    while (warmed.size > MAX_WARM) {
      const oldest = warmed.keys().next().value;
      warmed.get(oldest)?.remove();
      warmed.delete(oldest);
    }
    return true;
  }

  // ── lifecycle ─────────────────────────────────────────────────────────────

  /** Everything this loader has cost so far, for a quick self-check. */
  const stats = () => ({
    live: live ? live.slug : null,
    status: state.status,
    warmed: [...warmed.keys()],
    documents: live ? 1 : 0,
  });

  const dispose = () => {
    close();
    for (const link of warmed.values()) link.remove();
    warmed.clear();
    listeners.clear();
  };

  return {
    mount,
    close,
    promote,
    demote,
    warm,
    stats,
    dispose,
    get state() { return { ...state }; },
    /** Subscribe to state changes; returns an unsubscribe function. */
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

export const STATUS = { IDLE, LOADING, SLOW, READY, ERROR };
