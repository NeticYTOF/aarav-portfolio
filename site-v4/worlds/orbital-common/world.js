/* ═══════════════════════════════════════════════════════════════════
   ORBITAL COMMON — world.js

   One idea drives this whole site: the orbital field is a CAMERA.

   Dragging the field does not spin a decoration. It rotates a virtual
   camera around a fixed set of orbits, the project satellites are
   projected through that camera onto the screen, and whichever
   satellite comes closest to the front is the one the studio is
   currently "tracking" — so changing the angle reveals a different
   experiment.

   Geometry is done by hand: a point on a tilted circular orbit is
   rotated by inclination, then by yaw, then by pitch, and projected
   orthographically. Rings are re-sampled every frame into an SVG path
   so they deform correctly as the camera moves. Satellites are real
   elements in the DOM so they stay keyboard reachable and hit-testable.
   ═══════════════════════════════════════════════════════════════════ */

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/* ── the fixed geometry of the studio ── */
/* Radii are fractions of the field's half-size, so 1.0 sits exactly on
   the rim. The outermost overshoots to 1.02 so the studio name is
   genuinely enclosed by it. The innermost still clears the wordmark:
   its vertical semi-axis is the binding constraint, not its radius. */
const RINGS = [
  { r: 1.02, inc:  8 },
  { r: 0.92, inc: 24 },
  { r: 0.80, inc: 40 },
  { r: 0.68, inc: 56 },
];

const MODE_NOTES = {
  drift: 'Continuous motion. Satellites accelerate as your cursor comes near them.',
  array: 'Angles quantised to 30°. The field locks into a rigid twelve-sided array.',
  echo:   'Each satellite leaves four decaying echoes — the motion path made visible.',
};

const RING_SAMPLES = 84;
const ECHO_DEPTH = 4;
const ECHO_STEP = 0.055;      // radians of trail behind the satellite
const PROXIMITY = 0.34;       // fraction of the field that counts as "near"
const BOOST = 3.2;            // how much faster a satellite runs near the cursor
const PITCH_LIMIT = 1.15;     // radians

/* ── elements ── */
const field = document.getElementById('field');
const ringSvg = document.getElementById('rings');
const ringPaths = [...ringSvg.querySelectorAll('[data-ring]')];
const sats = [...field.querySelectorAll('.sat')];
const lockCode = field.querySelector('[data-lock-code]');
const lockFill = field.querySelector('[data-lock-fill]');
const hintEl = document.querySelector('[data-hint]');

const sigVal = document.querySelector('[data-sig-val]');
const sigBars = [...document.querySelectorAll('.sig__bars i')];

const modeButtons = [...document.querySelectorAll('.mode')];
const modeNote = document.querySelector('[data-mode-note]');

const tele = {
  yaw:    document.querySelector('[data-t-yaw]'),
  pitch:  document.querySelector('[data-t-pitch]'),
  mode:   document.querySelector('[data-t-mode]'),
  track:  document.querySelector('[data-t-track]'),
  samples:document.querySelector('[data-t-samples]'),
  load:   document.querySelector('[data-t-load]'),
};
const beam = document.querySelector('[data-beam]');

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let reduced = motionQuery.matches;

/* ── state ── */
const state = {
  yaw: -0.34,
  pitch: 0.26,
  yawVel: 0,
  pitchVel: 0,
  mode: 'drift',
  w: 0,
  h: 0,
  half: 1,
  dragging: false,
  pointer: { x: 0, y: 0, inside: false },
  tracked: null,
  exposed: new Set(),
  samples: 0,
  spin: 0,
};

/* each satellite carries its own phase, direction and rate */
const nodes = sats.map((el, i) => {
  const ring = Number(el.dataset.ring) || 0;
  return {
    el,
    ring,
    a: Number(el.dataset.a) * DEG + i * 0.4,
    spd: Number(el.dataset.spd) * DEG,
    boost: 1,
    x: 0, y: 0, z: 0,
    code: el.dataset.code,
    ghosts: [],
  };
});

/* echo ghosts are only built if the visitor ever asks for the mode */
function buildGhosts() {
  if (nodes.some((n) => n.ghosts.length)) return;
  for (const n of nodes) {
    for (let k = 1; k <= ECHO_DEPTH; k++) {
      const g = document.createElement('span');
      g.className = 'sat__ghost';
      g.setAttribute('aria-hidden', 'true');
      field.appendChild(g);
      n.ghosts.push(g);
    }
  }
}

/* ── projection ─────────────────────────────────────────────────── */

/* A point at orbital angle `a` on an inclined ring, seen from a camera
   at yaw/pitch. Returns screen offsets (px, relative to field centre)
   plus a depth in [-half, half]. */
function project(a, ring, yaw, pitch, half) {
  const inc = RINGS[ring].inc * DEG;
  const rr = RINGS[ring].r * half;

  let x = Math.cos(a) * rr;
  let y = Math.sin(a) * rr * Math.cos(inc);
  let z = Math.sin(a) * rr * Math.sin(inc);

  // yaw about Y
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;

  // pitch about X
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const y2 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp;

  return { x: x1, y: y2, z: z2 };
}

/* ── sizing ─────────────────────────────────────────────────────── */
function measure() {
  const rect = field.getBoundingClientRect();
  state.w = rect.width;
  state.h = rect.height;
  state.half = Math.max(40, Math.min(rect.width, rect.height) / 2);
  ringSvg.setAttribute('viewBox', `0 0 ${Math.round(rect.width)} ${Math.round(rect.height)}`);
}

function render() {
  const { yaw, pitch, half } = state;
  const quant = state.mode === 'array';
  const step = 30 * DEG;
  // the projection returns offsets from the middle of the field; the
  // SVG's origin is its top-left corner
  const cx = state.w / 2;
  const cy = state.h / 2;

  /* rings — resampled so they deform with the camera */
  for (let i = 0; i < ringPaths.length; i++) {
    let d = '';
    for (let s = 0; s <= RING_SAMPLES; s++) {
      let a = (s / RING_SAMPLES) * TAU;
      if (quant) a = Math.round(a / step) * step;
      const p = project(a, i, yaw, pitch, half);
      d += (s === 0 ? 'M' : 'L') + (cx + p.x).toFixed(1) + ' ' + (cy + p.y).toFixed(1);
    }
    ringPaths[i].setAttribute('d', d + 'Z');
  }

  /* satellites */
  let nearest = null;
  let nearestD = Infinity;

  for (const n of nodes) {
    const p = project(n.a, n.ring, yaw, pitch, half);
    n.x = p.x; n.y = p.y; n.z = p.z;

    // depth reads as scale and opacity, so the far side of the orbit
    // genuinely recedes instead of just sitting there
    const depth = (p.z / half + 1) / 2;
    const scale = 0.6 + 0.4 * depth;

    n.el.style.setProperty('--px', p.x.toFixed(1) + 'px');
    n.el.style.setProperty('--py', p.y.toFixed(1) + 'px');
    n.el.style.setProperty('--s', scale.toFixed(3));
    n.el.style.zIndex = String(5 + Math.round(p.z / half));

    if (state.mode === 'echo') {
      for (let k = 0; k < n.ghosts.length; k++) {
        const g = n.ghosts[k];
        const gp = project(n.a - ECHO_STEP * (k + 1), n.ring, yaw, pitch, half);
        g.style.setProperty('--px', gp.x.toFixed(1) + 'px');
        g.style.setProperty('--py', gp.y.toFixed(1) + 'px');
        g.style.setProperty('--s', (0.6 + 0.4 * ((gp.z / half + 1) / 2)).toFixed(3));
        g.style.setProperty('--g', (((ECHO_DEPTH - k) / ECHO_DEPTH) * depth).toFixed(3));
      }
    }

    /* cursor proximity: the nearer a satellite, the faster it runs */
    if (state.pointer.inside) {
      const d = Math.hypot(p.x - state.pointer.x, p.y - state.pointer.y);
      if (d < nearestD) { nearestD = d; nearest = n; }
    } else if (!nearest || p.z > nearest.z) {
      nearest = n;
    }
  }

  /* proximity boost, smoothed so it never snaps */
  const reach = state.half * PROXIMITY * 2;
  for (const n of nodes) {
    let target = 1;
    if (state.pointer.inside) {
      const d = Math.hypot(n.x - state.pointer.x, n.y - state.pointer.y);
      target = 1 + BOOST * Math.max(0, 1 - d / reach);
    }
    n.boost += (target - n.boost) * 0.08;
  }

  /* the camera is the readout */
  lockOn(nearest, nearestD, half);
}

/* ── tracking / reveal ──────────────────────────────────────────── */
function lockOn(node, distance, half) {
  const p = node ? { x: node.x, y: node.y, z: node.z } : null;
  let strength = 0;

  if (p) {
    strength = state.pointer.inside
      ? Math.max(0, 1 - distance / (half * PROXIMITY * 2))
      : Math.max(0, Math.min(1, (p.z / half + 1) / 2));
  }

  if (node !== state.tracked) {
    if (state.tracked) {
      state.tracked.el.classList.remove('is-track');
      const oldCard = document.getElementById(state.tracked.el.getAttribute('href').slice(1));
      if (oldCard) oldCard.classList.remove('is-target');
    }
    state.tracked = node;
    if (node) {
      node.el.classList.add('is-track');
      const card = document.getElementById(node.el.getAttribute('href').slice(1));
      if (card) card.classList.add('is-target');
      if (!state.exposed.has(node.code)) {
        state.exposed.add(node.code);
        state.samples = state.exposed.size;
      }
      lockCode.textContent = node.code;
      if (tele.track) tele.track.textContent = node.el.querySelector('.sat__tag').textContent;
      if (hintEl) hintEl.textContent = 'Locked. Open the note, or drag on.';
    }
  }

  lockFill.style.width = (strength * 100).toFixed(1) + '%';

  // the oscilloscope mirrors the same relationship
  if (beam && p) {
    const bx = Math.max(-1, Math.min(1, p.x / state.half)) * (state.w / 2 - 8);
    const by = Math.max(-1, Math.min(1, p.y / state.half)) * (state.h / 2 - 8);
    beam.style.setProperty('--bx', bx.toFixed(1) + 'px');
    beam.style.setProperty('--by', by.toFixed(1) + 'px');
  }

  state.spin = state.spin * 0.9 + strength * 0.1;
}

/* ── the loop ───────────────────────────────────────────────────── */
let last = 0;
let running = false;
let telemetryAt = 0;

function frame(now) {
  const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
  last = now;

  if (!reduced) {
    // orbital phases advance; each satellite runs at its own rate,
    // accelerated by cursor proximity
    for (const n of nodes) {
      n.a = (n.a + n.spd * n.boost * dt) % TAU;
    }

    // gentle idle camera drift, or coasting inertia after a drag
    if (state.dragging) {
      state.yaw += state.yawVel * dt;
      state.pitch += state.pitchVel * dt;
      state.yawVel *= 0.55;
      state.pitchVel *= 0.55;
    } else {
      state.yaw += 0.055 * dt;
      state.pitch += Math.sin(now / 4200) * 0.035 * dt;
    }
    state.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, state.pitch));
  }

  render();

  if (now - telemetryAt > 110) {
    telemetryAt = now;
    updateTelemetry();
  }

  if (reduced && !state.dragging) stop();
  else requestAnimationFrame(frame);
}

function play() {
  if (running) return;
  running = true;
  last = 0;
  requestAnimationFrame(frame);
}
function stop() { running = false; }

/* ── telemetry ──────────────────────────────────────────────────── */
function deg(v) {
  const d = v / DEG;
  return (d < 0 ? '-' : '+') + Math.abs(d).toFixed(1).padStart(5, '0') + '°';
}

function updateTelemetry() {
  if (tele.yaw) tele.yaw.textContent = deg(state.yaw);
  if (tele.pitch) tele.pitch.textContent = deg(state.pitch);
  if (tele.mode) tele.mode.textContent = state.mode;
  if (tele.samples) tele.samples.textContent = String(state.samples).padStart(2, '0');
  if (tele.load) {
    const mean = nodes.reduce((s, n) => s + n.boost, 0) / nodes.length;
    tele.load.textContent = Math.round(12 + ((mean - 1) / BOOST) * 100) + '%';
  }
}

/* ── dragging the field = moving the camera ─────────────────────── */
let dragId = null;
let startX = 0, startY = 0, startYaw = 0, startPitch = 0, moved = 0;

function toField(clientX, clientY) {
  const r = field.getBoundingClientRect();
  state.pointer.x = clientX - (r.left + r.width / 2);
  state.pointer.y = clientY - (r.top + r.height / 2);
  state.pointer.inside =
    clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
}

field.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  dragId = e.pointerId;
  field.setPointerCapture(e.pointerId);
  field.classList.add('is-dragging');
  state.dragging = true;
  state.yawVel = 0;
  state.pitchVel = 0;
  startX = e.clientX; startY = e.clientY;
  startYaw = state.yaw; startPitch = state.pitch;
  moved = 0;
  toField(e.clientX, e.clientY);
  play();
});

field.addEventListener('pointermove', (e) => {
  toField(e.clientX, e.clientY);
  if (dragId !== e.pointerId) return;
  const dx = e.clientX - startX;
  const dy = e.clientY - startY;
  moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
  state.yaw = startYaw + dx * 0.0052;
  state.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, startPitch + dy * 0.0040));
  state.yawVel = dx * 0.0052 * 12;
  state.pitchVel = dy * 0.0040 * 12;
});

function endDrag(e) {
  if (dragId !== e.pointerId) return;
  dragId = null;
  state.dragging = false;
  field.classList.remove('is-dragging');
  if (field.hasPointerCapture(e.pointerId)) field.releasePointerCapture(e.pointerId);
  if (reduced) stop();
}
field.addEventListener('pointerup', endDrag);
field.addEventListener('pointercancel', endDrag);
field.addEventListener('pointerleave', (e) => {
  state.pointer.inside = false;
  if (dragId === e.pointerId) endDrag(e);
});

/* a drag must not fire the satellite link underneath the pointer */
field.addEventListener('click', (e) => {
  if (moved > 6) { e.preventDefault(); e.stopPropagation(); moved = 0; }
}, true);

/* keyboard parity for the camera */
field.addEventListener('keydown', (e) => {
  const stepSize = e.shiftKey ? 0.34 : 0.12;
  let used = true;
  switch (e.key) {
    case 'ArrowLeft':  state.yaw -= stepSize; break;
    case 'ArrowRight': state.yaw += stepSize; break;
    case 'ArrowUp':    state.pitch = Math.max(-PITCH_LIMIT, state.pitch - stepSize); break;
    case 'ArrowDown':  state.pitch = Math.min(PITCH_LIMIT, state.pitch + stepSize); break;
    default: used = false;
  }
  if (used) { e.preventDefault(); play(); }
});

/* ── visual modes ───────────────────────────────────────────────── */
function setMode(mode) {
  state.mode = mode;
  field.dataset.mode = mode;
  for (const b of modeButtons) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  if (modeNote) modeNote.textContent = MODE_NOTES[mode];
  if (mode === 'echo') buildGhosts();
  if (tele.mode) tele.mode.textContent = mode;
  play();
}

for (const b of modeButtons) {
  b.addEventListener('click', () => setMode(b.dataset.mode));
}

/* ── lab notes: the tabs ────────────────────────────────────────── */
for (const tab of document.querySelectorAll('.tab')) {
  const note = document.getElementById(tab.getAttribute('aria-controls'));
  if (!note) continue;
  /* The drawer is driven entirely by .note's grid-template-rows
     0fr → 1fr transition. Measuring scrollHeight here read 0 while
     the drawer was collapsed, which pinned the note shut. */
  const setOpen = (open) => {
    tab.setAttribute('aria-expanded', String(open));
    if (open) {
      note.hidden = false;
      note.classList.add('is-open');
      return;
    }
    note.classList.remove('is-open');
    const done = () => {
      if (!note.classList.contains('is-open')) note.hidden = true;
      note.removeEventListener('transitionend', done);
    };
    note.addEventListener('transitionend', done);
  };
  tab.addEventListener('click', () => {
    setOpen(tab.getAttribute('aria-expanded') !== 'true');
  });
}

/* ── signal strength, driven by how much of the studio has loaded ── */
const observed = [...document.querySelectorAll('main > section')];
let litCount = 0;

function setSignal(count) {
  litCount = Math.max(litCount, count);
  const pct = Math.round((litCount / observed.length) * 100);
  sigVal.textContent = String(pct).padStart(2, '0') + '%';
  const bars = Math.round((litCount / observed.length) * sigBars.length);
  sigBars.forEach((b, i) => b.classList.toggle('on', i < bars));
}

const sectionObserver = new IntersectionObserver((entries) => {
  let n = 0;
  for (const e of entries) if (e.isIntersecting) n++;
  if (n) setSignal(litCount + n);
  if (litCount >= observed.length) sectionObserver.disconnect();
}, { threshold: 0.12 });

observed.forEach((s) => sectionObserver.observe(s));
setSignal(1);

/* ── experiment cards enter along their orbital trajectory ───────── */
const cardObserver = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (e.isIntersecting) {
      e.target.classList.add('is-in');
      cardObserver.unobserve(e.target);
    }
  }
}, { threshold: 0.16, rootMargin: '0px 0px -6% 0px' });

document.querySelectorAll('.exp').forEach((c) => cardObserver.observe(c));

/* ── resize ─────────────────────────────────────────────────────── */
function onResize() {
  measure();
  render();
}
window.addEventListener('resize', onResize, { passive: true });
if (window.ResizeObserver) new ResizeObserver(onResize).observe(field);

/* ── reduced-motion changes take effect live ────────────────────── */
function onMotionChange(e) {
  reduced = e.matches;
  if (reduced) { state.yawVel = 0; state.pitchVel = 0; stop(); }
  else play();
}
if (motionQuery.addEventListener) motionQuery.addEventListener('change', onMotionChange);
else if (motionQuery.addListener) motionQuery.addListener(onMotionChange);

/* don't burn cycles on a background tab */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop();
  else play();
});

/* ── boot ───────────────────────────────────────────────────────── */
measure();
setMode('drift');
play();
