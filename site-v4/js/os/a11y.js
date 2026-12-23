// js/os/a11y.js — the OS-wide accessibility layer.
//
// One module owns four things, because four things that disagree with each
// other are how an OS becomes unusable:
//
//   1. Focus containment. A window, a menu or the start panel is a real
//      boundary: Tab cycles inside it, and closing it puts focus back exactly
//      where it came from. Not trapping at all is a bug (Tab walks onto the
//      desktop behind a modal dialog); trapping and never releasing is worse
//      (the keyboard is bricked). So traps are a stack, and a stack entry
//      releases itself the moment its container is hidden or detached — even
//      if the code that closed it never told us.
//
//   2. Announcements. One polite live region and one assertive one, created
//      before anything has a chance to announce, because a region inserted at
//      the same moment as its first message is unreliable across screen
//      readers.
//
//   3. Roving tabindex. Ten desktop icons are one Tab stop, not ten, with
//      arrows/Home/End/typeahead inside. Applies itself to every icon grid and
//      toolbar in the OS and repairs itself when the grid is shuffled or
//      rebuilt.
//
//   4. A complete keyboard-only path. Windows move and resize from the
//      keyboard (Alt+arrows, Alt+Shift+arrows) with the position clamped so a
//      title bar can never be pushed out of reach, every icon-only control is
//      given an accessible name from explicit data, and the OS root itself is
//      always focusable as the last-resort target so focus can never fall on
//      <body> and die there.
//
// Escape is owned here, on document capture, resolved last-opened-first:
// caller-pushed scopes, then context menu, start panel, case study,
// full-screen, window, bin. Any one handler that consumes it stops propagation,
// so the OS never closes two layers on one keypress.
//
// This module imports nothing. It is loaded for its side effects on a page that
// has an OS in it, and it degrades to a no-op on a page that does not.

const FOCUSABLE = [
  'a[href]',
  'area[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'iframe',
  'audio[controls]',
  'video[controls]',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]',
].join(',');

const ARROWS = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

// Layer cascade, topmost first. Each entry knows how to close itself by
// clicking its own close control when it has one, so the owner's code runs
// (announcements, focus restore, world teardown) instead of this module
// improvising a teardown of someone else's DOM.
const LAYERS = [
  { name: 'context menu', sel: '.ctxmenu' },
  { name: 'start panel', sel: '.startmenu' },
  { name: 'case study', sel: '[data-case]' },
  { name: 'full screen', sel: '[data-full]' },
  { name: 'window', sel: '[data-window], [data-app]' },
  { name: 'bin', sel: '[data-bin]' },
];

// [data-app] is the legacy single-window layer from the pre-decomposition
// markup, kept so this layer still contains focus if it runs on the old shell.
// The window manager emits [data-window] and that branch simply never matches.

// Containers that behave as one composite widget.
const ROVING_SELECTOR = [
  '[data-roving]',
  '[data-grid]',
  '.taskbar__tasks',
  '.startmenu__list',
  '[role="grid"]',
  '[role="toolbar"]',
  '[role="listbox"]',
  '[role="menu"]',
  '[data-dock-list]',
  '[data-taskbar-list]',
  '[data-start-list]',
].join(', ');

const WINDOW_SELECTOR = '[data-window], [data-app]';
const BAR_SELECTOR = '[data-window-bar], .win__bar, .app__bar';

// Title bars keep a name so the keyboard instructions are reachable, and they
// keep at least this much of themselves on screen no matter where the window
// has been pushed.
const EDGE_KEEP = 96;    // px of the bar that must stay horizontally reachable
const EDGE_KEEP_V = 48;  // px vertically
const TYPEAHEAD_MS = 700;
const MOVE_ANNOUNCE_MS = 700;

const reduced = typeof window !== 'undefined'
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false };

/**
 * The real user preference. CSS reads this through
 * @media (prefers-reduced-motion: reduce), which is the mechanism that must
 * always work because it cannot depend on this file executing.
 */
export const prefersReducedMotion = () => Boolean(reduced.matches);

/**
 * [data-reduce-motion] on <html> is the OS's OWN manual override — a settings
 * toggle, and the hook a test uses to force the reduced-motion presentation
 * without changing the OS preference. It deliberately does NOT mirror the
 * media query: correctness for the real preference belongs to CSS, and a
 * second mechanism that looks like it is doing that work only misleads the
 * next reader.
 */
function setReduceMotion(on, doc = document) {
  const el = doc.documentElement;
  if (on) el.setAttribute('data-reduce-motion', '');
  else el.removeAttribute('data-reduce-motion');
  return el.hasAttribute('data-reduce-motion');
}

/** Is this element one the keyboard can reach? Hidden and removed things are not. */
export function isFocusable(el, { includeMinusOne = false } = {}) {
  if (!el || el.nodeType !== 1) return false;
  if (!includeMinusOne && el.getAttribute('tabindex') === '-1') return false;
  if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return false;
  if (el.closest('[inert]')) return false;
  const hidden = el.closest('[hidden], [aria-hidden="true"]');
  if (hidden && !el.closest('.sr-only')) return false;
  // A display:none control is not reachable; an off-screen one still is.
  if (!el.isConnected) return false;
  if (!el.getClientRects().length && getComputedStyle(el).position !== 'fixed') return false;
  return true;
}

const focusables = (root, opts) =>
  Array.from(root.querySelectorAll(FOCUSABLE)).filter((el) => isFocusable(el, opts));

/**
 * The accessible name of a control, in the order assistive tech resolves one.
 * Returns '' when there is genuinely none, which is the case auditNames hunts.
 */
export function accessibleName(el) {
  if (!el || el.nodeType !== 1) return '';

  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const text = labelledBy.split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent?.trim() ?? '')
      .filter(Boolean).join(' ');
    if (text) return text;
  }

  const label = el.getAttribute('aria-label')?.trim();
  if (label) return label;

  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {

    const id = el.id;
    if (id) {
      const lab = document.querySelector(`label[for="${CSS.escape(id)}"]`);
      if (lab?.textContent.trim()) return lab.textContent.trim();
    }
    const wrap = el.closest('label');
    if (wrap?.textContent.trim()) return wrap.textContent.trim();
    if (tag === 'INPUT' && /^(button|submit|reset)$/.test(el.type)) {
      if (el.value.trim()) return el.value.trim();
    }
    if (el.getAttribute('title')?.trim()) return el.getAttribute('title').trim();
    return '';
  }

  if (tag === 'IMG') return el.getAttribute('alt')?.trim() ?? '';
  if (tag === 'AREA') return el.getAttribute('alt')?.trim() ?? '';

  const svgTitle = el.querySelector('svg > title')?.textContent?.trim();
  if (svgTitle) return svgTitle;

  const alts = Array.from(el.querySelectorAll('img[alt]'))
    .map((i) => i.getAttribute('alt').trim()).filter(Boolean);
  if (alts.length) return alts.join(' ');

  const clone = el.cloneNode(true);
  clone.querySelectorAll('[aria-hidden="true"], [hidden], .sr-only').forEach((n) => n.remove());
  const text = clone.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  if (text) return text;

  return el.getAttribute('title')?.trim() ?? '';
}

const isControl = (el) =>
  el.matches('button, a[href], area[href], input, select, textarea, summary, [role="button"], [role="link"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="tab"]');

/**
 * Everything a screen reader or a keyboard audit should complain about.
 * `missing` is controls with no name at all; the rest are structural traps.
 */
export function auditNames(root = document) {
  const missing = [];
  const focusableHidden = [];
  const positiveTabindex = [];

  root.querySelectorAll('button, a[href], area[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="tab"]')
    .forEach((el) => {
      if (!el.isConnected) return;
      if (!accessibleName(el)) missing.push(el);
    });

  root.querySelectorAll('[aria-hidden="true"], [hidden]').forEach((el) => {
    const live = focusables(el, { includeMinusOne: true });
    if (live.length) focusableHidden.push({ host: el, inside: live });
  });

  root.querySelectorAll('[tabindex]').forEach((el) => {
    const v = Number(el.getAttribute('tabindex'));
    if (Number.isFinite(v) && v > 0) positiveTabindex.push(el);
  });

  return { missing, focusableHidden, positiveTabindex };
}

/**
 * Give a name to an icon-only control from data the owner already put on it.
 * Never invents one: a control with no explicit source stays unnamed and is
 * reported by auditNames instead, because a wrong name is worse than a gap a
 * human will actually fix.
 */
export function repairNames(root = document) {
  const fixed = [];
  root.querySelectorAll('button, a[href], [role="button"], [role="menuitem"], [role="tab"]')
    .forEach((el) => {
      if (accessibleName(el)) return;
      const explicit = el.getAttribute('data-a11y-label') || el.getAttribute('data-name');
      if (!explicit) return;
      el.setAttribute('aria-label', explicit.trim());
      fixed.push(el);
    });

  return fixed;
}

/** Is this layer currently on screen? */
export function isLayerOpen(el) {
  if (!el || !el.isConnected || el.hidden) return false;
  if (el.getAttribute('aria-hidden') === 'true') return false;
  if (!el.getClientRects().length) return false;
  return true;
}

export function createA11y({ doc = document, root = null } = {}) {
  const traps = [];           // focus containers, innermost last
  const escapeScopes = [];    // caller-pushed Escape handlers, LIFO
  const geometryListeners = new Set();
  const movables = new WeakMap();   // win -> {box, until, release}
  let lastFocusOutside = doc.body;
  let destroyed = false;
  let livePolite = null;
  let liveAssertive = null;
  let batchId = 0;          // one pending repair pass, coalesced across bursts

  // ── live regions ──────────────────────────────────────────────────────────
  // Built now, not on first use. A live region inserted in the same task as
  // its first message is dropped by several screen readers.

  function buildLiveRegions() {
    if (livePolite) return;
    livePolite = doc.createElement('p');
    livePolite.className = 'os-sr';
    livePolite.setAttribute('role', 'status');
    livePolite.setAttribute('aria-live', 'polite');
    livePolite.setAttribute('aria-atomic', 'true');

    liveAssertive = doc.createElement('p');
    liveAssertive.className = 'os-sr';
    liveAssertive.setAttribute('role', 'alert');
    liveAssertive.setAttribute('aria-live', 'assertive');
    liveAssertive.setAttribute('aria-atomic', 'true');

    doc.body.append(livePolite, liveAssertive);
  }

  function announce(text, { assertive = false } = {}) {
    if (destroyed || !text) return;
    buildLiveRegions();
    const region = assertive ? liveAssertive : livePolite;
    // Same string twice in a row is a no-op for most readers unless the region
    // is cleared first, so clear it, then write on the next task.
    region.textContent = '';
    window.setTimeout(() => { region.textContent = text; }, 30);
  }

  // ── focus containment ─────────────────────────────────────────────────────

  const topTrap = () => (traps.length ? traps[traps.length - 1] : null);

  function release(trap, { restore = true } = {}) {
    const i = traps.indexOf(trap);
    if (i < 0) return;
    traps.splice(i, 1);
    trap.observer?.disconnect();
    trap.frameObserver?.disconnect();
    trap.detachFrame?.();
    if (!restore) return;
    const back = trap.restoreTo;
    if (back && back.isConnected && isFocusable(back, { includeMinusOne: true })) {
      back.focus({ preventScroll: true });
    } else {
      focusFirst(trap.container);
    }
  }

  /**
   * Contain Tab inside `container` and remember where focus came from.
   * Idempotent: trapping an already-trapped container returns the live trap.
   */
  function trap(container, { initial = null, restoreTo = null, labelled = true } = {}) {
    if (!container || !container.isConnected) return () => {};
    const existing = traps.find((t) => t.container === container);
    if (existing) return () => release(existing);

    const trap = {
      container,
      restoreTo: restoreTo ?? (doc.activeElement instanceof Element ? doc.activeElement : null),
      observer: null,
      frameObserver: null,
      detachFrame: null,
    };

    if (labelled && container.matches('[role="dialog"], [role="alertdialog"]')) {
      if (!container.getAttribute('aria-modal')) container.setAttribute('aria-modal', 'true');
    }

    traps.push(trap);

    // Release the moment the owner hides or removes the container, even if the
    // owner's close path never calls back. This is the difference between a
    // focus trap and a focus prison.
    trap.observer = new MutationObserver(() => {
      if (!container.isConnected || container.hidden || !container.getClientRects().length) {
        release(trap);
      }
    });
    const watchRoot = doc.body ?? doc.documentElement;
    trap.observer.observe(container, { attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
    trap.observer.observe(watchRoot, { childList: true, subtree: true });

    attachFrameEscape(container, trap);

    // A dialog marked aria-modal that never contains focus is not modal. But if
    // the owner's own open path already placed focus deliberately — on a close
    // button, on a heading — that choice wins; this only catches the case
    // where the dialog opened and nothing went into it.
    const already = container.contains(doc.activeElement) ? doc.activeElement : null;
    if (!already) {
      const first = initial
        ? (typeof initial === 'string' ? container.querySelector(initial) : initial)
        : focusables(container)[0] ?? container;
      if (first) {
        if (first === container && !isFocusable(first, { includeMinusOne: true })) {
          container.setAttribute('tabindex', '-1');
        }
        first.focus({ preventScroll: true });
      }
    }
    return () => release(trap);
  }

  // Escape has to work where the keyboard actually is, which is inside a world
  // in a frame. Same origin, so the listener goes straight into the document.
  function attachFrameEscape(container, trap) {
    const frames = Array.from(container.querySelectorAll('iframe'));
    const detachers = [];

    frames.forEach((frame) => {
      const wire = () => {
        let inner;
        try { inner = frame.contentDocument; } catch { return; }
        if (!inner) return;
        inner.addEventListener('keydown', onFrameKey, true);
        detachers.push(() => inner.removeEventListener('keydown', onFrameKey, true));
      };
      const onFrameKey = (ev) => {
        if (ev.key !== 'Escape') return;
        ev.preventDefault();
        ev.stopPropagation();
        if (handleEscape()) announce('back to the window controls');
      };
      frame.addEventListener('load', wire);
      wire();
      detachers.push(() => frame.removeEventListener('load', wire));
    });

    if (detachers.length) trap.detachFrame = () => detachers.forEach((fn) => fn());
  }

  /** Escape from anywhere on the page. Returns true when something consumed it. */
  function handleEscape() {
    while (escapeScopes.length) {
      const scope = escapeScopes[escapeScopes.length - 1];
      scope.el = scope.el?.isConnected ? scope.el : null;
      if (!scope.el) { escapeScopes.pop(); continue; }
      if (scope.handler() !== false) { escapeScopes.pop(); return true; }
      escapeScopes.pop();
    }

    for (const layer of LAYERS) {
      const el = doc.querySelector(layer.sel);
      if (!isLayerOpen(el)) continue;
      if (closeLayer(el, layer)) return true;
    }

    // A trap with no visible container is a trap the owner has forgotten about.
    const orphan = traps.find((t) => !t.container.isConnected || t.container.hidden);
    if (orphan) { release(orphan); return true; }

    return false;
  }

  function closeLayer(el, layer) {
    const closeBtn = el.querySelector('[data-close]')
      ?? Array.from(el.querySelectorAll('button, [role="button"]'))
        .find((b) => /close|back|dismiss|cancel/i.test(`${b.dataset.close ?? ''} ${b.dataset.fullBack !== undefined ? 'back' : ''} ${b.className}`));
    if (closeBtn && !closeBtn.disabled) {
      closeBtn.click();
    } else {
      el.hidden = true;
      el.classList.remove('is-open', 'is-expanded', 'is-visible');
    }
    if (!isLayerOpen(el)) {
      // The owner's close path owns focus restoration; only step in when it
      // did not, so focus lands back where the keyboard came from.
      if (!el.contains(doc.activeElement) && !isFocusable(doc.activeElement, { includeMinusOne: true })) {
        (closeBtn ?? lastFocusOutside)?.focus?.({ preventScroll: true });
      }
      return true;
    }
    announce(`${layer.name} closed`);
    return true;
  }

  function onTabKey(e) {
    const trap = topTrap();
    if (!trap) return;
    const stops = focusables(trap.container);
    if (!stops.length) {
      if (doc.activeElement === trap.container || !trap.container.contains(doc.activeElement)) {
        e.preventDefault();
        trap.container.focus({ preventScroll: true });
      }
      return;
    }
    const here = stops.indexOf(doc.activeElement);
    if (here < 0) {
      e.preventDefault();
      (doc.activeElement === trap.container ? stops[0] : stops[0]).focus({ preventScroll: true });
      return;
    }
    if (e.shiftKey && here === 0) { e.preventDefault(); stops[stops.length - 1].focus(); }
    else if (!e.shiftKey && here === stops.length - 1) { e.preventDefault(); stops[0].focus(); }
  }

  function onFocusIn(e) {
    lastFocusOutside = doc.activeElement instanceof Element ? doc.activeElement : lastFocusOutside;
    const trap = topTrap();
    if (!trap) return;
    const t = e.target;
    if (trap.container === t || trap.container.contains(t)) return;
    // Focus left the boundary. Put it back at the container, not at a guess.
    (isFocusable(trap.container, { includeMinusOne: true }) ? trap.container : focusables(trap.container)[0])
      ?.focus({ preventScroll: true });
  }

  function focusFirst(container) {
    const first = focusables(container)[0];
    if (first) { first.focus({ preventScroll: true }); return first; }
    if (container && isFocusable(container, { includeMinusOne: true })) {
      container.focus({ preventScroll: true });
      return container;
    }
    return null;
  }

  const groups = new Map();   // container -> live roving handle, so repair is idempotent
  // ── roving tabindex ───────────────────────────────────────────────────────

  /**
   * One Tab stop for a composite widget. Exactly one item keeps tabindex="0";
   * the rest are reachable with arrows, Home/End and first-letter typeahead.
   */
  function roving(container, {
    itemSelector = '[data-roving-item], button, a[href], [role="menuitem"], [role="option"], [role="tab"]',
    orientation = 'auto',
    columns = 0,
  } = {}) {
    if (!container || !container.isConnected) return { refresh() {}, destroy() {} };

    let typeBuf = '';
    let typeAt = 0;

    const items = () =>
      Array.from(container.querySelectorAll(itemSelector))
        .filter((el) => el !== container && container.contains(el))
        .filter((el) => el.getClientRects().length || el.isConnected);

    /**
     * How many items share the focused item's visual row. Icons stagger in on
     * load, so their tops are not identical and a naive "same top" count reads
     * one column and makes ArrowDown walk down the column instead of across.
     * Rows are clustered on half the pitch between them instead.
     */
    const cols = () => {
      if (orientation === 'horizontal') return items().length || 1;
      if (columns > 0) return columns;
      if (orientation === 'vertical') return 1;
      const list = items();
      if (list.length < 2) return 1;
      const tops = list.map((el) => el.getBoundingClientRect().top).sort((a, b) => a - b);
      const gaps = tops.slice(1).map((t, i) => t - tops[i]).filter((g) => g > 4);
      const pitch = gaps.length ? Math.min(...gaps) : 0;
      if (!pitch) return list.length;
      const tol = pitch / 2;
      let row = 1;
      for (let i = 1; i < tops.length; i += 1) {
        if (tops[i] - tops[i - 1] > tol) break;
        row += 1;
      }
      return Math.max(1, row);
    };

    function refresh() {
      const list = items().filter((el) => isFocusable(el, { includeMinusOne: true }) || el.getClientRects().length);
      if (!list.length) return;
      const active = doc.activeElement && list.includes(doc.activeElement)
        ? doc.activeElement
        : (container._rovingActive && list.includes(container._rovingActive)
            ? container._rovingActive
            : list.find((el) => el.getAttribute('aria-current') === 'true') ?? list[0]);
      container._rovingActive = active;
      list.forEach((el) => {
        const on = el === active;
        el.tabIndex = on ? 0 : -1;
      });
    }

    function move(from, delta, wrap = true) {
      const list = items();
      if (!list.length) return;
      const here = Math.max(0, list.indexOf(from));
      let next = here + delta;
      if (wrap) next = (next + list.length) % list.length;
      else next = Math.min(list.length - 1, Math.max(0, next));
      const el = list[next];
      container._rovingActive = el;
      refresh();
      el.focus({ preventScroll: true });
      el.scrollIntoView?.({ block: 'nearest' });
    }

    function onKeyDown(e) {
      const list = items();
      const here = list.indexOf(doc.activeElement);
      if (here < 0) return false;

      // A search field inside a start panel is a descendant of the composite
      // widget but is not part of it. Arrows and letters belong to the field.
      const active = doc.activeElement;
      if (active?.matches?.('input, textarea, [contenteditable="true"]')) return false;

      if (e.key === 'Home') { move(list[here], -here); return true; }
      if (e.key === 'End') { move(list[here], list.length - 1 - here); return true; }

      const arrow = ARROWS[e.key];
      if (arrow) {
        const [dx, dy] = arrow;
        const n = orientation === 'vertical' ? 0 : cols();
        if (dx && (orientation === 'horizontal' || !n)) move(list[here], dx);
        else if (dy && orientation === 'vertical') move(list[here], dy);
        else if (dx) move(list[here], dx);
        else move(list[here], dy * Math.max(1, n));   // a grid steps by columns
        return true;
      }

      if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const now = Date.now();
        typeBuf = now - typeAt > TYPEAHEAD_MS ? e.key : typeBuf + e.key;
        typeAt = now;
        const lower = typeBuf.toLowerCase();
        const found = list.slice(here + 1).concat(list.slice(0, here))
          .find((el) => (el.getAttribute('aria-label') || el.textContent || '').trim().toLowerCase().startsWith(lower));
        if (found) { move(list[here], list.indexOf(found) - here); return true; }
      }

      return false;
    }

    let pending = 0;
    const mo = new MutationObserver(() => {
      clearTimeout(pending);
      pending = setTimeout(refresh, 0);
    });
    mo.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'aria-current'] });

    const onFocusIn = () => {
      container._rovingActive = doc.activeElement;
      refresh();
    };
    container.addEventListener('focusin', onFocusIn);
    refresh();

    // The keydown is dispatched from the document in the capture phase rather
    // than bound here: two handlers on one grid means one arrow keypress moves
    // two icons, and the layer that owns roving has to be the one that wins.
    const handle = {
      refresh,
      container,
      onKeyDown,
      destroy() {
        mo.disconnect();
        container.removeEventListener('focusin', onFocusIn);
        groups.delete(container);
      },
    };
    groups.set(container, handle);
    return handle;
  }

  function rovingAll(scope = root ?? doc) {
    const made = [];
    scope.querySelectorAll(ROVING_SELECTOR).forEach((el) => {
      if (groups.has(el)) return;
      made.push(roving(el));
    });
    return made;
  }

  // ── keyboard window geometry ──────────────────────────────────────────────

  const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };

  /**
   * The desktop frame is scaled to fit the viewport, so a screen pixel is not
   * a layout pixel and mixing the two makes a window drift on every keypress.
   * Every number in this section is in the window's own layout space; the
   * browser's transform does the visual scaling, and the scale factor is only
   * used to clamp against the visible viewport.
   */
  function scaleOf(win) {
    const r = win.getBoundingClientRect();
    if (!r.width || !win.offsetWidth) return 1;
    return r.width / win.offsetWidth || 1;
  }

  function boxOf(win) {
    const cs = getComputedStyle(win);
    const scale = scaleOf(win);
    const r = win.getBoundingClientRect();
    const parent = win.offsetParent;
    const originX = parent ? parent.getBoundingClientRect().left : 0;
    const originY = parent ? parent.getBoundingClientRect().top : 0;
    const toLayout = (screenX, screenY) => ({
      x: (screenX - originX) / scale,
      y: (screenY - originY) / scale,
    });
    const fromRect = toLayout(r.left, r.top);
    return {
      x: cs.left !== 'auto' ? num(cs.left) : fromRect.x,
      y: cs.top !== 'auto' ? num(cs.top) : fromRect.y,
      w: (cs.width !== 'auto' ? num(cs.width) : r.width / scale),
      h: (cs.height !== 'auto' ? num(cs.height) : r.height / scale),
    };
  }

  /**
   * A window laid out with `inset` has no intrinsic size of its own: `right`
   * and `bottom` are still in play, so writing `left` or `width` silently
   * stretches the box instead of moving or resizing it. Before the first
   * keyboard geometry write, convert such a window to explicit
   * left/top/width/height so every later keypress means what it says.
   */
  function normalise(win) {
    if (win.dataset.a11yGeo !== undefined) return;
    win.dataset.a11yGeo = '1';
    const cs = getComputedStyle(win);
    if (cs.position !== 'absolute' && cs.position !== 'fixed') return;
    const box = boxOf(win);
    win.style.left = `${Math.round(box.x)}px`;
    win.style.top = `${Math.round(box.y)}px`;
    win.style.width = `${Math.round(box.w)}px`;
    win.style.height = `${Math.round(box.h)}px`;
    win.style.right = 'auto';
    win.style.bottom = 'auto';
    win.style.maxWidth = 'none';
    win.style.maxHeight = 'none';
  }

  /**
   * Keep the title bar reachable. A window dragged off the edge of a scaled
   * desktop is a window nobody can get back with the keyboard, which is the
   * exact failure this whole layer exists to prevent.
   */
  function clamp(win, box) {
    const scale = scaleOf(win);
    const vw = (doc.documentElement.clientWidth || window.innerWidth) / scale;
    const vh = (doc.documentElement.clientHeight || window.innerHeight) / scale;
    return {
      ...box,
      x: Math.min(Math.max(box.x, EDGE_KEEP - box.w), Math.max(EDGE_KEEP, vw - EDGE_KEEP)),
      y: Math.min(Math.max(box.y, 0), Math.max(0, vh - EDGE_KEEP_V)),
    };
  }

  function writeBox(win, box, reason) {
    const next = clamp(win, { ...box });
    const positioned = getComputedStyle(win).position === 'absolute'
      || getComputedStyle(win).position === 'fixed';

    // A move writes position and a resize writes size. Writing both on every
    // keypress would let a constraint the stylesheet applies to height leak
    // into a horizontal move, and the window would creep as you dragged it.
    if (reason !== 'resize') {
      if (positioned || win.style.left) win.style.left = `${Math.round(next.x)}px`;
      if (positioned || win.style.top) win.style.top = `${Math.round(next.y)}px`;
    }
    if (reason !== 'move') {
      win.style.width = `${Math.round(next.w)}px`;
      win.style.height = `${Math.round(next.h)}px`;
    }

    win.dataset.x = String(Math.round(next.x));
    win.dataset.y = String(Math.round(next.y));
    win.dataset.w = String(Math.round(next.w));
    win.dataset.h = String(Math.round(next.h));

    win.dispatchEvent(new CustomEvent('os:geometry', { detail: { ...next, reason }, bubbles: true }));
    geometryListeners.forEach((fn) => { try { fn({ win, box: { ...next }, reason }); } catch { /* one listener cannot break a drag */ } });
    return next;
  }

  function moveWinBy(win, dx, dy) {
    if (!win) return null;
    normalise(win);
    const box = boxOf(win);
    return writeBox(win, { ...box, x: box.x + dx, y: box.y + dy }, 'move');
  }

  function resizeWinBy(win, dw, dh) {
    if (!win) return null;
    normalise(win);
    const box = boxOf(win);
    return writeBox(win, {
      ...box,
      w: Math.max(240, box.w + dw),
      h: Math.max(120, box.h + dh),
    }, 'resize');
  }

  /**
   * Make a window's title bar a named, focusable place that says how to move
   * the window without a mouse. Not a button — nothing to activate — so it is
   * a labelled group reachable programmatically and by Alt+F6 cycle.
   */
  function afford(win) {
    const bar = win.querySelector(BAR_SELECTOR);
    if (!bar || bar.hasAttribute('data-a11y-afforded')) return;
    bar.setAttribute('data-a11y-afforded', '');
    bar.setAttribute('tabindex', '-1');
    bar.setAttribute('role', 'group');
    const title = win.querySelector('[data-window-title], .win__title, .app__title')?.textContent?.trim()
      || win.getAttribute('aria-label') || 'Window';
    bar.setAttribute('aria-label', `${title}. Alt plus arrow keys moves the window, Alt plus Shift plus arrow keys resizes it, Escape closes.`);
    win.setAttribute('aria-keyshortcuts', 'Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown Alt+Shift+ArrowLeft Alt+Shift+ArrowRight Alt+Shift+ArrowUp Alt+Shift+ArrowDown Escape');
  }

  function affordAll(scope = doc) { scope.querySelectorAll(WINDOW_SELECTOR).forEach(afford); }

  function onWindowKey(e) {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const arrow = ARROWS[e.key];
    if (!arrow) return;
    const win = (e.target instanceof Element ? e.target : doc.activeElement)?.closest?.(WINDOW_SELECTOR);
    if (!win) return;
    // Alt+Arrow is browser history in most of them; inside a desktop it moves
    // the window, which is the whole point of shipping one.
    e.preventDefault();
    const [dx, dy] = arrow;
    const step = e.shiftKey ? 1 : 24;
    if (e.shiftKey) resizeWinBy(win, dx * step, dy * step);
    else moveWinBy(win, dx * step, dy * step);
    win.classList.add('is-key-moving');
    const rec = movables.get(win);
    if (rec) clearTimeout(rec.until);
    movables.set(win, {
      box: boxOf(win),
      reason: e.shiftKey ? 'resize' : 'move',
      until: setTimeout(() => {
        win.classList.remove('is-key-moving');
        const b = boxOf(win);
        announce(e.shiftKey
          ? `Window resized to ${Math.round(b.w)} by ${Math.round(b.h)} pixels`
          : `Window moved to ${Math.round(b.x)}, ${Math.round(b.y)}`);
      }, MOVE_ANNOUNCE_MS),
    });
  }

  // ── last-resort focus ─────────────────────────────────────────────────────

  /** The OS root can always take focus, so focus can never die on <body>. */
  function makeRootFocusable(scope) {
    if (!scope) return;
    if (!scope.hasAttribute('tabindex')) scope.setAttribute('tabindex', '-1');
    if (!accessibleName(scope)) {
      scope.setAttribute('role', 'region');
      scope.setAttribute('aria-label', 'Works desktop');
    }
  }
  /** The composite widget that owns a node, if any. */
  function groupFor(node) {
    let el = node instanceof Element ? node : null;
    while (el && el !== doc.body) {
      const g = groups.get(el);
      if (g) return g;
      el = el.parentElement;
    }
    return null;
  }

  function onKeyDown(e) {
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') {
      if (handleEscape()) {
        e.preventDefault();
        e.stopImmediatePropagation();   // one keypress closes exactly one layer
      }
      return;
    }
    if (e.key === 'Tab') { onTabKey(e); return; }

    // Roving navigation, resolved by walking up from the focused element to
    // the nearest composite widget that owns it. Handled here, in the capture
    // phase, so a per-grid keydown handler downstream cannot move focus a
    // second time for the same keypress.
    if (!e.altKey && !e.ctrlKey && !e.metaKey) {
      const group = groupFor(e.target);
      if (group && group.onKeyDown(e)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
    }

    onWindowKey(e);
  }

  let watch = null;

  function install() {
    if (destroyed) return api;

    makeRootFocusable(root ?? doc.getElementById('os-view') ?? doc.querySelector('[data-os-root]'));
    buildLiveRegions();
    repairNames(doc);
    affordAll(doc);
    rovingAll(doc);

    doc.addEventListener('keydown', onKeyDown, true);
    doc.addEventListener('focusin', onFocusIn, true);

    // Taskbars, start panels and window content arrive after boot, and windows
    // and menus open and close while it runs. Keep the automatic repairs and the
    // declarative modal adoption going so nothing new escapes them.
    //
    // Batched on a timer rather than requestAnimationFrame on purpose: rAF is
    // throttled to nothing in a background tab, and a window opened in a tab
    // the visitor has switched away from must still contain focus when they
    // come back. Accessibility that waits for paint is not accessibility.
    watch = new MutationObserver(() => {
      if (batchId) return;
      batchId = setTimeout(() => {
        batchId = 0;
        repairNames(doc);
        affordAll(doc);
        rovingAll(doc);
        adoptModals();
      }, 0);
    });
    watch.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'aria-modal', 'class'] });

    return api;
  }

  // Reduced motion needs no JS behaviour in this module, because nothing here
  // animates. The toggle below only drives the manual override attribute.

  /**
   * Contain focus in every dialog that already declares itself modal in the
   * markup, whether or not the code that opened it remembered to say so. The
   * accessibility contract is written in the HTML — aria-modal="true" is a
   * promise that Tab stays inside — and honouring it here means a window
   * cannot ship modal-but-not-trapped by accident.
   *
   * Topmost first, so a case study opened over a window traps over the window
   * rather than beside it.
   */
  function adoptModals() {
    const modals = Array.from(doc.querySelectorAll('[aria-modal="true"], [role="dialog"][data-modal]'))
      .filter((el) => isLayerOpen(el) && !el.closest('[aria-modal="true"] [aria-modal="true"]'))
      .sort((a, b) => (b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_CONTAINED_BY ? 1 : 0));
    for (const el of modals) {
      if (traps.some((t) => t.container === el)) continue;
      // Synchronous, not deferred to a frame: a dialog that has painted as
      // modal must contain focus immediately. trap() leaves focus alone if the
      // owner's open path already placed it, so there is nothing to wait for.
      trap(el, { restoreTo: lastFocusOutside });
    }
  }

  function remember(el) {
    if (el instanceof Element) lastFocusOutside = el;
  }

  function restore() {
    const el = lastFocusOutside;
    if (el?.isConnected && isFocusable(el, { includeMinusOne: true })) {
      el.focus({ preventScroll: true });
      return true;
    }
    return false;
  }

  const api = {
    install,
    announce,
    trap,
    focusFirst,
    isLayerOpen,
    roving,
    rovingAll,
    afford,
    affordAll,
    boxOf,
    moveWinBy,
    resizeWinBy,
    onGeometry(fn) { geometryListeners.add(fn); return () => geometryListeners.delete(fn); },
    pushEscape(el, handler) {
      const scope = { el, handler };
      escapeScopes.push(scope);
      return () => {
        const i = escapeScopes.indexOf(scope);
        if (i >= 0) escapeScopes.splice(i, 1);
      };
    },
    popEscape() { escapeScopes.pop(); },
    remember,
    restore,
    auditNames: () => auditNames(doc),
    setReduceMotion: (on) => setReduceMotion(on, doc),
    get trapped() { return traps.length; },
    get moving() { return movables.size; },
    destroy() {
      // Teardown is strictly local to this layer. It removes its own listeners
      // and its own observers and nothing else — in particular it never
      // touches a shared bus, because that bus belongs to every other module
      // on the page and wiping it would silently unsubscribe all of them.
      destroyed = true;
      clearTimeout(batchId);
      batchId = 0;
      watch?.disconnect();
      traps.slice().forEach((t) => release(t, { restore: false }));
      escapeScopes.length = 0;
      geometryListeners.clear();
      groups.clear();
      doc.removeEventListener('keydown', onKeyDown, true);
      doc.removeEventListener('focusin', onFocusIn, true);
    },
  };

  return api;
}

// ── module entry point ──────────────────────────────────────────────────────

/**
 * Mount the accessibility layer. Per CONTRACTS.md this is the whole public
 * surface: one `mount(ctx)`, no imports of another module's internals, and the
 * api handed back on `ctx.a11y` for whoever needs it.
 *
 * Every ctx field is treated as optional. A missing bus, store or window
 * manager degrades this layer — it never throws, because the one thing worse
 * than an inaccessible OS is a blank one.
 *
 * @param {object} ctx  { root, bus, store, wm, shortcuts }
 * @returns {{destroy: () => void, api: object}}
 */
export function mount(ctx = {}) {
  const root = ctx.root ?? document.getElementById('os-view') ?? document.querySelector('[data-os-root]') ?? document.body;
  const api = createA11y({ root, doc: ctx.doc ?? document });
  api.install();
  ctx.a11y = api;
  if (typeof window !== 'undefined') window.osA11y = api;

  // The bus is the contract for what the OS just did, so announcements come
  // from it rather than from watching the DOM: one event, one spoken line,
  // whether the window was opened by a click, a shortcut or another module.
  const off = [];
  const say = (fn) => off.push(ctx.bus?.on(fn) ?? (() => {}));
  const titleOf = (id) => ctx.wm?.list?.().find((w) => w.id === id)?.title ?? 'Window';

  say((e) => { if (e?.id) api.announce(`${titleOf(e.id)} opened`); });
  say((e) => { if (e?.id) api.announce(`${titleOf(e.id)} closed. Back to the desktop.`); });
  say(() => { if (document.activeElement instanceof HTMLElement) api.remember(document.activeElement); });

  return {
    api,
    destroy() {
      off.forEach((fn) => { try { fn(); } catch { /* bus already gone */ } });
      api.destroy();
    },
  };
}

// ── direct access ───────────────────────────────────────────────────────────
// Convenience for a page that loads this file directly rather than through the
// OS composition root.

let singleton = null;

export function installA11y(options = {}) {
  if (singleton && !options.force) return singleton;
  const target = options.root ?? document.getElementById('os-view') ?? document.querySelector('[data-os-root]');
  if (!target && !options.force) return null;
  singleton = createA11y({ ...options, root: target });
  singleton.install();
  if (typeof window !== 'undefined') window.osA11y = singleton;
  return singleton;
}

export function a11y() { return singleton ?? installA11y(); }

export function announce(text, opts) {
  return (singleton ?? installA11y())?.announce(text, opts);
}

export function trapFocus(container, opts) {
  return (singleton ?? installA11y())?.trap(container, opts) ?? (() => {});
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => installA11y(), { once: true });
  } else {
    installA11y();
  }
}
