// ─────────────────────────────────────────────────────────────
// motion.js — small, sharp animation primitives.
// Everything here is transform/opacity only so the compositor
// does the work and we stay inside the frame budget.
// ─────────────────────────────────────────────────────────────

export const reduceMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ── reveal on scroll ─────────────────────────────────────────
   One shared observer for the whole page. Each element gets a
   stagger from its data-rv or its position among its siblings.  */
export function initReveal(root = document) {
  const els = root.querySelectorAll('.rv:not(.in)');
  if (reduceMotion()) {
    els.forEach((el) => el.classList.add('in'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add('in');
        io.unobserve(e.target);
      });
    },
    { rootMargin: '0px 0px -12% 0px', threshold: 0.08 }
  );
  els.forEach((el) => io.observe(el));
  return io;
}

/* ── split text into characters ──────────────────────────────
   Preserves spaces so word wrapping still works.               */
export function splitChars(el, text) {
  el.textContent = '';
  const frag = document.createDocumentFragment();
  let i = 0;
  for (const ch of text) {
    const span = document.createElement('span');
    if (ch === ' ') {
      span.innerHTML = '&nbsp;';
      span.style.transform = 'none';
    } else {
      span.className = 'ch';
      span.textContent = ch;
      span.style.setProperty('--d', `${i * 42}ms`);
      i++;
    }
    frag.appendChild(span);
  }
  el.appendChild(frag);
  return i;
}

/* ── split text into words, for line-level reveals ──────────── */
export function splitWords(el, text) {
  el.textContent = '';
  const words = text.split(' ');
  words.forEach((w, i) => {
    const span = document.createElement('span');
    span.className = 'wd';
    span.textContent = w;
    span.style.setProperty('--d', `${i * 55}ms`);
    el.appendChild(span);
    if (i < words.length - 1) el.appendChild(document.createTextNode(' '));
  });
}

/* ── lerp / clamp helpers ───────────────────────────────────── */
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/* ── 3D tilt for cards ────────────────────────────────────────
   Pointer-driven, transform-only, and it turns itself off on
   coarse pointers where tilt is meaningless.                   */
export function initTilt(el) {
  if (reduceMotion()) return;
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  const MAX = 9;
  let raf = 0;
  let rx = 0, ry = 0, tz = 0, trx = 0, try_ = 0;

  const loop = () => {
    rx = lerp(rx, trx, 0.14);
    ry = lerp(ry, try_, 0.14);
    tz = lerp(tz, trz, 0.14);
    el.style.transform =
      `perspective(900px) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg) translateZ(${tz.toFixed(2)}px)`;
    if (Math.abs(rx - trx) < 0.01 && Math.abs(ry - try_) < 0.01 && Math.abs(tz - trz) < 0.05) {
      raf = 0;
      return;
    }
    raf = requestAnimationFrame(loop);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };

  el.addEventListener('pointermove', (e) => {
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    el.style.setProperty('--mx', `${px * 100}%`);
    el.style.setProperty('--my', `${py * 100}%`);
    trx = (0.5 - py) * MAX * 2;
    try_ = (px - 0.5) * MAX * 2;
    trz = 14;
    kick();
  });

  el.addEventListener('pointerleave', () => {
    trx = 0; try_ = 0; trz = 0;
    kick();
  });

  return () => cancelAnimationFrame(raf);
}

/* ── magnetic pull ────────────────────────────────────────────
   The element leans toward the pointer, capped so it never
   detaches from where the user thinks they clicked.            */
export function initMagnetic(el, strength = 0.32) {
  if (reduceMotion()) return;
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  const q = el.querySelector('a') || el;
  let raf = 0, tx = 0, ty = 0, cx = 0, cy = 0;

  const loop = () => {
    cx = lerp(cx, tx, 0.18);
    cy = lerp(cy, ty, 0.18);
    q.style.transform = `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0)`;
    if (Math.abs(cx - tx) < 0.05 && Math.abs(cy - ty) < 0.05) { raf = 0; return; }
    raf = requestAnimationFrame(loop);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };

  el.addEventListener('pointermove', (e) => {
    const r = el.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    tx = clamp(dx * strength, -34, 34);
    ty = clamp(dy * strength, -22, 22);
    kick();
  });
  el.addEventListener('pointerleave', () => { tx = 0; ty = 0; kick(); });
}

/* ── custom cursor ────────────────────────────────────────────
   Two elements, one rAF, transform only. Disabled entirely on
   touch and under reduced-motion.                              */
export function initCursor(el, labelEl) {
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!fine || reduceMotion()) {
    el.style.display = 'none';
    return;
  }

  document.body.classList.add('cursor-heavy');
  let x = innerWidth / 2, y = innerHeight / 2;
  let cx = x, cy = y, raf = 0;

  const loop = () => {
    cx = lerp(cx, x, 0.22);
    cy = lerp(cy, y, 0.22);
    el.style.transform = `translate3d(${cx - el.offsetWidth / 2}px, ${cy - el.offsetHeight / 2}px, 0)`;
    raf = requestAnimationFrame(loop);
  };

  addEventListener('pointermove', (e) => {
    x = e.clientX; y = e.clientY;
    if (!raf) raf = requestAnimationFrame(loop);
  }, { passive: true });

  addEventListener('pointerdown', () => el.classList.add('down'));
  addEventListener('pointerup', () => el.classList.remove('down'));

  // grow + label over anything marked as a target
  const GROW = '[data-cursor], .card, .shot, .btn-ghost, .contact-title a';
  document.querySelectorAll(GROW).forEach((t) => {
    const label = t.dataset.cursor || '';
    t.addEventListener('pointerenter', () => {
      el.classList.add('grow');
      if (labelEl) labelEl.textContent = label;
    });
    t.addEventListener('pointerleave', () => {
      el.classList.remove('grow');
      if (labelEl) labelEl.textContent = '';
    });
  });

  // shrink while dragging/scrolling
  addEventListener('scroll', () => el.classList.add('down'), { passive: true });
  addEventListener('scrollend', () => el.classList.remove('down'));
}

/* ── counter that animates to a value ───────────────────────── */
export function countUp(el, to, dur = 1100) {
  if (reduceMotion()) { el.textContent = to; return; }
  const t0 = performance.now();
  const step = (now) => {
    const p = clamp((now - t0) / dur, 0, 1);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(to * eased);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ── hero typewriter ────────────────────────────────────────── */
export function typewriter(el, lines, caret, speed = 46) {
  if (reduceMotion()) {
    el.textContent = lines[0];
    return;
  }
  let li = 0, ci = 0, deleting = false;
  const tick = () => {
    const line = lines[li];
    ci += deleting ? -1 : 1;
    el.textContent = line.slice(0, ci);

    let delay = speed;
    if (!deleting && ci === line.length) { deleting = true; delay = 2200; }
    else if (deleting && ci === 0) {
      deleting = false;
      li = (li + 1) % lines.length;
      delay = 380;
    }
    setTimeout(tick, delay);
  };
  tick();
}

/* ── local clock ────────────────────────────────────────────── */
export function initClock(el) {
  const paint = () => {
    const now = new Date().toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    });
    el.textContent = now;
  };
  paint();
  setInterval(paint, 15_000);
}