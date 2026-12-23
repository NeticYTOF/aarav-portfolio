// hero.js — the hero, built as a scene you are standing in.
//
// The container is one element, `[data-hero-scene]`. hero.css has already
// given it a locked height and painted the sky, so everything here is
// absolutely positioned and nothing can shift the page.
//
// initHero() reads no images and writes no files. Every shape is inline SVG
// or CSS, and every position is authored rather than random — the point of
// the scene is that it was composed, not that it was sprinkled.
//
//   initHero()                       first [data-hero-scene] on the page
//   initHero(el)                     that element
//   initHero('#hero')               that selector
//
// Returns { destroy } so a host that re-renders can tear the scene down.

import { WORLDS } from './worlds.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const el = (tag, cls, attrs) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (attrs) for (const k in attrs) node.setAttribute(k, attrs[k]);
  return node;
};

const svgEl = (tag, attrs) => {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const k in attrs) node.setAttribute(k, attrs[k]);
  return node;
};

// ─────────────────────────────────────────────────────────────────────────────
// weather
//
// Seven clouds, placed by hand so the left and right halves of the frame are
// balanced and nothing lands on the summit. Each is a list of bubbles on a
// shared baseline; the squashed ones read as stratus, the tall ones as
// cumulus, and the wide flat one as the haze you get at the horizon.
// ─────────────────────────────────────────────────────────────────────────────

const CLOUDS = [
  // far bank — behind the name
  { x: 4,  y: 20, w: 300, op: .30, scale: .82, drift: 96, delay: 0,
    bubbles: [[46, 46, 62, 44], [104, 32, 84, 56], [176, 44, 66, 46], [222, 52, 48, 36]] },
  { x: 58, y: 14, w: 250, op: .24, scale: .70, drift: 118, delay: -34,
    bubbles: [[38, 38, 70, 38], [104, 24, 92, 52], [186, 40, 58, 40]] },
  { x: 30, y: 40, w: 380, op: .20, scale: 1, drift: 132, delay: -70,
    bubbles: [[40, 26, 96, 26], [130, 20, 130, 30], [252, 24, 100, 28], [344, 30, 60, 22]] },
  { x: 76, y: 33, w: 220, op: .26, scale: .78, drift: 104, delay: -18,
    bubbles: [[42, 42, 58, 42], [92, 26, 76, 56], [160, 44, 50, 42]] },

  // near bank — crossing in front of the name
  { x: -6, y: 27, w: 460, op: .17, scale: 1.16, drift: 82, delay: -12,
    bubbles: [[48, 30, 120, 30], [160, 22, 170, 36], [318, 28, 130, 30]] },
  { x: 62, y: 24, w: 400, op: .15, scale: 1.08, drift: 90, delay: -48,
    bubbles: [[44, 34, 110, 34], [148, 22, 150, 44], [292, 32, 118, 34]] },
  { x: 22, y: 49, w: 300, op: .34, scale: .92, drift: 74, delay: -26,
    bubbles: [[40, 40, 72, 40], [100, 24, 88, 56], [180, 42, 62, 40]] },
];

function cloudSvg(bubbles, opacity) {
  const svg = svgEl('svg', {
    viewBox: `0 0 260 80`,
    width: 260,
    height: 80,
    'aria-hidden': 'true',
    focusable: 'false',
  });

  // three passes of the same silhouette: the body, the lit crown, and the
  // shadow that seats it in the sky. Cheap, and it stops the cloud reading
  // as a flat sticker.
  // three passes of one silhouette: the shadowed body, the lit crown, and
  // the cool seat underneath that keeps it from reading as a flat sticker.
  // The crown is pushed brighter than the layer's own opacity, or a cloud at
  // 20% is just a smudge.
  const body = svgEl('g', { fill: '#241D48', opacity: (opacity * 0.75).toFixed(3) });
  const crown = svgEl('g', { fill: '#FFF3D6', opacity: Math.min(1, opacity * 1.9).toFixed(3) });
  const seat = svgEl('g', { fill: '#7C6BD0', opacity: (opacity * 1.1).toFixed(3) });

  for (const [cx, cy, rx, ry] of bubbles) {
    body.append(svgEl('ellipse', { cx, cy: cy + 5, rx, ry }));
    crown.append(svgEl('ellipse', { cx, cy, rx, ry }));
    seat.append(svgEl('ellipse', { cx, cy: cy + 11, rx: rx * 0.96, ry: ry * 0.5 }));
  }
  svg.append(body, crown, seat);
  return svg;
}

// ─────────────────────────────────────────────────────────────────────────────
// the ten marks
//
// One silhouette per world, drawn in that world's accent and stood on the
// hill beside its lit window. Ten businesses become ten objects you can
// point at, which is the difference between a decorated name and a place
// that happens to be someone's work.
// ─────────────────────────────────────────────────────────────────────────────

const MARKS = {
  // a sun rising over a purple horizon
  'soluna-house': `<path d="M13 25h18M22 25v7M17 25a5 5 0 0 1 10 0" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/>
    <path d="M4 34h36" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>`,
  // a leaf grown into a floor plan
  'moss-and-form': `<path d="M22 34V13" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M22 22c0-6 5-10 12-10 0 7-4 11-12 11M22 29c0-5-4-8-10-8 0 6 3 9 10 9" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" fill="none"/>`,
  // a steaming bowl under a pink sign
  'neon-noodle-club': `<path d="M8 22h28a14 14 0 0 1-28 0z" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" fill="none"/>
    <path d="M6 36h32" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M17 18c0-3 3-3 3-6M23 18c0-3 3-3 3-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>`,
  // a wave curling into a circle
  tide: `<path d="M5 27c6-9 14-9 19-2s11 8 15 1" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" fill="none"/>
    <circle cx="30" cy="17" r="6" stroke="currentColor" stroke-width="2.2" fill="none"/>`,
  // a crescent moon over a page
  'paper-moon-press': `<path d="M27 9a9 9 0 1 0 6 15 11 11 0 0 1-6-15z" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" fill="none"/>
    <path d="M9 28h30M9 34h30M14 28v6M20 28v6M26 28v6" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>`,
  // a spoked wheel with a lamp
  'vanta-cycleworks': `<circle cx="20" cy="24" r="12" stroke="currentColor" stroke-width="2.4" fill="none"/>
    <path d="M20 12v24M8 24h24M11.5 15.5l17 17M28.5 15.5l-17 17" stroke="currentColor" stroke-width="1.6"/>
    <path d="M34 11h8M38 7v8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
  // a vessel with a sprig on it
  'pomelo-studios': `<path d="M14 18h16l-3 16H17z" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" fill="none"/>
    <path d="M22 18V9M22 13c0-3 3-4 6-4 0 3-2 4-6 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>`,
  // a small satellite over a grid
  'orbital-common': `<circle cx="22" cy="14" r="6" stroke="currentColor" stroke-width="2.2" fill="none"/>
    <path d="M13 9l-5-4M31 9l5-4M14 19l-6 4M30 19l6 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <path d="M9 31h26M9 36h26M16 28v11M28 28v11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  // a honey jar with a price tag
  'miel-market': `<path d="M15 15h14v18H15z" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" fill="none"/>
    <path d="M13 15h18M22 8v7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M29 22h9v8h-9z" stroke="currentColor" stroke-width="2" fill="none"/>`,
  // a lavender radio with a peach antenna
  'aerie-radio': `<rect x="8" y="18" width="28" height="18" rx="3" stroke="currentColor" stroke-width="2.4" fill="none"/>
    <circle cx="17" cy="27" r="4" stroke="currentColor" stroke-width="2" fill="none"/>
    <path d="M32 18l5-10M37 8a6 6 0 0 1 5 5M37 8a11 11 0 0 1 9 9" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>`,
};

// ─────────────────────────────────────────────────────────────────────────────
// ridgeline
//
// hero.css clips each hill to `polygon(var(--<name>-profile))`, and that same
// vertex list is the geometry. Read it back rather than keeping a second copy
// in this file, so the windows can never drift off the drawn silhouette — and
// so editing a profile in CSS is the only edit needed to re-stage them.

// ─────────────────────────────────────────────────────────────────────────────

function readProfile(el, prop) {
  const raw = getComputedStyle(el).getPropertyValue(prop).trim();
  const nums = raw.match(/-?[\d.]+/g);
  if (!nums || nums.length < 8) return null;

  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    // the y values in the custom property are fractions; polygon() adds 100%
    pts.push({ x: parseFloat(nums[i]) / 100, y: parseFloat(nums[i + 1]) / 100 });
  }
  return pts;
}

// height of the silhouette at u ∈ [0,1] across the box, as a percentage.
// Vertices are joined by straight edges, so linear interpolation is exact.
function heightAt(pts, u) {
  for (let i = 1; i < pts.length; i++) {
    if (u <= pts[i].x) {
      const a = pts[i - 1];
      const b = pts[i];
      const span = b.x - a.x;
      if (span <= 0) continue;
      const t = (u - a.x) / span;
      return (a.y + (b.y - a.y) * t) * 100;
    }
  }
  return pts[pts.length - 1].y * 100;
}

// where the ten stand. Authored u values: they straddle the summit without
// crowding it, and the last one sits back at the flank so the run reads as
// a hillside with things on it rather than a row of evenly spaced dots.
const DOOR_U = [.085, .165, .245, .325, .405, .495, .585, .685, .795, .905];

// ─────────────────────────────────────────────────────────────────────────────
// far motes — a seeded scatter, densest at the zenith, thinning toward the
// horizon so they read as depth rather than as noise.
// ─────────────────────────────────────────────────────────────────────────────

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildStars() {
  const rand = mulberry32(0x5EED1A);
  const svg = svgEl('svg', {
    viewBox: '0 0 100 100',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
    focusable: 'false',
  });

  for (let i = 0; i < 90; i++) {
    // square the vertical coordinate: the sky thins out as it nears the hills
    const y = Math.pow(rand(), 1.9) * 92;
    const x = rand() * 100;
    // avoid the sun's bloom, which would only wash them out
    if (Math.hypot(x - 50, y - 47) < 16) continue;

    const r = 0.09 + rand() * 0.19;
    svg.append(svgEl('circle', {
      cx: x.toFixed(2), cy: y.toFixed(2), r: r.toFixed(3),
      opacity: (0.18 + rand() * 0.5).toFixed(2),
    }));
  }

  return svg;
}

// the buildings
//
// Four silhouettes dealt out by index, so the hill has a skyline instead of one
// stamp repeated ten times. Drawn dark, lit only by the pane, which is set in
// the building's own accent — so each lit window is legibly that world's.
// ─────────────────────────────────────────────────────────────────────────────

const HOUSES = [
  // pitched roof
  `<rect x="3" y="10" width="26" height="20"/><path d="M1 10 16 1 31 10Z"/>`,
  // flat roof with a parapet
  `<rect x="2" y="6" width="28" height="24"/><rect x="0" y="3" width="32" height="4"/>`,
  // gable with a chimney
  `<rect x="4" y="11" width="24" height="19"/><path d="M2 11 16 3 30 11Z"/><rect x="23" y="1" width="3.5" height="6"/>`,
  // workshop: a low body under a lean-to
  `<rect x="4" y="8" width="24" height="22"/><path d="M2 8 30 3 30 8 2 13Z"/>`,
];

function houseSvg(index) {
  const shell = HOUSES[index % HOUSES.length];
  return `<g class="hero__shell" fill="#0C0819">${shell}</g>
    <rect class="hero__pane" x="11" y="17" width="10" height="11" fill="var(--accent, #FFF3D6)"/>
    <path class="hero__pane-bar" d="M11 22.5h10" stroke="#0C0819" stroke-width="1.4"/>`;
}


// ─────────────────────────────────────────────────────────────────────────────
// the scene
// ─────────────────────────────────────────────────────────────────────────────

// The headline is the worlds, not a name. The page's own h1 is T1ShellHome's;
// injecting a second one would fork the outline, so this is a <p> that reads
// as the biggest type in the frame without claiming the document's heading.
const WORD_LINES = ['Ten', 'worlds'];
const LEDE_HTML =
  'Lit on one hillside, before anyone else is up — ' +
  'and every one of them was <b>made by the same person</b>.';

function build() {
  const scene = document.createDocumentFragment();

  // sky is already painted by hero.css; this node only carries the haze that
  // has to sit above the motes.
  scene.append(el('div', 'hero__sky', { 'aria-hidden': 'true' }));

  const stars = el('div', 'hero__stars');
  stars.append(buildStars());
  scene.append(stars);

  const cloudFar = el('div', 'hero__clouds hero__clouds--far');
  const cloudNear = el('div', 'hero__clouds hero__clouds--near');
  CLOUDS.forEach((c, i) => {
    const bank = i < 4 ? cloudFar : cloudNear;
    const node = el('div', 'hero__cloud');
    node.style.setProperty('--cx', `${c.x}%`);
    node.style.setProperty('--cy', `${c.y}%`);
    node.style.setProperty('--cs', String(c.scale));
    node.style.setProperty('--cw', `${c.w}px`);
    node.style.setProperty('--cop', String(c.op));
    node.style.setProperty('--cd', `${0.25 + i * 0.11}s`);
    node.style.setProperty('--drift', `${c.drift}s`);
    node.style.setProperty('--ddelay', `${c.delay}s`);
    node.append(cloudSvg(c.bubbles, c.op));
    bank.append(node);
  });
  scene.append(cloudFar, cloudNear);

  // the headline: atmosphere, not the subject. It sits behind the near
  // weather and behind the near ridge, so the hill cuts its baseline.
  const word = el('p', 'hero__word');
  WORD_LINES.forEach((line, i) => {
    const span = el('span', 'hero__word-line');
    span.textContent = line;
    if (i) word.append(document.createTextNode(' '));
    word.append(span);
  });
  scene.append(word);

  // the midground ridge. Without it the near ridge has nothing to be near.
  const ridgeFar = el('div', 'hero__ridge--far', { 'aria-hidden': 'true' });
  scene.append(ridgeFar);

  // the near ridge, and the hill the ten are lit on
  const ridge = el('div', 'hero__ridge');
  const worlds = el('ul', 'hero__worlds', {
    'aria-label': 'The ten worlds on the hill',
  });

  WORLDS.forEach((world, i) => {
    const door = el('li', 'hero__door');
    door.style.setProperty('--dd', `${0.75 + i * 0.075}s`);
    if (world.accent) door.style.setProperty('--accent', world.accent);
    door.dataset.world = world.slug;

    const mark = svgEl('svg', {
      viewBox: '0 0 44 44',
      'aria-hidden': 'true',
      focusable: 'false',
    });
    mark.setAttribute('class', 'hero__mark');
    mark.innerHTML = MARKS[world.slug] || MARKS['orbital-common'];

    // A lit rectangle floating on a hillside is a coloured dot. A lit
    // rectangle with a wall, a roofline and a chimney behind it is a
    // building with the lights on — which is the claim the copy makes.
    // Four silhouettes, dealt out by index, so the hill has a skyline
    // rather than one stamp repeated ten times.
    const house = svgEl('svg', {
      viewBox: '0 0 32 30',
      'aria-hidden': 'true',
      focusable: 'false',
    });
    house.setAttribute('class', 'hero__house');
    house.innerHTML = houseSvg(i);

    door.append(mark, house);

    // the silhouette is redundant to a screen reader and noise to the layout,
    // so the name lives in here
    const label = el('span', 'hero__vh');
    label.textContent = `${world.name} — ${world.trade}`;
    door.append(label);

    worlds.append(door);
  });

  ridge.append(worlds);
  scene.append(ridge);
  scene.append(el('div', 'hero__ground', { 'aria-hidden': 'true' }));

  const note = el('div', 'hero__note');
  const lede = el('p', 'hero__note-lede');
  lede.innerHTML = LEDE_HTML;
  const sub = el('p', 'hero__note-sub');
  sub.textContent = 'Ten businesses · ten design systems';
  note.append(lede, sub);
  scene.append(note);

  const cue = el('div', 'hero__cue', { 'aria-hidden': 'true' });
  cue.append(el('span', 'hero__cue-chevron'));
  const cueText = el('span');
  cueText.textContent = 'Scroll';
  cue.append(cueText);
  scene.append(cue);

  return {
    fragment: scene,
    ridge,
    doors: Array.from(worlds.children),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// init
// ─────────────────────────────────────────────────────────────────────────────

export function initHero(target) {
  const host = resolve(target);
  if (!host) return null;
  if (host.__heroScene) return host.__heroScene;

  const { fragment, ridge, doors } = build();
  host.append(fragment);

  const state = {
    host,
    ridge,
    doors,
    frame: 0,
    pointerX: 0,
    pointerY: 0,
    visible: true,
    reduced: false,
    disposers: [],
  };

  // ── geometry ──────────────────────────────────────────────────────────────
  // Doors stand on the silhouette CSS actually draws. Recomputed on resize
  // because the profile itself changes at the narrow breakpoint.
  const placeDoors = () => {
    const pts = readProfile(ridge, '--near-profile');
    if (!pts) return;

    doors.forEach((door, i) => {
      const u = DOOR_U[i];
      if (u === undefined) return;
      // near the flanks the hill turns away, so objects there read smaller
      const crown = 1 - Math.abs(u - 0.5) * 2;
      const depth = 0.72 + crown * 0.28;

      door.style.setProperty('--x', `${(u * 100).toFixed(3)}%`);
      door.style.setProperty('--y', `${heightAt(pts, u).toFixed(3)}%`);
      door.style.setProperty('--ds', depth.toFixed(3));
    });
  };

  // ── motion ────────────────────────────────────────────────────────────────
  // One rAF, one scroll read, and only `transform` custom properties written.
  // Nothing here reads layout per frame, so there is nothing to reflow.
  const apply = () => {
    state.frame = 0;
    if (state.reduced) return;
    if (!state.visible) return;

    const rect = state.host.getBoundingClientRect();
    if (rect.bottom < 0) return;

    // how far the hero has been scrolled through, 0 → 1
    const travel = Math.min(1, Math.max(0, -rect.top / Math.max(rect.height, 1)));
    state.host.style.setProperty('--px', (travel * 120).toFixed(2));
    state.host.style.setProperty('--mx', state.pointerX.toFixed(2));
    state.host.style.setProperty('--my', state.pointerY.toFixed(2));
  };

  const schedule = () => {
    if (state.frame || state.reduced) return;
    state.frame = requestAnimationFrame(apply);
  };

  const onScroll = () => schedule();
  const onResize = () => {
    placeDoors();
    schedule();
  };
  const onPointer = (e) => {
    if (e.pointerType === 'touch' || state.reduced) return;
    const rect = state.host.getBoundingClientRect();
    // normalised to a few px at the edges, so the scene leans rather than swims
    state.pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * -14;
    state.pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * -9;
    schedule();
  };

  // ── reduced motion ────────────────────────────────────────────────────────
  // Matched live, so toggling the OS setting re-freezes the scene instead of
  // leaving it drifting.
  const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const onMotion = () => {
    state.reduced = motionQuery.matches;
    if (state.reduced) {
      cancelAnimationFrame(state.frame);
      state.frame = 0;
      state.host.style.removeProperty('--px');
      state.host.style.removeProperty('--mx');
      state.host.style.removeProperty('--my');
    }
  };
  onMotion();

  // ── visibility ────────────────────────────────────────────────────────────
  // Once the hero is off screen the scene costs nothing: one observer, no rAF.
  const io = new IntersectionObserver(([entry]) => {
    state.visible = entry.isIntersecting;
    if (state.visible) schedule();
  }, { rootMargin: '120px' });
  io.observe(state.host);

  // ── resize ────────────────────────────────────────────────────────────────
  const ro = 'ResizeObserver' in window
    ? new ResizeObserver(placeDoors)
    : null;
  if (ro) ro.observe(ridge);

  // ── wiring ────────────────────────────────────────────────────────────────
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onResize, { passive: true });
  if (matchMedia('(pointer: fine)').matches) {
    state.host.addEventListener('pointermove', onPointer, { passive: true });
  }
  motionQuery.addEventListener('change', onMotion);

  state.disposers = [
    () => removeEventListener('scroll', onScroll),
    () => removeEventListener('resize', onResize),
    () => state.host.removeEventListener('pointermove', onPointer),
    () => motionQuery.removeEventListener('change', onMotion),
    () => io.disconnect(),
    () => ro && ro.disconnect(),
    () => cancelAnimationFrame(state.frame),
  ];

  placeDoors();
  requestAnimationFrame(() => host.classList.add('is-ready'));
  apply();

  state.destroy = () => {
    state.disposers.forEach((fn) => fn());
    state.disposers = [];
    host.classList.remove('is-ready');
    for (const prop of ['--px', '--mx', '--my']) host.style.removeProperty(prop);
    host.replaceChildren();
    delete host.__heroScene;
  };

  host.__heroScene = state;
  return state;
}

function resolve(target) {
  if (!target) return document.querySelector('[data-hero-scene]');
  if (typeof target === 'string') return document.querySelector(target);
  if (target.nodeType === 1) return target;
  return null;
}

export default initHero;
