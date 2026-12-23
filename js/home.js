import { LCD, wrap } from './lcd.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const dpr = Math.min(devicePixelRatio || 1, 2);

const tick = () => {
  $('#clock').textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
};
tick();
setInterval(tick, 10000);

/* ── the big screen ─────────────────────────────────────────── */
{
  const LINES = [
    'developer + photographer.',
    'i build ai agents and hardware.',
    'four poles at baku. zero wins.',
    'built at 2am, mostly.',
    'scroll, i made all this 🍌',
  ];
  const narrow = matchMedia('(max-width: 640px)');
  const shape = () => (narrow.matches ? [12, 6] : [16, 4]);
  const [c, r] = shape();
  const lcd = new LCD($('#lcd'), { cols: c, rows: r, still, maxH: () => Math.max(190, innerHeight - (narrow.matches ? 330 : 290)) });
  let job = 0;
  let shown = '';

  const top = () => { lcd.row(0, "hi, i'm"); lcd.row(1, 'aarav singh'); };
  const say = (text) => {
    shown = text;
    const room = lcd.rows - 2;
    const lines = wrap(text, lcd.cols).slice(-room);
    for (let i = 0; i < room; i++) lcd.row(2 + i, lines[i] || '');
  };
  const type = async (text, id) => {
    const ch = [...text];
    for (let i = 1; i <= ch.length; i++) {
      if (id !== job) return;
      say(ch.slice(0, i).join('') + (i < ch.length ? '█' : ''));
      await wait(45);
    }
  };
  // plays the lines through once, then leaves you alone
  const run = async () => {
    const id = ++job;
    if (still) { top(); say(LINES[4]); return; }
    // a real one shows solid blocks until something talks to it
    for (let i = 0; i < lcd.rows; i += 2) lcd.row(i, '█'.repeat(lcd.cols));
    await wait(650);
    if (id !== job) return;
    for (let i = 0; i < lcd.rows; i++) lcd.row(i, '');
    top();
    await wait(500);
    for (const l of LINES) {
      await type(narrow.matches ? l.replace(/\.$/, '') : l, id); // no room for the full stop on a phone
      await wait(1900);
      if (id !== job) return;
    }
  };
  run();

  narrow.addEventListener('change', () => { lcd.resizeTo(...shape()); top(); say(shown); });
  addEventListener('resize', () => lcd.fit());
  if (!still) $('.hero').addEventListener('pointermove', (e) => lcd.touch(e), { passive: true });
  $('#lcd-form').addEventListener('submit', (e) => e.preventDefault());
  $('#lcd-text').addEventListener('input', (e) => { job++; top(); say(e.target.value || 'ok, never mind'); });
  $('#lcd-contrast').addEventListener('input', (e) => { lcd.contrast = e.target.value / 100; lcd.paint(); });
}

/* the ticker only moves when you do */
if (!still) {
  const t = $('#ticker');
  const go = () => { t.style.transform = `translate3d(${-(scrollY * 0.6) % (t.scrollWidth / 2)}px,0,0)`; };
  addEventListener('scroll', go, { passive: true });
}

/* ── OpenJuliet: 429 tests, 33 by 13 ────────────────────────── */
{
  const cv = $('#tests');
  const cx = cv.getContext('2d');
  const C = 33, R = 13, U = 16;
  cv.width = C * U; cv.height = R * U;
  const COL = ['rgba(20,8,60,.16)', '#1a0b52', '#ff2d1a'];
  const st = new Uint8Array(C * R).fill(1);
  const draw = () => {
    cx.clearRect(0, 0, cv.width, cv.height);
    st.forEach((s, i) => { cx.fillStyle = COL[s]; cx.fillRect((i % C) * U + 1, Math.floor(i / C) * U + 1, U - 3, U - 3); });
  };
  draw();
  const say = $('#tests-say');
  const btn = $('#tests-go');
  const sweep = async (bad) => {
    st.fill(0);
    for (let i = 0; i < st.length; i++) {
      st[i] = bad.has(i) ? 2 : 1;
      if (i % 9 === 0 && !still) { draw(); await wait(16); }
    }
    draw();
  };
  const pick = (n) => { const s = new Set(); while (s.size < n) s.add(Math.floor(Math.random() * st.length)); return s; };
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    let bad = pick(41);
    bad.forEach((i) => { st[i] = 2; });
    draw();
    say.textContent = 'oh no. 41 broken.'; await wait(1000);
    for (const left of [12, 0]) {
      for (const s of ['reading the repo', 'planning a change', 'editing the files']) { say.textContent = `${s}...`; await wait(650); }
      say.textContent = 'running the tests...';
      bad = new Set([...bad].slice(0, left));
      await sweep(bad);
      if (left) { say.textContent = `${left} still broken. going round again.`; await wait(1100); }
    }
    say.textContent = 'all 429 passing. you can break it again.';
    btn.disabled = false;
  });
}

/* ── the proxy: one line changes ────────────────────────────── */
$('#swap-go').addEventListener('click', (e) => {
  const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', on);
  e.currentTarget.textContent = on ? 'change it back' : 'change one line';
  $('#swap').dataset.on = on ? 1 : 0;
  $('#swap-url').textContent = on ? 'somewhere else' : 'the expensive one';
  $('#swap-say').textContent = on ? 'hi! that was free.' : "that'll be some money please.";
});

/* ── the gateway: cut pipes, requests find another way ──────── */
{
  const cv = $('#pipes');
  const cx = cv.getContext('2d');
  const W = 560, H = 300;
  cv.width = W * dpr; cv.height = H * dpr;
  cx.scale(dpr, dpr);
  const Y = [50, 150, 250];
  const cut = [false, false, false];
  const say = $('#pipes-say');
  let pk = [], raf = 0, last = 0, got = 0, lost = 0;

  const pipe = (y, dead) => {
    cx.lineWidth = 26; cx.lineCap = 'butt'; cx.lineJoin = 'round'; cx.strokeStyle = '#2b1400';
    const seg = (pts) => { cx.beginPath(); pts.forEach((p, i) => cx[i ? 'lineTo' : 'moveTo'](...p)); cx.stroke(); };
    if (!dead) seg([[0, 150], [60, 150], [130, y], [430, y], [500, 150], [W, 150]]);
    else { seg([[0, 150], [60, 150], [130, y], [250, y]]); seg([[310, y], [430, y], [500, 150], [W, 150]]); }
  };
  const draw = () => {
    cx.clearRect(0, 0, W, H);
    Y.forEach((y, i) => pipe(y, cut[i]));
    cx.fillStyle = '#ffe14d';
    pk.forEach((p) => { cx.beginPath(); cx.arc(p.x, p.y, 7, 0, 7); cx.fill(); });
  };
  // the route gets worked out up front: try a relay, bounce, try the next
  const route = (first) => {
    const pts = [[0, 150], [60, 150]];
    for (let k = 0; k < 3; k++) {
      const i = (first + k) % 3;
      if (!cut[i]) { pts.push([130, Y[i]], [430, Y[i]], [500, 150], [W, 150]); return { pts, ok: true }; }
      pts.push([130, Y[i]], [240, Y[i]], [130, Y[i]], [60, 150]);
    }
    pts.push([0, 150]);
    return { pts, ok: false };
  };
  const step = (t) => {
    const dt = Math.min(40, t - last); last = t;
    pk = pk.filter((p) => {
      if (p.delay > 0) { p.delay -= dt; return true; }
      let go = dt * 0.52;
      while (go > 0 && p.i < p.pts.length) {
        const [tx, ty] = p.pts[p.i];
        const d = Math.hypot(tx - p.x, ty - p.y);
        if (d <= go) { p.x = tx; p.y = ty; p.i++; go -= d; } else { p.x += ((tx - p.x) / d) * go; p.y += ((ty - p.y) / d) * go; go = 0; }
      }
      if (p.i < p.pts.length) return true;
      p.ok ? got++ : lost++;
      return false;
    });
    draw();
    if (pk.length) { raf = requestAnimationFrame(step); return; }
    raf = 0;
    done();
  };
  const done = () => {
    const n = cut.filter(Boolean).length;
    say.textContent = lost ? 'ok you cut all three. that one is on you.'
      : n ? `${got} out of ${got} got through. ${n} relay${n > 1 ? 's' : ''} down, nobody noticed.` : `${got} out of ${got} got through. too easy, cut something.`;
  };
  $('#pipes-go').addEventListener('click', () => {
    if (raf) return;
    got = lost = 0;
    const rs = Array.from({ length: 9 }, (_, i) => ({ ...route(i % 3), x: -10, y: 150, i: 0, delay: i * 130 }));
    if (still) { rs.forEach((p) => (p.ok ? got++ : lost++)); done(); return; }
    pk = rs;
    say.textContent = 'sending 9...';
    last = performance.now();
    raf = requestAnimationFrame(step);
  });
  $$('.relays button').forEach((b, i) => b.addEventListener('click', () => {
    cut[i] = !cut[i];
    b.setAttribute('aria-pressed', cut[i]);
    b.textContent = `${cut[i] ? 'fix' : 'cut'} relay ${i + 1}`;
    if (!raf) draw();
  }));
  draw();
}

/* ── the door ───────────────────────────────────────────────── */
{
  const rig = $('.rig');
  const lcd = new LCD($('#door-lcd'), { cols: 16, rows: 2, still });
  const say = $('#door-say');
  let mode = 'idle', code = '', timer = 0;
  const show = (a, b = '') => { lcd.row(0, a); lcd.row(1, b); };
  const reset = () => {
    clearTimeout(timer);
    mode = 'idle'; code = ''; rig.dataset.state = '';
    show('locked', 'scan your card');
    say.textContent = 'scan the card first. the code is 1616.';
  };
  const later = (ms) => { clearTimeout(timer); timer = setTimeout(reset, ms); };
  $('#scan').addEventListener('click', () => {
    clearTimeout(timer);
    mode = 'code'; code = ''; rig.dataset.state = '';
    show('hi aarav', 'code: ____');
    say.textContent = 'card is good. now type 1616 on the keypad.';
  });
  $('.pad').addEventListener('click', (e) => {
    const k = e.target.dataset.k;
    if (!k || mode === 'open') return;
    if (mode === 'idle') { show('no card', 'nice try'); rig.dataset.state = 'bad'; later(1600); return; }
    if (mode !== 'code') return;
    code += k;
    show('hi aarav', `code: ${'*'.repeat(code.length).padEnd(4, '_')}`);
    if (code.length < 4) return;
    if (code === '1616') {
      mode = 'open'; rig.dataset.state = 'open'; show('come in', 'mind the wires');
      say.textContent = "you're in. there is a banana."; later(6000);
    } else {
      mode = 'no'; rig.dataset.state = 'bad'; show('nope', 'BZZZZZZZZZT');
      say.textContent = 'wrong code. it stays shut.'; later(2200);
    }
  });
  reset();
}

/* ── Pixfer: letters become squares, squares become letters ─── */
{
  const cv = $('#px-tx');
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const out = $('#px-rx');
  const S = 40; // 4x4 squares: 8 bits, then the same 8 bits flipped as a check
  const flash = (byte) => {
    for (let i = 0; i < 16; i++) {
      const bit = ((byte >> (i % 8)) & 1) ^ (i > 7 ? 1 : 0);
      cx.fillStyle = bit ? '#fff' : '#3b0a24';
      cx.fillRect((i % 4) * S, Math.floor(i / 4) * S, S, S);
    }
  };
  const read = () => {
    let a = 0, b = 0;
    for (let i = 0; i < 16; i++) {
      const [r, g] = cx.getImageData((i % 4) * S + 20, Math.floor(i / 4) * S + 20, 1, 1).data;
      if (r + g > 255) { if (i < 8) a |= 1 << i; else b |= 1 << (i - 8); }
    }
    return (a ^ b) === 255 ? String.fromCharCode(a) : '?';
  };
  flash(0b01011010);
  let busy = false;
  $('#px-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    const word = $('#px-in').value.replace(/[^\x20-\x7e]/g, '') || 'nothing';
    busy = true;
    let text = '';
    out.textContent = '...';
    for (const ch of word) { // under three flashes a second, on purpose
      flash(ch.charCodeAt(0));
      await wait(380);
      text += read();
      out.textContent = text;
    }
    busy = false;
  });
}

/* ── the lyrics thing ───────────────────────────────────────── */
{
  const lcd = new LCD($('#ly-lcd'), { cols: 16, rows: 2, still });
  const leds = $$('#ly-leds i');
  lcd.row(0, 'now playing:'); lcd.row(1, 'nothing');
  const SONG = [['la la la la', 'laaaa'], ['i am at school', 'i did not sleep'], ['la la la la', 'laaaa'], ['this build', 'is not finished']];
  let busy = false;
  $('#ly-go').addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    for (const [a, b] of SONG) {
      lcd.row(0, a); lcd.row(1, '');
      for (let i = 0; i < 4; i++) {
        leds.forEach((l, k) => l.classList.toggle('on', k === i));
        if (i === 2) lcd.row(1, b);
        await wait(420);
      }
    }
    leds.forEach((l) => l.classList.remove('on'));
    busy = false;
  });
}

/* yyyyyy */
$('#yy-go').addEventListener('click', () => {
  const y = $('#yy');
  y.textContent = y.textContent.length > 70 ? 'ok stop' : `${y.textContent === 'ok stop' ? '' : y.textContent}yyyyyy`;
});

/* lights out: cars leave the line when you get there */
{
  const race = $('#race');
  if (still) race.classList.add('go');
  else new IntersectionObserver((es, io) => {
    if (es.some((e) => e.isIntersecting)) { race.classList.add('go'); io.disconnect(); }
  }, { threshold: 0.35 }).observe(race);
}

/* ── the viewfinder ─────────────────────────────────────────── */
{
  const box = $('#finder');
  const af = $('#af');
  const pts = [];
  [3, 5, 3, 5, 3].forEach((n, r) => {
    for (let i = 0; i < n; i++) pts.push([50 + (i - (n - 1) / 2) * 12, 26 + r * 11]);
  });
  af.innerHTML = pts.map(([x, y]) => `<i style="left:${x}%;top:${y}%"></i>`).join('');
  const els = $$('i', af);
  const focus = (x, y) => {
    let best = 0, bd = Infinity;
    pts.forEach(([px, py], i) => { const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = i; } });
    els.forEach((el, i) => el.classList.toggle('on', i === best));
    // the banana is in the middle, so that's where it's sharp
    const off = Math.hypot(pts[best][0] - 50, pts[best][1] - 48);
    box.style.setProperty('--blur', `${Math.max(0, off - 11) * 0.75}px`);
  };
  focus(26, 37);
  box.addEventListener('pointermove', (e) => {
    const b = box.getBoundingClientRect();
    focus(((e.clientX - b.left) / b.width) * 100, ((e.clientY - b.top) / b.height) * 100);
  });
  let left = 180;
  const shoot = () => {
    left = left > 1 ? left - 1 : 180;
    $('#left').textContent = `[${left}]`;
    if (!still) box.animate([{ filter: 'brightness(0)' }, { filter: 'brightness(0)', offset: 0.5 }, { filter: 'none' }], { duration: 170 });
  };
  box.addEventListener('click', shoot);
  $('#shoot').addEventListener('click', () => { focus(50, 48); shoot(); });
}

/* ── notes you can shove around (mouse only, touch needs to scroll) ── */
{
  let z = 1;
  $$('#notes li').forEach((n) => {
    let x = 0, y = 0, from = null;
    n.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.button) return;
      e.preventDefault();
      from = [e.clientX - x, e.clientY - y];
      n.setPointerCapture(e.pointerId);
      n.style.zIndex = ++z;
      n.classList.add('held');
    });
    n.addEventListener('pointermove', (e) => {
      if (!from) return;
      x = e.clientX - from[0]; y = e.clientY - from[1];
      n.style.translate = `${x}px ${y}px`;
    });
    const drop = () => { from = null; n.classList.remove('held'); };
    n.addEventListener('pointerup', drop);
    n.addEventListener('pointercancel', drop);
  });
}
