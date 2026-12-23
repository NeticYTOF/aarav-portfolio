// os/wm.js — the window manager.
//
// This is the part of the desktop that has to be right before any of it feels
// like an operating system rather than a stack of cards: a window that cannot
// be dragged is a picture of a window, a window that cannot be moved from the
// keyboard is a window for one hand only, and a window that forgets its
// geometry across a reload is a screensaver with extra steps.
//
// ── what this file owns, and what it deliberately does not ───────────────────
// It owns the DOM: the window elements, their chrome, their grips, and the
// pointer and keyboard behaviour that moves them.
//
// It does NOT own window state. Every question — what is open, which window is
// focused, where does it sit, is it minimised — is answered by js/os/state.js,
// which is the single registry the whole desktop shares. This module reads
// records out of that store and writes changes back into it; it keeps no map of
// its own. Two truths about what is open is the bug that has broken this page
// more than once, and a window manager is exactly the component that would grow
// one by accident, so the map simply is not here.
//
// js/os/a11y.js also knows how to move a window from the keyboard, and it does
// so by writing straight to the element. Rather than fight it, this module
// listens for the `os:geometry` event it dispatches and folds the result back
// into the store — so a window moved by the accessibility layer persists
// exactly like one moved with a mouse.
//
// ── the geometry rules, and why they are the rules they are ──────────────────
//  * A window can never leave the desktop completely. store.clampRect keeps
//    KEEP_VISIBLE pixels of it on screen horizontally and never lets it go
//    above the top edge. Dragging a window off the edge is allowed; losing it
//    is not.
//  * A window can never be resized below MIN_SIZE, from any edge, corner, grip
//    or keyboard step. A 4px window is not a window.
//  * A maximised window is written as an explicit box covering the desktop
//    area, never as `inset:0`, so the taskbar stays reachable and so the
//    geometry that comes back on restore is a real rectangle.
//  * Windows live in exactly one layer, which lives in exactly one place.
//    Nothing mounts a window inside another window's body, so nesting is
//    structurally impossible rather than merely discouraged.

import { EVENTS, MIN_SIZE, KEEP_VISIBLE, clampRect, sameRect } from './state.js';

// ── constants ────────────────────────────────────────────────────────────────

/** The eight resize grips, in the order they are appended to a window. */
const EDGES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

/**
 * How far the pointer must travel before a click is read as a drag. Without it
 * a window jumps by two pixels on every click of its own titlebar, which reads
 * as the window being loose rather than the hand being imprecise.
 */
const DRAG_SLOP = 3;

/** Pixels per arrow-key press, and per Shift-arrow press. */
const KEY_STEP = 24;
const KEY_STEP_FAST = 1;

/** Where a new window lands when nothing else is known. */
const FALLBACK_SIZE = { width: 900, height: 620 };

/** Cascade step, so ten windows opened in a row do not stack exactly. */
const CASCADE_STEP = 26;

// ── small helpers ────────────────────────────────────────────────────────────

const isEl = (v) => !!v && typeof v === 'object' && v.nodeType === 1;
const clamp = (v, lo, hi) => (hi < lo ? lo : Math.min(Math.max(v, lo), hi));
const round = (n) => Math.round(n);

/** Element factory. `attrs.class` and `attrs.text` are special-cased. */
function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c) node.append(c);
  return node;
}

// ── the manager ──────────────────────────────────────────────────────────────

/**
 * Build a window manager.
 *
 * `ctx` fields may all be absent. With no store the manager keeps its windows
 * in memory for the life of the page; with no apps registry it draws windows
 * that hold nothing; with no a11y layer it listens for geometry events anyway,
 * because the event may come from anywhere. A window manager that refuses to
 * start is not a graceful degradation, it is no desktop.
 *
 * @param {object} ctx
 * @returns {object} the wm api
 */
export function createWindowManager(ctx = {}) {
  const doc = ctx.doc ?? ctx.root?.ownerDocument ?? document;
  const bus = ctx.bus ?? null;
  const store = ctx.store ?? null;
  const apps = ctx.apps ?? null;
  const a11y = ctx.a11y ?? null;

  // Windows only ever live in here. One layer, one parent, no nesting.
  let layer = null;

  /** id -> window element. A DOM index, not a state index. */
  const nodes = new Map();

  /** id -> teardown for whatever app is inside the body. */
  const mounted = new Map();

  /** The drag/resize in progress, or null. Exactly one can exist at a time. */
  let gesture = null;

  /** Bumped whenever a window opens, so a new one is never placed on top. */
  let opened = 0;

  /** Where focus was before a window took it, so closing can put it back. */
  let returnFocus = null;

  let destroyed = false;

  // Reduced motion has two independent mechanisms and this honours both.
  //   * the media query is the real user preference, and it is also what
  //     css/os/*.css keys on, so the stylesheet and the script can never
  //     disagree about it;
  //   * [data-reduce-motion] is the in-OS manual override — the settings toggle
  //     and the test hook — which must work when the OS preference says
  //     otherwise, and which is how motion gets forced off in a harness.
  // Either one true means the same thing here: no animation, states still land.
  const reducedMotion = () => {
    if (typeof ctx.reducedMotion === 'function') return !!ctx.reducedMotion();
    if (doc.documentElement?.hasAttribute?.('data-reduce-motion')) return true;
    return !!doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  };

  const say = (text) => {
    if (!text) return;
    try {
      if (typeof ctx.announce === 'function') ctx.announce(text);
      else bus?.emit?.('a11y:announce', { text });
    } catch { /* an announcer that throws must not break a window move */ }
  };

  // ── the desktop area ──────────────────────────────────────────────────────
  //
  // Every bound is measured from the layer rather than from the viewport: the
  // desktop frame sits inside a page with a header above it, and a window
  // clamped to window.innerHeight would sit under the fold.

  const bounds = () => {
    const host = layer ?? findLayerParent();
    if (!isEl(host)) {
      const view = doc.defaultView ?? window;
      return { width: view.innerWidth || 1024, height: view.innerHeight || 768 };
    }
    const r = host.getBoundingClientRect();
    return {
      width: Math.max(1, round(host.clientWidth || r.width)),
      height: Math.max(1, round(host.clientHeight || r.height)),
    };
  };

  /**
   * The element windows are placed inside.
   *
   * There is one window layer per document, ever, and a second manager adopts
   * it rather than creating a rival: two layers would mean two elements per
   * window id, and the taskbar's peek — which looks a window up by
   * `data-window-id` — would measure whichever one the query happened to find
   * first. Re-mounting is a real thing (integration mounts, then a test
   * mounts), so it has to land on the same layer.
   */
  function ensureLayer() {
    if (layer?.isConnected) return layer;

    const existing = findLayerParent()?.querySelector?.('[data-window-layer]')
      ?? doc.querySelector('[data-window-layer]');
    if (isEl(existing)) {
      layer = existing;
      return layer;
    }

    const host = findLayerParent() ?? doc.body;
    layer = doc.createElement('div');
    layer.className = 'win-layer';
    layer.setAttribute('data-window-layer', '');
    layer.setAttribute('aria-label', 'Windows');
    Object.assign(layer.style, {
      position: 'absolute',
      inset: '0',
      // The layer must not eat clicks meant for the wallpaper or the icons;
      // each window opts itself back in.
      pointerEvents: 'none',
    });
    host.append(layer);
    return layer;
  }

  /**
   * Where the layer belongs. The desktop frame if the page has one, otherwise
   * the OS root, otherwise the body — in that order, so a window is never
   * parented to something that is not the screen.
   */
  function findLayerParent() {
    const candidates = [
      ctx.root?.querySelector?.('[data-frame]'),
      ctx.root?.querySelector?.('.frame'),
      ctx.root,
      doc.querySelector('[data-os-root] [data-frame]'),
      doc.querySelector('[data-frame]'),
      doc.querySelector('.frame'),
      doc.querySelector('[data-os-root]'),
      doc.getElementById('os-desktop'),
      doc.body,
    ];
    for (const c of candidates) if (isEl(c)) return c;
    return null;
  }

  // ── reading state ─────────────────────────────────────────────────────────

  /** Every window, contract shape. Delegates to the store; never caches. */
  const list = () => {
    try {
      const out = store?.windows?.();
      if (Array.isArray(out)) return out;
    } catch { /* a store that throws must not empty the desktop */ }
    return [];
  };

  const record = (id) => {
    if (id == null) return null;
    try {
      return store?.window?.(String(id)) ?? null;
    } catch {
      return null;
    }
  };

  const zOrder = () => {
    try {
      const z = store?.zOrder?.();
      if (Array.isArray(z)) return z.map(String);
    } catch { /* fall through */ }
    return list().map((w) => w.id);
  };

  const focusedId = () => {
    try {
      const id = store?.focusedId?.();
      return id == null ? null : String(id);
    } catch {
      return null;
    }
  };

  /**
   * The size floor for one window. An app may ask for more than the bare
   * minimum, but never for less than the minimum that keeps a titlebar, a
   * traffic light and some content on screen at once.
   */
  const minFor = (rec) => ({
    width: Math.max(MIN_SIZE.width, Number(rec?.minWidth) || 0),
    height: Math.max(MIN_SIZE.height, Number(rec?.minHeight) || 0),
  });

  /** Clamp a rect for this window against the live desktop area. */
  const bounded = (rect, rec) => {
    const min = minFor(rec);
    const wanted = {
      x: Number(rect.x) || 0,
      y: Number(rect.y) || 0,
      width: Math.max(min.width, Number(rect.width) || min.width),
      height: Math.max(min.height, Number(rect.height) || min.height),
    };
    const box = clampRect(wanted, bounds());
    return {
      x: box.x,
      y: box.y,
      width: Math.max(min.width, box.width),
      height: Math.max(min.height, box.height),
    };
  };

  /**
   * Keep a window's titlebar reachable after a drag. clampRect already refuses
   * to strand a window; this additionally keeps the bar itself on screen, which
   * is the part a user has to be able to grab to get the window back.
   */
  const reachable = (rect, rec) => {
    const min = minFor(rec);
    const box = bounds();
    const barH = Math.min(48, rect.height);
    return {
      ...rect,
      width: Math.max(min.width, rect.width),
      height: Math.max(min.height, rect.height),
      // The right edge is allowed to go past the screen — a window wider than
      // the display is fine, and forcing it narrower would break layouts.
      x: clamp(rect.x, KEEP_VISIBLE - rect.width, box.width - KEEP_VISIBLE),
      y: clamp(rect.y, 0, Math.max(0, box.height - barH)),
    };
  };

  // ── writing state ─────────────────────────────────────────────────────────

  const update = (id, patch) => {
    try {
      return store?.updateWindow?.(String(id), patch) ?? null;
    } catch {
      return null;
    }
  };

  // ── placement ─────────────────────────────────────────────────────────────

  /**
   * The box a window should open at: the app's own default, shifted along the
   * cascade so a second window does not land exactly on the first.
   */
  const placeFor = (opts = {}, seed = 0) => {
    const box = bounds();
    const min = { width: MIN_SIZE.width, height: MIN_SIZE.height };
    let width = Number(opts.width) || FALLBACK_SIZE.width;
    let height = Number(opts.height) || FALLBACK_SIZE.height;
    const maxW = Math.max(min.width, box.width - 16);
    const maxH = Math.max(min.height, box.height - 16);
    width = Math.min(Math.max(width, min.width), maxW);
    height = Math.min(Math.max(height, min.height), maxH);

    if (Number.isFinite(opts.x)) return { x: opts.x, y: opts.y ?? 0, width, height };
    if (seed > 0) {
      const step = (seed % 7) * CASCADE_STEP;
      return { x: step, y: step, width, height };
    }
    // Centre on first open, which is where a window belongs when nothing has
    // been said about where it goes.
    return {
      x: Math.round((box.width - width) / 2),
      y: Math.round((box.height - height) / 2.6),
      width,
      height,
    };
  };

  /** The desktop area, as a box. What a maximised window occupies. */
  const desktopBox = () => {
    const box = bounds();
    return { x: 0, y: 0, width: box.width, height: box.height };
  };

  // ── building a window ─────────────────────────────────────────────────────

  const LIGHTS = [
    { act: 'close', label: 'Close' },
    { act: 'minimize', label: 'Minimise' },
    { act: 'maximize', label: 'Maximise' },
  ];

  /**
   * Assemble one window element. Everything the stylesheet and the accessibility
   * layer are contracted to find is emitted here, in one place, so a window can
   * never be half-built.
   */
  function buildNode(id, rec) {
    const win = el('section', {
      class: 'win',
      'data-window': '',
      'data-window-id': id,
      role: 'dialog',
      'aria-modal': 'false',
      'aria-label': rec.title || 'Window',
    });

    const lights = el(
      'span',
      { class: 'win__lights', 'aria-hidden': 'false' },
      LIGHTS.map(({ act, label }) =>
        el('button', {
          type: 'button',
          class: 'win__light',
          'data-act': act,
          'aria-label': label,
          title: label,
        }),
      ),
    );

    const icon = el('span', { class: 'win__icon', 'aria-hidden': 'true' });
    const title = el('b', { class: 'win__title', 'data-window-title': '', text: rec.title || '' });
    const sub = el('span', { class: 'win__sub', text: '' });
    const actions = el('span', { class: 'win__actions' });

    const bar = el(
      'div',
      {
        class: 'win__bar',
        // Focusable so the window can be moved with no pointer at all. Marking
        // it already-afforded keeps js/os/a11y.js from re-assigning tabindex
        // and taking keyboard move away again.
        'data-a11y-afforded': '',
        tabindex: '0',
        role: 'group',
        'aria-label': `${rec.title || 'Window'}. Arrow keys move this window, Shift plus arrow keys resize it, Enter or F toggles maximise, M minimises, Escape closes.`,
      },
      [lights, icon, el('span', { class: 'win__titles' }, [title, sub]), actions],
    );

    const body = el('div', { class: 'win__body', 'data-window-body': '' });

    const grips = EDGES.map(buildGrip);

    // Grips last, so their absolutely-positioned boxes sit above the body and
    // the window's own content cannot swallow a resize that started on its edge.
    win.append(bar, body, ...grips);
    Object.assign(win.style, { pointerEvents: 'auto' });
    return win;
  }

  const edgeName = (edge) =>
    ({ n: 'top', s: 'bottom', e: 'right', w: 'left',
       ne: 'top right', nw: 'top left', se: 'bottom right', sw: 'bottom left' })[edge] ?? edge;

  // ── painting one window from its record ───────────────────────────────────

  /**
   * Write a record onto its element. Called on every change, so it must be
   * idempotent and must not touch anything the app owns inside the body.
   */
  function paint(rec) {
    if (!rec) return;
    const node = nodes.get(rec.id);
    if (!node) return;

    // One geometry, one source. `rect` is the record's real box — for a
    // maximised window that IS the desktop box, because maximising writes it
    // there rather than relying on a flag the stylesheet cannot act on.
    const r = rec.rect ?? { x: 0, y: 0, width: 0, height: 0 };

    // Geometry arrives as custom properties for the stylesheet and as inline
    // left/top/width/height for anything reading computed style. Both are
    // written from the same four numbers so they cannot disagree.
    node.style.setProperty('--x', `${round(r.x)}px`);
    node.style.setProperty('--y', `${round(r.y)}px`);
    node.style.setProperty('--w', `${round(r.width)}px`);
    node.style.setProperty('--h', `${round(r.height)}px`);
    node.style.left = `${round(r.x)}px`;
    node.style.top = `${round(r.y)}px`;
    node.style.width = `${round(r.width)}px`;
    node.style.height = `${round(r.height)}px`;
    node.dataset.x = String(round(r.x));
    node.dataset.y = String(round(r.y));
    node.dataset.w = String(round(r.width));
    node.dataset.h = String(round(r.height));

    node.classList.toggle('is-focused', !!rec.focused);
    node.dataset.focused = rec.focused ? 'true' : 'false';
    node.classList.toggle('is-maximized', rec.state === 'maximized');
    node.dataset.maximized = rec.state === 'maximized' ? 'true' : 'false';
    node.classList.toggle('is-minimized', rec.state === 'minimized');
    node.dataset.minimized = rec.state === 'minimized' ? 'true' : 'false';

    // A minimised window cannot be the keyboard's destination; the taskbar is.
    node.setAttribute('aria-hidden', rec.state === 'minimized' ? 'true' : 'false');

    const title = node.querySelector('.win__title');
    if (title && title.textContent !== rec.title) title.textContent = rec.title || '';
    if (rec.title) node.setAttribute('aria-label', rec.title);

    const iconHost = node.querySelector('.win__icon');
    if (iconHost && rec.icon && iconHost.dataset.icon !== rec.icon) {
      iconHost.dataset.icon = rec.icon;
      iconHost.innerHTML = rec.icon;
    }

    const light = node.querySelector('.win__light[data-act="maximize"]');
    if (light) {
      const label = rec.state === 'maximized' ? 'Restore' : 'Maximise';
      light.setAttribute('aria-label', label);
      light.title = label;
      light.setAttribute('aria-pressed', rec.state === 'maximized' ? 'true' : 'false');
    }
    const min = node.querySelector('.win__light[data-act="minimize"]');
    if (min) min.setAttribute('aria-pressed', rec.state === 'minimized' ? 'true' : 'false');

    // Non-resizable windows say so instead of offering a grip that does nothing.
    const resizable = rec.resizable !== false;
    node.querySelectorAll('.win__grip').forEach((g) => {
      g.hidden = !resizable;
      g.tabIndex = resizable ? 0 : -1;
    });

    applyStack();
  }

  /**
   * z-order from the store, written as inline z-index. The stylesheet only has
   * two steps (resting and focused) which cannot order five windows, so the
   * actual order comes from here — the same order the taskbar renders.
   */
  function applyStack() {
    const z = zOrder();
    const base = Number(getComputedStyle(doc.documentElement).getPropertyValue('--z-win')) || 20;
    z.forEach((id, i) => {
      const node = nodes.get(id);
      if (node) node.style.zIndex = String(base + i);
    });
  }

  /** Reconcile every element against every record. One pass, always correct. */
  function sync() {
    if (destroyed) return;
    ensureLayer();
    const records = list();
    const live = new Set(records.map((r) => r.id));

    // Remove windows the store no longer knows about.
    for (const [id, node] of nodes) {
      if (live.has(id)) continue;
      teardown(id);
      node.classList.add('is-closing');
      const drop = () => {
        node.style.transition = 'none';
        node.remove();
      };
      if (reducedMotion()) drop();
      else window.setTimeout(drop, 180);
    }

    for (const rec of records) {
      // Adopt before building. A window element already in the layer for this
      // id — left by a previous mount — is the same window, not a second copy.
      // `data-window-id` is the contract's own handle, so finding it here is
      // how two mounts over one store end up sharing one DOM rather than
      // painting the taskbar's peek against whichever copy came first.
      if (!nodes.has(rec.id)) adopt(rec.id);
      if (!nodes.has(rec.id)) mount(rec);
      paint(rec);
    }
    applyStack();
  }

  /** Take ownership of an element a previous mount left in the layer. */
  function adopt(id) {
    const parent = ensureLayer();
    const found = Array.from(parent.children).find(
      (n) => n.dataset?.windowId === String(id),
    );
    if (!found) return null;
    nodes.set(String(id), found);
    found.style.pointerEvents = 'auto';
    // Behaviour is re-wired, never re-rendered: an adopted body already holds
    // a live world, and replacing it would refetch the whole site.
    wireChrome(String(id), found);
    if (!found.querySelector('.win__grip')) found.append(...EDGES.map(buildGrip));
    return found;
  }

  /** One resize grip. Split out so an adopted window can be topped up. */
  function buildGrip(edge) {
    return el('div', {
      class: 'win__grip',
      'data-edge': edge,
      // A grip you can reach is a grip you can operate. No role, no name: the
      // focus ring is the whole affordance.
      tabindex: '0',
      'aria-label': `Resize from the ${edgeName(edge)}`,
    });
  }

  /** Create the element for a record and fill its body. */
  function mount(rec) {
    const node = buildNode(rec.id, rec);
    nodes.set(rec.id, node);
    ensureLayer().append(node);

    if (!reducedMotion()) {
      node.classList.add('is-opening');
      window.setTimeout(() => node.classList.remove('is-opening'), 220);
    }

    wireChrome(rec.id, node);
    fillBody(rec.id, rec);
    return node;
  }

  /**
   * Render the app into `.win__body`. Never onto the root: app padding and
   * window padding cannot fight if the app is strictly inside the body.
   */
  function fillBody(id, rec) {
    const node = nodes.get(id);
    const body = node?.querySelector('.win__body');
    if (!body) return;
    if (mounted.has(id)) return;

    let handle = null;
    try {
      handle = apps?.render?.(rec.appId, body) ?? null;
    } catch (err) {
      // An app that fails to render gets a message, not a blank rectangle.
      body.append(el('p', { class: 'win__error', text: `${rec.title || 'This app'} could not start.` }));
      console.warn('[os/wm] app render failed', rec.appId, err);
    }
    mounted.set(id, { handle, body });
  }

  /** Let the app tear itself down and drop its DOM. */
  function teardown(id) {
    const rec = mounted.get(id);
    if (rec) {
      try { rec.handle?.destroy?.(); } catch { /* teardown cannot be allowed to block */ }
      rec.body?.replaceChildren();
      mounted.delete(id);
    }
    const node = nodes.get(id);
    if (node) {
      try { releaseGesture(node); } catch { /* already gone */ }
      nodes.delete(id);
    }
  }

  // ── the actions ───────────────────────────────────────────────────────────

  /**
   * Open an app.
   *
   * Re-opening an app that is already open raises the window it already has
   * instead of making a second one — the behaviour the store already enforces
   * for singletons, and the reason a launcher can be clicked twice without
   * producing a mess.
   *
   * @param {string} appId  a slug from worlds.js, or `sys:*`
   * @param {object} [opts] title, icon, width, height, x, y, force
   * @returns {object|null} the window record in contract shape
   */
  function open(appId, opts = {}) {
    const app = typeof appId === 'object' && appId ? appId : String(appId ?? '');
    if (!app) return null;

    const id = String(opts.id ?? app);
    const rect = opts.rect ?? placeFor(opts, opened);
    const spec = {
      id,
      appId: typeof appId === 'object' ? (appId.id ?? appId.appId ?? app) : app,
      title: opts.title ?? (typeof appId === 'object' ? appId.name : '') ?? '',
      icon: opts.icon ?? null,
      rect,
      resizable: opts.resizable !== false,
      closable: opts.closable !== false,
      singleton: opts.singleton !== false,
      minWidth: opts.minWidth,
      minHeight: opts.minHeight,
    };

    let rec;
    try {
      rec = store?.openWindow?.(spec, { force: opts.force === true });
    } catch (err) {
      console.warn('[os/wm] open failed', id, err);
      return null;
    }
    if (!rec) {
      // No store at all. A window manager with no registry still has to be able
      // to show a window, or a page with a degraded boot has no desktop at all.
      rec = { ...spec, state: 'open', focused: true, rect };
    }

    opened += 1;
    focus(id);
    sync();
    const next = record(id) ?? rec;
    say(`${next.title || 'Window'} opened.`);
    return next;
  }

  /** Close a window, restoring focus to whatever had it before. */
  function close(id) {
    if (id == null) return null;
    const key = String(id);
    const rec = record(key);
    if (!rec) return null;
    // Where focus came from is already recorded by focus(); this only has to
    // make sure the desktop is the fallback if the closing window was the only
    // one. The store reflows focus to the next window on its own.
    if (rec.focused) returnFocus = returnFocus ?? null;
    try {
      store?.closeWindow?.(key);
    } catch { /* the sync below removes the element either way */ }
    sync();

    const after = focusedId();
    if (after && after !== key) {
      const node = nodes.get(after);
      node?.querySelector('.win__bar')?.focus?.({ preventScroll: true });
    } else {
      restoreFocus();
    }
    say(`${rec.title || 'Window'} closed.`);
    return rec;
  }

  /** Put focus back where it was before a window took it. */
  function restoreFocus() {
    const target = returnFocus;
    returnFocus = null;
    if (isEl(target) && target.isConnected) {
      target.focus?.({ preventScroll: true });
      return;
    }
    ctx.root?.focus?.({ preventScroll: true });
  }

  /**
   * Focus a window: raise it, un-minimise it, and move the DOM focus to its
   * titlebar so the keyboard goes where the eyes went.
   */
  function focus(id, { moveDomFocus = true } = {}) {
    if (id == null) return null;
    const key = String(id);
    if (!record(key)) return null;

    const active = doc.activeElement;
    if (!nodes.has(key) || !nodes.get(key)?.contains(active)) {
      const inWindow = active?.closest?.('[data-window-id]');
      if (isEl(inWindow)) returnFocus = active;
    }

    try {
      store?.focusWindow?.(key);
    } catch { /* a store that throws must not strand the pointer */ }
    sync();

    if (moveDomFocus) {
      const node = nodes.get(key);
      const bar = node?.querySelector('.win__bar');
      if (isEl(bar) && doc.activeElement !== bar) bar.focus({ preventScroll: true });
    }
    return record(key);
  }

  /** Minimise, restore, or flip. */
  function minimize(id, force) {
    if (id == null) return null;
    const key = String(id);
    const rec = record(key);
    if (!rec) return null;
    const want = force == null ? rec.state !== 'minimized' : !!force;
    try {
      if (typeof store?.toggleMinimize === 'function') store.toggleMinimize(key, want);
      else update(key, { minimized: want });
    } catch { /* fall through to the sync */ }
    sync();

    if (want) {
      say(`${rec.title || 'Window'} minimised.`);
      // Focus has to go somewhere real. The topmost remaining window, or the
      // desktop, so the keyboard is never left inside an invisible window.
      const next = [...zOrder()].reverse().find((x) => record(x)?.state !== 'minimized');
      if (next) focus(next);
      else restoreFocus();
    } else {
      focus(key);
      say(`${rec.title || 'Window'} restored.`);
    }
    return record(key);
  }

  /**
   * Maximise, restore, or flip.
   *
   * Maximise writes the desktop box explicitly rather than `inset:0`, so the
   * taskbar stays reachable and so restore has a real rectangle to return to.
   */
  function toggleMaximize(id, force) {
    if (id == null) return null;
    const key = String(id);
    const rec = record(key);
    if (!rec) return null;
    const want = force == null ? rec.state !== 'maximized' : !!force;

    // Maximising writes the desktop box into the window's own rect as well as
    // raising the flag. The flag alone is not enough: the stylesheet
    // deliberately owns no geometry, so a flag with an unchanged rect is a
    // window that claims to be maximised and is not. The store records the
    // pre-maximise rect as restoreRect, and restores it when maximized goes
    // back to false, so restore is a real rectangle rather than a guess.
    update(key, want ? { maximized: true, rect: desktopBox() } : { maximized: false });
    sync();

    say(want ? `${rec.title || 'Window'} maximised.` : `${rec.title || 'Window'} restored.`);
    return record(key);
  }

  /** Move a window by a delta, in CSS pixels. No-op on an unknown id. */
  function move(id, dx, dy) {
    const key = String(id);
    const rec = record(key);
    if (!rec) return null;
    // Moving a maximised window restores it first. Clearing `maximized` and
    // setting `rect` in one patch would lose the move — the store puts
    // restoreRect back over it — so the restore happens first and the delta is
    // applied to whatever box comes back.
    if (rec.state === 'maximized') update(key, { maximized: false });
    const now = record(key) ?? rec;
    const want = reachable(
      { ...now.rect, x: now.rect.x + (Number(dx) || 0), y: now.rect.y + (Number(dy) || 0) },
      now,
    );
    update(key, { rect: want });
    sync();
    return record(key);
  }

  /** Resize a window by a delta. Clamped at the app's minimum, never below it. */
  function resizeBy(id, dw, dh) {
    const key = String(id);
    const rec = record(key);
    if (!rec) return null;
    const min = minFor(rec);
    const want = {
      ...rec.rect,
      width: Math.max(min.width, rec.rect.width + (Number(dw) || 0)),
      height: Math.max(min.height, rec.rect.height + (Number(dh) || 0)),
    };
    update(key, { rect: bounded(want, rec) });
    sync();
    return record(key);
  }

  /** Snap to a desktop edge, or maximise. `side` is left|right|top|bottom|max. */
  function snap(id, side) {
    const key = String(id);
    const rec = record(key);
    if (!rec) return null;
    if (side === 'max') return toggleMaximize(key, true);

    const box = bounds();
    const min = minFor(rec);
    let rect;
    switch (side) {
      case 'left':
        rect = { x: 0, y: 0, width: Math.round(box.width / 2), height: box.height };
        break;
      case 'right':
        rect = { x: Math.round(box.width / 2), y: 0, width: Math.round(box.width / 2), height: box.height };
        break;
      case 'top':
        rect = { x: 0, y: 0, width: box.width, height: Math.round(box.height / 2) };
        break;
      case 'bottom':
        rect = { x: 0, y: Math.round(box.height / 2), width: box.width, height: Math.round(box.height / 2) };
        break;
      default:
        return record(key);
    }
    rect.width = Math.max(min.width, rect.width);
    rect.height = Math.max(min.height, rect.height);
    update(key, { rect, maximized: false });
    sync();
    return record(key);
  }

  /** Raise, lower, or step through the stack. Used by the taskbar and Alt+Tab. */
  function raise(id) {
    const key = String(id);
    if (!record(key)) return null;
    try { store?.raiseWindow?.(key); } catch { /* sync still repaints */ }
    sync();
    return record(key);
  }

  function lower(id) {
    const key = String(id);
    if (!record(key)) return null;
    try { store?.lowerWindow?.(key); } catch { /* sync still repaints */ }
    sync();
    return record(key);
  }

  /**
   * Step to the next or previous window in the stack, skipping minimised ones,
   * because cycling to a window nobody can see is not cycling.
   */
  function cycle(dir = 1) {
    const order = zOrder().filter((id) => record(id)?.state !== 'minimized');
    if (order.length < 2) {
      const only = order[0];
      if (only) focus(only);
      return only ? record(only) : null;
    }
    const step = ((dir < 0 ? -1 : 1) + order.length) % order.length;
    const next = order[step];
    focus(next);
    return record(next);
  }

  // ── pointer: drag and resize ──────────────────────────────────────────────

  const isDragging = () => !!gesture;

  /** Pointer position in desktop coordinates, correcting for a scaled frame. */
  const pointIn = (event) => {
    const node = gesture?.node;
    const host = layer ?? findLayerParent();
    const scale = isEl(node) && node.offsetWidth
      ? (node.getBoundingClientRect().width / node.offsetWidth) || 1
      : 1;
    const origin = isEl(host) ? host.getBoundingClientRect() : { left: 0, top: 0 };
    return {
      x: (event.clientX - origin.left) / scale,
      y: (event.clientY - origin.top) / scale,
    };
  };

  function beginGesture(node, event, kind, edge) {
    if (gesture) releaseGesture(node);
    const rec = record(node.dataset.windowId);
    if (!rec) return;
    // Dragging a maximised window un-maximises it and grabs it by the titlebar,
    // which is what every desktop does and the only way a maximised window can
    // be moved without first restoring it.
    let origin = { ...rec.rect };
    if (kind === 'move' && rec.state === 'maximized') {
      // The window un-maximises under the cursor and keeps the size it had
      // before, so grabbing a maximised window does not also resize it.
      const box = bounds();
      const grabRatio = origin.width > 0
        ? (event.clientX - node.getBoundingClientRect().left) / Math.max(1, node.offsetWidth)
        : 0.5;
      const held = rec.restoreRect ?? {
        ...origin,
        width: Math.round(origin.width * 0.7),
        height: Math.round(origin.height * 0.7),
      };
      const width = round(clamp(held.width || origin.width, minFor(rec).width, Math.max(minFor(rec).width, box.width - 16)));
      const height = round(clamp(held.height || origin.height, minFor(rec).height, Math.max(minFor(rec).height, box.height - 16)));
      const here = pointIn(event);
      origin = {
        x: round(clamp(here.x - width * grabRatio, KEEP_VISIBLE - width, Math.max(KEEP_VISIBLE, box.width - KEEP_VISIBLE))),
        y: round(clamp(here.y - 12, 0, Math.max(0, box.height - 48))),
        width,
        height,
      };
      // Two patches, in this order, and the order is the whole trick: clearing
      // `maximized` makes the store put restoreRect back into rect, so the new
      // restoreRect has to be in place before that happens or the window
      // snaps to where it was maximised from instead of under the cursor.
      update(rec.id, { restoreRect: origin });
      update(rec.id, { maximized: false });
      sync();
    }
    gesture = {
      kind,
      edge,
      id: node.dataset.windowId,
      node,
      pointerId: event.pointerId,
      start: pointIn(event),
      origin,
      moved: false,
      cursor: edge ? cursorFor(edge) : null,
    };
    node.classList.add(kind === 'move' ? 'is-dragging' : 'is-resizing');
    node.dataset.dragging = kind === 'move' ? 'true' : 'false';
    node.dataset.resizing = kind === 'resize' ? 'true' : 'false';
    node.setPointerCapture?.(event.pointerId);
    // A drag must not also select the title text, and must not start a text
    // selection the user cannot see themselves cancel.
    event.preventDefault();
    focus(node.dataset.windowId, { moveDomFocus: false });
  }

  const cursorFor = (edge) =>
    ({ n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize',
       ne: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize', sw: 'nesw-resize' })[edge] ?? 'default';

  function onGestureMove(event) {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const p = pointIn(event);
    const dx = p.x - gesture.start.x;
    const dy = p.y - gesture.start.y;
    if (!gesture.moved && Math.hypot(dx, dy) < DRAG_SLOP) return;
    gesture.moved = true;

    const rec = record(gesture.id);
    if (!rec) return releaseGesture(gesture.node);

    let rect;
    if (gesture.kind === 'move') {
      rect = reachable(
        { ...gesture.origin, x: gesture.origin.x + dx, y: gesture.origin.y + dy },
        rec,
      );
    } else {
      rect = resizeFrom(gesture.origin, gesture.edge, dx, dy, rec);
    }
    // Painted straight to the element during the gesture so the window tracks
    // the pointer; the store is updated on release so a drag is not a
    // persistence write sixty times a second.
    applyRect(gesture.node, rect);
    gesture.last = rect;
  }

  /** The rect a resize from one edge or corner produces. */
  function resizeFrom(origin, edge, dx, dy, rec) {
    const min = minFor(rec);
    let { x, y, width, height } = origin;

    if (edge.includes('e')) width = Math.max(min.width, origin.width + dx);
    if (edge.includes('s')) height = Math.max(min.height, origin.height + dy);
    if (edge.includes('w')) {
      const w = Math.max(min.width, origin.width - dx);
      x = origin.x + (origin.width - w);
      width = w;
    }
    if (edge.includes('n')) {
      const h = Math.max(min.height, origin.height - dy);
      y = origin.y + (origin.height - h);
      height = h;
    }

    // A corner dragged past the opposite edge would invert the window; the
    // minimum above is what stops it. Then the resized window is held to the
    // same rule a dragged one is: its titlebar must stay on the screen.
    const box = bounds();
    const clamped = bounded({ x, y, width, height }, rec);
    return {
      ...clamped,
      x: clamp(clamped.x, KEEP_VISIBLE - clamped.width, Math.max(KEEP_VISIBLE, box.width - KEEP_VISIBLE)),
      y: clamp(clamped.y, 0, Math.max(0, box.height - 48)),
    };
  }

  /** Write geometry to an element only. */
  function applyRect(node, rect) {
    node.style.left = `${round(rect.x)}px`;
    node.style.top = `${round(rect.y)}px`;
    node.style.width = `${round(rect.width)}px`;
    node.style.height = `${round(rect.height)}px`;
    node.style.setProperty('--x', `${round(rect.x)}px`);
    node.style.setProperty('--y', `${round(rect.y)}px`);
    node.style.setProperty('--w', `${round(rect.width)}px`);
    node.style.setProperty('--h', `${round(rect.height)}px`);
    node.dataset.x = String(round(rect.x));
    node.dataset.y = String(round(rect.y));
    node.dataset.w = String(round(rect.width));
    node.dataset.h = String(round(rect.height));
  }

  function releaseGesture(node) {
    if (!gesture) return;
    const g = gesture;
    gesture = null;
    try { g.node.releasePointerCapture?.(g.pointerId); } catch { /* already released */ }
    g.node.classList.remove('is-dragging', 'is-resizing');
    g.node.dataset.dragging = 'false';
    g.node.dataset.resizing = 'false';
    if (g.cursor && doc.body) doc.body.style.cursor = '';

    if (g.moved && g.last) {
      const rec = record(g.id);
      const final = g.kind === 'move'
        ? reachable(g.last, rec)
        : bounded(g.last, rec);
      update(g.id, { rect: final });
      sync();
      if (g.kind === 'move') {
        say(`${rec?.title || 'Window'} moved to ${round(final.x)}, ${round(final.y)}.`);
      } else {
        say(`Resized to ${round(final.width)} by ${round(final.height)} pixels.`);
      }
    } else if (node) {
      paint(record(g.id) ?? {});
    }
  }

  // ── pointer: chrome ───────────────────────────────────────────────────────

  function wireChrome(id, node) {
    const bar = node.querySelector('.win__bar');
    if (bar) {
      bar.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        // Buttons inside the titlebar are buttons, not drag handles.
        if (e.target.closest('button, a, input, select, textarea')) return;
        beginGesture(node, e, 'move');
      });
      bar.addEventListener('dblclick', (e) => {
        if (e.target.closest('button, a, input, select, textarea')) return;
        toggleMaximize(id);
      });
      bar.addEventListener('keydown', (e) => onBarKey(e, id, node));
      bar.addEventListener('keyup', (e) => {
        if (e.key === ' ' || e.key === 'Enter') e.preventDefault();
      });
    }

    node.querySelectorAll('.win__grip').forEach((grip) => {
      grip.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        beginGesture(node, e, 'resize', grip.dataset.edge);
      });
      grip.addEventListener('keydown', (e) => onGripKey(e, id));
    });

    node.querySelectorAll('.win__light').forEach((light) => {
      light.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = light.dataset.act;
        if (act === 'close') close(id);
        else if (act === 'minimize') minimize(id, true);
        else if (act === 'maximize') toggleMaximize(id);
      });
    });

    // Click-to-focus: anywhere in the window raises it, so the topmost window
    // is the one the pointer is over and the one the keyboard is aimed at.
    node.addEventListener('pointerdown', () => {
      const rec = record(id);
      if (rec && !rec.focused) focus(id, { moveDomFocus: false });
    }, true);

    // Clicking inside a minimised window is not a thing, but if it happens the
    // window must come back rather than swallow the click.
    node.addEventListener('click', () => {
      const rec = record(id);
      if (rec?.state === 'minimized') minimize(id, false);
    });

    node.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !e.target.closest('button, a, input, select, textarea')) {
        e.preventDefault();
        close(id);
      }
    });
  }

  /**
   * Keyboard window control from the titlebar. A window that can only be dragged
   * with a mouse is not a window, it is a picture of one.
   */
  function onBarKey(event, id, node) {
    const rec = record(id);
    if (!rec) return;
    const step = event.shiftKey ? KEY_STEP_FAST : KEY_STEP;
    const key = event.key;

    const ARROWS = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    };

    // Alt+Arrow is the accessibility layer's shortcut (see js/os/a11y.js), which
    // writes geometry directly and dispatches os:geometry. Let it through
    // untouched so there is one handler, not two fighting over one keystroke.
    const arrow = ARROWS[key];
    if (arrow && !event.altKey) {
      event.preventDefault();
      if (event.shiftKey) {
        const min = minFor(rec);
        update(id, {
          rect: bounded(
            {
              ...rec.rect,
              width: Math.max(min.width, rec.rect.width + arrow[0] * step),
              height: Math.max(min.height, rec.rect.height + arrow[1] * step),
            },
            rec,
          ),
        });
        sync();
      } else {
        update(id, { rect: reachable({ ...rec.rect, x: rec.rect.x + arrow[0] * step, y: rec.rect.y + arrow[1] * step }, rec) });
        sync();
      }
      announceGeometry(rec.id, key);
      return;
    }

    if (key === 'Enter' || key === 'f' || key === 'F') {
      event.preventDefault();
      toggleMaximize(id);
      return;
    }
    if (key === 'm' || key === 'M') {
      event.preventDefault();
      minimize(id);
      return;
    }
    if (key === 'Escape') {
      event.preventDefault();
      close(id);
      return;
    }
    if (key === 'Home') {
      event.preventDefault();
      node.scrollIntoView?.({ block: 'nearest' });
    }
  }

  /** Keyboard resize from a grip. Arrow direction depends on which edge. */
  function onGripKey(event, id) {
    const rec = record(id);
    if (!rec) return;
    const edge = event.currentTarget.dataset.edge;
    const step = event.shiftKey ? KEY_STEP_FAST : KEY_STEP;
    const DIRS = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    };
    const dir = DIRS[event.key];
    if (!dir) return;
    event.preventDefault();
    // resizeFrom already reads dx as "how far the dragged edge moves right" and
    // dy as "how far it moves down", and handles the west/north edges by
    // moving the origin instead. So the arrow direction is passed through
    // unchanged — reversing it here would double-count, and ArrowRight on a
    // left grip would grow the window instead of shrinking it.
    update(id, { rect: bounded(resizeFrom(rec.rect, edge, dir[0] * step, dir[1] * step, rec), rec) });
    sync();
    announceGeometry(id, event.key);
  }

  let announceTimer = null;
  const announceGeometry = (id) => {
    window.clearTimeout(announceTimer);
    announceTimer = window.setTimeout(() => {
      const rec = record(id);
      if (!rec) return;
      say(`${rec.title || 'Window'} at ${round(rec.rect.x)}, ${round(rec.rect.y)}, ${round(rec.rect.width)} by ${round(rec.rect.height)}.`);
    }, 500);
  };

  // ── global listeners ──────────────────────────────────────────────────────

  function onDocMove(event) {
    if (!gesture) return;
    event.preventDefault();
    onGestureMove(event);
  }

  function onDocUp(event) {
    if (!gesture || (event && event.pointerId !== gesture.pointerId)) return;
    releaseGesture(gesture.node);
  }

  function onDocCancel() {
    if (gesture) releaseGesture(gesture.node);
  }

  /**
   * Escape has to work where the keyboard actually is, and the keyboard is
   * usually inside the world. Same origin, so the handler goes straight into
   * the frame's own document.
   */
  function onInsideFrame(event) {
    if (event.key !== 'Escape') return;
    const frame = event.target;
    const id = frame?.closest?.('[data-window]')?.dataset?.windowId;
    if (!id) return;

    // The world's own document gets first refusal: Escape is a legitimate key
    // in there — it closes menus, exits a full-screen section — and tearing the
    // window down underneath it would deny the world that behaviour. Only if
    // the world did not handle it does the window close.
    let handled = false;
    try {
      frame.contentDocument?.dispatchEvent(
        new frame.contentWindow.CustomEvent('os:escape', { bubbles: true, cancelable: true }),
      );
      handled = frame.contentDocument?.activeElement?.dataset?.osEscape === 'handled';
    } catch { /* cross-origin: nothing to ask, so nothing was handled */ }
    if (handled) return;

    // Otherwise take focus back out of the frame before closing, so the
    // browser is not left pointing into a document that is about to go.
    try {
      const inner = frame.contentDocument?.activeElement;
      if (inner && inner !== frame.contentDocument.body) inner.blur();
    } catch { /* nothing to blur */ }
    close(id);
  }

  function onKeydown(event) {
    if (event.key !== 'Escape') return;
    // Only act if the focused window is the OS's own; a dialog in another
    // module owns Escape while it is open.
    const win = event.target?.closest?.('[data-window][data-window-id]');
    if (!win) return;
    if (event.target.closest('[data-os-escape-owner]')) return;
    close(win.dataset.windowId);
  }

  /**
   * js/os/a11y.js moves windows from the keyboard by writing straight to the
   * element and announcing an `os:geometry` event. Folding that back into the
   * store is what makes an accessibility-driven move persist exactly like a
   * mouse-driven one, and stops the two layers disagreeing about where a
   * window is.
   */
  function onGeometry(event) {
    const win = event.target?.closest?.('[data-window][data-window-id]');
    if (!win || !event.detail) return;
    if (win.classList.contains('is-dragging') || win.classList.contains('is-resizing')) return;
    const id = win.dataset.windowId;
    const rec = record(id);
    if (!rec) return;
    const d = event.detail;
    const rect = bounded(
      { x: Number(d.x) || 0, y: Number(d.y) || 0, width: Number(d.w) || rec.rect.width, height: Number(d.h) || rec.rect.height },
      rec,
    );
    if (rect.x === rec.rect.x && rect.y === rec.rect.y
      && rect.width === rec.rect.width && rect.height === rec.rect.height) return;
    update(id, { rect });
    sync();
  }

  function onResize() {
    try {
      store?.reflowToBounds?.(bounds());
    } catch { /* the sync below still re-seats the elements */ }
    reseat();
    sync();
  }

  /**
   * Put every window back inside its own app's floor and the desktop as it is
   * now. The store only knows the floor every app shares, so a window written
   * smaller than this app allows (a desktop restored from a smaller viewport, a
   * window open when the browser changed size) would stay that small, and a
   * maximised one would keep the shape of the old desktop.
   */
  function reseat() {
    if (typeof store?.windows !== 'function' || typeof store?.updateWindow !== 'function') return;
    const box = bounds();
    for (const rec of store.windows() || []) {
      const want = rec.state === 'maximized' || rec.maximized
        ? { x: 0, y: 0, width: box.width, height: box.height }
        : bounded(rec.rect, rec);
      if (sameRect(want, rec.rect)) continue;
      try { store.updateWindow(String(rec.id), { rect: want }); } catch { /* leave it where it is */ }
    }
  }

  /** Re-seat every window when the desktop changes shape. */
  let resizeObserver = null;
  function watchDesktop() {
    const host = layer?.parentElement ?? findLayerParent();
    if (!isEl(host) || typeof ResizeObserver !== 'function') return;
    resizeObserver?.disconnect();
    resizeObserver = new ResizeObserver(() => onResize());
    resizeObserver.observe(host);
  }

  // ── the change feed ───────────────────────────────────────────────────────

  const watchers = new Set();

  /**
   * Subscribe to every change in window state. The taskbar binds here and
   * nowhere else — a DOM scan would be a second truth about what is open, which
   * is the exact failure this desktop has already produced twice.
   *
   * @param {(windows: object[], event: object) => void} fn
   * @returns {() => void} unsubscribe
   */
  function onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    watchers.add(fn);
    try { fn(list(), { type: 'init', windows: list() }); } catch { /* a broken view is not fatal */ }
    return () => watchers.delete(fn);
  }

  function notify(event, detail = {}) {
    const snapshot = list();
    for (const fn of Array.from(watchers)) {
      try {
        fn(snapshot, { type: event, ...detail });
      } catch (err) {
        console.warn('[os/wm] onChange listener threw', err);
      }
    }
  }

  // ── wiring ────────────────────────────────────────────────────────────────

  const unsubs = [];
  const listen = (event, fn, target = doc) => {
    if (!event) return;
    const un = bus?.on?.(event, (detail) => {
      // The store has already changed by the time this fires; all that is left
      // is to bring the DOM and the views into line with it.
      sync();
      notify(event, { detail });
    });
    if (un) unsubs.push(un);
    else target.addEventListener?.(event, () => { sync(); notify(event); }, true);
  };

  function wire() {
    ensureLayer();

    for (const name of [EVENTS.WIN_OPEN, EVENTS.WIN_CLOSE, EVENTS.WIN_CHANGE, EVENTS.WIN_STACK, EVENTS.WIN_FOCUS]) {
      listen(name);
    }

    doc.addEventListener('pointermove', onDocMove, { passive: false });
    doc.addEventListener('pointerup', onDocUp);
    doc.addEventListener('pointercancel', onDocCancel);
    doc.addEventListener('keydown', onKeydown);
    layer.addEventListener('os:geometry', onGeometry);
    layer.addEventListener('keydown', onInsideFrame);
    doc.defaultView?.addEventListener('resize', onResize);

    // Escape from inside a live world: the frame swallows the key, so the
    // listener is installed into the frame's own document.
    layer.addEventListener('focus', (event) => {
      const frame = event.target;
      if (!(frame instanceof (doc.defaultView?.HTMLIFrameElement ?? HTMLIFrameElement))) return;
      try {
        frame.contentDocument?.addEventListener('keydown', onInsideFrame);
      } catch { /* cross-origin: nothing to do, and nothing to break */ }
    });

    sync();
    watchDesktop();
  }

  // ── the api ───────────────────────────────────────────────────────────────

  const api = {
    // contract
    open,
    close,
    minimize,
    toggleMaximize,
    focus,
    list,
    onChange,

    // additions the rest of the OS needs and the contract does not forbid
    get: (id) => record(id),
    has: (id) => !!record(id),
    restore: (id) => minimize(id, false),
    raise,
    lower,
    cycle,
    move,
    resizeBy,
    snap,
    bounds,
    zOrder,
    focusedId,
    isDragging,
    /** The layer windows live in, for the modules that must not guess. */
    layer: () => layer,
    /** The body element of a window, for app rendering. */
    body: (id) => nodes.get(String(id))?.querySelector('.win__body') ?? null,
    element: (id) => nodes.get(String(id)) ?? null,
    /** Re-render everything from the store. Cheap, and always correct. */
    sync,
    /** Re-seat every window inside the current desktop area. */
    reflow: () => {
      try { store?.reflowToBounds?.(bounds()); } catch { /* sync still re-seats */ }
      sync();
    },
    /** Close everything. Used by show-desktop and by teardown. */
    closeAll: ({ keep = [] } = {}) => {
      const survivors = new Set(keep.map(String));
      for (const rec of list()) if (!survivors.has(rec.id)) close(rec.id);
    },
  };

  wire();

  return {
    ...api,
    destroy() {
      destroyed = true;
      for (const un of unsubs) { try { un(); } catch { /* already gone */ } }
      unsubs.length = 0;
      doc.removeEventListener('pointermove', onDocMove);
      doc.removeEventListener('pointerup', onDocUp);
      doc.removeEventListener('pointercancel', onDocCancel);
      doc.removeEventListener('keydown', onKeydown);
      doc.defaultView?.removeEventListener('resize', onResize);
      resizeObserver?.disconnect();
      resizeObserver = null;
      for (const id of Array.from(nodes.keys())) teardown(id);
      nodes.clear();
      // The layer itself is left in place. This manager may have adopted one
      // that a previous mount created, and removing it would take the desktop's
      // window surface with it — the same reason state.js's destroy() does not
      // clear its listeners. Emptying it is the whole of this teardown.
      if (layer) layer.replaceChildren();
      layer = null;
      watchers.clear();
    },
  };
}

// ── contract entry point ─────────────────────────────────────────────────────

/**
 * CONTRACTS.md entry point: `mount(ctx)` in, `{ destroy() }` out. Assigns
 * itself to `ctx.wm` so every later-mounted module finds it there rather than
 * importing this file.
 *
 * Every ctx field may be null — boot has not attached them yet. A window
 * manager that throws during a degraded boot is the difference between a
 * partial desktop and a white screen.
 */
export function mount(ctx = {}) {
  try {
    const wm = createWindowManager(ctx);
    if (ctx && typeof ctx === 'object') ctx.wm = wm;
    // The handle IS the api. A composition root that writes
    // `ctx.wm = mount(ctx)` must get the window manager back, not a bare
    // `{ destroy() }` — returning only the teardown would leave every later
    // module looking at an object with no `open()` on it. CONTRACTS.md asks for
    // `{ destroy() }`; returning that plus the api satisfies it and survives
    // either assembly style.
    return wm;
  } catch (err) {
    console.warn('[os/wm] mount failed; the desktop runs without windows', err);
    try {
      ctx?.bus?.emit?.(EVENTS.OS_ERROR, { module: 'wm', error: err });
    } catch { /* the bus may not exist either */ }
    // Degrade, do not throw: the desktop boots without windows rather than
    // white-screening. The methods exist and do nothing, so a caller reaching
    // for one gets a no-op instead of a TypeError.
    return {
      open: () => null, close: () => null, minimize: () => null, focus: () => null,
      toggleMaximize: () => null, restore: () => null, raise: () => null,
      lower: () => null, cycle: () => null, move: () => null, resizeBy: () => null,
      snap: () => null, reflow: () => null, sync: () => null,
      list: () => [], get: () => null, has: () => false,
      onChange: () => () => {}, bounds: () => ({ width: 0, height: 0 }),
      zOrder: () => [], focusedId: () => null, isDragging: () => false,
      layer: () => null, body: () => null, element: () => null,
      closeAll: () => [], destroyed: true,
      destroy() {},
    };
  }
}

export { MIN_SIZE, KEEP_VISIBLE, clampRect };
export default mount;