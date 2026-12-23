import { PROJECTS, HIDDEN_WORK, STACK, TIMELINE, TIDBITS, GEAR, STATS } from './data.js';
import { initGL } from './gl.js';
import {
  initReveal, splitChars, initTilt, initMagnetic,
  initCursor, typewriter, initClock, reduceMotion, clamp,
} from './motion.js';

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ══════════════════════════════════════════════════════════════
   RENDER
   ══════════════════════════════════════════════════════════════ */

function renderWork() {
  const grid = $('#work-grid');
  const featured = PROJECTS.filter((p) => p.featured);
  const rest = PROJECTS.filter((p) => !p.featured);

  // Numbers go on the card, not behind the "more" toggle. "an API proxy" tells
  // you nothing; "1,389 commits" tells you the whole story in three words.
  const card = (p, i, hidden) => `
    <article class="card rv${hidden ? ' hidden-card' : ''}" style="--ac:${p.accent};--d:${(i % 6) * 70}ms" data-cursor="view">
      <span class="card-num">${String(i + 1).padStart(2, '0')} / ${p.year} / ${p.tag}</span>
      <h3 class="card-name">${p.name}</h3>
      <p class="card-blurb">${p.blurb}</p>
      ${p.stats ? `<ul class="card-stats">${p.stats.map(
        ([v, l]) => `<li><b>${v}</b><span>${l}</span></li>`
      ).join('')}</ul>` : ''}
      <p class="card-body">${p.body}</p>
      <div class="card-foot">
        <div class="tag-row">${p.stack.map((t) => `<span class="tag">${t}</span>`).join('')}</div>
        <button class="card-open" aria-expanded="false">
          how
          <svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true">
            <path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/>
          </svg>
        </button>
      </div>
    </article>`;

  grid.innerHTML =
    featured.map((p, i) => card(p, i, false)).join('') +
    rest.map((p, i) => card(p, i + featured.length, true)).join('');

  $$('.card', grid).forEach((el) => initTilt(el));

  $$('.card-open', grid).forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = btn.closest('.card');
      const open = c.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(open));
      btn.firstChild.textContent = open ? 'less' : 'more';
      gl && gl.spike(0.7);
    });
  });

  const moreBtn = $('#more-btn');
  moreBtn.addEventListener('click', () => {
    const closed = $$('.hidden-card').every((c) => c.style.display !== 'none');
    $$('.hidden-card').forEach((c) => { c.style.display = closed ? '' : 'none'; });
    moreBtn.querySelector('span').textContent = closed ? 'show less' : 'show everything';
    moreBtn.querySelector('svg').style.transform = closed ? 'rotate(180deg)' : '';
    gl && gl.spike(1);
  });

  // Count up shortly after boot. An IntersectionObserver on the section
  // itself never fired: #work is taller than the viewport, so it never
  // reaches a useful visibility threshold. A timer cannot fail that way.
  const wc = $('#work-count');
  wc.textContent = '00';
  setTimeout(() => {
    const target = PROJECTS.length;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / 900);
      const eased = 1 - Math.pow(1 - p, 3);
      wc.textContent = String(Math.round(target * eased)).padStart(2, '0');
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, 700);
}

function renderHiddenWork() {
  $('#hw-list').innerHTML = HIDDEN_WORK.map((h, i) => `
    <div class="hw-row rv" style="--d:${i * 80}ms">
      <span class="hw-n">(${String(i + 1).padStart(2, '0')})</span>
      <span class="hw-t">${h.title}</span>
      <p class="hw-d">${h.detail}</p>
    </div>`).join('');
}

function renderStack() {
  $('#stack-bars').innerHTML = STACK.map((s, i) => `
    <div class="stack-row rv" style="--d:${i * 60}ms">
      <span class="stack-name">${s.name}</span>
      <span class="stack-track"><i class="stack-fill" data-pct="${s.pct}" style="--d:${400 + i * 90}ms"></i></span>
      <span class="stack-pct">${s.pct}</span>
    </div>`).join('');

  // fill the bars once they're on screen
  const fills = $$('.stack-fill');
  const io = new IntersectionObserver((ents) => {
    ents.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.style.width = `${e.target.dataset.pct}%`;
      io.unobserve(e.target);
    });
  }, { threshold: 0.3 });
  fills.forEach((f) => io.observe(f));
}

function renderTimeline() {
  $('#tl-track').innerHTML = TIMELINE.map((t, i) => `
    <div class="tl-row rv" style="--d:${i * 80}ms">
      <span class="tl-when">${t.when}</span>
      <span class="tl-what">${t.what}</span>
      <p class="tl-note">${t.note}</p>
    </div>`).join('');
}

// The camera. There are no photographs on disk, and a grid of near-black
// gradient panels pretending to be a gallery was the weakest thing on the
// page. Real verified specs are better than fake thumbnails.
function renderShots() {
  $('#gear-strip').innerHTML = GEAR.map(([k, v], i) => `
    <li class="rv" style="--d:${i * 55}ms">
      <b>${k}</b>
      <span>${v}</span>
    </li>`).join('');
}

// Headline numbers, straight from the GitHub API.
function renderStats() {
  const el = $('#stat-strip');
  if (!el) return;
  el.innerHTML = STATS.map((s, i) => `
    <li class="rv" style="--d:${i * 70}ms">
      <b>${s.value}</b>
      <span>${s.label}</span>
      <em>${s.note}</em>
    </li>`).join('');
}

function renderTidbits() {
  $('#tidbits').innerHTML = TIDBITS.map((t, i) =>
    `<span class="tidbit rv" style="--d:${i * 45}ms">${t}</span>`).join('');
}

function renderMarquee() {
  const items = [
    'baku: 4 poles', 'still no win', 'i am stupid. i am stupid.',
    '750d', 'rtx 4050m', 'ferrari red', 'nets', '13',
    'f1', '🍌', 'luffy', 'patrick jane', 'typewriter at 2am',
  ];
  const line = items.map((t) => `<span><b>${t}</b> ·</span>`).join('');
  // doubled so the -50% translate loops seamlessly
  $('#mq-track').innerHTML = line + line;
}

/* ══════════════════════════════════════════════════════════════
   HERO
   ══════════════════════════════════════════════════════════════ */

function initHero() {
  const title = $('.hero-title');
  $$('.line', title).forEach((line, li) => {
    splitChars(line, line.dataset.split);
    line.style.setProperty('--d', `${li * 140}ms`);
  });
  setTimeout(() => title.classList.add('in'), 120);

  typewriter(
    $('.type-line'),
    [
      'developer + photographer.',
      'i build ai agents and hardware.',
      'four poles at baku. zero wins.',
      'built at 2am, mostly.',
      'scroll, i made all this 🍌',
    ],
    $('.caret'),
    48
  );
}

/* ══════════════════════════════════════════════════════════════
   SCROLL
   ══════════════════════════════════════════════════════════════ */

// `getGl` is a getter, not a value: the WebGL context is created two frames
// after boot so it stops inflating LCP, so it does not exist yet when this
// is wired. Reading it lazily keeps scroll driving the shader once it lands.
function initScroll(getGl) {
  const glNow = () => (typeof getGl === 'function' ? getGl() : getGl);
  const bar = $('#scroll-progress i');
  const nav = $('#nav');
  let last = 0;
  let scrollVel = 0;

  const onScroll = () => {
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? clamp(y / max, 0, 1) : 0;

    bar.style.width = `${p * 100}%`;
    // shader wants centred (-1..1) for its field, plus raw 0..1 to dim out
    const g = glNow();
    if (g) { g.setScroll((p - 0.5) * 2, p); }

    // scroll velocity drives the shader energy term
    scrollVel = Math.min(1.4, Math.abs(y - last) / 90);
    if (g && scrollVel > 0.55) g.spike(scrollVel * 0.35);

    // hide nav when scrolling down past the hero, show on the way back up
    if (y > 400) {
      nav.classList.toggle('hidden', y > last && y > 600);
    } else {
      nav.classList.remove('hidden');
    }
    last = y;
  };

  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

/* ══════════════════════════════════════════════════════════════
   LOADER
   ══════════════════════════════════════════════════════════════ */

function initLoader() {
  const el = $('#loader');
  const fill = $('#loader-fill');
  const pct = $('#loader-pct');
  document.body.classList.add('is-loading');

  let p = 0;
  const tick = setInterval(() => {
    // never jumps straight to 100 — ease to 92 then finish on real ready
    p = Math.min(92, p + Math.random() * 14);
    fill.style.width = `${p}%`;
    pct.textContent = Math.round(p);
  }, 130);

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearInterval(tick);
    fill.style.width = '100%';
    pct.textContent = '100';
    // The loader covers the hero, so it directly delays LCP. Reveal as soon
    // as the webfont that paints the headline is ready, not on full load.
    const reveal = () => {
      el.classList.add('done');
      document.body.classList.remove('is-loading');
      $('#nav').classList.add('ready');
      $('.hero-marquee').classList.add('in');
      setTimeout(() => el.remove(), 900);
    };
    if (document.fonts && document.fonts.status !== 'loaded') {
      document.fonts.ready.then(reveal);
      setTimeout(reveal, 1200); // never trap the page behind a stalled font
    } else {
      reveal();
    }
  };

  if (document.readyState === 'complete') finish();
  else addEventListener('load', finish, { once: true });
  setTimeout(finish, 4500);
}

/* ══════════════════════════════════════════════════════════════
   BOOT
   ══════════════════════════════════════════════════════════════ */

let gl = null;

function boot() {
  // Everything cheap first. Context creation + shader compile + the first
  // draw all sit on the critical path ahead of the loader, and the loader is
  // what covers the LCP element — so WebGL was inflating LCP and TBT for
  // pixels nobody sees until the curtain lifts anyway.
  initLoader();

  const startGL = () => {
    const canvas = $('#gl');
    gl = initGL(canvas);
    if (!gl) return;
    addEventListener('pointermove', (e) => {
      gl.setMouse(e.clientX / innerWidth, 1 - e.clientY / innerHeight);
    }, { passive: true });
    canvas.style.pointerEvents = 'auto';
    addEventListener('pointerdown', () => gl.spike(1.6), { passive: true });
  };

  // The car. Driven with arrow keys / WASD: thrust, drag, momentum, and a
  // wall bounce. The world-X range is derived from the floor projection so it
  // stays on the plane at every position rather than sliding off the edge.

  // Two frames of slack so the curtain is visibly up and the fonts are laid
  // out before we pay for the GL context.
  requestAnimationFrame(() => requestAnimationFrame(startGL));

  // Yield to the browser between render passes. Building every section
  // synchronously produced a 600ms long task, which is what Lighthouse
  // counts as total blocking time.
  const deferred = [
    renderWork, renderHiddenWork, renderStack,
    renderTimeline, renderShots, renderTidbits, renderMarquee, renderStats,
  ];
  deferred.forEach((fn, i) => {
    if (i === 0) { fn(); return; }
    requestAnimationFrame(() => setTimeout(fn, 0));
  });
  // Split the hero headline after first paint. Without this the title stays
  // empty — the .ch spans are what actually draw the words.
  requestAnimationFrame(() => setTimeout(initHero, 0));
  // Re-run the observer after the last deferred render so those elements
  // are actually watched. Without this the page below the hero stays blank.
  requestAnimationFrame(() => setTimeout(initReveal, 60));

  initClock($('#clock'));
  // gl is created two frames from now, so initScroll binds a getter rather
  // than a snapshot — otherwise the shader would never hear about scrolling.
  initScroll(() => gl);
  initReveal();
  initCursor($('#cursor'), $('#cursor .cur-label'));

  initMagnetic($('[data-magnetic]'), 0.28);
  initTilt($('[data-tilt]'));

  // date stamp
  $('#now-date').textContent = new Date().toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  });

  // parallax the hero content out as you leave
  if (!reduceMotion()) {
    const heroInner = $('.hero-title-wrap');
    const heroFoot = $('.hero-foot');
    addEventListener('scroll', () => {
      const y = window.scrollY;
      if (y > innerHeight) return;
      const d = y / innerHeight;
      if (heroInner) {
        heroInner.style.transform = `translate3d(0, ${d * -90}px, 0)`;
        heroInner.style.opacity = String(clamp(1 - d * 1.5, 0, 1));
      }
      if (heroFoot) {
        heroFoot.style.transform = `translate3d(0, ${d * -30}px, 0)`;
      }
    }, { passive: true });
  }

}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}