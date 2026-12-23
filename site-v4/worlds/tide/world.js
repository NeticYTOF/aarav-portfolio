/* ==========================================================================
   TIDE / TIDE — world.js
   Five behaviours, each of which earns its place:
     1. signature : scroll velocity raises and flattens the hero wave
     2. tide chart: a draggable horizontal strip of seven days
     3. forecast  : dragging the marker redraws the beach illustration
     4. wax       : rubbing the board reveals the chosen lesson
     5. trail     : a short wet trail that evaporates behind the pointer
   Everything degrades to a readable static page without JS.
   ========================================================================== */

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ---------------------------------------------------------------- helpers */

/** One-euro-ish lerp. `a` chases `b` at `k` per frame. */
const approach = (a, b, k) => a + (b - a) * k;

/** Build a smooth sine-ish polyline as cubic segments, closed to the bottom. */
function swellPath({ width, height, baseline, amp, period, phase = 0, samples = 16 }) {
  const pts = [];
  for (let i = 0; i <= samples; i++) {
    const x = (width * i) / samples;
    const t = (x / period) * Math.PI * 2 + phase;
    pts.push([x, baseline - Math.sin(t) * amp]);
  }
  let d = `M0 ${height} L${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < samples; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(samples, i + 2)];
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)}` +
         ` ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)}` +
         ` ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return `${d} L${width} ${height} L0 ${height} Z`;
}

/** The crest stroke, which follows the same curve as the top of the wave. */
function crestStroke({ width, baseline, amp, period, phase = 0, samples = 16 }) {
  const pts = [];
  for (let i = 0; i <= samples; i++) {
    const x = (width * i) / samples;
    const t = (x / period) * Math.PI * 2 + phase;
    pts.push([x, baseline - Math.sin(t) * amp]);
  }
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < samples; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(samples, i + 2)];
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)}` +
         ` ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)}` +
         ` ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/* ==========================================================================
   1. SIGNATURE — scroll velocity changes the water itself

   Fast scrolling stands the wave up: the crest band rides higher, its
   amplitude roughly doubles, the foam lip thickens, and the layers separate
   instead of sliding together as one flat sheet. Letting go settles it back.
   The same 0..1 intensity is written to --td-swell, which the stylesheet uses
   to lift and scale the CSS-animated bands, so the meter moves real pixels in
   both the path geometry and the rendered transform.
   ========================================================================== */

const sea = (() => {
  const paths = {
    back: document.getElementById('seaBack'),
    backFoam: document.getElementById('seaBackFoam'),
    mid: document.getElementById('seaMid'),
    crest: document.getElementById('seaCrest'),
    foam: document.getElementById('seaFoam'),
  };
  const hero = document.querySelector('.td-hero');
  const bar = document.getElementById('swellBar');
  const val = document.getElementById('swellVal');
  if (!paths.crest) return null;

  const W = 1440;
  const H = 420;

  // rest state — three stacked bands, back swell highest and palest,
  // navy crest lowest and nearest, so the layers stay legible as separate
  const REST = {
    back:  { baseline: 250, amp: 60, period: 980, phase: 4.0 },
    mid:   { baseline: 312, amp: 54, period: 620, phase: 2.1 },
    crest: { baseline: 376, amp: 48, period: 760, phase: 0 },
  };

  // How far each band rides up, and how much taller it gets, as scroll speed
  // rises. The crest moves roughly three times as far as the back swell, which
  // is what makes the wave read as standing up rather than as a rescaled
  // drawing. AMP is the multiplier on the resting amplitude.
  const LIFT = { back: 14, mid: 40, crest: 104 };
  const AMP  = { back: 0.34, mid: 0.78, crest: 1.55 };

  let intensity = 0;   // smoothed 0..1
  let lastY = window.scrollY;
  let lastT = performance.now();
  let raf = 0;
  let running = false;

  const draw = () => {
    const k = intensity;
    for (const key of ['back', 'mid', 'crest']) {
      const base = REST[key];
      const config = {
        width: W,
        height: H,
        // each band lifts; the crest lifts most, so the wave stands up as a
        // whole without the bands crossing over each other
        baseline: base.baseline - k * LIFT[key],
        amp: base.amp * (1 + k * AMP[key]),
        // the wave shortens as it steepens, which is what a breaking wave does
        period: base.period * (1 - k * 0.22),
        phase: base.phase + k * (key === 'crest' ? 0.55 : key === 'mid' ? 0.3 : 0.14),
      };
      paths[key].setAttribute('d', swellPath(config));
      if (key === 'crest') paths.foam.setAttribute('d', crestStroke(config));
      if (key === 'back') paths.backFoam.setAttribute('d', crestStroke(config));
    }
    // the live number the stylesheet reads for lift, foam weight and spray
    if (hero) hero.style.setProperty('--td-swell', k.toFixed(4));
    const pct = Math.round(k * 100);
    bar.style.width = `${6 + pct * 0.94}%`;
    val.textContent = `${(1 + k * 1.9).toFixed(1)}×`;
  };

  const settle = () => {
    running = false;
    raf = 0;
    // decay to rest even without further scroll events
    const decay = () => {
      intensity = approach(intensity, 0, 0.045);
      draw();
      if (intensity > 0.001) raf = requestAnimationFrame(decay);
      else { intensity = 0; draw(); }
    };
    raf = requestAnimationFrame(decay);
  };

  const pump = () => {
    const now = performance.now();
    const dy = Math.abs(window.scrollY - lastY);
    const dt = Math.max(16, now - lastT);
    lastY = window.scrollY;
    lastT = now;

    // px per frame, normalised against a brisk-but-normal flick
    const speed = (dy / dt) * 16;
    const target = Math.min(1, speed / 55);
    intensity = Math.max(intensity, target);

    // Reduced motion removes the autonomous swell and the decay loop, but the
    // water still responds to a scroll: the wave is the subject, so it must not
    // disappear because the reader asked the OS for less movement. Redraw once
    // per scroll event instead of running a rAF animation.
    if (reduceMotion.matches) { draw(); return; }

    if (!running) {
      running = true;
      const step = () => {
        draw();
        // while the user is still scrolling, hold; otherwise ease back down
        if (Math.abs(window.scrollY - lastY) > 0.5) {
          lastY = window.scrollY;
          raf = requestAnimationFrame(step);
        } else {
          running = false;
          settle();
        }
      };
      raf = requestAnimationFrame(step);
    }
  };

  draw();
  window.addEventListener('scroll', pump, { passive: true });
  return { draw };
})();

/* ==========================================================================
   2. TIDE CHART — seven days on one long strip, dragged sideways
   ========================================================================== */

(() => {
  const rail = document.getElementById('tideRail');
  const svg = document.getElementById('tideSvg');
  if (!rail || !svg) return;

  const NS = 'http://www.w3.org/2000/svg';
  const HOURS = 24 * 7;                 // one week
  const PX_PER_HOUR = 15;
  const W = HOURS * PX_PER_HOUR;        // 2520
  const H = 240;
  const TOP = 30;
  const BASE = 200;
  const AMP = 118;

  /** Water height at hour h, metres. Deterministic — springs then neaps. */
  const heightAt = (h) => {
    const day = Math.floor(h / 24);
    // spring/neap envelope: peaks on days 3..6, weakest on days 0..2
    const envelope = 0.62 + 0.38 * Math.cos((day / 7) * Math.PI * 2 - Math.PI * 0.85);
    const phase = (h % 24) / 24 * Math.PI * 2 - Math.PI * 0.62;
    return 0.4 + envelope * (0.55 + 0.42 * Math.sin(phase)) * 1.6;
  };

  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

  // --- day separators and hour ticks
  const grid = document.createElementNS(NS, 'g');
  grid.setAttribute('stroke', 'rgba(169,218,209,0.22)');
  grid.setAttribute('stroke-width', '1');
  for (let d = 0; d <= 7; d++) {
    const x = d * 24 * PX_PER_HOUR;
    const line = document.createElementNS(NS, 'line');
    line.setAttribute('x1', x); line.setAttribute('x2', x);
    line.setAttribute('y1', TOP - 12); line.setAttribute('y2', H - 6);
    line.setAttribute('stroke', 'rgba(169,218,209,0.45)');
    grid.appendChild(line);
  }
  for (let h = 0; h <= HOURS; h += 3) {
    const x = h * PX_PER_HOUR;
    const line = document.createElementNS(NS, 'line');
    line.setAttribute('x1', x); line.setAttribute('x2', x);
    line.setAttribute('y1', H - 14); line.setAttribute('y2', H - 6);
    grid.appendChild(line);
  }
  svg.appendChild(grid);

  // --- the water body
  const area = document.createElementNS(NS, 'path');
  const yFor = (m) => BASE - ((m - 0.1) / 3.0) * AMP;
  let areaD = `M0 ${H} L0 ${yFor(heightAt(0)).toFixed(1)}`;
  for (let h = 0; h <= HOURS; h++) {
    const prev = heightAt(Math.max(0, h - 1));
    const cur = heightAt(h);
    const x = h * PX_PER_HOUR;
    const px = (x - PX_PER_HOUR).toFixed(1);
    areaD += ` C${px} ${yFor(prev).toFixed(1)} ${((px + x) / 2).toFixed(1)} ${yFor(cur).toFixed(1)} ${x} ${yFor(cur).toFixed(1)}`;
  }
  areaD += ` L${W} ${H} Z`;
  area.setAttribute('d', areaD);
  area.setAttribute('fill', '#1B5A8C');
  area.setAttribute('opacity', '0.55');
  svg.appendChild(area);

  const line = document.createElementNS(NS, 'path');
  line.setAttribute('d', areaD.replace(`M0 ${H} L0 `, `M0 `).replace(` L${W} ${H} Z`, ''));
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', '#F7FBF7');
  line.setAttribute('stroke-width', '3');
  line.setAttribute('stroke-linecap', 'round');
  svg.appendChild(line);

  // --- high / low markers with times
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  for (let d = 0; d < 7; d++) {
    const start = d * 24;
    const dayLabel = document.createElementNS(NS, 'text');
    dayLabel.setAttribute('x', start * PX_PER_HOUR + 10);
    dayLabel.setAttribute('y', 20);
    dayLabel.setAttribute('fill', '#FFD45A');
    dayLabel.setAttribute('font-family', 'system-ui, sans-serif');
    dayLabel.setAttribute('font-size', '15');
    dayLabel.setAttribute('font-weight', '800');
    dayLabel.textContent = `${DAYS[d]} ${d + 3} Nov`;
    svg.appendChild(dayLabel);

    // one high and one low per day, found by scanning the curve
    let hiH = start, hiM = -Infinity, loH = start, loM = Infinity;
    for (let h = start; h < start + 24; h++) {
      const m = heightAt(h);
      if (m > hiM) { hiM = m; hiH = h; }
      if (m < loM) { loM = m; loH = h; }
    }
    for (const [h, m, colour] of [[hiH, hiM, '#FF826E'], [loH, loM, '#A9DAD1']]) {
      const x = h * PX_PER_HOUR;
      const y = yFor(m);
      const dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('cx', x); dot.setAttribute('cy', y);
      dot.setAttribute('r', 6);
      dot.setAttribute('fill', colour);
      svg.appendChild(dot);

      const time = document.createElementNS(NS, 'text');
      time.setAttribute('x', x);
      time.setAttribute('y', y - 12);
      time.setAttribute('fill', colour);
      time.setAttribute('font-family', 'system-ui, sans-serif');
      time.setAttribute('font-size', '13');
      time.setAttribute('font-weight', '700');
      time.setAttribute('text-anchor', 'middle');
      const hh = String(h % 24).padStart(2, '0');
      time.textContent = `${hh}:00 · ${m.toFixed(1)}m`;
      svg.appendChild(time);
    }
  }

  // --- "now" flag at Wednesday afternoon
  const nowH = 2 * 24 + 15;
  const nowX = nowH * PX_PER_HOUR;
  const nowLine = document.createElementNS(NS, 'line');
  nowLine.setAttribute('x1', nowX); nowLine.setAttribute('x2', nowX);
  nowLine.setAttribute('y1', TOP - 6); nowLine.setAttribute('y2', H);
  nowLine.setAttribute('stroke', '#FFD45A');
  nowLine.setAttribute('stroke-width', '2.5');
  nowLine.setAttribute('stroke-dasharray', '6 6');
  svg.appendChild(nowLine);

  const nowTag = document.createElementNS(NS, 'text');
  nowTag.setAttribute('x', nowX + 10);
  nowTag.setAttribute('y', H - 20);
  nowTag.setAttribute('fill', '#FFD45A');
  nowTag.setAttribute('font-family', 'system-ui, sans-serif');
  nowTag.setAttribute('font-size', '13');
  nowTag.setAttribute('font-weight', '800');
  nowTag.textContent = 'NOW — the reef is firing';
  svg.appendChild(nowTag);

  // put "now" in view without honouring smooth scroll in reduced motion
  rail.scrollLeft = reduceMotion.matches
    ? nowX - rail.clientWidth * 0.4
    : nowX - rail.clientWidth * 0.4;

  // --- pointer drag
  let dragging = false;
  let originX = 0;
  let originScroll = 0;

  rail.addEventListener('pointerdown', (e) => {
    dragging = true;
    originX = e.clientX;
    originScroll = rail.scrollLeft;
    rail.setPointerCapture(e.pointerId);
  });
  rail.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    rail.scrollLeft = originScroll - (e.clientX - originX);
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    if (rail.hasPointerCapture?.(e.pointerId)) rail.releasePointerCapture(e.pointerId);
  };
  rail.addEventListener('pointerup', endDrag);
  rail.addEventListener('pointercancel', endDrag);

  // keyboard: the region is focusable, so make arrows pan it
  rail.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 480 : 120;
    if (e.key === 'ArrowRight') { rail.scrollLeft += step; e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { rail.scrollLeft -= step; e.preventDefault(); }
    else if (e.key === 'Home') { rail.scrollLeft = 0; e.preventDefault(); }
    else if (e.key === 'End') { rail.scrollLeft = rail.scrollWidth; e.preventDefault(); }
  });
})();

/* ==========================================================================
   3. FORECAST — drag the marker, the beach redraws
   ========================================================================== */

(() => {
  const line = document.getElementById('trackLine');
  const mark = document.getElementById('trackMark');
  if (!line || !mark) return;

  const DAYS = [
    { day: 'Monday',    swell: 0.7, period: 8,  wind: 16, offshore: false, water: 12, cloud: 'heavy',
      verdict: 'Monday is onshore and small. We will be waxing boards in the window instead.' },
    { day: 'Tuesday',   swell: 0.9, period: 9,  wind: 12, offshore: false, water: 12, cloud: 'light',
      verdict: 'Tuesday blows the wrong way. Fine for a first lesson on the sandbar, nothing more.' },
    { day: 'Wednesday', swell: 1.4, period: 11, wind: 8,  offshore: true,  water: 11, cloud: 'light',
      verdict: 'Wednesday reads clean and small. Take the 9\u2032 and stay inside \u2014 good for the lesson, hard on the ego.' },
    { day: 'Thursday',  swell: 1.9, period: 12, wind: 6,  offshore: true,  water: 11, cloud: 'light',
      verdict: 'Thursday is the day of the week. Long lines, offshore wind, and the reef starting to stand up.' },
    { day: 'Friday',    swell: 2.2, period: 13, wind: 22, offshore: false, water: 11, cloud: 'heavy',
      verdict: 'Friday is bigger and messy. Hold on to something. Bring the 5/4 even in June.' },
    { day: 'Saturday',  swell: 1.6, period: 12, wind: 10, offshore: true,  water: 10, cloud: 'light',
      verdict: 'Saturday settles back down through the afternoon. Best lesson slot is three o\u2019clock.' },
    { day: 'Sunday',    swell: 1.1, period: 10, wind: 9,  offshore: true,  water: 10, cloud: 'light',
      verdict: 'Sunday is small and perfect. Dawn patrol at twenty to seven, then the room is ours.' },
  ];

  const els = {
    fill: document.getElementById('trackFill'),
    beach: document.getElementById('beach'),
    beachSun: document.getElementById('beachSun'),
    beachCloud: document.getElementById('beachCloud'),
    beachWave: document.getElementById('beachWave'),
    beachFlag: document.getElementById('beachFlag'),
    beachDesc: document.getElementById('beachDesc'),
    barSwell: document.getElementById('barSwell'),
    barPeriod: document.getElementById('barPeriod'),
    barWind: document.getElementById('barWind'),
    barWater: document.getElementById('barWater'),
    valSwell: document.getElementById('valSwell'),
    valPeriod: document.getElementById('valPeriod'),
    valWind: document.getElementById('valWind'),
    valWater: document.getElementById('valWater'),
    verdict: document.getElementById('verdict'),
    book: document.getElementById('bookDay'),
  };

  let index = 2;
  let dragging = false;

  const setFromClientX = (clientX) => {
    const rect = line.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const next = Math.min(6, Math.max(0, Math.round(t * 6)));
    if (next !== index) { index = next; render(); }
  };

  const render = () => {
    const d = DAYS[index];
    const pct = (index / 6) * 100;

    mark.style.left = `${pct}%`;
    els.fill.style.width = `${pct}%`;
    mark.setAttribute('aria-valuenow', String(index + 1));
    mark.setAttribute('aria-valuetext', d.day);

    els.barSwell.style.width = `${Math.min(100, (d.swell / 2.6) * 100)}%`;
    els.barPeriod.style.width = `${Math.min(100, ((d.period - 6) / 8) * 100)}%`;
    els.barWind.style.width = `${Math.min(100, (d.wind / 26) * 100)}%`;
    els.barWater.style.width = `${Math.max(6, ((16 - d.water) / 8) * 100)}%`;

    els.valSwell.textContent = `${d.swell.toFixed(1)} m`;
    els.valPeriod.textContent = `${d.period} s`;
    els.valWind.textContent = `${d.offshore ? 'Offshore' : 'Onshore'} ${d.wind} kt`;
    els.valWater.textContent = `${d.water}°C`;
    els.verdict.textContent = d.verdict;
    els.book.textContent = `Book ${d.day}`;

    // the illustration answers the numbers
    els.beach.dataset.cloud = d.cloud;
    els.beachSun.style.opacity = d.cloud === 'heavy' ? '0.3' : '1';
    els.beachSun.style.transform = d.cloud === 'heavy' ? 'translate(-60px, 46px)' : 'none';
    els.beachWave.style.strokeWidth = 5 + d.swell * 3.2;
    els.beachWave.setAttribute('d', beachWavePath(6 + d.swell * 13, 214));
    els.beachFlag.setAttribute('transform', d.wind > 18 ? 'rotate(34 414 214)' : 'rotate(0 414 214)');
    els.beachDesc.textContent =
      `The bay on ${d.day}: ${d.swell.toFixed(1)} metre swell, ` +
      `${d.offshore ? 'offshore' : 'onshore'} wind ${d.wind} knots, ` +
      `${d.cloud === 'heavy' ? 'overcast' : 'sunny'}.`;
  };

  /**
   * A drawn swell line whose amplitude scales with the forecast, so the
   * illustration visibly grows and flattens as the marker is dragged.
   */
  const beachWavePath = (amp, y) => {
    let d = `M30 ${(y - amp * 0.35).toFixed(1)}`;
    for (let i = 0; i < 8; i++) {
      const x0 = 30 + i * 60;
      const x1 = x0 + 60;
      const dir = i % 2 === 0 ? -1 : 1;
      const mid = (y + dir * amp).toFixed(1);
      d += ` C${(x0 + 15).toFixed(1)} ${mid} ${(x1 - 15).toFixed(1)} ${mid} ${x1} ${(y - amp * 0.35).toFixed(1)}`;
    }
    return d;
  };

  mark.addEventListener('pointerdown', (e) => {
    dragging = true;
    mark.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  mark.addEventListener('pointermove', (e) => { if (dragging) setFromClientX(e.clientX); });
  const stop = (e) => {
    if (!dragging) return;
    dragging = false;
    if (mark.hasPointerCapture?.(e.pointerId)) mark.releasePointerCapture(e.pointerId);
  };
  mark.addEventListener('pointerup', stop);
  mark.addEventListener('pointercancel', stop);

  // tapping anywhere on the line also jumps there
  line.addEventListener('pointerdown', (e) => {
    if (e.target === mark) return;
    setFromClientX(e.clientX);
  });

  mark.addEventListener('keydown', (e) => {
    let next = index;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = index + 1;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = index - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 6;
    else return;
    e.preventDefault();
    index = Math.min(6, Math.max(0, next));
    render();
  });

  render();
})();

/* ==========================================================================
   4. WAX THE BOARD — rub to reveal the lesson you booked
   A coverage grid is rubbed away stroke by stroke; above 72% the panel opens.
   ========================================================================== */

(() => {
  const stage = document.getElementById('waxStage');
  const board = document.getElementById('waxBoard');
  const canvas = document.getElementById('waxCanvas');
  const bar = document.getElementById('waxBar');
  const pctOut = document.getElementById('waxPct');
  const panel = document.getElementById('waxPanel');
  const skip = document.getElementById('waxSkip');
  if (!stage || !canvas) return;

  const ctx = canvas.getContext('2d');
  const COLS = 9;
  const ROWS = 30;
  const cells = new Uint8Array(COLS * ROWS).fill(1);   // 1 = still covered
  const THRESHOLD = 0.72;
  let open = false;
  let lastCell = -1;

  /** Repaint the wax layer from the coverage grid — cheap and exact. */
  const paint = () => {
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const cw = w / COLS;
    const ch = h / ROWS;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!cells[r * COLS + c]) continue;
        // soft-edged blob so partially-waxed edges read as smear, not squares
        const x = c * cw;
        const y = r * ch;
        const g = ctx.createRadialGradient(x + cw / 2, y + ch / 2, ch * 0.1, x + cw / 2, y + ch / 2, ch * 0.78);
        g.addColorStop(0, 'rgba(255, 210, 90, 0.96)');
        g.addColorStop(0.7, 'rgba(255, 176, 120, 0.86)');
        g.addColorStop(1, 'rgba(255, 130, 110, 0.55)');
        ctx.fillStyle = g;
        ctx.fillRect(x - cw * 0.2, y - ch * 0.2, cw * 1.4, ch * 1.4);
      }
    }
  };

  const size = () => {
    const rect = board.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    paint();
  };

  const update = () => {
    const covered = cells.reduce((n, v) => n + v, 0);
    const pct = 1 - covered / cells.length;
    bar.style.width = `${(pct * 100).toFixed(0)}%`;
    pctOut.textContent = `${Math.round(pct * 100)}% waxed`;
    if (!open && pct >= THRESHOLD) reveal();
  };

  const reveal = () => {
    open = true;
    stage.dataset.waxed = 'true';
    panel.dataset.open = 'true';
    cells.fill(0);
    paint();
    bar.style.width = '100%';
    pctOut.textContent = 'ready to paddle';
  };

  const cellAt = (x, y) => {
    const c = Math.floor((x / board.clientWidth) * COLS);
    const r = Math.floor((y / board.clientHeight) * ROWS);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return -1;
    return r * COLS + c;
  };

  const rub = (x, y) => {
    const here = cellAt(x, y);
    if (here < 0 || here === lastCell) return;
    lastCell = here;
    if (!cells[here]) return;
    cells[here] = 0;
    // a wax bar has width: clear the neighbours it would smear across
    const col = here % COLS;
    const row = Math.floor(here / COLS);
    const spread = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]];
    for (const [dc, dr] of spread) {
      const c = col + dc;
      const r = row + dr;
      if (c < 0 || c >= COLS || r < 0 || r >= ROWS) continue;
      const i = r * COLS + c;
      if (cells[i]) { cells[i] = 0; }
    }
    paint();
    update();
  };

  let active = false;
  board.addEventListener('pointerdown', (e) => {
    if (open) return;
    active = true;
    lastCell = -1;
    board.setPointerCapture(e.pointerId);
    const rect = board.getBoundingClientRect();
    rub(e.clientX - rect.left, e.clientY - rect.top);
  });
  board.addEventListener('pointermove', (e) => {
    if (!active || open) return;
    const rect = board.getBoundingClientRect();
    rub(e.clientX - rect.left, e.clientY - rect.top);
  });
  const stopRub = (e) => {
    if (!active) return;
    active = false;
    if (board.hasPointerCapture?.(e.pointerId)) board.releasePointerCapture(e.pointerId);
  };
  board.addEventListener('pointerup', stopRub);
  board.addEventListener('pointercancel', stopRub);

  // keyboard and reduced-motion users get the same door
  skip.addEventListener('click', reveal);

  // choosing a different lesson re-waxes, so the ritual stays the ritual
  const pick = panel.querySelector('.td-wax__pick');
  if (pick) {
    pick.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-lesson]');
      if (!btn) return;
      for (const b of pick.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === btn));
      applyLesson(Number(btn.dataset.lesson));
      if (open) {
        // reset the board and let them wax the new one
        open = false;
        cells.fill(1);
        stage.dataset.waxed = 'false';
        panel.dataset.open = 'false';
        lastCell = -1;
        paint();
        update();
      }
    });
  }

  const LESSONS = [
    { title: 'Sandbar Sam', when: 'Saturday 11:00, Chapel Bay', where: 'The sandbar, inside the bay', bring: 'Towel and a warm drink for afterwards', length: '2 hours, in a group of four' },
    { title: 'Getting Up', when: 'Saturday 09:00, Chapel Bay', where: 'Slipway, in front of the shop window', bring: 'Towel, a swimsuit under the hire suit, and something warm for afterwards', length: '90 minutes, one to one' },
    { title: 'Line Up', when: 'Sunday 08:30, Chapel Bay', where: 'Beach, then out to the reef', bring: 'Your own board, wax and fins. We supply the tide chart', length: '3 hours, max three' },
    { title: 'First Light', when: 'Tuesday &amp; Thursday, 05:40', where: 'Slipway, coffee from half four', bring: 'Everything. It is cold and dark and worth it', length: '6 weeks, same break' },
  ];
  const titleEl = document.getElementById('waxTitle');
  const whenEl = document.getElementById('waxWhen');
  const whereEl = document.getElementById('waxWhere');
  const bringEl = document.getElementById('waxBring');
  const lengthEl = document.getElementById('waxLength');

  const applyLesson = (i) => {
    const l = LESSONS[i] || LESSONS[1];
    titleEl.textContent = l.title;
    whenEl.textContent = l.when;
    whereEl.textContent = l.where;
    bringEl.textContent = l.bring;
    lengthEl.textContent = l.length;
  };

  size();
  applyLesson(1);
  update();

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(size, 140);
  });
})();

/* ==========================================================================
   5. WET TRAIL — a short trail behind the pointer that evaporates
   Disabled for coarse pointers and under reduced motion.
   ========================================================================== */

(() => {
  const wrap = document.getElementById('trail');
  const canvas = document.getElementById('trailCanvas');
  if (!wrap || !canvas) return;

  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  if (!fine.matches || reduceMotion.matches) return;

  const ctx = canvas.getContext('2d');
  const drops = [];
  const MAX = 26;

  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  let lastX = null;
  let lastY = null;
  let raf = 0;
  let on = false;

  const step = () => {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    // droplets drift a little and evaporate
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.life -= 0.028;
      if (d.life <= 0) { drops.splice(i, 1); continue; }
      d.vy += 0.06;                 // a touch of gravity, like running off the deck
      d.x += d.vx;
      d.y += d.vy;
      d.r *= 0.965;
      ctx.beginPath();
      ctx.fillStyle = `rgba(169, 218, 209, ${(d.life * 0.5).toFixed(3)})`;
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (drops.length || on) raf = requestAnimationFrame(step);
    else { wrap.dataset.on = 'false'; raf = 0; }
  };

  const ensure = () => {
    if (!raf) raf = requestAnimationFrame(step);
    wrap.dataset.on = 'true';
  };

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    on = true;
    if (lastX === null) { lastX = e.clientX; lastY = e.clientY; }
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    const dist = Math.hypot(dx, dy);
    // deposit along the segment so a fast flick still draws a continuous line
    const steps = Math.min(6, Math.max(1, Math.round(dist / 9)));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      drops.push({
        x: lastX + dx * t,
        y: lastY + dy * t,
        r: 1.6 + Math.random() * 2.2,
        vx: dx * 0.012,
        vy: dy * 0.012 - 0.15,
        life: 1,
      });
    }
    while (drops.length > MAX) drops.shift();
    lastX = e.clientX;
    lastY = e.clientY;
    ensure();
  }, { passive: true });

  window.addEventListener('pointerleave', () => { on = false; lastX = null; }, { passive: true });

  // tapping the trail off is deliberate: the sea is not decoration
  wrap.addEventListener('click', () => { drops.length = 0; });
})();

/* ==========================================================================
   Small remaining behaviours
   ========================================================================== */

/* --- mobile nav */
(() => {
  const burger = document.querySelector('.td-burger');
  const nav = document.getElementById('td-nav');
  if (!burger || !nav) return;

  const mq = window.matchMedia('(min-width: 861px)');
  const sync = () => {
    if (mq.matches) {
      nav.removeAttribute('hidden');
      burger.setAttribute('aria-expanded', 'false');
    } else {
      burger.setAttribute('aria-expanded', 'false');
      nav.setAttribute('hidden', '');
    }
  };
  sync();
  mq.addEventListener('change', sync);

  burger.addEventListener('click', () => {
    const open = burger.getAttribute('aria-expanded') === 'true';
    burger.setAttribute('aria-expanded', String(!open));
    if (open) nav.setAttribute('hidden', ''); else nav.removeAttribute('hidden');
  });
  nav.addEventListener('click', (e) => {
    if (e.target.closest('a') && !mq.matches) {
      burger.setAttribute('aria-expanded', 'false');
      nav.setAttribute('hidden', '');
    }
  });
})();

/* --- mark the section you are reading */
(() => {
  const links = [...document.querySelectorAll('.td-nav a[href^="#"]')];
  const targets = links
    .map((a) => document.querySelector(a.getAttribute('href')))
    .filter(Boolean);
  if (!targets.length || !('IntersectionObserver' in window)) return;

  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      for (const a of links) {
        a.setAttribute('aria-current', String(a.getAttribute('href') === `#${entry.target.id}`));
      }
    }
  }, { rootMargin: '-45% 0px -50% 0px' });

  for (const t of targets) io.observe(t);
})();

/* --- the swell only animates while the hero is on screen */
(() => {
  const hero = document.querySelector('.td-hero');
  if (!hero || !sea || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) sea.draw();
  }, { threshold: [0, 0.25, 0.5, 1] });
  io.observe(hero);
})();

/* --- re-draw the wax canvas if the board resizes with the type scale */
reduceMotion.addEventListener('change', () => sea && sea.draw());