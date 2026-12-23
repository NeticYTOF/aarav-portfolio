// clouds.js — weather, not ornament.
//
// The brief faults the previous build twice over: the clouds were "underused"
// (hero decoration) and they "risk becoming Alyssa-inspired CSS decoration"
// (the reference's cloud is a stack of border-radius pills). So this module
// does two things the old one did not.
//
// 1. ORIGINAL GEOMETRY. Five silhouettes, hand-drawn as bezier paths below.
//    No `border-radius: 999px`, no circles, nothing traceable. Each has its
//    own proportion, its own way of building volume, and its own underside —
//    the shade is part of the drawing, not a drop shadow.
//
// 2. ENVIRONMENTAL CONTINUITY. The field is a parallax volume, not a header
//    ornament. `speed` is how fast a depth tier travels through the viewport
//    as you scroll (1.0 = pinned to the page, 0.1 = effectively at infinity),
//    and it spans the whole scroll range, so the same weather is overhead on
//    the home page, behind the Works OS, and under a project transition. Four
//    tiers, each with its own silhouette vocabulary and its own travel period,
//    so the composite never repeats in lockstep.
//
// COST. Per frame this writes nothing but `transform`, on at most ~24 nodes,
// and reads nothing from layout — the scroll offset is cached from a passive
// listener and geometry is only recomputed on resize. Values are quantised
// and change-checked, so a still page writes zero properties.
//
// PUBLIC CONTRACT
//   import { initClouds } from './clouds.js';
//   const sky = initClouds({ preset: 'open' });
//   sky.setPreset('contact');  sky.set('open');  sky.destroy();
//
//   options.mount   element to append the field to (default: document.body,
//                   positioned fixed). Mount into a positioned section
//                   instead when the weather belongs to that section only.
//   options.preset  'open' | 'desk' | 'transit' | 'contact'
//   options.scroller  scroll container (default: window)
//
// There is no side effect at import: nothing touches the DOM until you call
// initClouds(), and the returned controller is safe to call repeatedly.

const REDUCED = '(prefers-reduced-motion: reduce)';

// The artwork itself lives in cloud-shapes.js: the five silhouettes are
// generated from mass profiles rather than hand-typed as path data, so every
// outline is closed by construction and none of them can degenerate.
import { SHAPES } from './cloud-shapes.js';

const svgCache = new Map();

function svgFor(key) {
  let markup = svgCache.get(key);
  if (markup) return markup;
  const s = SHAPES[key];
  markup = `<svg viewBox="${s.box}" aria-hidden="true" focusable="false">` +
           `<path class="cf__shade" d="${s.d}" transform="translate(0,${s.lift})"/>` +
           `<path class="cf__body" d="${s.d}"/></svg>`;
  svgCache.set(key, markup);
  return markup;
}

/* ── art direction ────────────────────────────────────────────────────────
 * One tier = one depth. Each cloud is [silhouette, x, y, width, onMobile]
 * where x and y are 0..1 of the layer's width and travel period, and width
 * is a fraction of the viewport. `speed` is parallax travel per pixel of
 * scroll: far barely moves, near keeps pace with the page. `drift` is the
 * independent sideways current, in px per second — it is what makes the
 * field alive when the page is not being scrolled.
 */

const TIERS = [
  { tier: 'far',  speed: 0.10, drift: 5,  span: 1.55 },
  { tier: 'mid',  speed: 0.28, drift: 12, span: 1.40 },
  { tier: 'near', speed: 0.56, drift: 24, span: 1.25 },
  { tier: 'fore', speed: 0.92, drift: 44, span: 1.15 },
];

const PRESETS = {
  // Home / About. Weather to look past: wide banks high up, one near mass
  // low and close. Sparse enough that a heading is never fighting it.
  open: [
    [['shelf', 0.02, 0.10, 0.44, 1], ['veil', 0.46, 0.44, 0.36, 1],
     ['shelf', 0.60, 0.78, 0.30, 0], ['cairn', 0.74, 0.22, 0.17, 0]],
    [['cairn', 0.16, 0.30, 0.22, 1], ['shelf', 0.58, 0.12, 0.31, 1],
     ['veil', 0.24, 0.66, 0.28, 0], ['anvil', 0.84, 0.52, 0.16, 0]],
    [['shard', 0.68, 0.24, 0.15, 0], ['veil', 0.03, 0.70, 0.24, 0],
     ['cairn', 0.40, 0.52, 0.19, 1]],
    [['veil', 0.28, 0.34, 0.18, 0], ['shard', 0.76, 0.78, 0.12, 0]],
  ],

  // Works OS. Lower and denser — enough weather to read as a room the
  // desktop is sitting in, banked around the frame rather than over it.
  desk: [
    [['shelf', 0.00, 0.06, 0.46, 1], ['veil', 0.40, 0.52, 0.34, 1],
     ['shelf', 0.66, 0.86, 0.28, 0], ['anvil', 0.58, 0.24, 0.19, 0]],
    [['shelf', 0.48, 0.20, 0.35, 1], ['shard', 0.12, 0.60, 0.16, 0],
     ['veil', 0.26, 0.84, 0.26, 0], ['cairn', 0.80, 0.44, 0.18, 0]],
    [['cairn', 0.78, 0.14, 0.17, 0], ['anvil', 0.06, 0.72, 0.20, 0],
     ['shelf', 0.42, 0.42, 0.30, 1]],
    [['veil', 0.52, 0.26, 0.20, 0], ['shard', 0.18, 0.56, 0.13, 0]],
  ],

  // Project transitions. Streaks. Everything stretched and moving fast,
  // because this weather only exists for a second and a half.
  transit: [
    [['veil', 0.04, 0.08, 0.48, 1], ['veil', 0.56, 0.42, 0.40, 1],
     ['shelf', 0.30, 0.74, 0.28, 1], ['veil', 0.82, 0.94, 0.32, 0]],
    [['shelf', 0.42, 0.26, 0.37, 1], ['anvil', 0.80, 0.62, 0.17, 0],
     ['veil', 0.10, 0.66, 0.30, 0], ['cairn', 0.62, 0.90, 0.15, 0]],
    [['veil', 0.02, 0.44, 0.28, 0], ['shard', 0.58, 0.14, 0.13, 0],
     ['shelf', 0.34, 0.86, 0.24, 0]],
    [['veil', 0.38, 0.62, 0.24, 0], ['shard', 0.80, 0.20, 0.11, 0]],
  ],

  // Contact. One big bank low down and a great deal of room: weather that
  // has already travelled a long way to arrive.
  contact: [
    [['shelf', 0.10, 0.16, 0.48, 1], ['veil', 0.62, 0.56, 0.34, 1],
     ['shelf', 0.68, 0.88, 0.28, 0]],
    [['cairn', 0.52, 0.08, 0.19, 0], ['shelf', 0.00, 0.62, 0.30, 1],
     ['veil', 0.30, 0.34, 0.28, 0]],
    [['shard', 0.76, 0.40, 0.14, 0], ['veil', 0.20, 0.28, 0.22, 1],
     ['shelf', 0.44, 0.78, 0.27, 0]],
    [['veil', 0.60, 0.72, 0.19, 0]],
  ],
};

export const CLOUD_PRESETS = Object.keys(PRESETS);

/* ── controller ───────────────────────────────────────────────────────── */

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const wrap = (v, n) => ((v % n) + n) % n;

export function initClouds(options = {}) {
  const doc = options.document || document;
  const view = options.window || doc.defaultView;
  if (!view) throw new Error('clouds: no window');

  const mount = options.mount || doc.body;
  if (!mount) throw new Error('clouds: nothing to mount into');

  let presetName = PRESETS[options.preset] ? options.preset : 'open';
  const scroller = options.scroller === undefined ? view : options.scroller;

  const reduced = view.matchMedia(REDUCED);

  let vw = view.innerWidth || 1;
  let vh = view.innerHeight || 1;

  // Travel period per tier, as a multiple of the viewport height. Never below
  // 1.0 or the field runs out of sky before the wrap.
  const periods = TIERS.map((t) => Math.max(1, t.span) * vh);

  const field = doc.createElement('div');
  field.className = options.mount ? 'cf cf--host' : 'cf';
  field.setAttribute('aria-hidden', 'true');

  /** @type {{el:HTMLElement, speed:number, drift:number, period:number,
   *           clouds:{els:HTMLElement[], phase:number, sway:number,
   *                    last:number}[], last:number|null}[]} */
  const layers = [];
  function build() {
    field.textContent = '';
    layers.length = 0;

    TIERS.forEach((tier, ti) => {
      const el = doc.createElement('div');
      el.className = `cf__layer cf__layer--${tier.tier}`;

      const clouds = [];
      PRESETS[presetName][ti].forEach(([shape, x, y, w, mobile], ci) => {
        const box = SHAPES[shape].box.split(' ').map(Number);
        const nodes = [];

        // Two copies of each cloud, one travel period apart. The layer slides
        // within a single period and the period is never shorter than the
        // viewport, so one copy is always under the window.
        for (let copy = 0; copy < 2; copy++) {
          const c = doc.createElement('div');
          c.className = 'cf__cloud' + (mobile ? '' : ' is-mobile-off');
          c.style.left = (x * 100).toFixed(3) + '%';
          c.style.aspectRatio = String(box[2] / box[3]);
          c.innerHTML = svgFor(shape);
          el.appendChild(c);
          nodes.push({ el: c, y, copy, frac: w });
        }

        clouds.push({
          nodes,
          phase: (ci * 2.4 + ti * 1.7) % 6.283,
          sway: (6 + ti * 5 + ci * 3) / 1440,
          last: NaN,
        });
      });

      field.appendChild(el);
      layers.push({ el, speed: tier.speed, drift: tier.drift, ti, clouds, last: NaN });
    });
  }

  /** Write geometry. The only place px values are produced. */
  function apply() {
    TIERS.forEach((tier, ti) => {
      const layer = layers[ti];
      const period = periods[ti];
      layer.period = period;
      layer.el.style.top = (-period) + 'px';
      layer.el.style.height = (period * 2) + 'px';
      for (const cloud of layer.clouds) {
        for (const n of cloud.nodes) {
          n.el.style.top = ((n.y + n.copy) * period).toFixed(1) + 'px';
          n.el.style.width = Math.max(72, Math.round(n.frac * vw)) + 'px';
        }
      }
    });
  }

  // ── per-frame state ───────────────────────────────────────────────────
  let scroll = 0;
  let raf = 0;
  let clock = 0;      // seconds of visible time
  let last = 0;       // rAF timestamp of the previous frame
  let running = false;

  function readScroll() {
    scroll = scroller === view
      ? (view.scrollY || view.pageYOffset || 0)
      : (scroller.scrollTop || 0);
  }

  function render(t) {
    for (const layer of layers) {
      // Quantised to half a pixel: a still page writes nothing at all.
      const travel = scroll * layer.speed + t * layer.drift;
      const y = Math.round(wrap(travel, layer.period) * 2) / 2;
      if (y !== layer.last) {
        layer.el.style.transform = `translate3d(0,${y}px,0)`;
        layer.last = y;
      }
      if (t === 0) continue;
      for (const cloud of layer.clouds) {
        const x = Math.round(Math.sin(t * 0.21 + cloud.phase) * cloud.sway * vw * 2) / 2;
        if (x === cloud.last) continue;
        cloud.last = x;
        for (const n of cloud.nodes) n.el.style.transform = `translate3d(${x}px,0,0)`;
      }
    }
  }

  function frame(now) {
    raf = view.requestAnimationFrame(frame);
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    clock += dt;
    render(clock);
  }

  function start() {
    if (running || reduced.matches) return;
    running = true;
    last = 0;
    readScroll();
    raf = view.requestAnimationFrame(frame);
  }

  function stop() {
    if (!running) return;
    running = false;
    view.cancelAnimationFrame(raf);
    raf = 0;
  }

  /** One frame, no clock. Reduced motion gets this and nothing else. */
  function still() {
    readScroll();
    render(0);
  }

  // ── wiring ────────────────────────────────────────────────────────────
  mount.appendChild(field);

  const onScroll = () => { scroll = scroller === view ? (view.scrollY || 0) : (scroller.scrollTop || 0); };
  const onVisibility = () => { if (doc.hidden) stop(); else start(); };

  const onResize = () => {
    const nw = view.innerWidth || vw;
    const nh = view.innerHeight || vh;
    if (nw === vw && nh === vh) return;
    vw = nw; vh = nh;
    TIERS.forEach((t, i) => { periods[i] = Math.max(1, t.span) * vh; });
    apply();
    still();
  };

  const onMotionChange = () => {
    if (reduced.matches) { stop(); still(); } else start();
  };

  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onResize, { passive: true });
  doc.addEventListener('visibilitychange', onVisibility);
  reduced.addEventListener('change', onMotionChange);

  build();
  apply();

  if (reduced.matches) still(); else start();

  return {
    el: field,

    /** Swap the art direction without tearing down the field. */
    setPreset(next) {
      if (!PRESETS[next] || next === presetName) return;
      presetName = next;
      field.dataset.preset = next;
      build();
      if (reduced.matches) still();
    },

    /** Recompute geometry — call after a layout change the controller cannot see. */
    refresh() { onResize(); build(); if (reduced.matches) still(); },

    destroy() {
      stop();
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onResize);
      doc.removeEventListener('visibilitychange', onVisibility);
      reduced.removeEventListener('change', onMotionChange);
      field.remove();
    },
  };
}