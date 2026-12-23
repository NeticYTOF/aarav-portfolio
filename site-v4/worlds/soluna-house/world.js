/* ══════════════════════════════════════════════════════════════════════
   SOLUNA HOUSE — world.js

   The signature interaction is the time-of-day dial. Everything in the
   hero is derived from ONE number: the hour, 06:00 → 22:00.

   The day is described by seven stops. Each stop holds a colour for
   every part of the scene, and — importantly — every colour in a stop
   is a blend of two of the six house colours. There is no seventh
   colour in this world. Sliding the dial, or scrolling, interpolates
   between the stops and writes the result into CSS custom properties.
   ════════════════════════════════════════════════════════════════════ */

const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ── colour maths ───────────────────────────────────────────────────── */

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (c) => '#' + c.map((n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0')).join('');

/** blend two hexes — t = 0 gives a, t = 1 gives b */
const mix = (a, b, t) => {
  const A = rgb(a), B = rgb(b);
  return toHex([0, 1, 2].map((i) => A[i] + (B[i] - A[i]) * t));
};

const P = {
  cream: '#FFF8EE',   // shell cream
  lav: '#C7B8FF',     // dawn lavender
  violet: '#6D5BD0',  // sea violet
  coral: '#F28F86',   // sunset coral
  ink: '#25213A',     // deep ink
  sky: '#DDEBFF',     // pale sky
};

/* ── the day, in seven stops ────────────────────────────────────────── */

const STOPS = [
  { h: 6.0, name: 'first light',
    sky1: mix(P.cream, P.coral, .34), sky2: mix(P.lav, P.coral, .26), sky3: mix(P.sky, P.cream, .34),
    sunFill: mix(P.cream, P.coral, .40), sunCore: mix(P.cream, P.coral, .12), sunGlow: P.coral,
    sea1: mix(P.violet, P.ink, .46), sea2: mix(P.violet, P.lav, .46),
    plateSat: .74, plateCon: .90, plateBri: 1.02, plateSep: .20,
    wash: P.coral, washA: .17, accent: P.coral, heroInk: P.ink,
    elev: .06, moonOp: 0, starOp: 0, cloudShift: -5, cloudOp: .52, tintA: 16 },

  { h: 8.5, name: 'morning',
    sky1: mix(P.sky, P.lav, .34), sky2: mix(P.sky, P.cream, .46), sky3: mix(P.sky, P.cream, .14),
    sunFill: mix(P.cream, P.coral, .18), sunCore: mix(P.cream, P.coral, .06), sunGlow: mix(P.coral, P.cream, .46),
    sea1: mix(P.violet, P.ink, .16), sea2: mix(P.sky, P.cream, .40),
    plateSat: 1.00, plateCon: 1.06, plateBri: 1.06, plateSep: .04,
    wash: P.sky, washA: .08, accent: P.violet, heroInk: P.ink,
    elev: .38, moonOp: 0, starOp: 0, cloudShift: -2, cloudOp: .44, tintA: 14 },

  { h: 12.0, name: 'high sun',
    sky1: mix(P.sky, P.violet, .16), sky2: P.sky, sky3: mix(P.sky, P.cream, .58),
    sunFill: mix(P.cream, P.sky, .16), sunCore: mix(P.cream, P.sky, .04), sunGlow: mix(P.cream, P.coral, .30),
    sea1: mix(P.violet, P.sky, .20), sea2: mix(P.sky, P.cream, .60),
    plateSat: 1.06, plateCon: 1.15, plateBri: 1.13, plateSep: .00,
    wash: P.cream, washA: .06, accent: P.violet, heroInk: P.ink,
    elev: .86, moonOp: 0, starOp: 0, cloudShift: 1, cloudOp: .36, tintA: 12 },

  { h: 15.5, name: 'afternoon',
    sky1: mix(P.sky, P.lav, .30), sky2: mix(P.sky, P.cream, .40), sky3: mix(P.cream, P.coral, .16),
    sunFill: mix(P.cream, P.coral, .30), sunCore: mix(P.cream, P.coral, .14), sunGlow: mix(P.cream, P.coral, .52),
    sea1: mix(P.violet, P.ink, .06), sea2: mix(P.cream, P.coral, .14),
    plateSat: 1.10, plateCon: 1.12, plateBri: 1.09, plateSep: .07,
    wash: P.coral, washA: .10, accent: mix(P.violet, P.coral, .34), heroInk: P.ink,
    elev: .60, moonOp: 0, starOp: 0, cloudShift: 3, cloudOp: .38, tintA: 15 },

  { h: 18.5, name: 'golden hour',
    sky1: mix(P.coral, P.cream, .34), sky2: mix(P.coral, P.lav, .38), sky3: mix(P.coral, P.cream, .58),
    sunFill: mix(P.cream, P.coral, .58), sunCore: mix(P.cream, P.coral, .38), sunGlow: P.coral,
    sea1: mix(P.violet, P.coral, .22), sea2: mix(P.coral, P.cream, .46),
    plateSat: 1.14, plateCon: 1.10, plateBri: 1.02, plateSep: .24,
    wash: P.coral, washA: .19, accent: P.coral, heroInk: P.ink,
    elev: .20, moonOp: 0, starOp: .07, cloudShift: 6, cloudOp: .50, tintA: 22 },

  { h: 20.0, name: 'dusk',
    sky1: mix(P.violet, P.ink, .38), sky2: mix(P.violet, P.lav, .44), sky3: mix(P.coral, P.cream, .26),
    sunFill: mix(P.coral, P.cream, .28), sunCore: mix(P.coral, P.cream, .18), sunGlow: mix(P.coral, P.violet, .34),
    sea1: mix(P.violet, P.ink, .62), sea2: mix(P.violet, P.coral, .26),
    plateSat: .68, plateCon: 1.06, plateBri: .87, plateSep: .12,
    wash: P.violet, washA: .24, accent: P.lav, heroInk: P.ink,
    elev: .03, moonOp: .25, starOp: .38, cloudShift: 8, cloudOp: .44, tintA: 30 },

  { h: 22.0, name: 'night',
    sky1: P.ink, sky2: mix(P.ink, P.violet, .52), sky3: mix(P.violet, P.lav, .18),
    sunFill: mix(P.cream, P.sky, .30), sunCore: mix(P.cream, P.sky, .10), sunGlow: mix(P.sky, P.violet, .48),
    sea1: mix(P.ink, P.violet, .30), sea2: mix(P.violet, P.lav, .34),
    plateSat: .32, plateCon: .98, plateBri: .60, plateSep: .06,
    wash: P.ink, washA: .36, accent: P.lav, heroInk: P.cream,
    elev: -.30, moonOp: 1, starOp: 1, cloudShift: 10, cloudOp: .22, tintA: 40 },
];

const COLOR_KEYS = new Set(['sky1', 'sky2', 'sky3', 'sunFill', 'sunCore', 'sunGlow', 'sea1', 'sea2', 'wash', 'accent', 'heroInk']);

function phaseName(h) {
  if (h < 8) return 'first light';
  if (h < 11) return 'morning';
  if (h < 14) return 'high sun';
  if (h < 17) return 'afternoon';
  if (h < 19) return 'golden hour';
  if (h < 20.6) return 'dusk';
  return 'night';
}

/** interpolate the whole scene at a given hour and write it to :root */
function render(hour) {
  let i = 0;
  while (i < STOPS.length - 2 && hour > STOPS[i + 1].h) i++;
  const a = STOPS[i], b = STOPS[i + 1];
  const t = clamp((hour - a.h) / (b.h - a.h), 0, 1);
  const v = (k) => (COLOR_KEYS.has(k) ? mix(a[k], b[k], t) : a[k] + (b[k] - a[k]) * t);

  const scene = document.querySelector('.hero__scene');
  const h = scene ? scene.clientHeight : innerHeight;
  // elev 0 → low on the waterline, elev 1 → high overhead

  // Constrain the travel. Raw arc maths put the disc 187px below the fold at
  // dawn on a 900px screen, and clipped it against the plate on a phone. The
  // sun still rises — but it stays a body in the frame, not a cut-off circle.
  const orb = document.querySelector('.orbwrap');
  const r = (orb ? orb.offsetWidth : h * 0.3) / 2;
  const raw = (88 - v('elev') * 70) / 100 * h;
  const lo = r * 0.86;                            // a sliver may leave the top
  const hi = Math.max(lo, h - r * 0.80);          // never a hard cut at the foot
  const y = clamp(raw, lo, hi);

  const s = root.style;
  s.setProperty('--sky-1', v('sky1'));
  s.setProperty('--sky-2', v('sky2'));
  s.setProperty('--sky-3', v('sky3'));
  s.setProperty('--sun-fill', v('sunFill'));
  s.setProperty('--sun-core', v('sunCore'));
  s.setProperty('--sun-glow', v('sunGlow'));
  s.setProperty('--orb-y', y.toFixed(1) + 'px');
  s.setProperty('--moon-op', v('moonOp').toFixed(3));
  s.setProperty('--star-op', v('starOp').toFixed(3));
  s.setProperty('--sea-1', v('sea1'));
  s.setProperty('--sea-2', v('sea2'));
  s.setProperty('--plate-sat', v('plateSat').toFixed(3));
  s.setProperty('--plate-con', v('plateCon').toFixed(3));
  s.setProperty('--plate-bri', v('plateBri').toFixed(3));
  s.setProperty('--plate-sep', v('plateSep').toFixed(3));
  s.setProperty('--wash', v('wash'));
  s.setProperty('--wash-a', v('washA').toFixed(3));
  s.setProperty('--accent', v('accent'));
  s.setProperty('--hero-ink', v('heroInk'));
  s.setProperty('--cloud-shift', v('cloudShift').toFixed(2) + 'vw');
  s.setProperty('--cloud-op', v('cloudOp').toFixed(3));
  s.setProperty('--tint-a', v('tintA').toFixed(1) + '%');

  const hh = Math.floor(hour);
  const mm = Math.round((hour - hh) * 60);
  const clock = `${String(mm ? hh : hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const read = `${clock} · ${phaseName(hour)}`;
  if (dialRead.textContent !== read) dialRead.textContent = read;
  return read;
}

/* ── stars ──────────────────────────────────────────────────────────── */

(function stars() {
  const svg = document.getElementById('stars');
  if (!svg) return;
  let seed = 20194;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const frag = document.createDocumentFragment();
  for (let n = 0; n < 90; n++) {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    c.setAttribute('cx', (rnd() * 1600).toFixed(1));
    c.setAttribute('cy', (rnd() * 620).toFixed(1));
    c.setAttribute('r', (0.6 + rnd() * 1.5).toFixed(2));
    c.setAttribute('opacity', (0.25 + rnd() * 0.75).toFixed(2));
    frag.appendChild(c);
  }
  svg.appendChild(frag);
})();

/* ── the dial ───────────────────────────────────────────────────────── */

const dialTrack = document.getElementById('dialTrack');
const dialPath = document.getElementById('dialPath');
const dialSun = document.getElementById('dialSun');
const dialInput = document.getElementById('dialInput');
const dialRead = document.getElementById('dialRead');
const dialMode = document.getElementById('dialMode');
const dialAuto = document.getElementById('dialAuto');
const hero = document.querySelector('.hero');
const heroCue = document.getElementById('heroCue');

const RAD = Math.PI / 180;
const SPAN = 100;          // degrees the sun sweeps along the arc
const START = 40;          // arc begins here, off the left end

let hour = 6;
let manual = false;
let R = 0, cx = 0, cy = 0, H = 0, W = 0;

/** real arc geometry: W = 2·R·cos(START), H = R·(1 − sin(START)) */
function measureDial() {
  W = dialTrack.clientWidth;
  R = W / (2 * Math.cos(START * RAD));
  cx = W / 2;
  cy = R;
  H = R * (1 - Math.sin(START * RAD));
  dialTrack.style.height = Math.max(72, H) + 'px';

  // a polyline rather than an A-command: no arc-flag ambiguity, pixel-exact
  let d = '';
  const N = 56;
  for (let i = 0; i <= N; i++) {
    const th = (START + (SPAN * i) / N) * RAD;
    const x = cx + R * Math.cos(th);
    const y = cy - R * Math.sin(th);
    d += (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2) + ' ';
  }
  dialPath.setAttribute('d', d.trim());
  placeSun(hour);
}

function placeSun(h) {
  const p = clamp((h - 6) / 16, 0, 1);
  const th = (START + SPAN * p) * RAD;
  dialSun.style.left = (cx + R * Math.cos(th)).toFixed(2) + 'px';
  dialSun.style.top = (cy - R * Math.sin(th)).toFixed(2) + 'px';
  dialInput.value = String(h);
}

function setManual(on) {
  manual = on;
  dialAuto.hidden = !on;
  dialMode.textContent = on
    ? 'You have the light. Everything above follows your hand.'
    : 'Scrolling moves the sun.';
}

dialInput.addEventListener('input', () => {
  hour = parseFloat(dialInput.value);
  setManual(true);
  heroCue.classList.add('is-gone');
  render(hour);
  placeSun(hour);
});

dialAuto.addEventListener('click', () => {
  setManual(false);
});

/* ── scrolling moves the sun (desktop, motion permitted) ───────────── */

const canScrollDrive = () => innerWidth > 860 && !reduced.matches;

function fromScroll() {
  if (!canScrollDrive()) return;
  const span = hero.offsetHeight - innerHeight;
  if (span <= 0) return;
  const p = clamp(-hero.getBoundingClientRect().top / span, 0, 1);
  hour = 6 + p * 16;
  render(hour);
  placeSun(hour);
}

/* ── nav ────────────────────────────────────────────────────────────── */

(function nav() {
  const toggle = document.getElementById('navtoggle');
  const menu = document.getElementById('nav');
  const bar = document.getElementById('topbar');
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!open));
    menu.classList.toggle('is-open', !open);
  });
  menu.addEventListener('click', (e) => {
    if (e.target.tagName === 'A') {
      toggle.setAttribute('aria-expanded', 'false');
      menu.classList.remove('is-open');
    }
  });
  addEventListener('scroll', () => {
    bar.classList.toggle('is-solid', scrollY > innerHeight * 0.55);
  }, { passive: true });
})();

/* ── rooms: the rail, the plan labels, the stamp ────────────────────── */

const ROOMS = [
  { n: '01', name: 'La Lampara', line: 'The top room under the roof. You wake to the lamp turning.',
    specs: [['Bed', 'King, low'], ['Bath', 'Shower, sea window'], ['Outlook', 'Water + the lantern'], ['Size', '22 m²']],
    rate: 'from €340 a night', floor: 'one flight up' },
  { n: '02', name: 'Vela Viola', line: 'Painted in the violet the water turns at four in the afternoon.',
    specs: [['Bed', 'King'], ['Bath', 'Tub and shower'], ['Outlook', 'Sea, west'], ['Size', '24 m²']],
    rate: 'from €390 a night', floor: 'the quiet side' },
  { n: '03', name: 'Corte del Sale', line: 'Ground floor, doors onto the salt courtyard. Cool from four onward.',
    specs: [['Bed', 'King'], ['Bath', 'Shower'], ['Outlook', 'Courtyard, lemon tree'], ['Size', '20 m²']],
    rate: 'from €310 a night', floor: 'step-free from the lane' },
  { n: '05', name: 'Due Vele', line: 'Two windows, two beds, and one very good argument about the wind.',
    specs: [['Bed', 'Twins'], ['Bath', 'Shower'], ['Outlook', 'Sea, south'], ['Size', '21 m²']],
    rate: 'from €330 a night', floor: 'best for friends' },
  { n: '07', name: 'Il Gelsomino', line: 'Opens onto the garden where the jasmine starts in May and does not stop.',
    specs: [['Bed', 'Double'], ['Bath', 'Tub'], ['Outlook', 'Garden, walled'], ['Size', '26 m²']],
    rate: 'from €360 a night', floor: 'ground floor, garden' },
  { n: '09', name: 'Terrazza della Luna', line: 'A table for two, a horizon, and no curtains at all.',
    specs: [['Bed', 'King'], ['Bath', 'Outdoor shower'], ['Outlook', 'Sea and sky'], ['Size', '28 m²']],
    rate: 'from €480 a night', floor: 'the top floor' },
];

// where each name sits on the upper-floor plan
const PLACEMENT = [
  { lx: 96,  ly: 124 }, { lx: 322, ly: 120 }, { lx: 96,  ly: 262 },
  { lx: 322, ly: 236 }, { lx: 528, ly: 262 }, { lx: 528, ly: 120 },
];

const rail = document.getElementById('rail');
const planLabels = document.getElementById('planLabels');
const stamp = document.getElementById('stamp');
const stampNum = document.getElementById('stampNum');

/** split a long room name over at most two lines so it fits on the plan */
function wrapName(name) {
  const words = name.split(' ');
  if (words.length < 3) return [name];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
}

(function buildRooms() {
  const frag = document.createDocumentFragment();

  ROOMS.forEach((room, i) => {
    // the rail card — opens sideways
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'room';
    btn.dataset.room = String(i);
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', `Room ${room.n}, ${room.name}`);

    const tag = document.createElement('span');
    tag.className = 'room__tag';
    tag.innerHTML = `<b>No. ${room.n}</b><i>${room.name}</i>`;

    const body = document.createElement('span');
    body.className = 'room__body';
    body.innerHTML = `
      <span class="room__top"><span>No. ${room.n}</span><h3>${room.name}</h3></span>
      <p class="room__line">${room.line}</p>
      <dl class="room__specs">${room.specs
        .map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join('')}</dl>
      <p class="room__rate"><b>${room.rate}</b><span>${room.floor}</span></p>`;

    btn.append(tag, body);
    frag.appendChild(btn);

    // the plan label — drawn like a note on an architectural drawing
    const { lx, ly } = PLACEMENT[i];
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'plan__label');
    g.dataset.room = String(i);
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'button');
    g.setAttribute('aria-label', `Room ${room.n}, ${room.name}`);
    g.innerHTML =
      `<circle class="pl-dot" cx="${lx - 18}" cy="${ly + 2}" r="4"/>` +
      `<text class="pl-num" x="${lx}" y="${ly - 12}">No. ${room.n}</text>` +
      `<text class="pl-name" x="${lx}" y="${ly + 8}">${wrapName(room.name)
        .map((line, k) => `<tspan x="${lx}" dy="${k ? 19 : 0}">${line}</tspan>`).join('')}</text>`;
    planLabels.appendChild(g);
  });

  rail.appendChild(frag);
})();

function selectRoom(index) {
  const cards = rail.querySelectorAll('.room');
  const labels = planLabels.querySelectorAll('.plan__label');
  const already = cards[index].classList.contains('is-open');

  cards.forEach((c, i) => {
    const on = i === index && !already;
    c.classList.toggle('is-open', on);
    c.setAttribute('aria-expanded', String(on));
  });
  labels.forEach((l, i) => l.classList.toggle('is-on', i === index && !already));

  if (already) return;
  // the room number, pressed into the door
  stampNum.textContent = ROOMS[index].n;
  stamp.classList.remove('is-in');
  void stamp.offsetWidth;           // restart the press
  stamp.classList.add('is-in');
  cards[index].scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'nearest', inline: 'center' });
}

rail.addEventListener('click', (e) => {
  const card = e.target.closest('.room');
  if (card) selectRoom(Number(card.dataset.room));
});
planLabels.addEventListener('click', (e) => {
  const g = e.target.closest('.plan__label');
  if (g) selectRoom(Number(g.dataset.room));
});
planLabels.addEventListener('keydown', (e) => {
  const g = e.target.closest('.plan__label');
  if (g && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    selectRoom(Number(g.dataset.room));
  }
});

/* ── booking: a moon and a sun on a little arc ──────────────────────── */

(function calendar() {
  const grid = document.getElementById('calGrid');
  const monthEl = document.getElementById('calMonth');
  const sun = document.getElementById('calSun');
  const moon = document.getElementById('calMoon');
  const arc = document.getElementById('calPath');
  const summary = document.getElementById('reqSummary');
  const dayBtn = document.getElementById('modeDay');
  const nightBtn = document.getElementById('modeNight');
  const MONTHS = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
                  'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
  const RATE = 340;
  const TODAY = new Date(2026, 9, 4).getTime();

  const YEAR = 2026, MONTH = 9;
  monthEl.textContent = `${MONTHS[MONTH]} ${YEAR}`;

  // Monday-first offset
  const first = new Date(YEAR, MONTH, 1);
  const pad = (first.getDay() + 6) % 7;
  const days = new Date(YEAR, MONTH + 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < pad; i++) {
    const s = document.createElement('span');
    s.className = 'day day--pad';
    grid.appendChild(s);
  }
  for (let d = 1; d <= days; d++) {
    const stamp = (d * 2654435761) % 100;
    const past = new Date(YEAR, MONTH, d).getTime() < TODAY;
    const state = past || stamp < 17 ? 'full' : stamp < 32 ? 'last' : 'open';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `day day--${state}`;
    b.textContent = String(d);
    b.dataset.day = String(d);
    b.setAttribute('aria-label', `${d} ${MONTHS[MONTH]} — ${state === 'full' ? 'full' : state === 'last' ? 'one room left' : 'available'}`);
    grid.appendChild(b);
    cells[d] = b;
  }

  let arrive = null, depart = null, night = false;

  function draw() {
    cells.forEach((c, d) => {
      if (!c) return;
      c.classList.toggle('is-arrive', d === arrive);
      c.classList.toggle('is-depart', d === depart);
      c.classList.toggle('is-between', arrive && depart && d > arrive && d < depart);
    });

    // put the markers on their days
    const place = (el, day) => {
      if (!day) { el.classList.remove('is-on'); return; }
      const c = cells[day];
      if (!c) { el.classList.remove('is-on'); return; }
      const gb = grid.getBoundingClientRect();
      const cb = c.getBoundingClientRect();
      el.style.left = (cb.left - gb.left + cb.width / 2).toFixed(1) + 'px';
      el.style.top = (cb.top - gb.top + cb.height / 2).toFixed(1) + 'px';
      el.classList.add('is-on');
    };
    place(night ? moon : sun, arrive);
    place(moon, depart);
    if (night) place(sun, null); else place(sun, null);

    // and the arc between them
    if (arrive && depart && depart > arrive) {
      const gb = grid.getBoundingClientRect();
      const a = cells[arrive].getBoundingClientRect();
      const d = cells[depart].getBoundingClientRect();
      const x1 = a.left - gb.left + a.width / 2;
      const y1 = a.top - gb.top + a.height / 2;
      const x2 = d.left - gb.left + d.width / 2;
      const y2 = d.top - gb.top + d.height / 2;
      const lift = Math.min(46, Math.abs(x2 - x1) * 0.34);
      arc.setAttribute('d', `M ${x1} ${y1} Q ${(x1 + x2) / 2} ${Math.min(y1, y2) - lift} ${x2} ${y2}`);
    } else {
      arc.setAttribute('d', '');
    }

    // the note under it
    if (!arrive) {
      summary.textContent = 'Pick a night — the house will hold it for a day.';
    } else if (!depart) {
      summary.textContent = `Arrive ${arrive} ${MONTHS[MONTH]}. Now pick the morning you leave.`;
    } else {
      const nights = depart - arrive;
      summary.textContent = `${arrive} – ${depart} ${MONTHS[MONTH]}. ${nights} night${nights > 1 ? 's' : ''}, €${(nights * RATE).toLocaleString('en-GB')}, one price.`;
    }
  }

  grid.addEventListener('click', (e) => {
    const b = e.target.closest('.day');
    if (!b || b.classList.contains('day--full') || b.classList.contains('day--pad')) return;
    const d = Number(b.dataset.day);
    if (arrive === null || (depart && d <= arrive) || d === arrive) { arrive = d; depart = null; }
    else depart = d;
    draw();
  });

  const flip = (on) => {
    night = on;
    dayBtn.classList.toggle('chip--on', !on);
    nightBtn.classList.toggle('chip--on', on);
    [sun, moon].forEach((el) => {
      el.classList.remove('cal__marker--spin');
      void el.offsetWidth;
      el.classList.add('cal__marker--spin');
    });
    draw();
  };
  dayBtn.addEventListener('click', () => flip(false));
  nightBtn.addEventListener('click', () => flip(true));

  draw();
  addEventListener('resize', draw, { passive: true });
  return draw;
})();

/* the note itself */
(function request() {
  const form = document.getElementById('req');
  const note = document.getElementById('reqNote');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = form.name.value.trim();
    const mail = form.email.value.trim();
    if (!name) { form.name.focus(); note.textContent = 'We would like a name for the key.'; return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(mail)) { form.email.focus(); note.textContent = 'That email does not look like an email.'; return; }
    note.textContent = `Thank you, ${name.split(' ')[0]}. Ada reads every note by hand — you will have an answer before the light goes.`;
    note.classList.add('is-sent');
  });
})();

/* ── dragging the coast ─────────────────────────────────────────────── */

(function coast() {
  const el = document.getElementById('coast');
  const inner = document.getElementById('coastInner');
  const hint = document.getElementById('coastHint');
  if (!el || !inner) return;

  let x = 0, y = 0, dragging = false;
  const LIMIT = 42;

  const move = (dx, dy) => {
    x = clamp(x + dx, -LIMIT, LIMIT);
    y = clamp(y + dy, -LIMIT, LIMIT);
    inner.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  };

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragging = true;
    el.classList.add('is-drag');
    el.setPointerCapture(e.pointerId);
    hint.textContent = 'wandering…';
  });
  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    move(e.movementX || 0, e.movementY || 0);
  });
  const stop = () => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove('is-drag');
    hint.innerHTML = '<span class="coast__arrow">↔</span> drag the coast';
  };
  el.addEventListener('pointerup', stop);
  el.addEventListener('pointercancel', stop);

  // keyboard equivalent, so the map is not mouse-only
  el.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 16 : 6;
    const k = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!k) return;
    e.preventDefault();
    move(k[0], k[1]);
  });
})();

/* ── the cursor, passing over the sea ───────────────────────────────── */

(function ripples() {
  const sea = document.getElementById('sea');
  if (!sea) return;
  let last = 0;
  sea.addEventListener('pointermove', (e) => {
    if (reduced.matches || e.pointerType !== 'mouse') return;
    const now = performance.now();
    if (now - last < 90) return;
    last = now;
    const b = sea.getBoundingClientRect();
    const r = document.createElement('span');
    r.className = 'ripple';
    r.style.left = (e.clientX - b.left).toFixed(1) + 'px';
    r.style.top = (e.clientY - b.top).toFixed(1) + 'px';
    sea.appendChild(r);
    r.addEventListener('animationend', () => r.remove(), { once: true });
  });
})();

/* ── reveal ─────────────────────────────────────────────────────────── */

(function reveal() {
  const items = document.querySelectorAll('[data-reveal]');
  if (reduced.matches) { items.forEach((el) => el.classList.add('is-in')); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.classList.add('is-in');
      io.unobserve(en.target);
    });
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });
  items.forEach((el) => io.observe(el));
})();

/* ── boot ───────────────────────────────────────────────────────────── */

let ticking = false;
const onScrollOrResize = () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    fromScroll();
    measureDial();
  });
};

addEventListener('scroll', fromScroll, { passive: true });
addEventListener('resize', onScrollOrResize, { passive: true });
reduced.addEventListener('change', onScrollOrResize);

measureDial();
render(hour);
placeSun(hour);
setManual(false);
fromScroll();
// fonts and the arch can shift the scene box; settle the geometry once more
addEventListener('load', onScrollOrResize, { once: true });
