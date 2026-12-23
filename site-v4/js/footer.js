// footer.js — the closing scene of the piece.
//
// The spec faults the old footer (fault 45, HIGH severity): it was functional
// but it was a link list, not a world. Everything below exists to make the last
// thing a reader sees read like a final shot — a horizon with weather on it, a
// headline you could stand under, and a handful of small things you only
// notice if you stay.
//
// The split with the markup:
//   · this file owns everything inside `[data-finale]`, including the contact
//     routes, so the routes can never drift out of sync with the copy;
//   · the page keeps its own <noscript> fallback inside the same element, and
//     this file inserts before it rather than replacing the element's contents.
//
// Calling initFinale() twice is free: the second call returns the controller
// that already exists for that element instead of building a second scene.

/** Real ways to reach the person who made this. Every one of these is a live URL. */
export const CONTACT = Object.freeze({
  email: 'aaravnirajsingh@gmail.com',
  github: 'https://github.com/NeticYTOF',
  instagram: 'https://instagram.com/neticyt3',
});

// ── deterministic randomness ───────────────────────────────────────────────
// The sky has to be the same sky on every load. Math.random() would give a
// different starfield each visit, which reads as a bug and re-rolls layout
// every refresh; a fixed seed gives a designed sky that costs nothing.

const SEED = 0x5CE9E5;

/** mulberry32 — small, fast, good enough for placing dots. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (r, lo, hi) => lo + r() * (hi - lo);
const round1 = (n) => Math.round(n * 10) / 10;

// ── the pieces ─────────────────────────────────────────────────────────────

/**
 * The starfield. 64 four-point sparkles in three sizes and two colours, plus
 * four that sit in a paper-plane shape — the small detail the brief asks for,
 * visible only if you actually look at the corner.
 */
function starfield() {
  const r = rng(SEED);
  const plane = [[17, 30], [21, 27.5], [25.5, 29], [22, 31.5]];
  let out = '';
  for (let i = 0; i < 64; i++) {
    if (i < plane.length) {
      const [x, y] = plane[i];
      out += `<i class="finale__star finale__star--plane" style="--x:${x}%;--y:${y}%"></i>`;
      continue;
    }
    // most are small; a few are large enough to be a shape rather than a speck
    const roll = r();
    const size = roll > .93 ? between(r, 17, 23) : roll > .74 ? between(r, 11, 15) : between(r, 5, 9);
    const gold = roll > .84;
    out += `<i class="finale__star" style="--x:${round1(between(r, 1, 99))}%;`
      + `--y:${round1(between(r, 3, 92))}%;--s:${round1(size)}px;--o:${round1(between(r, .5, 1))};`
      + `--r:${Math.round(between(r, -38, 38))}deg;--tw:${round1(between(r, 2.6, 6.2))}s;`
      + `--d:${round1(between(r, 0, 5))}s${gold ? ';--finale-star:#FFE49B' : ''}"></i>`;
  }
  return out;
}

/** A grass fringe along the top of the near field, so the horizon is not a rule. */
function fringe() {
  const r = rng(SEED ^ 0x9E37);
  let d = 'M0,70 L1600,70 L1600,58 L0,58 Z';
  for (let x = 0; x <= 1600; x += 11 + Math.round(r() * 9)) {
    const h = between(r, 14, 40);
    const w = 5 + r() * 5;
    d += ` M${round1(x)},58 L${round1(x + w / 2)},${round1(58 - h)} L${round1(x + w)},58 Z`;
  }
  return `<svg class="finale__fringe" viewBox="0 0 1600 70" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
}

const SUN = `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
  <circle cx="50" cy="50" r="21" fill="#FFE49B"/>
  <g stroke="#FFE49B" stroke-width="3.4" stroke-linecap="round">
    <path d="M50 12v11M50 77v11M12 50h11M77 50h11M23 23l8 8M69 69l8 8M77 23l-8 8M31 69l-8 8"/>
  </g>
</svg>`;

const MOON = `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
  <path d="M62 14a38 38 0 1 0 24 62 30 30 0 0 1-24-62Z" fill="#FFF3D6"/>
  <circle cx="30" cy="27" r="2.4" fill="#FFF3D6" opacity=".8"/>
  <circle cx="21" cy="47" r="1.6" fill="#FFF3D6" opacity=".6"/>
  <circle cx="39" cy="62" r="1.9" fill="#FFF3D6" opacity=".55"/>
</svg>`;

const PLANE = `<svg viewBox="0 0 48 28" aria-hidden="true" focusable="false">
  <path d="M2 15 46 3 32 26 25 17Z"/>
  <path d="M25 17 46 3"/>
</svg>`;

const SNAIL = `<svg viewBox="0 0 30 18" aria-hidden="true" focusable="false">
  <path d="M2 15h24"/>
  <path d="M8 15V9M12 15v-4"/>
  <circle cx="19" cy="9" r="6.5"/>
  <path d="M19 2.5V.5M19 2.5a5 5 0 0 1 3 1.6"/>
</svg>`;

const OBJECTS = {
  github: `<svg class="object__art" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
    <rect x="1.6" y="3.6" width="28.8" height="24.8" rx="4.5" fill="none" stroke="currentColor" stroke-width="2"/>
    <path d="M2.4 11h27.2" stroke="currentColor" stroke-width="2"/>
    <circle cx="7" cy="7.3" r="1.3" fill="currentColor"/>
    <circle cx="11.4" cy="7.3" r="1.3" fill="currentColor"/>
    <path d="M8 16.6l4.2 3.6L8 23.8M15.4 24.4h8.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  instagram: `<svg class="object__art" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
    <rect x="3.6" y="3.6" width="24.8" height="24.8" rx="8.5" fill="none" stroke="currentColor" stroke-width="2"/>
    <circle cx="16" cy="16" r="6.4" fill="none" stroke="currentColor" stroke-width="2"/>
    <circle cx="23.4" cy="8.6" r="1.7" fill="currentColor"/>
  </svg>`,
};

/** One social route as a thing you could pick up and turn over. */
function route({ name, url, art, shown }) {
  return `<li class="finale__route"><a class="object" href="${url}" target="_blank" rel="noopener noreferrer">`
    + art
    + `<span class="object__name">${name}</span>`
    + `<span class="object__url">${shown}</span>`
    + `<span class="finale__sr"> (opens in a new tab)</span>`
    + `</a></li>`;
}

/**
 * The whole scene, as one markup string. Everything interpolated here is a
 * constant from this module or a Date year — there is no untrusted input on
 * this path.
 */
function scene() {
  const year = new Date().getFullYear();
  return `
<div class="finale__sky" aria-hidden="true">
  <div class="finale__plate finale__plate--day"></div>
  <div class="finale__plate finale__plate--night"></div>
  <div class="finale__stars">${starfield()}</div>
  <div class="finale__orb finale__orb--sun">${SUN}</div>
  <div class="finale__orb finale__orb--moon">${MOON}</div>
  <div class="finale__clouds">
    <span class="finale-cloud finale-cloud--1"></span>
    <span class="finale-cloud finale-cloud--2"></span>
    <span class="finale-cloud finale-cloud--3"></span>
  </div>
  <div class="finale__plane">${PLANE}</div>
</div>

<div class="finale__grain"></div>

<div class="finale__body">
  <p class="finale__eyebrow">end of the desktop · come back sometime</p>
  <h2 class="finale__title">Ten invented businesses, and one real inbox.</h2>
  <a class="finale__mail" href="mailto:${CONTACT.email}">${CONTACT.email}<svg class="finale__wave" viewBox="0 0 300 12" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M3 8.5 28 3.5 53 8.5 78 3.5 103 8.5 128 3.5 153 8.5 178 3.5 203 8.5 228 3.5 253 8.5 278 3.5 297 8" stroke-width="5" stroke-linecap="round"/></svg></a>
  <p class="finale__lede">Every company on this desktop is fiction — the stockists, the opening hours, all of it. The address above is not. Tell me what you are making and I will tell you honestly whether I am the right person for it.</p>
  <ul class="finale__routes">
    ${route({ name: 'GitHub', url: CONTACT.github, shown: 'github.com/NeticYTOF', art: OBJECTS.github })}
    ${route({ name: 'Instagram', url: CONTACT.instagram, shown: 'instagram.com/neticyt3', art: OBJECTS.instagram })}
  </ul>
</div>

<div class="finale__land" aria-hidden="true">
  <span class="finale-cloud finale-cloud--giant"></span>
  <div class="finale__ridge finale__ridge--far"></div>
  <div class="finale__ridge finale__ridge--near"></div>
  <div class="finale__field"></div>
  ${fringe()}
  <div class="finale__snail">${SNAIL}</div>
  <div class="finale__firefly"></div>
  <svg class="finale__sign" viewBox="0 0 62 46" aria-hidden="true" focusable="false">
    <rect x="29" y="14" width="4" height="32"/>
    <rect x="2" y="4" width="46" height="14" rx="3"/>
    <text x="8" y="15">${year}</text>
  </svg>
</div>

<div class="finale__bar">
  <p class="finale__copy">© ${year} aarav singh</p>
  <div class="finale__bar-mid">
    <button class="finale__toggle" type="button" data-finale-sky aria-pressed="false" aria-label="Night sky">
      <span class="finale__toggle-glyph" aria-hidden="true"></span><span data-finale-sky-word>day</span>
    </button>
    <button class="finale__top" type="button" data-finale-top>back to the top</button>
  </div>
  <p class="finale__built">no frameworks, no build step, no tracking</p>
</div>`;
}

// ── wiring ─────────────────────────────────────────────────────────────────

const controllers = new WeakMap();

/** Is it night where the reader is? Drives which sky the scene opens on. */
const isNight = () => {
  const h = new Date().getHours();
  return h >= 19 || h < 6;
};

const prefersReduced = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function build(host) {
  if (controllers.has(host)) return controllers.get(host);

  // Set before anything is measured: module scripts run before first paint, so
  // the scene never flashes fully drawn and then re-hides itself.
  host.dataset.in = 'false';
  host.dataset.live = 'off';

  const tpl = document.createElement('template');
  tpl.innerHTML = scene();
  const nodes = Array.from(tpl.content.children);

  // Insert, never overwrite: the page's <noscript> fallback lives in here too.
  host.prepend(...nodes);

  const word = host.querySelector('[data-finale-sky-word]');
  const toggle = host.querySelector('[data-finale-sky]');

  let night = isNight();

  const paint = () => {
    host.dataset.sky = night ? 'night' : 'day';
    if (toggle) toggle.setAttribute('aria-pressed', String(night));
    if (word) word.textContent = night ? 'night' : 'day';
  };

  paint();

  const onSky = () => { night = !night; paint(); };
  toggle?.addEventListener('click', onSky);

  const onTop = () => {
    window.scrollTo({ top: 0, behavior: prefersReduced() ? 'auto' : 'smooth' });
    // Send focus somewhere sensible rather than leaving it on a button that
    // has just scrolled out of view.
    const skip = document.querySelector('.skip, .skip-link, [data-skip]');
    if (skip instanceof HTMLElement) skip.focus({ preventScroll: true });
  };
  host.querySelector('[data-finale-top]')?.addEventListener('click', onTop);

  // One observer, two jobs: stage the entrance on the first look, and stop every
  // animation in the scene while it is off screen so a scripted scroll through
  // the whole document stays at frame rate.
  const io = new IntersectionObserver(([entry]) => {
    const seen = entry.isIntersecting;
    host.dataset.live = seen ? 'on' : 'off';
    if (seen) host.dataset.in = 'true';
  }, { rootMargin: '20% 0px' });

  if (typeof IntersectionObserver === 'function') {
    io.observe(host);
  } else {
    host.dataset.live = 'on';
    host.dataset.in = 'true';
  }

  const controller = {
    host,
    destroy() {
      io.disconnect();
      toggle?.removeEventListener('click', onSky);
      host.querySelector('[data-finale-top]')?.removeEventListener('click', onTop);
      for (const n of nodes) n.remove();
      delete host.dataset.in;
      delete host.dataset.live;
      delete host.dataset.sky;
      controllers.delete(host);
    },
  };

  controllers.set(host, controller);
  return controller;
}

/**
 * Build the closing scene on every `[data-finale]` inside `root`.
 * Idempotent. Returns a controller covering everything it found, or null when
 * there is nothing to build.
 */
export function initFinale(root = document) {
  const hosts = [];
  if (root instanceof Element && root.matches('[data-finale]')) hosts.push(root);
  if (root.querySelectorAll) hosts.push(...root.querySelectorAll('[data-finale]'));

  if (!hosts.length) return null;

  const scenes = hosts.map(build);
  return {
    scenes: scenes.length,
    destroy() { for (const c of scenes) c.destroy(); },
  };
}

// Auto-init. Deferred module scripts run after parsing and before paint, so
// when the document is already interactive this happens in the same turn as the
// script — no flash, no waiting for a load event.
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initFinale(document), { once: true });
  } else {
    initFinale(document);
  }
}
