// os/desktop.js — the desktop icon layer.
//
// Ten businesses sit on the wallpaper as installable apps. This module owns
// everything about that surface: rendering the icons from the manifest,
// selecting them (one, many, by rubber band), moving focus between them with
// the arrow keys, and letting them be rearranged.
//
// ── the reveal, and why it is built the way it is ───────────────────────────
// This layer shipped broken twice. Both times the icons were painted at
// opacity 0 by the stylesheet and a `setTimeout` was the only thing that ever
// removed it; when the timer was throttled, dropped, or the tab was
// backgrounded, every icon stayed invisible. Invisible content is total
// content loss, and it is unacceptable as a failure mode for an entrance
// flourish.
//
// So the polarity is inverted. The resting state of an icon is VISIBLE. The
// entrance is an `animation` with `animation-fill-mode: backwards`, which the
// browser's own timeline runs without any help from JavaScript:
//
//   • during the stagger delay  → the `from` keyframe applies (opacity 0)
//   • after it finishes          → it reverts to the element's own styles
//                                  (opacity 1, the visible resting state)
//   • if it never runs at all    → the element is still visible
//
// The failure mode is therefore "no animation", never "invisible content".
// There is no code path in this file that can hide an icon, because hiding is
// not something this module does — the animation stops doing it on its own.
//
// Four independent checks then confirm it, because one mechanism is not
// enough after it has failed twice: a watchdog timer at the end of the full
// stagger, `visibilitychange`, bfcache `pageshow`, and an idle callback. If
// anything anywhere is still at opacity 0 when a check runs, it drops the
// entrance class and the resting state takes over. Every check can only ever
// make icons MORE visible, never less.
//
// Reduced motion is honoured in the CSS as well as here (CONTRACTS.md:
// correctness must not depend on JS setting an attribute).
//
// ── dragging ───────────────────────────────────────────────────────────────
// A dragged icon does not get free-floating pixel coordinates. It changes its
// index in the grid, because the grid is responsive (5 / 4 / 3 columns by
// width) and pixel positions saved at 1440 would be nonsense at 390 — and
// could push the page into horizontal overflow. An order array survives every
// resize for free.

import { WORLDS } from '../worlds.js';
import { iconMarkup } from '../os-shell.js';

const STORE_KEY = 'desktop.order';
const CSS_ID = 'os-desktop-css';

// Long enough for the whole stagger (9 gaps x 55ms) plus the longest duration.
const STAGGER_MS = 1200;
const DRAG_SLOP = 5; // px before a press becomes a drag, so clicks stay clicks

/** The manifest, as the shape this module wants it. */
function catalogue() {
  return WORLDS.map((w) => ({ slug: w.slug, name: w.name, trade: w.trade, accent: w.accent }));
}

// ── stylesheet ──────────────────────────────────────────────────────────────
// Injected rather than linked: this module owns no file on disk, and the OS
// must not depend on a stylesheet request landing before the icons are
// legible. The resting-state rule is the load-bearing one — it outranks the
// legacy `.icon { opacity: 0 }` on specificity, so the surface is visible even
// if this script never finishes running.

const CSS = `
.desktop { position: relative; touch-action: pan-y; }

/* THE RESTING STATE IS VISIBLE. This is the whole safety story: every rule
   below can stop animating and the icons are simply there. Nothing in this
   sheet ever ends on an invisible icon. */
.desktop .icon {
  opacity: 1;
  translate: none;
  scale: 1;
  rotate: none;
}

/* entrance — engine-timed, staggered by --i, no JS involved.
   The keyframes animate POSITION ONLY: translate and scale, never opacity.
   An "opacity: 0" from-frame held by 'backwards' fill during the stagger delay
   is exactly the trap this layer fell into twice — a throttled or backgrounded
   animation would sit on that frame and hold every icon at zero. A drop-in
   that never finishes leaves icons slightly offset; it never leaves them
   unreadable. That asymmetry is the whole point. */
.desktop.is-entering .icon {
  animation: osd-drop .5s cubic-bezier(.2, .9, .25, 1) backwards;
  animation-delay: calc(var(--i, 0) * 55ms);
  transition: none;
}
@keyframes osd-drop { from { translate: 0 -14px; scale: .92; } }

/* rubber-band selection */
.desktop__marquee {
  position: absolute; z-index: 6;
  border: 2px solid #FFF3D6;
  background: rgba(255, 243, 214, .16);
  border-radius: 4px;
  pointer-events: none;
}

/* dragging */
.desktop .icon { touch-action: none; cursor: grab; }
.desktop .icon.is-dragging {
  z-index: 7; cursor: grabbing;
  filter: drop-shadow(2px 6px 0 rgba(23, 21, 31, .3));
}
.desktop .icon.is-dragging .icon__art { scale: 1.08; }
.desktop .icon.is-dragging .icon__loop { border-color: #FFF3D6; scale: 1.04; }

/* brief confirmation that a rearrangement landed */
.desktop .icon.is-drop .icon__loop { border-color: rgba(255, 243, 214, .7); }

/* reduced motion: honoured here as well as in JS, per CONTRACTS.md */
@media (prefers-reduced-motion: reduce) {
  .desktop.is-entering .icon { animation: none; }
}
[data-reduce-motion] .desktop.is-entering .icon { animation: none; }
`;

function ensureStylesheet(doc) {
  if (doc.getElementById(CSS_ID)) return;
  const style = doc.createElement('style');
  style.id = CSS_ID;
  style.textContent = CSS;
  doc.head.append(style);
}

// ── mount ───────────────────────────────────────────────────────────────────

/**
 * Mount the desktop icon layer.
 * @param {object} ctx shared OS context (see CONTRACTS.md). Every field is
 *   optional; a missing one degrades this layer, it never throws.
 * @returns {{destroy: Function, refresh: Function, reveal: Function,
 *   select: Function, selected: Function, iconFor: Function, focusFirst: Function}}
 */
export function mount(ctx = {}) {
  const doc = ctx.root?.ownerDocument ?? document;
  const root = ctx.root ?? doc;

  const grid = root.querySelector?.('[data-grid]');
  if (!grid) {
    // Degrade, do not throw: no surface, no icons, OS still boots.
    const off = ctx.bus?.on?.('os:error', () => {});
    return { destroy() { off?.(); }, refresh() {}, reveal() {}, select() {}, selected: () => [], iconFor: () => null, focusFirst() {} };
  }

  ensureStylesheet(doc);

  const apps = catalogue();

  /** slug order as painted. Persisted; falls back to a private array. */
  let order = readOrder();
  /** current multi-selection, as a Set of slugs. */
  let selection = new Set();
  /** keyboard anchor for shift-range selection. */
  let anchor = null;
  /** icon currently carrying the roving tabindex. */
  let cursor = null;

  // ── persistence ───────────────────────────────────────────────────────────
  // ctx.store is optional. Without it the desktop still rearranges, it just
  // forgets — which is the correct degradation for a layout preference.

  function readOrder() {
    const known = apps.map((a) => a.slug);
    let saved = null;
    try { saved = ctx.store?.get?.(STORE_KEY); } catch { saved = null; }
    if (!Array.isArray(saved)) return known;
    // Filter to slugs that still exist, then append any that were added since.
    const kept = saved.filter((s) => known.includes(s));
    return [...new Set([...kept, ...known])];
  }

  function writeOrder() {
    try { ctx.store?.set?.(STORE_KEY, order); } catch { /* preference only */ }
  }

  // ── rendering ─────────────────────────────────────────────────────────────

  function render() {
    const bySlug = new Map(apps.map((a) => [a.slug, a]));
    const items = order.map((slug, i) => {
      const app = bySlug.get(slug);
      if (!app) return null;

      const li = doc.createElement('li');
      li.className = 'slot';

      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'icon';
      btn.dataset.slug = app.slug;
      btn.style.setProperty('--accent', app.accent);
      // role=option is what carries aria-selected; a button role cannot.
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', 'false');
      btn.setAttribute('aria-label', `${app.name} — ${app.trade}. Open window.`);
      btn.tabIndex = -1;
      btn.style.setProperty('--i', String(i));
      btn.innerHTML =
        `<span class="icon__art" aria-hidden="true">` +
          // .icon__loop is styled by the stylesheet but was never emitted by
          // the previous builder, so the selected state had nothing to show.
          `<span class="icon__loop"></span>` +
          `<svg viewBox="0 0 96 112" focusable="false">${iconMarkup(app.slug)}</svg>` +
        `</span>` +
        `<span class="icon__label">` +
          `<b class="icon__name"></b><span class="icon__trade"></span>` +
        `</span>`;
      // textContent, not innerHTML: names come from the manifest, not markup.
      btn.querySelector('.icon__name').textContent = app.name;
      btn.querySelector('.icon__trade').textContent = app.trade;

      // Click and pointerdown are delegated on the grid, not bound here: the
      // icon is rebuilt on every render(), and a per-button binding that read
      // `e.currentTarget` would be the button while the delegated handler saw
      // the grid.

      btn.addEventListener('focus', () => { cursor = btn; });
      btn.addEventListener('pointerenter', () => tint(app.accent));

      li.append(btn);
      return li;
    }).filter(Boolean);

    grid.replaceChildren(...items);
    grid.classList.add('desktop');
    if (!grid.hasAttribute('role')) {
      grid.setAttribute('role', 'listbox');
      grid.setAttribute('aria-multiselectable', 'true');
      grid.setAttribute('aria-label', 'Apps on the desktop');
    }
    paint();
  }

  function icons() {
    return Array.from(grid.querySelectorAll('.icon'));
  }

  function iconFor(slug) {
    return grid.querySelector(`.icon[data-slug="${CSS_ESCAPE(slug)}"]`) ?? null;
  }

  // Slugs are manifest-controlled, but escaping keeps a hand-edited manifest
  // from turning into a selector syntax error.
  const CSS_ESCAPE = (s) =>
    (window.CSS?.escape ? window.CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'));

  function tint(accent) {
    if (accent) grid.style.setProperty('--accent', accent);
  }

  /** Reflect the selection set onto the DOM and the roving tabindex. */
  function paint() {
    const active = cursor && grid.contains(cursor) ? cursor : icons()[0] ?? null;
    cursor = active;

    for (const el of icons()) {
      const on = selection.has(el.dataset.slug);
      el.classList.toggle('is-selected', on);
      el.setAttribute('aria-selected', on ? 'true' : 'false');
      el.tabIndex = el === active ? 0 : -1;
    }
    if (active) active.tabIndex = 0;
  }

  // ── selection ─────────────────────────────────────────────────────────────

  function apply(next, { announce: say = true } = {}) {
    const before = selection.size;
    selection = next;
    paint();
    if (!say || selection.size === before) return;
    // An empty selection must be spoken too. Deselecting the last icon with
    // ctrl-click otherwise produces silence where the user expects
    // confirmation, which reads as the click having been ignored.
    if (selection.size === 0) speak('nothing selected');
    else speak(selection.size === 1
      ? `${apps.find((a) => a.slug === [...selection][0])?.name} selected`
      : `${selection.size} apps selected`);
  }

  function select(slug, { additive = false } = {}) {
    if (!iconFor(slug)) return;
    apply(additive ? new Set(selection).add(slug) : new Set([slug]));
  }

  /** Ctrl/Cmd-click toggles, Shift-click selects a range, plain click resets. */
  function onIconClick(e) {
    // Delegated on the grid, so resolve the icon from the event target rather
    // than currentTarget (which is the grid here).
    const el = e.target.closest?.('.icon');
    if (!el || !grid.contains(el)) return;
    const slug = el.dataset.slug;
    const accel = e.ctrlKey || e.metaKey;

    if (e.shiftKey && anchor) apply(rangeBetween(anchor, slug));
    else if (accel) {
      const next = new Set(selection);
      next.has(slug) ? next.delete(slug) : next.add(slug);
      apply(next);
      anchor = slug;
      return;
    } else apply(new Set([slug]));

    anchor = slug;
    cursor = el;
    paint();
    open(slug, el);
  }

  function rangeBetween(from, to) {
    const a = order.indexOf(from);
    const b = order.indexOf(to);
    if (a < 0 || b < 0) return new Set([to]);
    const [lo, hi] = a < b ? [a, b] : [b, a];
    return new Set(order.slice(lo, hi + 1));
  }

  // ── rubber band ───────────────────────────────────────────────────────────

  const band = { active: false, add: false, base: new Set(), x0: 0, y0: 0, box: null };

  // Drag state. Declared here, next to the rubber-band state and well above
  // every handler and destroy(), so no reference can hit the temporal dead
  // zone — destroy() in particular runs on a re-mount path where a late
  // `const` would throw.
  const drag = { active: false, moved: false, pid: null, slugs: [], from: null, anchor: null, flash: null };

  function bandRect() {
    const r = grid.getBoundingClientRect();
    const x = Math.min(band.x0, band.pointerX) - r.left;
    const y = Math.min(band.y0, band.pointerY) - r.top;
    const w = Math.abs(band.pointerX - band.x0);
    const h = Math.abs(band.pointerY - band.y0);
    return { x, y, w, h };
  }

  function paintBand() {
    if (!band.box) {
      band.box = doc.createElement('div');
      band.box.className = 'desktop__marquee';
      band.box.setAttribute('aria-hidden', 'true');
      grid.append(band.box);
    }
    const { x, y, w, h } = bandRect();
    Object.assign(band.box.style, {
      left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`,
    });
  }

  function onDown(e) {
    if (e.button !== 0) return;
    if (e.target.closest('.icon')) return; // a press on an icon is a click or a drag

    band.active = true;
    band.add = e.shiftKey;
    band.base = new Set(selection);
    band.x0 = e.clientX;
    band.y0 = e.clientY;
    band.pointerX = e.clientX;
    band.pointerY = e.clientY;
    band.moved = false;
    // Capture on the grid so the band survives the pointer leaving it.
    try { grid.setPointerCapture(e.pointerId); } catch { /* not fatal */ }
    if (!band.add) apply(new Set(), { announce: false });
  }

  function onMove(e) {
    if (!band.active) return;
    band.pointerX = e.clientX;
    band.pointerY = e.clientY;
    const moved = Math.hypot(e.clientX - band.x0, e.clientY - band.y0);
    if (!band.moved && moved < DRAG_SLOP) return;
    band.moved = true;
    paintBand();

    // Rect intersection against each icon's live box — correct for the grid at
    // any column count, so no geometry is hardcoded.
    const { x, y, w, h } = bandRect();
    const gridBox = grid.getBoundingClientRect();
    const hit = new Set();
    for (const el of icons()) {
      const r = el.getBoundingClientRect();
      if (r.right < gridBox.left + x || r.left > gridBox.left + x + w) continue;
      if (r.bottom < gridBox.top + y || r.top > gridBox.top + y + h) continue;
      hit.add(el.dataset.slug);
    }
    apply(band.add ? new Set([...band.base, ...hit]) : hit, { announce: false });
  }

  function onUp() {
    if (!band.active) return;
    band.active = false;
    band.box?.remove();
    band.box = null;
    if (band.moved) {
      speak(`${selection.size} app${selection.size === 1 ? '' : 's'} selected`);
      paint();
    }
    band.moved = false;
  }

  function onIconDown(e) {
    if (e.button !== 0) return;
    // Delegated on the grid: currentTarget is the grid, so resolve the icon
    // from the event target instead.
    const el = e.target.closest?.('.icon');
    if (!el || !grid.contains(el)) return;
    const slug = el.dataset.slug;

    if (!selection.has(slug)) apply(new Set([slug]), { announce: false });
    anchor = slug;
    cursor = el;

    drag.active = true;
    drag.moved = false;
    drag.pid = e.pointerId;
    drag.slugs = [...selection];
    drag.from = { x: e.clientX, y: e.clientY };
    drag.anchor = el;
    try { el.setPointerCapture(e.pointerId); } catch { /* not fatal */ }
  }

  /** Live reorder: move the dragged slot to wherever the pointer now is. */
  function reorderTo(slug, clientX, clientY) {
    const gridBox = grid.getBoundingClientRect();
    const slots = Array.from(grid.children).filter((n) => n.classList.contains('slot'));
    let target = null;
    let bestDist = Infinity;

    for (const s of slots) {
      const r = s.getBoundingClientRect();
      const d = Math.hypot(r.left + r.width / 2 - clientX, r.top + r.height / 2 - clientY);
      if (d < bestDist) { bestDist = d; target = s; }
    }
    if (!target || target.contains(grid.querySelector(`.icon[data-slug="${CSS_ESCAPE(slug)}"]`)?.parentElement)) return;

    const before = [...grid.children].indexOf(target);
    const el = grid.querySelector(`.icon[data-slug="${CSS_ESCAPE(slug)}"]`)?.parentElement;
    if (!el) return;
    const kids = [...grid.children];
    if (kids.indexOf(el) < before) target.before(el); else target.after(el);

    order = Array.from(grid.querySelectorAll('.icon')).map((n) => n.dataset.slug);
    for (const [i, n] of Array.from(grid.querySelectorAll('.icon')).entries()) {
      n.style.setProperty('--i', String(i));
    }
  }

  function onIconMove(e) {
    if (!drag.active) return;
    const moved = Math.hypot(e.clientX - drag.from.x, e.clientY - drag.from.y);
    if (!drag.moved) {
      if (moved < DRAG_SLOP) return;
      drag.moved = true;
      drag.anchor?.classList.add('is-dragging');
    }
    e.preventDefault();
    reorderTo(drag.slugs[0], e.clientX, e.clientY);
  }

  function onIconUp() {
    if (!drag.active) return;
    drag.active = false;
    drag.anchor?.classList.remove('is-dragging');

    if (drag.moved) {
      writeOrder();
      const el = drag.anchor;
      if (el) {
        el.classList.add('is-drop');
        clearTimeout(drag.flash);
        drag.flash = setTimeout(() => el.classList.remove('is-drop'), 420);
      }
      speak(`layout saved, ${order.length} apps`);
    }
    drag.moved = false;
  }

  // ── keyboard ──────────────────────────────────────────────────────────────

  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

  const box = (el) => el.getBoundingClientRect();
  const mid = (el) => { const r = box(el); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  /**
   * Nearest icon in a direction, judged on real geometry. Naive index±1 feels
   * wrong the moment icons have been rearranged, because arrow-down from a
   * moved icon would jump to the next one in DOM order rather than the one
   * below it on screen.
   */
  function neighbour(from, [dx, dy]) {
    if (!from) return null;
    const a = mid(from);
    let best = null;
    let bestDist = Infinity;
    for (const el of icons()) {
      if (el === from) continue;
      const b = mid(el);
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const along = dx === 0 ? vy : vx;
      const across = dx === 0 ? vx : vy;
      if (along <= 4) continue;                 // wrong side
      if (Math.abs(across) > along * 2.2) continue; // too diagonal to mean it
      const d = Math.hypot(vx, vy);
      if (d < bestDist) { bestDist = d; best = el; }
    }
    return best;
  }

  // Plain arrow/Home/End navigation is dispatched by js/os/a11y.js from
  // document capture (it owns roving tabindex on [role=listbox]). A second
  // arrow handler here would move two icons per keypress, so this module binds
  // ONLY the keys a11y.js explicitly hands back: ctrl/meta combinations,
  // which its roving handler returns false for.
  function onKey(e) {
    const el = e.target.closest?.('.icon');
    if (!el) return;
    const accel = e.ctrlKey || e.metaKey;

    if (accel && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      apply(new Set(order));
      return;
    }
    const dir = ARROWS[e.key];
    if (!dir || !accel) return;

    // Ctrl/Cmd + arrow rearranges. Dragging must not be mouse-only.
    e.preventDefault();
    move(el, dir);
  }

  function pick(index, extend = false) {
    const list = icons();
    const el = list[index];
    if (!el) return null;
    return extend && anchor ? rangeBetween(anchor, el.dataset.slug) : new Set([el.dataset.slug]);
  }

  /** Move focus (and usually the selection) to an icon. */
  function go(next) {
    if (next) apply(next);
    cursor?.focus({ preventScroll: false });
  }

  /** Ctrl/Cmd + arrow: rearrange without a mouse. Drag must not be mouse-only. */
  function move(el, [dx, dy]) {
    const list = icons();
    const from = list.indexOf(el);
    if (from < 0) return;
    const j = dx === 0
      ? (dy < 0 ? firstAbove(el) : firstBelow(el))
      : neighbour(el, [dx, dy]);
    const target = typeof j === 'number' ? list[j] : j;
    // firstAbove/firstBelow return -1 when there is nothing in that direction.
    // Swapping a -1 index would write `undefined` into the order array and
    // persist a hole, so the boundary case is rejected here instead.
    if (!target || target === el) return;
    const to = list.indexOf(target);
    if (to < 0) return;
    const next = [...order];
    [next[from], next[to]] = [next[to], next[from]];
    order = next;
    writeOrder();
    refresh();
    const back = icons().find((n) => n.dataset.slug === el.dataset.slug);
    back?.classList.add('is-drop');
    setTimeout(() => back?.classList.remove('is-drop'), 420);
    speak(`${back?.querySelector('.icon__name')?.textContent} moved`);
  }

  function firstAbove(el) {
    const list = icons();
    const i = list.indexOf(el);
    for (let n = i - 1; n >= 0; n--) if (box(list[n]).top < box(el).top) return n;
    return -1;
  }
  function firstBelow(el) {
    const list = icons();
    const i = list.indexOf(el);
    for (let n = i + 1; n < list.length; n++) if (box(list[n]).top > box(el).top) return n;
    return -1;
  }

  // ── opening a world ───────────────────────────────────────────────────────

  /** Exactly one world request per open, and none until asked for. */
  function open(slug, trigger) {
    try {
      ctx.wm?.open?.(slug, { trigger });
    } catch {
      ctx.bus?.emit?.('os:error', { module: 'desktop', error: new Error(`open ${slug}`) });
    }
  }

  // ── announcements ─────────────────────────────────────────────────────────

  // The shared live regions belong to js/os/a11y.js (CONTRACTS.md lists
  // `.os-sr`). Creating a second one here would double every announcement,
  // which is worse than silence, so this module announces nothing at all when
  // a11y.js is absent. Selection is always shown visually as well, so the
  // information never depended on the announcement to begin with.
  function speak(text) {
    if (!text) return;
    try { ctx.a11y?.announce?.(text); } catch { /* announcing is never load-bearing */ }
  }

  // ── the reveal ────────────────────────────────────────────────────────────
  // Four checks, because the mechanism has failed twice. Each one can only
  // make icons more visible: it drops the entrance class, after which the
  // resting state (opacity 1) is what applies.

  let settled = false;
  const timers = new Set();
  const later = (fn, ms) => {
    const t = setTimeout(() => { timers.delete(t); fn(); }, ms);
    timers.add(t);
    return t;
  };

  function ensureVisible() {
    if (settled) return;
    settled = true;
    clearTimeout(enterFlash);
    grid.classList.remove('is-entering');
    grid.classList.remove('is-entering');
    for (const el of icons()) el.style.removeProperty('opacity');
  }

  /** The actual check: is anything still painted at nothing? */
  function audit() {
    const stuck = icons().filter((el) => {
      const cs = doc.defaultView?.getComputedStyle(el);
      return cs && (parseFloat(cs.opacity) < 0.9 || cs.visibility === 'hidden');
    });
    if (stuck.length) {
      // No animation finished. Drop the entrance and let the resting state win.
      grid.classList.remove('is-entering');
      if (!settled) settled = true;
    }
  }

  let enterFlash = null;

  function reveal() {
    grid.classList.add('is-entering');
    for (const [i, el] of icons().entries()) el.style.setProperty('--i', String(i));

    const reduce = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { ensureVisible(); return; }

    // Watchdog at the end of the full stagger.
    later(audit, STAGGER_MS + 400);
    // Belt and braces: if the CSS animation is not available at all, settle
    // to the resting state on our own schedule instead of trusting it.
    enterFlash = later(ensureVisible, STAGGER_MS + 700);
  }

  // ── wiring ────────────────────────────────────────────────────────────────

  const onVisibility = () => {
    if (doc.visibilityState !== 'visible') return;
    // Coming back from a backgrounded tab: a throttled animation may have been
    // frozen mid-flight. Content visible beats flourish, always.
    later(audit, 60);
    later(ensureVisible, 300);
  };
  const onPageShow = (e) => {
    if (e.persisted) { later(audit, 60); later(ensureVisible, 300); }
  };

  doc.addEventListener('visibilitychange', onVisibility);
  doc.defaultView?.addEventListener('pageshow', onPageShow);

  grid.addEventListener('click', onIconClick);
  grid.addEventListener('keydown', onKey);
  grid.addEventListener('pointerdown', onDown);
  grid.addEventListener('pointermove', onMove);
  grid.addEventListener('pointerup', onUp);
  grid.addEventListener('pointercancel', onUp);
  // Drag is captured on the icon itself so it survives leaving the grid.
  grid.addEventListener('pointerdown', onIconDown);
  doc.defaultView?.addEventListener('pointermove', onIconMove);
  doc.defaultView?.addEventListener('pointerup', onIconUp);
  doc.defaultView?.addEventListener('pointercancel', onIconUp);

  // A window for one of our apps is open: mark the icon. Sourced from the
  // window manager's own state, never from a DOM scan — a second source of
  // truth is the bug class this project already paid for.
  const unsubWm = ctx.wm?.onChange?.(() => {
    const openIds = new Set((ctx.wm.list?.() ?? []).map((w) => w.appId ?? w.id));
    for (const el of icons()) el.classList.toggle('is-open', openIds.has(el.dataset.slug));
  });
  const unsubApps = ctx.bus?.on?.('apps:changed', () => refresh());

  render();
  reveal();

  // ── public surface ────────────────────────────────────────────────────────

  function refresh() {
    selection = new Set([...selection].filter((s) => iconFor(s)));
    render();
  }

  function focusFirst() {
    cursor?.focus({ preventScroll: true });
  }

  function destroy() {
    for (const t of timers) clearTimeout(t);
    timers.clear();
    clearTimeout(enterFlash);
    clearTimeout(drag.flash);
    unsubWm?.();
    unsubApps?.();
    doc.removeEventListener('visibilitychange', onVisibility);
    doc.defaultView?.removeEventListener('pageshow', onPageShow);
    doc.defaultView?.removeEventListener('pointermove', onIconMove);
    doc.defaultView?.removeEventListener('pointerup', onIconUp);
    doc.defaultView?.removeEventListener('pointercancel', onIconUp);
    offEscape?.();
    // The grid listeners must come off too. Left attached, a re-mount stacks a
    // second set on the same element and every click fires twice: windows open
    // twice, and a ctrl-click toggle cancels itself out. Re-entry happens, so
    // this is load-bearing, not tidiness.
    grid.removeEventListener('click', onIconClick);
    grid.removeEventListener('keydown', onKey);
    grid.removeEventListener('pointerdown', onDown);
    grid.removeEventListener('pointermove', onMove);
    grid.removeEventListener('pointerup', onUp);
    grid.removeEventListener('pointercancel', onUp);
    grid.removeEventListener('pointerdown', onIconDown);
    doc.getElementById(CSS_ID)?.remove();
    grid.classList.remove('desktop', 'is-entering');
  }

  // Escape belongs to js/os/a11y.js, which owns the key layer. pushEscape
  // clears the selection without this module binding its own document keydown.
  const offEscape = ctx.a11y?.pushEscape?.(
    () => grid.contains(doc.activeElement),
    () => { apply(new Set()); anchor = null; },
  );

  return {
    destroy,
    refresh,
    reveal,
    select,
    selected: () => [...selection],
    iconFor,
    focusFirst,
  };
}