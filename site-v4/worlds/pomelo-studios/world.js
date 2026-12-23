// world.js — Pomelo Studios
//
// One rAF loop drives every continuous thing on the page (the signature
// pointer rotation of the forms). Everything else is event-driven.
//
// Motion honours prefers-reduced-motion: the loop never starts, the dip
// lands instantly, smudges stay put, the fire holds still.

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ═══════════════════════════════════════════════════════════════
   1. CATALOGUE — one source of truth for cards, the teaser tray and
   the shelf. Order here is the order everywhere.
   ═══════════════════════════════════════════════════════════════ */

const CATALOGUE = [
  { id: 'ember-mug',   name: 'ember mug',        price: 34, run: 'run 41 · 22 left', tone: '#F8D86A', kind: 'mug',   glazes: ['butter', 'tangerine', 'sage'] },
  { id: 'orchid-bowl', name: 'orchid bowl',      price: 58, run: 'run 12 · 6 left',  tone: '#D98992', kind: 'bowl',  glazes: ['rose', 'porcelain'] },
  { id: 'pear-vase',   name: 'pear vase',        price: 96, run: 'run 07 · 3 left',  tone: '#F48C4A', kind: 'vase',  glazes: ['tangerine', 'butter'] },
  { id: 'slate-jar',   name: 'slate jar',        price: 72, run: 'run 33 · 14 left', tone: '#67405C', kind: 'jar',   glazes: ['plum', 'sage'] },
  { id: 'fern-plate',  name: 'fern plate',       price: 42, run: 'run 19 · 40 left', tone: '#A9B98E', kind: 'plate', glazes: ['sage', 'butter'] },
  { id: 'dusk-set',    name: 'dusk cup & saucer',price: 64, run: 'run 25 · 18 left', tone: '#D98992', kind: 'cup',   glazes: ['rose', 'plum'] },
  { id: 'citrus-pitcher', name: 'citrus pitcher', price: 128, run: 'run 09 · 2 left',  tone: '#F48C4A', kind: 'pitcher', glazes: ['tangerine'] },
  { id: 'chalk-tumbler',  name: 'chalk tumbler',  price: 28, run: 'run 44 · 55 left', tone: '#FFFDF7', kind: 'cup',   glazes: ['porcelain', 'butter'] },
  { id: 'moss-bowl',   name: 'moss bowl',        price: 52, run: 'run 15 · 9 left',  tone: '#A9B98E', kind: 'bowl',  glazes: ['sage', 'butter'] },
  { id: 'clay-lid',    name: 'fitted clay lid',  price: 38, run: 'run 38 · 26 left', tone: '#E7D9C2', kind: 'lid',   glazes: ['butter', 'sage'] },
  { id: 'plum-pourer', name: 'plum pourer',      price: 110, run: 'run 05 · 1 left', tone: '#67405C', kind: 'pitcher', glazes: ['plum'] },
  { id: 'sun-cup',     name: 'sun cup',          price: 30, run: 'run 47 · 60 left', tone: '#F8D86A', kind: 'cup',   glazes: ['butter', 'tangerine'] },
];

/* Silhouettes drawn as paths so every card, tray and shelf chip is
   our own artwork — nothing is fetched. */
const SHAPE = {
  mug:     'M12 18h56c3 22 2 42-3 56-2 7-9 11-25 11s-23-4-25-11c-5-14-6-34-3-56z',
  cup:     'M14 20h48c2 16 1 30-2 40-2 6-7 9-22 9s-20-3-22-9c-3-10-4-24-2-40z',
  bowl:    'M6 22h68c0 26-18 44-34 44S6 48 6 22z',
  vase:    'M26 12h28v5c0 4 1 6 4 9 6 7 9 15 9 24 0 22-10 36-27 36S13 72 13 50c0-9 3-17 9-24 3-3 4-5 4-9z',
  jar:     'M16 28h48c3 18 3 35-2 46-3 8-9 11-22 11s-19-3-22-11c-5-11-5-28-2-46z',
  plate:   'M4 40h72c0 12-16 20-36 20S4 52 4 40z',
  pitcher: 'M24 14h30v4c0 4 1 6 4 9 7 8 10 17 10 27 0 21-11 34-28 34S12 75 12 54c0-10 3-19 10-27 3-3 2-5 2-9z',
  lid:     'M10 34c0-8 15-13 30-13s30 5 30 13v8H10z',
};

function pieceSvg(kind) {
  const d = SHAPE[kind] || SHAPE.mug;
  return `<svg viewBox="0 0 80 92" aria-hidden="true" focusable="false">
    <path class="body" d="${d}"/>
    <path class="ring" d="M12 30h56" style="opacity:.45"/>
    <path class="ring" d="M14 44c10 4 42 4 52 0"/>
  </svg>`;
}

function cardMarkup(item) {
  return `
  <article class="card" data-kind="${item.kind}" data-tone="${item.tone}" data-id="${item.id}">
    <span class="tag" aria-hidden="true">
      <span class="tag-price">$${item.price}</span>
      <span class="tag-run">${item.run.split('·')[1]?.trim() || 'in stock'}</span>
    </span>
    <div class="card-art">${pieceSvg(item.kind)}</div>
    <h3 class="card-name">${item.name}</h3>
    <p class="card-meta"><span class="card-tone"></span>${item.glazes.join(' · ')} glaze</p>
    <p class="card-meta">$${item.price} · ${item.run}</p>
    <div class="card-actions">
      <button class="shelf-btn" type="button" data-shelf-add="${item.id}" aria-pressed="false">put on the shelf</button>
    </div>
  </article>`;
}

/* ═══════════════════════════════════════════════════════════════
   2. STUDIO SHELF — the unique detail. Selections live in
   localStorage under pomelo.* keys so ten worlds sharing an origin
   can never read each other's shelf.
   ═══════════════════════════════════════════════════════════════ */

const SHELF_KEY = 'pomelo.shelf.v1';
const GLAZE_KEY = 'pomelo.glaze.v1';

function readStore(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const val = JSON.parse(raw);
    return val ?? fallback;
  } catch {
    return fallback;                       // private mode, file:// quirks, bad JSON
  }
}

function writeStore(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch { /* the shelf still works for this page view */ }
}

const Shelf = (() => {
  let ids = readStore(SHELF_KEY, []);
  const listeners = new Set();

  if (!Array.isArray(ids)) ids = [];
  ids = ids.filter((id) => CATALOGUE.some((item) => item.id === id));  // drop stale ids

  const items = () => ids.map((id) => CATALOGUE.find((item) => item.id === id)).filter(Boolean);
  const has   = (id) => ids.includes(id);

  function commit(next) {
    ids = [...new Set(next)];
    writeStore(SHELF_KEY, ids);
    listeners.forEach((fn) => fn(items()));
  }

  return {
    items,
    has,
    toggle(id) { commit(has(id) ? ids.filter((x) => x !== id) : [...ids, id]); },
    clear() { commit([]); },
    onChange(fn) { listeners.add(fn); fn(items()); },
  };
})();

function renderShelf(list) {
  const wrap = $('#shelfItems');
  const count = $('#shelfCount');
  const clear = $('#shelfClear');
  if (!wrap) return;

  count.textContent = list.length ? `(${list.length})` : '(empty)';
  clear.hidden = list.length === 0;

  if (!list.length) {
    wrap.innerHTML = '<p class="shelf-empty">nothing on it yet — put a piece on and it stays here.</p>';
    return;
  }

  wrap.innerHTML = list.map((item) => `
    <span class="shelf-item" title="${item.name}">
      ${pieceSvg(item.kind)}
      <button class="shelf-remove" type="button" data-shelf-remove="${item.id}"
              aria-label="Take ${item.name} off the shelf">×</button>
    </span>`).join('');
}

/* Keep every "put on the shelf" button in sync with stored state. */
function syncShelfButtons() {
  $$('[data-shelf-add]').forEach((btn) => {
    const on = Shelf.has(btn.dataset.shelfAdd);
    btn.setAttribute('aria-pressed', String(on));
    btn.textContent = on ? 'on the shelf ✓' : 'put on the shelf';
  });
}

/* ═══════════════════════════════════════════════════════════════
   3. SIGNATURE — the forms turn with pointer movement, and wobble.
   ═══════════════════════════════════════════════════════════════ */

const GLAZES = {
  butter:    { hex: '#F8D86A', note: 'butter — matte, eats its own colour' },
  tangerine: { hex: '#F48C4A', note: 'tangerine — breaks warm over the throwing rings' },
  rose:      { hex: '#D98992', note: 'dusty rose — pools thin on the rim' },
  sage:      { hex: '#A9B98E', note: 'sage — the only glaze we mix in the spring' },
  plum:      { hex: '#67405C', note: 'plum — our dark iron glaze, cone 6 only' },
  porcelain: { hex: '#FFFDF7', note: 'porcelain — unglazed white, eats everything' },
};

function initForms() {
  const forms = $('#forms');
  const pots = $$('.pot');
  if (!pots.length) return;

  const applyGlaze = (name) => {
    const g = GLAZES[name] || GLAZES.butter;
    forms.style.setProperty('--glaze', g.hex);
    forms.style.setProperty('--glaze-next', g.hex);

    // the wet layer: paints bottom-up, then settles onto the body colour
    forms.classList.remove('is-dipping');
    void forms.offsetWidth;                // restart the animation
    forms.classList.add('is-dipping');
    window.setTimeout(() => {
      forms.style.setProperty('--glaze', g.hex);
      forms.classList.remove('is-dipping');
    }, 760);

    const status = $('#glazeStatus');
    if (status) status.textContent = g.note;

    $$('.swatch').forEach((s) => s.setAttribute('aria-checked', String(s.dataset.glaze === name)));
    writeStore(GLAZE_KEY, name);
  };

  // restore the last glaze this visitor chose
  const saved = readStore(GLAZE_KEY, 'butter');
  if (GLAZES[saved] && !$('.swatch[aria-checked="true"]')) applyGlaze(saved);

  const swatches = $('#swatches');
  if (swatches) {
    swatches.addEventListener('click', (e) => {
      const btn = e.target.closest('.swatch');
      if (btn) applyGlaze(btn.dataset.glaze);
    });
  }

  if (reduceMotion.matches) {
    pots.forEach((pot) => pot.style.setProperty('--sheen', '.45'));
    return;                                  // no loop, no pointer tracking
  }

  // Each pot gets its own wobble so the row never settles in unison.
  const seed = pots.map((_, i) => ({
    phase: i * 1.7 + 0.4,
    amp: 3.4 + i * 0.9,                     // degrees of off-round
    speed: 0.55 + i * 0.17,
    depth: 14 + i * 9,                      // how far it leans toward the pointer
  }));

  let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
  let last = 0;

  function onMove(e) {
    tx = (e.clientX / window.innerWidth - 0.5) * 2;
    ty = (e.clientY / window.innerHeight - 0.5) * 2;
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function tick(now) {
    raf = 0;
    const dt = Math.min(48, now - (last || now));
    last = now;
    const ease = reduceMotion.matches ? 1 : 1 - Math.pow(0.001, dt / 260);  // ~260ms settle

    cx += (tx - cx) * ease;
    cy += (ty - cy) * ease;

    pots.forEach((pot, i) => {
      const s = seed[i];
      const t = now / 1000;
      const lean = cx * s.depth;
      const rise = cy * s.depth * 0.32;

      // deliberate imperfection: two slow sines per pot, never in phase
      const wobble = Math.sin(t * s.speed + s.phase) * s.amp
                   + Math.sin(t * s.speed * 0.43 + s.phase * 2.1) * s.amp * 0.6;

      pot.style.setProperty('--turn', `${lean.toFixed(2)}deg`);
      pot.style.setProperty('--foreshorten', (1 - Math.abs(lean) / 620).toFixed(4));
      pot.style.setProperty('--tilt', `${wobble.toFixed(2)}deg`);
      pot.style.setProperty('--rise', rise.toFixed(2));
      pot.style.setProperty('--sheen', (0.5 - cx * 0.42).toFixed(3));
    });

    if (Math.abs(tx - cx) > 0.001 || Math.abs(ty - cy) > 0.001) {
      raf = requestAnimationFrame(tick);
    }
  }

  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerleave', () => { tx = 0; ty = 0; }, { passive: true });
}

/* ═══════════════════════════════════════════════════════════════
   4. THE BENCH — drag the mug, it leaves a ceramic shadow behind.
   ═══════════════════════════════════════════════════════════════ */

function initBench() {
  const stage = $('#benchStage');
  const pot = $('#dragpot');
  const smudges = $('#smudges');
  if (!stage || !pot || !smudges) return;

  let held = false;
  let offsetX = 0;
  let offsetY = 0;
  let lastX = -999;
  let lastY = -999;
  let count = 0;

  function place(x, y) {
    const rect = stage.getBoundingClientRect();
    const w = pot.offsetWidth;
    const h = pot.offsetHeight;
    const nx = Math.min(Math.max(x - offsetX, -w * 0.28), rect.width - w * 0.72);
    const ny = Math.min(Math.max(y - offsetY, -h * 0.22), rect.height - h * 0.5);
    pot.style.transform = `translate(${nx - pot.offsetLeft}px, ${ny - pot.offsetTop}px) rotate(${Math.sin(nx / 90) * 2.2}deg)`;

    // drop a shadow every ~34px of travel, and never more than 19 alive
    if (Math.abs(nx - lastX) > 34 || Math.abs(ny - lastY) > 22) {
      lastX = nx;
      lastY = ny;
      if (count > 18) smudges.firstElementChild?.remove(); else count++;
      const s = document.createElement('span');
      s.className = 'smudge';
      const size = w * (0.62 + Math.random() * 0.16);
      s.style.width = `${size}px`;
      s.style.height = `${size * 0.34}px`;
      s.style.left = `${nx + w / 2}px`;
      s.style.top = `${ny + h * 0.92}px`;
      smudges.append(s);
    }
  }

  function start(e) {
    held = true;
    stage.classList.add('is-used');
    pot.classList.add('is-held');
    const rect = pot.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    pot.setPointerCapture?.(e.pointerId);
    place(e.clientX, e.clientY);
    e.preventDefault();
  }

  function move(e) { if (held) place(e.clientX, e.clientY); }

  function end(e) {
    if (!held) return;
    held = false;
    pot.classList.remove('is-held');
    pot.releasePointerCapture?.(e.pointerId);
    // settle the mug back onto the bench
    pot.style.transition = 'transform 620ms cubic-bezier(.2,.9,.3,1)';
    pot.style.transform = '';
    window.setTimeout(() => { pot.style.transition = ''; }, 640);
  }

  stage.addEventListener('pointerdown', start);
  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);

  // keyboard: nudge the mug, still leaves a shadow
  pot.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 48 : 16;
    const rect = pot.getBoundingClientRect();
    const map = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const delta = map[e.key];
    if (!delta) return;
    e.preventDefault();
    stage.classList.add('is-used');
    place(rect.left + rect.width / 2 + delta[0], rect.top + rect.height / 2 + delta[1]);
    pot.focus();
  });
}

/* ═══════════════════════════════════════════════════════════════
   5. THE KILN — one dial, temperature-dependent animation.
   ═══════════════════════════════════════════════════════════════ */

const CONES = [
  { at: 1300, label: 'cone 10 — vitrified, glassy' },
  { at: 1222, label: 'cone 6 — stoneware, vitrified' },
  { at: 1186, label: 'cone 5 — warmer, a little softer' },
  { at: 1102, label: 'cone 3 — under, porous' },
  { at: 900,  label: 'cone 010 — bisque, not dinnerware yet' },
];

function initKiln() {
  const dial = $('#dial');
  if (!dial) return;

  const needle = $('#needle');
  const tempOut = $('#tempOut');
  const coneOut = $('#coneOut');
  const firingOut = $('#firingOut');
  const heatFill = $('#heatFill');
  const art = dial.closest('.kiln-sec') || document;

  const MIN = 900;
  const MAX = 1300;
  const START = 1222;
  let value = START;

  // −135° … +135° sweep for the full temperature range
  const toAngle = (temp) => -135 + ((temp - MIN) / (MAX - MIN)) * 270;
  const toTemp = (angle) => {
    const clamped = Math.min(Math.max(angle, -135), 135);
    return Math.round((MIN + ((clamped + 135) / 270) * (MAX - MIN)) / 2) * 2;
  };

  function render() {
    const heat = (value - MIN) / (MAX - MIN);
    const cone = CONES.find((c) => value >= c.at) || CONES[CONES.length - 1];

    needle?.style.setProperty('transform', `rotate(${toAngle(value)}deg)`);
    art.style.setProperty('--heat', heat.toFixed(3));
    if (heatFill) heatFill.style.width = `${(heat * 100).toFixed(1)}%`;
    if (tempOut) tempOut.textContent = String(value);
    if (coneOut) coneOut.textContent = cone.label;
    if (firingOut) {
      const soak = Math.round(6 + heat * 14);
      firingOut.textContent = `soak ${soak} min · cool slow over ${Math.round(9 - heat * 3)} hrs`;
    }
    dial.setAttribute('aria-valuenow', String(value));
    dial.setAttribute('aria-valuetext', `${value} degrees Celsius, ${cone.label.replace(/ —.*/, '')}`);
  }

  function angleFrom(e) {
    const r = dial.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    return (Math.atan2(dy, dx) * 180) / Math.PI + 90;   // 0° = up
  }

  let held = false;
  dial.addEventListener('pointerdown', (e) => {
    held = true;
    dial.classList.add('is-held');
    dial.setPointerCapture?.(e.pointerId);
    value = toTemp(angleFrom(e));
    render();
    e.preventDefault();
  });
  dial.addEventListener('pointermove', (e) => {
    if (!held) return;
    value = toTemp(angleFrom(e));
    render();
  });
  const release = (e) => {
    if (!held) return;
    held = false;
    dial.classList.remove('is-held');
    dial.releasePointerCapture?.(e.pointerId);
  };
  dial.addEventListener('pointerup', release);
  dial.addEventListener('pointercancel', release);

  dial.addEventListener('keydown', (e) => {
    const map = { ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10, PageUp: 50, PageDown: -50 };
    if (!(e.key in map)) return;
    e.preventDefault();
    value = Math.min(Math.max(value + map[e.key], MIN), MAX);
    render();
  });

  render();
}

/* ═══════════════════════════════════════════════════════════════
   6. PAGE WIRING
   ═══════════════════════════════════════════════════════════════ */

function renderTray(el, items) {
  el.innerHTML = items.map(cardMarkup).join('');
}

function initCards() {
  const tray = $('#trayFull');
  if (tray) renderTray(tray, CATALOGUE);

  const teaser = $('#trayTeaser');
  if (teaser) renderTray(teaser, CATALOGUE.slice(0, 3));

  // one delegated handler covers every card on the page
  document.addEventListener('click', (e) => {
    const add = e.target.closest('[data-shelf-add]');
    if (add) { Shelf.toggle(add.dataset.shelfAdd); return; }

    const rm = e.target.closest('[data-shelf-remove]');
    if (rm) { Shelf.toggle(rm.dataset.shelfRemove); return; }

    const filter = e.target.closest('[data-filter]');
    if (filter) {
      const kind = filter.dataset.filter;
      $$('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b === filter)));
      $$('.card', tray).forEach((card) => {
        card.hidden = kind !== 'all' && card.dataset.kind !== kind;
      });
    }
  });

  $('#shelfClear')?.addEventListener('click', () => Shelf.clear());
}

function init() {
  renderShelf(Shelf.items());
  Shelf.onChange(() => { renderShelf(Shelf.items()); syncShelfButtons(); });
  syncShelfButtons();

  initCards();
  initForms();
  initBench();
  initKiln();

  // if the visitor turns reduced-motion on mid-session, stop the loop
  reduceMotion.addEventListener?.('change', () => window.location.reload());
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}