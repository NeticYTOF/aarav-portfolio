// AERIE RADIO — world.js
//
// The dial is the state. Turning it does three things at once:
//   1. interpolates the colour temperature of the whole sky,
//   2. swaps the featured broadcast (host, hours, blurb, tracklist),
//   3. renames the browser tab to the station's call sign.
// Everything else (legend, ticks, signal meter, band scrubber, album drift,
// equalizer, waveform rules) reads from that one number.

const BASE_TITLE = 'AERIE RADIO · independent internet radio';

const STATIONS = [
  {
    cs: 'Aerie Glass', freq: 88.1, hue: 246, sat: 44, light: 26, warm: 0,
    genre: 'glass harmonica & ice electronics',
    host: 'Ines Valtari', hours: '04:00 → 08:00', place: 'a kitchen above a locksmith',
    signal: 6, state: 'strong',
    blurb: 'Four hours of bowed glass and modular hum, recorded mostly between four and six in the morning. Nothing repeats until tomorrow, and tomorrow it will be a different programme entirely.',
    tracks: [
      ['04:02', 'Glasshouse Arc, side B', 'Ines Valtari Trio', '11:40'],
      ['04:16', 'Frost Index', 'Ola Simeon', '06:12'],
      ['04:24', 'A Room Made of Wire', 'Cold Frame', '08:55'],
      ['04:34', 'Snow on the Antenna', 'Ines Valtari', '05:08'],
      ['04:41', 'Cymatics for Empty Rooms', 'Mira Halden', '14:20'],
      ['04:57', 'Slow Bleed', 'Static / 9', '03:44'],
    ],
  },
  {
    cs: 'Aerie Nightjar', freq: 90.4, hue: 282, sat: 40, light: 28, warm: 0.12,
    genre: 'field recordings, owls, rain',
    host: 'Halla Brekke', hours: '00:00 → 04:00', place: 'the back bedroom, door shut',
    signal: 4, state: 'patchy',
    blurb: 'A whole night of things recorded outside: hedges at 2am, the ferry, a rain gutter that has never been fixed. Talk is kept to the bare minimum and mostly whispered.',
    tracks: [
      ['00:04', 'Hedge at Two', 'Halla Brekke', '18:30'],
      ['00:24', 'Owl Language', 'Nightjar Collective', '09:41'],
      ['00:35', 'Ferry, Unrehearsed', 'Field & Fog', '12:02'],
      ['00:49', 'Gutter', 'Halla Brekke', '22:17'],
      ['01:14', 'Motorway, Two Lanes', 'Nightjar Collective', '07:26'],
      ['01:23', 'Someone Else’s Lawnmower', 'Halla Brekke', '05:55'],
    ],
  },
  {
    cs: 'Aerie Static', freq: 92.7, hue: 208, sat: 46, light: 27, warm: 0.06,
    genre: 'modular & tape loops',
    host: 'Tobias Renn', hours: '21:00 → 00:00', place: 'the corner with the drum machine',
    signal: 7, state: 'strong',
    blurb: 'Three hours of machines talking to each other across a room with the lights off. Everything is played live, including the mistakes, especially the mistakes.',
    tracks: [
      ['21:02', 'Modular Rain', 'Static / 9', '13:09'],
      ['21:18', 'Kettle Sequence', 'Tobias Renn', '09:44'],
      ['21:30', 'Delay, Broken on Purpose', 'Cold Frame', '16:20'],
      ['21:49', 'Patch Notes (Read)', 'Tobias Renn', '04:12'],
      ['21:55', 'Six Oscillators Arguing', 'Static / 9', '11:33'],
      ['22:10', 'Blue Hour Drift', 'Eriko Lund', '08:07'],
    ],
  },
  {
    cs: 'Aerie Harbour', freq: 95.0, hue: 178, sat: 42, light: 30, warm: 0.2,
    genre: 'dub, tide, harbour lights',
    host: 'Aurelio Mbeki', hours: '18:00 → 21:00', place: 'the porch, weather permitting',
    signal: 5, state: 'good',
    blurb: 'Bass lines with the reverb left far too long, mixed with shipping forecasts nobody asked for. Ends on a reading of the sky taken directly off the roof.',
    tracks: [
      ['18:03', 'Low Tide Transmissions', 'Harbour Signal', '14:48'],
      ['18:20', 'Ebb', 'Harbour Signal', '10:26'],
      ['18:33', 'South Pier, Late', 'Delphine Arraiz', '07:19'],
      ['18:44', 'Shipping Forecast, Removed', 'Aurelio Mbeki', '05:02'],
      ['18:52', 'Slack Water', 'Meridian Drift', '12:37'],
      ['19:08', 'Sodium Light', 'Harbour Signal', '09:55'],
    ],
  },
  {
    cs: 'Aerie Mezzanine', freq: 97.3, hue: 334, sat: 44, light: 32, warm: 0.42,
    genre: 'left-field pop',
    host: 'Priya Sandhu', hours: '23:30 → 02:00', place: 'the studio that is really a cupboard',
    signal: 6, state: 'strong',
    blurb: 'Songs with the commentary still on, because removing it felt like a lie. Expect arguments between verses and at least one song that arrives slightly out of tune.',
    tracks: [
      ['23:34', 'Mezzanine Tapes', 'Hal Brenner', '02:58'],
      ['23:38', 'Untitled (Sleeve Credit)', 'Delphine Arraiz', '03:31'],
      ['23:43', 'Warm Interior', 'Marta Vesely', '03:14'],
      ['23:47', 'Peach Hour Theme', 'Marta Vesely', '02:20'],
      ['23:50', 'Rehearsal, Not the Gig', 'Hal Brenner', '04:09'],
      ['23:56', 'Cassette Sunday', 'Delphine Arraiz', '02:47'],
    ],
  },
  {
    cs: 'Aerie Ember', freq: 99.6, hue: 18, sat: 52, light: 34, warm: 0.72,
    genre: 'warm electronics, 1970s synth',
    host: 'Marta Vesely', hours: '16:00 → 18:00', place: 'the warm room',
    signal: 5, state: 'good',
    blurb: 'Every record in this hour has a chorus that swells, and every record in this hour was pressed before 1976. We are not complaining about that.',
    tracks: [
      ['16:02', 'Soft Landing', 'Marta Vesely', '05:12'],
      ['16:09', 'Amber Sequence', 'Peach Hour Orchestra', '06:44'],
      ['16:17', 'Periwinkle Sleep', 'Eriko Lund', '04:51'],
      ['16:23', 'Long Player, Side One', 'Hal Brenner', '07:39'],
      ['16:32', 'Honeycomb', 'Marta Vesely', '05:03'],
      ['16:38', 'Slow Train, Warm Carriage', 'Peach Hour Orchestra', '06:18'],
    ],
  },
  {
    cs: 'Aerie First Light', freq: 101.9, hue: 44, sat: 56, light: 38, warm: 0.88,
    genre: 'sunrise ambient',
    host: 'Eriko Lund', hours: '05:00 → 08:00', place: 'an east-facing window',
    signal: 7, state: 'strong',
    blurb: 'The last two hours of the broadcast, written to be listened to while it gets light. Nothing with a snare drum after 06:00, as a matter of policy.',
    tracks: [
      ['05:01', 'Periwinkle Sleep', 'Eriko Lund', '08:19'],
      ['05:11', 'Window, East-Facing', 'Eriko Lund', '11:02'],
      ['05:24', 'Half Light', 'Blue Hour Tapes', '09:47'],
      ['05:36', 'Glasshouse Arc, side A', 'Ines Valtari Trio', '12:26'],
      ['05:51', 'Kettle, Then Nothing', 'Tobias Renn', '05:18'],
      ['05:58', 'Sign Off, Reading the Roof', 'Aurelio Mbeki', '03:32'],
    ],
  },
  {
    cs: 'Aerie Long Wave', freq: 104.2, hue: 214, sat: 30, light: 24, warm: 0.05,
    genre: 'the deep end: one record, all of it',
    host: 'Ilse Vantorre', hours: '02:00 → 05:00', place: 'wherever the long plug reaches',
    signal: 3, state: 'weak',
    blurb: 'One album, side two, in full, with a break in the middle for a story about the person who found it. Nothing else is scheduled. Nothing else is needed.',
    tracks: [
      ['02:01', 'Long Wave, side A', 'Ilse Vantorre', '18:40'],
      ['02:20', 'Found in a Stairwell', 'Ilse Vantorre', '04:08'],
      ['02:25', 'Long Wave, side B', 'Ilse Vantorre', '19:12'],
      ['02:44', 'Where It Came From', 'Ilse Vantorre', '06:33'],
      ['02:51', 'Long Wave, coda', 'Ilse Vantorre', '07:54'],
      ['03:00', 'Ten Minutes of Rain', 'Field & Fog', '10:00'],
    ],
  },
];

const LAST = STATIONS.length - 1;
const SWEEP = 280;              // degrees the needle travels, end to end
const START = SWEEP / 2;        // needle rests at the 7 o'clock position
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

const $ = (id) => document.getElementById(id);
const root = document.documentElement;

const el = {
  boot: $('boot'),
  callsign: $('callsign'),
  genre: $('genre'),
  blurb: $('blurb'),
  host: $('heroHost'),
  hours: $('heroHours'),
  place: $('heroPlace'),
  heroFreq: $('heroFreq'),
  dial: $('dial'),
  rotor: $('rotor'),
  dialFreq: $('dialFreq'),
  ticks: $('ticks'),
  legend: $('legend'),
  signalBars: $('signalBars'),
  signalState: $('signalState'),
  eq: $('eq'),
  pin: $('pin'),
  tl: $('tl'),
  boardHour: $('boardHour'),
  boardNote: $('boardNote'),
  stars: $('stars'),
  band: $('band'),
  bandTrack: $('bandTrack'),
  bandCursor: $('bandCursor'),
  readCs: $('readCs'),
  readFreq: $('readFreq'),
  readDesc: $('readDesc'),
  footCs: $('footCs'),
  footFreq: $('footFreq'),
};

let pos = 0;          // continuous position, 0 .. LAST
let tuned = 0;        // nearest whole station index
let following = false;

/* ── build the parts the data owns ──────────────────────────────────────── */

function buildTicks() {
  const ns = 'http://www.w3.org/2000/svg';
  STATIONS.forEach((s, i) => {
    const a = (START + (i / LAST) * SWEEP - 90) * (Math.PI / 180);
    const cos = Math.cos(a), sin = Math.sin(a);

    const line = document.createElementNS(ns, 'line');
    const r1 = 138, r2 = i % 2 === 0 ? 118 : 128;
    line.setAttribute('x1', (160 + cos * r1).toFixed(1));
    line.setAttribute('y1', (160 + sin * r1).toFixed(1));
    line.setAttribute('x2', (160 + cos * r2).toFixed(1));
    line.setAttribute('y2', (160 + sin * r2).toFixed(1));
    line.setAttribute('class', i % 2 === 0 ? 'is-major' : '');
    line.dataset.i = i;
    el.ticks.appendChild(line);

    const label = document.createElementNS(ns, 'text');
    label.setAttribute('x', (160 + cos * 103).toFixed(1));
    label.setAttribute('y', (160 + sin * 103 + 3).toFixed(1));
    label.setAttribute('text-anchor', 'middle');
    label.dataset.i = i;
    label.textContent = s.freq.toFixed(1);
    el.ticks.appendChild(label);
  });
}

function buildLegend() {
  STATIONS.forEach((s, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.i = i;
    b.textContent = s.freq.toFixed(1);
    b.setAttribute('aria-label', `Tune to ${s.cs}, ${s.freq} megahertz`);
    b.addEventListener('click', () => tune(i));
    li.appendChild(b);
    el.legend.appendChild(li);
  });
}

function buildEq() {
  const n = window.innerWidth < 560 ? 18 : 30;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < n; i++) {
    const bar = document.createElement('i');
    bar.style.setProperty('--i', i);
    bar.style.animationDuration = `${(0.78 + ((i * 37) % 11) / 22).toFixed(2)}s`;
    frag.appendChild(bar);
  }
  el.eq.appendChild(frag);
}

function buildBand() {
  const frag = document.createDocumentFragment();
  STATIONS.forEach((s, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'band__cell';
    b.dataset.i = i;
    b.innerHTML =
      `<span class="band__freq">${s.freq.toFixed(1)}</span>` +
      `<span class="band__cs">${s.cs}</span>` +
      `<span class="band__kind">${s.genre}</span>` +
      '<span class="band__bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>';
    b.addEventListener('click', () => tune(i));
    li.appendChild(b);
    frag.appendChild(li);
  });
  el.bandTrack.appendChild(frag);
}

function buildStars() {
  let seed = 20190411;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const ns = 'http://www.w3.org/2000/svg';
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 90; i++) {
    const c = document.createElementNS(ns, 'circle');
    c.setAttribute('cx', (rand() * 1440).toFixed(0));
    c.setAttribute('cy', (rand() * 520).toFixed(0));
    c.setAttribute('r', (0.5 + rand() * 1.4).toFixed(2));

    /* Every star gets its own opacity floor, period and phase offset. One
       shared twinkle makes the sky blink as a block; ninety small differences
       make it shimmer, which is the thing a dark sky actually does. */
    const base = 0.15 + rand() * 0.5;
    const dur = (2.6 + rand() * 6.4).toFixed(2);
    const delay = (-rand() * 9).toFixed(2);
    c.style.setProperty('--o', base.toFixed(2));
    c.style.animationDuration = `${dur}s`;
    c.style.animationDelay = `${delay}s`;
    frag.appendChild(c);
  }
  el.stars.appendChild(frag);
}

/* ── VU meter: the one part of this page that behaves like the thing it
      depicts. Two needles, ballistics and a peak marker that holds and then
      decays. --vu drives both the needle angle and the peak marker, in
      degrees, via the registered custom property in style.css. ────────────── */

function buildVu() {
  const ns = 'http://www.w3.org/2000/svg';
  // one tick every 6 degrees across the -50..50 sweep, longer on the majors
  for (const id of ['vuTicksA', 'vuTicksB']) {
    const host = document.getElementById(id);
    for (let a = -50; a <= 50; a += 6) {
      const r = Math.PI * (-a - 90) / 180;
      const major = a % 24 === 0;
      const r2 = major ? 42 : 45;
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', (66 + Math.cos(r) * r2).toFixed(1));
      line.setAttribute('y1', (40 + Math.sin(r) * r2).toFixed(1));
      line.setAttribute('x2', (66 + Math.cos(r) * 46.5).toFixed(1));
      line.setAttribute('y2', (40 + Math.sin(r) * 46.5).toFixed(1));
      if (major) line.setAttribute('class', 'is-major');
      host.appendChild(line);
    }
  }
}

/* ── colour temperature ────────────────────────────────────────────────── */

const lerp = (a, b, t) => a + (b - a) * t;

function lerpHue(a, b, t) {
  let d = ((b - a + 540) % 360) - 180;   // shortest way round
  return (a + d * t + 360) % 360;
}

function paint(p) {
  const i0 = Math.min(Math.floor(p), LAST);
  const i1 = Math.min(i0 + 1, LAST);
  const t = p - i0;
  const a = STATIONS[i0], b = STATIONS[i1];

  const h = lerpHue(a.hue, b.hue, t);
  const s = lerp(a.sat, b.sat, t);
  const l = lerp(a.light, b.light, t);
  const w = lerp(a.warm, b.warm, t);

  root.style.setProperty('--sky-top', `hsl(${h.toFixed(1)} ${s.toFixed(1)}% ${(l * 0.6).toFixed(1)}%)`);
  root.style.setProperty('--sky-mid', `hsl(${h.toFixed(1)} ${s.toFixed(1)}% ${l.toFixed(1)}%)`);
  root.style.setProperty('--sky-bot', `hsl(${lerpHue(h, 34, w * 0.35).toFixed(1)} ${lerp(s, 54, w).toFixed(1)}% ${(l + 5).toFixed(1)}%)`);
  root.style.setProperty('--glow', `hsl(${h.toFixed(1)} ${s.toFixed(1)}% ${(l + 18).toFixed(1)}%)`);
  root.style.setProperty('--warm', w.toFixed(3));
  el.rotor.style.rotate = `${(START + (p / LAST) * SWEEP).toFixed(2)}deg`;
}

/* ── what is actually on air ────────────────────────────────────────────── */

function renderTracklist(s) {
  el.tl.replaceChildren();
  const frag = document.createDocumentFragment();
  s.tracks.forEach((tr, i) => {
    const li = document.createElement('li');
    if (i === 0) li.className = 'is-now';
    li.innerHTML =
      `<span class="tl__t">${tr[0]}</span>` +
      `<span class="tl__n">${String(i + 1).padStart(2, '0')}</span>` +
      `<span><span class="tl__title">${tr[1]}</span> — <span class="tl__artist">${tr[2]}</span></span>` +
      `<span class="tl__len">${tr[3]}</span>`;
    frag.appendChild(li);
  });
  el.tl.appendChild(frag);
  el.boardHour.textContent = `${s.hours.replace('→', '—')} · ${s.genre}`;
  el.boardNote.textContent = `written by hand, still being argued about — ${s.host}`;
}

function render(i) {
  const s = STATIONS[i];

  el.callsign.textContent = s.cs;
  el.genre.textContent = s.genre;
  el.blurb.textContent = s.blurb;
  el.host.textContent = s.host;
  el.hours.textContent = s.hours;
  el.place.textContent = s.place;
  el.heroFreq.textContent = s.freq.toFixed(1);
  el.dialFreq.textContent = s.freq.toFixed(1);
  el.readCs.textContent = s.cs;
  el.readFreq.textContent = s.freq.toFixed(1);
  el.readDesc.textContent = s.genre;
  el.footCs.textContent = s.cs;
  el.footFreq.textContent = s.freq.toFixed(1);
  el.signalState.textContent = s.state;

  Array.from(el.signalBars.children).forEach((bar, n) => {
    bar.classList.toggle('is-on', n < s.signal);
  });
  Array.from(el.legend.querySelectorAll('button')).forEach((b, n) => {
    b.setAttribute('aria-current', n === i ? 'true' : 'false');
  });
  Array.from(el.ticks.children).forEach((node) => {
    node.classList.toggle('is-on', Number(node.dataset.i) === i);
  });
  Array.from(el.bandTrack.querySelectorAll('button')).forEach((b, n) => {
    b.setAttribute('aria-current', n === i ? 'true' : 'false');
  });

  el.dial.setAttribute('aria-valuenow', String(i * 100));
  el.dial.setAttribute('aria-valuetext', `${s.cs}, ${s.freq.toFixed(1)} megahertz`);
  el.bandCursor.style.left = `${((i / LAST) * 100).toFixed(3)}%`;

  renderTracklist(s);

  // the tab takes the call sign for as long as the app is open
  document.title = `${s.cs} · ${s.freq.toFixed(1)} MHz`;
}

let swapTimer = 0;

function commit(p) {
  pos = Math.min(Math.max(p, 0), LAST);
  paint(pos);
  const i = Math.round(pos);
  if (i === tuned) return;
  tuned = i;
  if (reduce.matches) {
    render(i);
    return;
  }
  el.tl.classList.add('is-swapping');
  clearTimeout(swapTimer);
  swapTimer = setTimeout(() => {
    render(i);
    el.tl.classList.remove('is-swapping');
  }, 170);
}

function tune(i) {
  tuned = -1;                 // force a redraw even if we land where we were
  commit(i);
}

/* ── turning the dial ──────────────────────────────────────────────────── */

let dragging = false;
let lastAngle = 0;

const angleAt = (ev) => {
  const r = el.dial.getBoundingClientRect();
  return (Math.atan2(ev.clientY - (r.top + r.height / 2), ev.clientX - (r.left + r.width / 2)) * 180) / Math.PI;
};

el.dial.addEventListener('pointerdown', (ev) => {
  dragging = true;
  lastAngle = angleAt(ev);
  el.dial.classList.add('is-dragging');
  el.dial.setPointerCapture(ev.pointerId);
  el.dial.focus({ preventScroll: true });
});

el.dial.addEventListener('pointermove', (ev) => {
  if (!dragging) return;
  const a = angleAt(ev);
  let d = a - lastAngle;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  lastAngle = a;
  commit(pos + (d / SWEEP) * LAST);
});

function release(ev) {
  if (!dragging) return;
  dragging = false;
  el.dial.classList.remove('is-dragging');
  if (ev && el.dial.hasPointerCapture?.(ev.pointerId)) el.dial.releasePointerCapture(ev.pointerId);
  commit(Math.round(pos));
}
el.dial.addEventListener('pointerup', release);
el.dial.addEventListener('pointercancel', release);

const STEP_KEYS = {
  ArrowRight: 1, ArrowUp: 1,
  ArrowLeft: -1, ArrowDown: -1,
  PageUp: 1, PageDown: -1,
};

el.dial.addEventListener('keydown', (ev) => {
  const step = STEP_KEYS[ev.key];
  if (step) {
    ev.preventDefault();
    tune(Math.min(LAST, Math.max(0, Math.round(pos) + step)));
  } else if (ev.key === 'Home') {
    ev.preventDefault();
    tune(0);
  } else if (ev.key === 'End') {
    ev.preventDefault();
    tune(LAST);
  }
});

/* ── equalizer driven by pointer velocity ───────────────────────────────── */

let lastMove = 0;
let lastPt = null;

function velocity(ev) {
  const now = performance.now();
  if (!lastMove || now - lastMove > 220 || !lastPt) {
    lastMove = now;
    lastPt = { x: ev.clientX, y: ev.clientY };
    return 0;
  }
  const dt = Math.max(now - lastMove, 1);
  const d = Math.hypot(ev.clientX - lastPt.x, ev.clientY - lastPt.y) / dt;
  lastMove = now;
  lastPt = { x: ev.clientX, y: ev.clientY };
  return Math.min(d / 1.9, 1);
}

document.querySelector('.sky').addEventListener('pointermove', (ev) => {
  const v = velocity(ev);
  if (v > 0.02) el.eq.style.setProperty('--push', v.toFixed(3));
});
document.querySelector('.sky').addEventListener('pointerleave', () => {
  el.eq.style.setProperty('--push', '0');
  lastMove = 0;
  lastPt = null;
});

/* ── signal seek: drag across the strip and the receiver hunts ──────────── */

let scrubbing = false;
let scrubWas = -1;

function scrubTo(clientX) {
  const r = el.bandTrack.getBoundingClientRect();
  const f = Math.min(Math.max((clientX - r.left) / r.width, 0), 0.9999);
  const i = Math.round(f * LAST);
  if (i === scrubWas) return;
  scrubWas = i;
  commit(i + (f * LAST - i) * 0.45);
}

el.band.addEventListener('pointerdown', (ev) => {
  scrubbing = true;
  scrubWas = -1;
  el.band.classList.add('is-seeking');
  el.bandCursor.classList.add('is-hunting');
  el.band.setPointerCapture(ev.pointerId);
  scrubTo(ev.clientX);
});

el.band.addEventListener('pointermove', (ev) => {
  if (scrubbing) scrubTo(ev.clientX);
});
function endScrub(ev) {
  if (!scrubbing) return;
  scrubbing = false;
  el.band.classList.remove('is-seeking');
  el.bandCursor.classList.remove('is-hunting');
  if (ev && el.band.hasPointerCapture?.(ev.pointerId)) el.band.releasePointerCapture(ev.pointerId);
  commit(Math.round(pos));
}
el.band.addEventListener('pointerup', endScrub);
el.band.addEventListener('pointercancel', endScrub);
el.band.addEventListener('pointerleave', (ev) => { if (scrubbing && ev.buttons === 0) endScrub(ev); });

/* ── follow button ──────────────────────────────────────────────────────── */

el.pin.addEventListener('click', () => {
  following = !following;
  el.pin.setAttribute('aria-pressed', String(following));
  el.pin.querySelector('.pin__text').textContent = following
    ? `Following ${STATIONS[tuned].cs}`
    : 'Follow this station';
});

/* ── records drift at different depths ──────────────────────────────────── */

const recs = Array.from(document.querySelectorAll('.rec'));
const depths = recs.map((rec) => Number(getComputedStyle(rec).getPropertyValue('--depth')) || 0.4);

function drift() {
  if (reduce.matches) {
    recs.forEach((rec, i) => {
      rec.style.setProperty('--drift', '0px');
      rec.style.setProperty('--tilt', `${(depths[i] * 3.4 - 1.6).toFixed(2)}deg`);
    });
    return;
  }
  const mid = window.scrollY + window.innerHeight * 0.5;
  recs.forEach((rec, i) => {
    const box = rec.getBoundingClientRect();
    const offset = (box.top + box.height / 2 + window.scrollY - mid) * depths[i] * 0.055;
    rec.style.setProperty('--drift', `${offset.toFixed(1)}px`);
    rec.style.setProperty('--tilt', `${(depths[i] * 3.4 - 1.6).toFixed(2)}deg`);
  });
}

let ticking = false;
window.addEventListener('scroll', () => {
  if (ticking || reduce.matches) return;
  ticking = true;
  requestAnimationFrame(() => { drift(); ticking = false; });
}, { passive: true });
window.addEventListener('resize', drift);

/* ── waveforms as section rules ─────────────────────────────────────────── */

function drawWaves() {
  document.querySelectorAll('[data-wave]').forEach((wrap, k) => {
    const path = wrap.querySelector('.wave__line');
    const w = 1440, mid = 32, amp = k === 1 ? 20 : 13;
    let seed = 1337 + k * 977;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    let d = `M0,${mid.toFixed(1)}`;
    for (let x = 0; x < w; x += 8) {
      const env = 0.35 + 0.65 * Math.abs(Math.sin((x / w) * Math.PI * 3 + k));
      const y = mid + Math.sin(x / 34 + k) * amp * env + (rand() - 0.5) * amp * 0.7;
      d += ` L${(x + 8).toFixed(0)},${Math.min(60, Math.max(4, y)).toFixed(1)}`;
    }
    path.setAttribute('d', d);
    const len = Math.round(path.getTotalLength ? path.getTotalLength() : 2600);
    path.style.setProperty('--len', String(len));
  });
}

const waveObserver = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) {
      entry.target.classList.add('is-drawn');
      waveObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.2 });
document.querySelectorAll('[data-wave]').forEach((w) => waveObserver.observe(w));

/* ── the programme ────────────────────────────────────────────────────────
   A radio station that renders a static page is a picture of a radio
   station. This is the signal that the meters, the clock, the equaliser and
   the glow all read from — one continuously varying programme level, built
   from summed incommensurate sine waves so it never visibly repeats.

   It is deliberately NOT an audio file. There is nothing to autoplay, nothing
   to download, and nothing that fights a browser's media policy; the page
   behaves as though it is broadcasting because it models the broadcast. */

const PROGRAMME = {
  // per-station character: how dense, how punchy, how much low end
  drive: [0.55, 0.34, 0.82, 0.68, 0.74, 0.88, 0.42, 0.28],
  body:   [0.72, 0.48, 0.66, 0.70, 0.62, 0.80, 0.86, 0.40],
  seed:   [0.00, 1.90, 3.40, 5.10, 0.80, 2.60, 4.40, 6.20],
};

let push = 0;              // smoothed programme level, 0..1
let peakA = 0, peakB = 0;  // decaying peak markers
let vuPhase = 0;

function programmeLevel(t) {
  const st = PROGRAMME.seed[tuned] || 0;
  const d = PROGRAMME.drive[tuned] ?? 0.6;
  const b = PROGRAMME.body[tuned] ?? 0.6;

  // three incommensurate periods — never repeats on any human timescale
  const slow = Math.sin((t + st) * 0.31) * 0.5 + 0.5;
  const mid = Math.sin((t + st) * 0.83 + 1.7) * 0.5 + 0.5;
  const fast = Math.sin((t + st) * 2.17 + 0.4) * 0.5 + 0.5;

  let v = slow * 0.46 + mid * 0.32 + fast * 0.22;
  v = Math.pow(v, 1.9) * d + 0.06;

  // transients: the station is a person pressing a key, not a sine generator
  const beat = (t * (0.5 + d * 0.4) + st) % 1;
  if (beat < 0.06) v += d * 0.34 * (1 - beat / 0.06);

  return Math.min(1, v * (0.72 + b * 0.4));
}

const clockFmt = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
});

let lastClock = '';
let lastElapsed = -1;

/* How long this station has been on air. Derived from the real wall clock so
   it cannot drift from the displayed time, and reset whenever you tune, which
   is what actually happens when you retune a receiver. */
let onAirSince = Date.now();

function elapsed() {
  const ms = Math.max(0, Date.now() - onAirSince);
  const mins = Math.floor(ms / 60000);
  const hrs = Math.floor(mins / 60);
  if (hrs >= 1) return `${String(hrs).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  return `${String(mins).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
}

function runProgramme(now) {
  const t = now / 1000;

  // programme level, smoothed toward the instantaneous value
  const target = programmeLevel(t);
  push += (target - push) * (target > push ? 0.42 : 0.11);   // fast attack, slow release

  // meter A tracks level, meter B is phase-lagged — two channels, not one
  const lag = programmeLevel(t - 0.42) * 0.82;
  pushA = push; pushB = lag;

  // peak hold, then decay, exactly like a real peak indicator
  peakA = Math.max(peakA - 0.006, push);
  peakB = Math.max(peakB - 0.0045, lag);

  // Meter properties are written to the DIAL, never to :root. Both are
  // registered custom properties with inherits:true, so writing them on the
  // root invalidated style for the entire document every animation frame and
  // held the page at 12-17fps. Scoped to the dial the invalidation covers a
  // few dozen nodes instead of all of them.
  const deg = (v) => (v * 92 - 46);        // -46..46 degrees of arc
  el.dial.style.setProperty('--vu', deg(pushA).toFixed(2));
  el.dial.style.setProperty('--vu-b', deg(pushB).toFixed(2));
  el.dial.style.setProperty('--vu-peak', deg(peakA).toFixed(2));
  el.dial.style.setProperty('--vu-peak-b', deg(peakB).toFixed(2));

  // The equaliser breathes with the programme when nobody is steering it.
  // Only written on a meaningful change: --push is registered with
  // inherits:true, so rewriting it every frame restyles all 30 bars for
  // values the eye cannot resolve.
  if (!lastPt) {
    const q = Math.round(push * 50) / 50;
    if (q !== lastPush) { lastPush = q; el.eq.style.setProperty('--push', q.toFixed(2)); }
  }

  // a station that is on air is telling you the time, and how long it has
  // been on air. Both were frozen before; a frozen clock is the single
  // clearest tell that a "live" page is not live.
  const now2 = new Date();
  const stamp = clockFmt.format(now2);
  if (stamp !== lastClock) {
    lastClock = stamp;
    const row = document.getElementById('heroClock');
    if (row) row.textContent = stamp;
  }
  if (now2.getSeconds() !== lastElapsed) {
    lastElapsed = now2.getSeconds();
    const row = document.getElementById('heroElapsed');
    if (row) row.textContent = elapsed();
  }

  rafId = requestAnimationFrame(runProgramme);
}

let pushA = 0, pushB = 0;
let rafId = 0;
let lastPush = -1;

function startProgramme() {
  if (rafId || reduce.matches) { renderStillProgramme(); return; }
  rafId = requestAnimationFrame(runProgramme);
}

/* Under reduced motion the meters must still read as meters rather than as
   two dead lines at zero, so the resting state is a plausible steady level. */
function renderStillProgramme() {
  pushA = 0.46; pushB = 0.38;
  const deg = (v) => (v * 92 - 46);
  el.dial.style.setProperty('--vu', deg(pushA).toFixed(2));
  el.dial.style.setProperty('--vu-b', deg(pushB).toFixed(2));
  el.dial.style.setProperty('--vu-peak', deg(0.58).toFixed(2));
  el.dial.style.setProperty('--vu-peak-b', deg(0.5).toFixed(2));
  el.eq.style.setProperty('--push', '0.42');
  const stamp = clockFmt.format(new Date());
  lastClock = stamp;
  const row = document.getElementById('heroClock');
  if (row) row.textContent = stamp;
}

/* ── boot ───────────────────────────────────────────────────────────────── */

function boot() {
  if (reduce.matches) { el.boot.remove(); return; }
  el.boot.classList.add('is-gone');
  setTimeout(() => el.boot.remove(), 700);
}

/* ── go ─────────────────────────────────────────────────────────────────── */

buildTicks();
buildLegend();
buildEq();
buildBand();
buildStars();
buildVu();
drawWaves();
paint(pos);
render(tuned);
drift();
startProgramme();
window.setTimeout(boot, 900);

window.addEventListener('pagehide', () => { document.title = BASE_TITLE; });

// turning the dial resets the on-air timer, as retuning a receiver would
el.dial.addEventListener('pointerup', () => { onAirSince = Date.now(); });
el.band.addEventListener('pointerup', () => { onAirSince = Date.now(); });

/* Reduced motion must stop the loop, not merely the animation property. The
   meters fall back to a plausible steady reading rather than two dead lines,
   so the panel still looks composed with nothing moving. */
reduce.addEventListener?.('change', () => {
  if (reduce.matches) {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    renderStillProgramme();
  } else {
    startProgramme();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  } else if (!reduce.matches) {
    startProgramme();
  }
});