/* ══════════════════════════════════════════════════════════════════
   NEON NOODLE CLUB — world.js

   Six behaviours, no libraries:

   0. house clock → the visitor's real local time drives every section
                    opener and the page temperature. no section numbers.
   1. steam drag  → drives --heat, which the stylesheet turns into
                    glow, visualiser height and steam speed.
   2. menu unlock → four categories unlock as heat passes thresholds.
   3. strands     → bezier "noodles" drawn between the unlocked items.
   4. chopsticks  → a cursor that snaps horizontal to a menu row.
   5. the deck    → a Web Audio generative ambience you can scrub.

   Nothing autoplays. Nothing is fetched.
   ══════════════════════════════════════════════════════════════════ */

const root = document.documentElement;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
let reduced = motionQuery.matches;
try {
  motionQuery.addEventListener('change', (e) => { reduced = e.matches; });
} catch { /* older Safari */ }

/* the board stays closed until the steam has been pulled */
const menuWrap = document.querySelector('.menu-wrap');
menuWrap.hidden = true;

/* fixed-height visualiser bars — CSS has no modulo, so JS seeds them */
[...document.querySelectorAll('.viz__bar')].forEach((bar, i) => {
  const v = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1);
  bar.style.setProperty('--b', (0.32 + v * 0.68).toFixed(3));
  bar.style.setProperty('--d', (0.46 + v * 0.52).toFixed(3) + 's');
});

/* ── 1. THE STEAM ───────────────────────────────────────────────── */

const steam = document.getElementById('steam');
const heatNum = document.getElementById('heatNum');

const CATS = [
  { key: 'broth', name: 'Broth', gate: 0.16, note: 'nine pots, all of them simmering',
    items: [
      ['Shoyu', 9, 'the house one, in case you are indecisive'],
      ['Miso-Togarashi', 11, 'tastes like being shouted at, warmly'],
      ['Tonkotsu', 12, 'pork bone, eighteen hours, one apology'],
      ['Shio-Yuzu', 10, 'salt, yuzu, and a lot of confidence'],
      ['Tomato-Curry', 12, 'for the person who claims they hate ramen'],
    ] },
  { key: 'noodles', name: 'Noodles', gate: 0.42, note: 'firmness is a personality trait',
    items: [
      ['Extra thick', 1, 'chewy enough to file a complaint'],
      ['Thin & furious', 1, 'arrives hot, leaves faster'],
      ['Noodles for the dog', 2, 'under the counter, always'],
      ['No noodles', 0, 'broth with the confidence to stand alone'],
      ['Second bowl', 3, 'discounted, and nobody will ask why'],
    ] },
  { key: 'plates', name: 'Small Plates', gate: 0.66, note: 'for the table, allegedly',
    items: [
      ['Gyoza', 6, 'six, because seven is a number people remember'],
      ['Karaage', 7, 'fried in oil we change twice a night'],
      ['Tsukune', 8, 'grilled, sticky, gone by one in the morning'],
      ['Egg, marinated', 2, 'add one to any bowl, add three and ask nothing'],
      ['Cucumber, salted', 4, 'aggressively'],
    ] },
  { key: 'drinks', name: 'Drinks', gate: 0.88, note: 'soft, strong, occasionally warm',
    items: [
      ['Cold barley tea', 3, 'the responsible option'],
      ['Ramune', 4, 'the marble goes in the bin, not your pocket'],
      ['Yuzu soda', 4, 'sweet enough to be a mixer'],
      ['Sake, small', 6, 'served in something that was once a cup'],
      ['Whatever the DJ is drinking', 7, 'ask them, they will tell you'],
    ] },
];

const CATS_EL = {};
const unlocked = CATS.map(() => false);
let anyUnlocked = false;
let heat = 0;

function setHeat(v) {
  heat = clamp(v, 0, 1);
  root.style.setProperty('--heat', heat.toFixed(3));
  const pct = Math.round(heat * 100);
  heatNum.textContent = pct;
  steam.setAttribute('aria-valuenow', pct);
  steam.setAttribute('aria-valuetext', pct + '% heat');
  checkUnlocks();
}

let dragging = false, dragStartY = 0, dragStartHeat = 0, dragMoved = false;

steam.addEventListener('pointerdown', (e) => {
  dragging = true;
  dragMoved = false;
  dragStartY = e.clientY;
  dragStartHeat = heat;
  steam.setPointerCapture(e.pointerId);
});

steam.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dy = dragStartY - e.clientY;
  if (Math.abs(dy) > 3) dragMoved = true;
  if (!dragMoved) return;
  const track = clamp(window.innerHeight * 0.42, 180, 320);
  setHeat(dragStartHeat + dy / track);
});

function endDrag(e) {
  if (!dragging) return;
  dragging = false;
  if (!dragMoved) {
    // a tap maps absolutely: top of the steam column is full heat
    const r = steam.getBoundingClientRect();
    setHeat(1 - (e.clientY - r.top) / Math.max(1, r.height));
  }
}
steam.addEventListener('pointerup', endDrag);
steam.addEventListener('pointercancel', () => { dragging = false; });

steam.addEventListener('keydown', (e) => {
  const step = e.shiftKey ? 0.2 : 0.06;
  let handled = true;
  switch (e.key) {
    case 'ArrowUp': case 'ArrowRight': setHeat(heat + step); break;
    case 'ArrowDown': case 'ArrowLeft': setHeat(heat - step); break;
    case 'PageUp': setHeat(heat + 0.25); break;
    case 'PageDown': setHeat(heat - 0.25); break;
    case 'Home': setHeat(0); break;
    case 'End': setHeat(1); break;
    default: handled = false;
  }
  if (handled) e.preventDefault();
});

/* buttons: a scroll-free path for touch */
document.querySelectorAll('[data-heat]').forEach((btn) => {
  btn.addEventListener('click', () => setHeat(heat + parseFloat(btn.dataset.heat)));
});

/* ── 2. THE BOARD ───────────────────────────────────────────────── */

const menuCols = document.getElementById('menuCols');
const strands = document.getElementById('strands');
const picked = new Set();

const money = (n) => (n === 0 ? 'free' : '\u00A3' + n.toFixed(2));

CATS.forEach((cat) => {
  const sec = document.createElement('section');
  sec.className = 'cat is-locked';

  const head = document.createElement('header');
  head.className = 'cat__head';
  const h = document.createElement('h3');
  h.className = 'cat__name';
  h.textContent = cat.name;
  const gate = document.createElement('span');
  gate.className = 'cat__gate';
  gate.textContent = 'locked \u00B7 ' + Math.round(cat.gate * 100) + '% heat';
  const rule = document.createElement('span');
  rule.className = 'cat__rule';
  head.append(h, gate, rule);

  const lockMsg = document.createElement('p');
  lockMsg.className = 'cat__lockmsg';
  lockMsg.textContent = cat.note + ' \u2014 still warming up.';

  const ul = document.createElement('ul');
  ul.className = 'cat__list';

  cat.items.forEach(([name, price, note]) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'item';
    btn.disabled = true;
    btn.setAttribute('aria-pressed', 'false');

    const n = document.createElement('span');
    n.textContent = name;
    const p = document.createElement('span');
    p.className = 'item__price';
    p.textContent = money(price);
    const nt = document.createElement('span');
    nt.className = 'item__note';
    nt.textContent = note;

    btn.append(n, p, nt);
    btn.addEventListener('click', () => pick(btn, li, cat.key + '/' + name));
    li.append(btn);
    ul.append(li);
  });

  sec.append(head, lockMsg, ul);
  menuCols.append(sec);
  CATS_EL[cat.key] = { sec, gate, buttons: [...ul.querySelectorAll('.item')] };
});

function checkUnlocks() {
  CATS.forEach((cat, i) => {
    if (unlocked[i] || heat < cat.gate) return;
    unlocked[i] = true;
    anyUnlocked = true;
    const el = CATS_EL[cat.key];
    el.sec.classList.remove('is-locked');
    el.sec.classList.add('is-open');
    el.gate.textContent = 'open';
    el.buttons.forEach((b) => { b.disabled = false; });
  });
  if (anyUnlocked) {
    menuWrap.hidden = false;
    drawStrands();
  }
}

function pick(btn, row, key) {
  if (picked.has(key)) {
    picked.clear();
    btn.classList.remove('is-picked');
    btn.setAttribute('aria-pressed', 'false');
    strands.querySelectorAll('.strand--lit').forEach((s) => s.classList.remove('strand--lit'));
    return;
  }
  document.querySelectorAll('.item.is-picked').forEach((b) => {
    b.classList.remove('is-picked');
    b.setAttribute('aria-pressed', 'false');
  });
  picked.clear();
  picked.add(key);
  btn.classList.add('is-picked');
  btn.setAttribute('aria-pressed', 'true');
  // light every strand that touches this row
  const mine = litCache.get(row) || [];
  strands.querySelectorAll('.strand--lit').forEach((s) => s.classList.remove('strand--lit'));
  mine.forEach((s) => s.classList.add('strand--lit'));
}

/* ── 3. NOODLE STRANDS ──────────────────────────────────────────── */

const litCache = new Map();

function drawStrands() {
  if (menuWrap.hidden) return;
  const box = menuWrap.getBoundingClientRect();
  if (box.width < 40 || box.height < 40) return;

  strands.setAttribute('viewBox', '0 0 ' + box.width + ' ' + box.height);
  strands.replaceChildren();
  litCache.clear();

  const pending = [];

  CATS.forEach((cat, i) => {
    if (!unlocked[i]) return;
    const btns = CATS_EL[cat.key].buttons;
    for (let n = 0; n < btns.length - 1; n++) {
      const a = btns[n].getBoundingClientRect();
      const b = btns[n + 1].getBoundingClientRect();
      const x1 = a.left - box.left + 10;
      const y1 = a.top - box.top + a.height / 2;
      const x2 = b.left - box.left + 10;
      const y2 = b.top - box.top + b.height / 2;
      const dip = Math.max(14, Math.abs(y2 - y1) * 0.26 + 12);
      pending.push({
        d: 'M' + x1 + ' ' + y1 +
           ' C' + (x1 + 20) + ' ' + (y1 + dip) + ', ' +
           (x2 - 20) + ' ' + (y2 + dip) + ', ' + x2 + ' ' + y2,
        a: btns[n].closest('li'),
        b: btns[n + 1].closest('li'),
      });
    }
  });

  pending.forEach((p) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    el.setAttribute('d', p.d);
    el.setAttribute('class', 'strand');
    strands.append(el);
    [p.a, p.b].forEach((row) => {
      if (!litCache.has(row)) litCache.set(row, []);
      litCache.get(row).push(el);
    });
  });
}

let resizeTimer = 0;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(drawStrands, 180);
});

if ('ResizeObserver' in window) {
  new ResizeObserver(drawStrands).observe(menuWrap);
}

/* ── 4. CHOPSTICK CURSOR ────────────────────────────────────────── */

const sticks = document.getElementById('sticks');
const stickOne = sticks.querySelector('.sticks__one');
const stickTwo = sticks.querySelector('.sticks__two');
const finePointer = matchMedia('(hover:hover) and (pointer:fine)');

let mouseX = -300, mouseY = -300, snapping = null, rafPending = false;

function paintSticks() {
  rafPending = false;
  if (snapping === null) {
    stickOne.style.transform = 'translate3d(' + mouseX + 'px,' + (mouseY - 5) + 'px,0) rotate(-9deg)';
    stickTwo.style.transform = 'translate3d(' + (mouseX + 14) + 'px,' + (mouseY + 9) + 'px,0) rotate(-5deg)';
  } else {
    // snapped horizontal, bracketing the row — the menu cursor
    stickOne.style.transform = 'translate3d(' + (mouseX - 14) + 'px,' + (snapping - 8) + 'px,0) rotate(0deg)';
    stickTwo.style.transform = 'translate3d(' + (mouseX - 6) + 'px,' + (snapping + 8) + 'px,0) rotate(0deg)';
  }
}

if (finePointer.matches) {
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    mouseX = e.clientX;
    mouseY = e.clientY;
    sticks.classList.add('is-on');

    const row = e.target && e.target.closest ? e.target.closest('.item:not(:disabled)') : null;
    if (row) {
      const r = row.getBoundingClientRect();
      snapping = r.top + r.height / 2;
    } else {
      snapping = null;
    }

    if (!rafPending) { rafPending = true; requestAnimationFrame(paintSticks); }
  }, { passive: true });

  document.documentElement.addEventListener('mouseleave', () => sticks.classList.remove('is-on'));
}

/* ── THE HOUSE CLOCK ──────────────────────────────────────────────
   Every section opener is anchored on the visitor's real local time.
   The clock is the largest object in the opener; the section title is
   not. Phases are the service windows the room actually runs:
     20:00 warm-up · 23:30 the club set · 02:00 sleep mode · closed.
   The page's temperature already answers this clock, so the grammar
   does too — no section numbers anywhere. */

const clockEls = [...document.querySelectorAll('[data-clock]')];
const phaseEls = [...document.querySelectorAll('[data-phase]')];
const setEls = [...document.querySelectorAll('[data-set]')];
const openEls = [...document.querySelectorAll('[data-open]')];
const spanEls = [...document.querySelectorAll('.hours [data-span]')];

const pad2 = (n) => String(n).padStart(2, '0');

/* minutes since midnight, wrapping past 24 so the night's phases
   run in one continuous line: 03:00 is 1620, not "before 20:00". */
function nightMinutes(now) {
  const m = now.getHours() * 60 + now.getMinutes();
  return now.getHours() < 12 ? m + 1440 : m;
}

/* the closing time depends on the day, matching the hours table.
   returned on the same night-minutes line, so -1 means closed. */
function closeAt(day) {
  if (day === 0) return -1;               // Sunday: closed all day
  const h = (day === 5 || day === 6) ? 5 : 3; // Fri & Sat until 05:00
  return h * 60 + 1440;                   // Mon–Thu until 03:00
}

function phaseFor(close, nm) {
  if (close < 0) return { open: false, label: 'dark, we are closed', key: 'closed' };
  if (nm >= 20 * 60 && nm < close) {
    if (nm < 23 * 60 + 30) return { open: true, label: 'warm-up · stew on', key: 'warm' };
    if (nm < 2 * 60 + 1440) return { open: true, label: 'the club set · loud', key: 'club' };
    return { open: true, label: 'sleep mode · lights down', key: 'quiet' };
  }
  return { open: false, label: 'dark, the sign is off', key: 'closed' };
}

function setLabelFor(nm) {
  if (nm >= 21 * 60) return 'Warm Up is on now';
  if (nm >= 23 * 60 + 30) return 'Neon Tonic is on now';
  if (nm >= 2 * 60 + 1440) return 'Sleep Mode is on now';
  return 'first set lands at 21:00';
}

function paintClock() {
  const now = new Date();
  const nm = nightMinutes(now);
  const hhmm = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  const day = now.getDay();
  const close = closeAt(day);
  const phase = phaseFor(close, nm);

  for (const el of clockEls) {
    el.textContent = hhmm;
    el.setAttribute('datetime',
      `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}T${hhmm}`);
  }
  for (const el of phaseEls) el.textContent = phase.label;
  for (const el of setEls) el.textContent = setLabelFor(nm);
  for (const el of openEls) {
    el.textContent = phase.open ? 'we are open' : 'we are closed';
    el.setAttribute('data-open', phase.open ? 'yes' : 'no');
  }

  /* the hours table marks the row that covers right now */
  for (const row of spanEls) {
    const span = row.dataset.span;
    const toH = span === 'closed' ? 'closed' : span.split('-')[1];
    row.classList.toggle('is-live',
      span === 'closed' ? day === 0
        : close > 0 && nm >= 20 * 60 && nm < close && String(close / 60) === toH);
  }

  /* the temperature follows the same clock as the grammar */
  root.dataset.phase = phase.key;
}

paintClock();
setInterval(paintClock, 10000);

/* ── after-hours toggle ─────────────────────────────────────────── */

const nightBtn = document.getElementById('nightBtn');
const NIGHT_KEY = 'nnc-night';

function applyNight(on) {
  root.dataset.night = on ? 'on' : 'off';
  nightBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  nightBtn.querySelector('.nightbtn__label').textContent =
    on ? 'After\u2011hours: on' : 'After\u2011hours mode';
}

nightBtn.addEventListener('click', () => {
  const on = root.dataset.night !== 'on';
  applyNight(on);
  try { localStorage.setItem(NIGHT_KEY, on ? 'on' : 'off'); } catch { /* private mode */ }
});

try {
  if (localStorage.getItem(NIGHT_KEY) === 'on') applyNight(true);
} catch { /* ignore */ }

/* ── 5. THE DECK ────────────────────────────────────────────────── */

const TAPE_SECONDS = 284; // 4:44 of house tape
const SIDE_SPLIT = 152;   // A-side ends here
const TRACKS = [
  { name: 'Mist Bowl',     start: 0,   side: 'A', time: '00:00', desc: 'a bowl being left alone',
    root: 196.00, bpm: 66, cut: 1500, density: .46, wave: 'triangle', pad: .085 },
  { name: 'Neon Tonic',    start: 74,  side: 'A', time: '01:14', desc: 'the one everybody requests',
    root: 220.00, bpm: 78, cut: 2600, density: .70, wave: 'triangle', pad: .105 },
  { name: 'Chopstick Rain', start: 152, side: 'B', time: '02:32', desc: 'tying, falling, tying again',
    root: 174.61, bpm: 86, cut: 3400, density: .82, wave: 'square',   pad: .070 },
  { name: 'Sleep Mode',    start: 226, side: 'B', time: '03:46', desc: 'for the last-train people',
    root: 146.83, bpm: 58, cut: 900,  density: .28, wave: 'sine',     pad: .120 },
];

const SCALE = [0, 3, 5, 7, 10, 12, 15, 19]; // minor pentatonic plus the ninth
const PATTERN = [1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0];

const counter = document.getElementById('counter');
const counterSide = document.getElementById('counterSide');
const nowName = document.getElementById('nowName');
const scrub = document.getElementById('scrub');
const tapeWindow = document.getElementById('tapeWindow');
const tracklist = document.getElementById('tracklist');
const playBtn = document.querySelector('[data-deck="play"]');
const spokesL = document.querySelector('.reel--l .reel__spokes');
const spokesR = document.querySelector('.reel--r .reel__spokes');
const hubL = document.querySelector('.reel--l .reel__hub');
const hubR = document.querySelector('.reel--r .reel__hub');

const trackButtons = TRACKS.map((t) => {
  const li = document.createElement('li');
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'track';

  const nm = document.createElement('span');
  nm.textContent = t.name;
  const tm = document.createElement('span');
  tm.className = 'track__time';
  tm.textContent = t.side + ' \u00B7 ' + t.time;
  const ds = document.createElement('span');
  ds.className = 'track__desc';
  ds.textContent = t.desc;

  b.append(nm, tm, ds);
  b.addEventListener('click', () => {
    seek((t.start + 4) / TAPE_SECONDS);
    if (!playing) play();
  });
  li.append(b);
  tracklist.append(li);
  return b;
});

let pos = 0;
let playing = false;
let currentTrack = -1;
let scrubbing = false;

const trackIndexAt = (p) => {
  let idx = 0;
  for (let i = 0; i < TRACKS.length; i++) if (p * TAPE_SECONDS >= TRACKS[i].start) idx = i;
  return idx;
};

function fmtTime(s) {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
}

/* audio */
let ctx = null, master = null, filter = null, padGain = null, padVoices = [];
let nextTime = 0, step = 0, timer = 0;

function buildAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();

  master = ctx.createGain();
  master.gain.value = 0;

  filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = TRACKS[0].cut;
  filter.Q.value = 0.7;

  const tame = ctx.createGain();
  tame.gain.value = 1.4;

  filter.connect(tame);
  tame.connect(master);
  master.connect(ctx.destination);

  padGain = ctx.createGain();
  padGain.gain.value = TRACKS[0].pad;
  padGain.connect(filter);

  // slow detuned saw pad: root, fifth, octave
  padVoices = [0, 7, 12].map((semi, i) => {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.detune.value = (i - 1) * 7;
    const g = ctx.createGain();
    g.gain.value = i === 0 ? 0.5 : i === 1 ? 0.26 : 0.16;
    osc.connect(g);
    g.connect(padGain);
    osc.start();
    return { osc, semi };
  });

  return true;
}

function applyTrack(i) {
  if (!ctx) return;
  const t = TRACKS[i];
  const now = ctx.currentTime;
  padVoices.forEach((v) => {
    v.osc.frequency.setTargetAtTime(t.root * Math.pow(2, v.semi / 12), now, 0.08);
  });
  filter.frequency.setTargetAtTime(t.cut, now, 0.15);
  padGain.gain.setTargetAtTime(t.pad, now, 0.15);
}

function scheduleStep(time, t) {
  if (!PATTERN[step % PATTERN.length]) { step++; return; }
  if (Math.random() > t.density) { step++; return; }

  const deg = SCALE[(step * 3 + ((Math.random() * SCALE.length) | 0)) % SCALE.length];
  const oct = Math.random() < 0.3 ? 2 : 1;
  const freq = t.root * oct * Math.pow(2, deg / 12);

  const osc = ctx.createOscillator();
  osc.type = t.wave;
  osc.frequency.value = freq;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(0.11, time + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.42);

  osc.connect(g);
  g.connect(filter);
  osc.start(time);
  osc.stop(time + 0.5);

  // an octave-down body on the downbeats
  if (step % 8 === 0) {
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = freq / 2;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, time);
    sg.gain.exponentialRampToValueAtTime(0.09, time + 0.02);
    sg.gain.exponentialRampToValueAtTime(0.0001, time + 0.9);
    sub.connect(sg);
    sg.connect(filter);
    sub.start(time);
    sub.stop(time + 1);
  }
  step++;
}

function startScheduler() {
  clearInterval(timer);
  step = 0;
  nextTime = ctx.currentTime + 0.08;
  const tick = () => {
    if (!ctx || !playing) return;
    const t = TRACKS[currentTrack < 0 ? 0 : currentTrack];
    const dur = 60 / t.bpm / 2;
    while (nextTime < ctx.currentTime + 0.3) {
      scheduleStep(nextTime, t);
      nextTime += dur;
    }
  };
  tick();
  timer = setInterval(tick, 60);
}

function play() {
  if (!ctx && !buildAudio()) {
    nowName.textContent = 'no audio on this device';
    return;
  }
  if (ctx.state === 'suspended') ctx.resume();
  if (playing) return;
  currentTrack = trackIndexAt(pos);
  applyTrack(currentTrack);
  playing = true;
  master.gain.setTargetAtTime(0.75, ctx.currentTime, 0.25);
  startScheduler();
  playBtn.textContent = 'Pause';
  playBtn.setAttribute('aria-pressed', 'true');
}

function pause() {
  if (!playing) return;
  playing = false;
  clearInterval(timer);
  if (ctx) master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
  playBtn.textContent = 'Play';
  playBtn.setAttribute('aria-pressed', 'false');
}

function eject() {
  pause();
  seek(0);
}

function seek(p) {
  pos = ((p % 1) + 1) % 1;
  syncTape();
  if (playing) {
    const idx = trackIndexAt(pos);
    if (idx !== currentTrack) { currentTrack = idx; applyTrack(idx); }
  }
}

document.querySelectorAll('[data-deck]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const act = btn.dataset.deck;
    if (act === 'play') { playing ? pause() : play(); }
    else if (act === 'stop') { eject(); }
    else if (act === 'rew') { pause(); seek(pos - 0.06); }
    else if (act === 'ff') { pause(); seek(pos + 0.06); }
  });
});

scrub.addEventListener('pointerdown', () => { scrubbing = true; });
scrub.addEventListener('pointerup', () => { scrubbing = false; });
scrub.addEventListener('input', () => seek(scrub.value / 1000));

/* drag directly across the cassette window */
let winDrag = false;
tapeWindow.addEventListener('pointerdown', (e) => {
  winDrag = true;
  tapeWindow.setPointerCapture(e.pointerId);
  seekAtX(e.clientX);
});
tapeWindow.addEventListener('pointermove', (e) => { if (winDrag) seekAtX(e.clientX); });
tapeWindow.addEventListener('pointerup', () => { winDrag = false; });
tapeWindow.addEventListener('pointercancel', () => { winDrag = false; });

function seekAtX(clientX) {
  const r = tapeWindow.getBoundingClientRect();
  seek((clientX - r.left) / Math.max(1, r.width));
}

/* the playhead */
let lastTs = 0;
function frame(ts) {
  const dt = lastTs ? (ts - lastTs) / 1000 : 0;
  lastTs = ts;
  if (playing && dt > 0) {
    pos += dt / TAPE_SECONDS;
    if (pos >= 1) pos -= 1;
    syncTape();
    const idx = trackIndexAt(pos);
    if (idx !== currentTrack) { currentTrack = idx; applyTrack(idx); }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function syncTape() {
  const secs = pos * TAPE_SECONDS;
  const side = secs < SIDE_SPLIT ? 'A' : 'B';
  counter.textContent = fmtTime(secs);
  counterSide.textContent = side;
  if (!scrubbing) scrub.value = String(Math.round(pos * 1000));
  scrub.setAttribute('aria-valuetext', fmtTime(secs) + ', side ' + side);

  const idx = trackIndexAt(pos);
  trackButtons.forEach((b, i) => b.classList.toggle('is-current', i === idx));
  nowName.textContent = TRACKS[idx].name + (playing ? '' : ' (stopped)');

  // take-up reel fills, supply reel empties
  hubL.setAttribute('r', (10 + 7 * pos).toFixed(2));
  hubR.setAttribute('r', (17 - 7 * pos).toFixed(2));

  if (reduced) {
    spokesL.style.transform = '';
    spokesR.style.transform = '';
  } else {
    const deg = (-(pos * 9 * 360)).toFixed(1) + 'deg';
    spokesL.style.transform = 'rotate(' + deg + ')';
    spokesR.style.transform = 'rotate(' + deg + ')';
  }
}
syncTape();