// os.js — the desktop. State, keyboard behaviour and the three layers that
// stack on top of the wallpaper: the app window, the full-screen expansion and
// the case-study overlay.
//
// The OS is the works experience, not the only way to works: the same ten
// businesses sit in index-view as plain markup, in works/fallback.html as a
// page that needs no script at all, and every icon is an <a> underneath. So
// nothing here is load-bearing for the information itself.
//
// Three contracts this file keeps with its neighbours:
//   js/lazy.js        one live iframe, mounted/promoted/demoted — never moved,
//                     because moving a live frame refetches the world.
//   css/os.css        [hidden] must win over display:flex/grid, or every
//                     overlay in here paints itself on load.
//   css/os-fullscreen.css  body.is-full, .is-leaving, .is-loaded, --accent and
//                     data-full-title are the only things it reads.

import { WORLDS } from './worlds.js';
import { worldUrl, iconMarkup, caseStudy } from './os-shell.js';
import { createWorldLoader, STATUS } from './lazy.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const motionOK = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const ui = {
  os: $('#os-view'),
  index: $('#index-view'),
  frame: $('[data-frame]'),
  grid: $('[data-grid]'),
  note: $('[data-note]'),
  date: $('[data-date]'),
  clock: $('[data-clock]'),
  pointer: $('[data-pointer]'),
  wallpaper: $('[data-wallpaper]'),
  dockList: $('[data-dock-list]'),
  dockToggle: $('[data-dock-toggle]'),
  bin: $('[data-bin]'),

  app: $('[data-app]'),
  appLogo: $('[data-app-logo]'),
  appTitle: $('[data-app-title]'),
  appTrade: $('[data-app-trade]'),
  appView: $('[data-app-view]'),
  appFrame: $('[data-app-frame]'),
  appStatus: $('[data-app-status]'),
  appFallback: $('[data-app-fallback]'),
  appNotes: $('[data-app-notes]'),

  full: $('[data-full]'),

  case: $('[data-case]'),
  caseTitle: $('[data-case-title]'),
  caseLede: $('[data-case-lede]'),
  caseRows: $('[data-case-rows]'),
};

// The one live world. js/lazy.js owns it; os.js only says which slug and where.
const world = createWorldLoader({ onChange: paintStatus });

// Module state, declared before boot() runs. boot() opens into these on the
// first click, so a `let` further down the file would be in its temporal dead
// zone at exactly that moment and every launch would throw.
let current = null;         // slug of the open window
let lastFocus = null;       // where focus came from, so close restores it
let inFrame = false;        // keyboard is inside the world preview
let entered = false;        // the desktop entrance has played
let polite;                 // the shared live region

if (ui.os && ui.grid) boot();
else document.documentElement.classList.add('no-os');

function boot() {
  document.documentElement.classList.add('has-js');
  buildIcons();
  buildDock();
  ui.date.textContent = new Date().toLocaleDateString(undefined, {
    weekday: 'short', day: 'numeric', month: 'long',
  });
  $$('[data-js-only]').forEach((el) => { el.hidden = false; });
  $('[data-index-to-os]').hidden = false;

  startClock();
  wireViewSwitch();
  wireDock();
  wireWindow();
  enter();
}

// ── enter sequence ─────────────────────────────────────────────────────────
// frame grows · wallpaper paints · icons drop in on a stagger · pointer and
function enter() {
  if (entered) return;
  entered = true;

  ui.os.hidden = false;
  const icons = $$('.icon', ui.grid);

  if (!motionOK()) {
    ui.pointer.hidden = false;
    icons.forEach((el) => el.classList.add('is-in'));
    return;
  }

  icons.forEach((el, i) => el.style.setProperty('--i', String(i)));
  ui.frame.classList.add('is-framed');
  window.setTimeout(() => {
    ui.pointer.hidden = false;
    icons.forEach((el) => el.classList.add('is-in'));
  }, 260);
}


// ── app icons ──────────────────────────────────────────────────────────────
// Real buttons in a list, so they are reachable by Tab in reading order and by
// arrows. The accessible name carries the business and its trade.

function buildIcons() {
  const items = WORLDS.map((w) => {
    const li = document.createElement('li');
    li.className = 'slot';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon';
    btn.dataset.slug = w.slug;
    btn.style.setProperty('--accent', w.accent);
    btn.setAttribute('aria-label', `${w.name} — ${w.trade}. Open window.`);
    btn.innerHTML = `
      <span class="icon__art" aria-hidden="true">
        <svg viewBox="0 0 96 112" focusable="false">${iconMarkup(w.slug)}</svg>
      </span>
      <span class="icon__label">
        <b class="icon__name">${w.name}</b>
        <span class="icon__trade">${w.trade}</span>
      </span>`;

    btn.addEventListener('click', () => openApp(w.slug));
    btn.addEventListener('pointerenter', () => setWallpaper(w.accent));
    btn.addEventListener('focus', () => setWallpaper(w.accent));

    li.append(btn);
    return li;
  });

  ui.grid.replaceChildren(...items);
  ui.grid.addEventListener('keydown', onGridKeys);
}

function onGridKeys(e) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
  let where = step[e.key];
  if (where === undefined && (e.key === 'Home' || e.key === 'End')) {
    const icons = $$('.icon', ui.grid);
    const i = icons.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    icons[e.key === 'Home' ? 0 : icons.length - 1].focus();
    return;
  }
  if (where === undefined) return;

  const icons = $$('.icon', ui.grid);
  const here = icons.indexOf(document.activeElement);
  if (here < 0) return;
  e.preventDefault();
  icons[(here + where + icons.length) % icons.length].focus();
}

function setWallpaper(accent) {
  if (ui.wallpaper) ui.wallpaper.style.setProperty('--accent', accent);
}

// ── dock ───────────────────────────────────────────────────────────────────

function buildDock() {
  ui.dockList.replaceChildren(...WORLDS.map((w) => {
    const li = document.createElement('li');
    li.className = 'dock__entry';
    li.innerHTML = `
      <button type="button" data-dock-slug="${w.slug}" style="--accent:${w.accent}"
              aria-label="Open ${w.name} — ${w.trade}">
        <svg viewBox="0 0 96 112" aria-hidden="true" focusable="false">${iconMarkup(w.slug)}</svg>
      </button>`;
    return li;
  }));

  ui.dockList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-dock-slug]');
    if (btn) openApp(btn.dataset.dockSlug, btn);
  });

  // Ten dock icons plus three controls is wider than a phone. Start collapsed
  // there rather than hiding the only other way into a world behind a scroll.
  if (window.matchMedia('(max-width: 760px)').matches) setDock(false);
}

function setDock(open) {
  ui.dockList.classList.toggle('is-collapsed', !open);
  ui.dockToggle.setAttribute('aria-expanded', String(open));
}

function wireDock() {
  ui.dockToggle.addEventListener('click', () => {
    setDock(ui.dockList.classList.contains('is-collapsed'));
  });

  $('[data-shuffle]').addEventListener('click', () => {
    const slots = $$('.slot', ui.grid);
    [...slots]
      .sort(() => Math.random() - 0.5)
      .forEach((slot, i) => { slot.style.order = String(i); });
    announce(`icons rearranged, ${WORLDS.length} worlds`);
  });

  $('[data-trash]').addEventListener('click', () => {
    ui.bin.hidden = !ui.bin.hidden;
    ui.bin.setAttribute('aria-expanded', String(!ui.bin.hidden));
  });
}

function startClock() {
  const paint = () => {
    const d = new Date();
    ui.clock.textContent = [d.getHours(), d.getMinutes()]
      .map((n) => String(n).padStart(2, '0')).join(':');
  };
  paint();
  window.setInterval(paint, 10000);
}

// ── view switching ─────────────────────────────────────────────────────────

function wireViewSwitch() {
  $$('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });
  $('[data-index-to-os]').addEventListener('click', (e) => {
    e.preventDefault();
    setView('os');
    $('.icon', ui.grid)?.focus({ preventScroll: true });
  });
}

function setView(which, { silent = false } = {}) {
  const os = which === 'os';
  ui.os.hidden = !os;
  ui.index.hidden = os;
  $$('[data-view]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.view === which));
  });
  if (!silent) announce(os ? 'desktop view' : 'index view — all ten worlds as a list');
}

// ── app window ─────────────────────────────────────────────────────────────


function wireWindow() {
  $('[data-app-close]').addEventListener('click', closeApp);
  $('[data-app-prev]').addEventListener('click', () => step(-1));
  $('[data-app-next]').addEventListener('click', () => step(1));
  $('[data-app-enter]').addEventListener('click', enterFull);
  $('[data-full-back]').addEventListener('click', leaveFull);
  $('[data-app-case]').addEventListener('click', openCase);
  $('[data-full-case]').addEventListener('click', openCase);
  $('[data-case-close]').addEventListener('click', closeCase);
  $('[data-app-preview]').addEventListener('click', () => (inFrame ? exitPreview() : enterPreview()));
  ui.case.addEventListener('click', (e) => { if (e.target === ui.case) closeCase(); });

  // The preview is out of the tab order by default so the window's own controls
  // are always one Tab away. Stepping in is a deliberate act, and stepping out
  // is Escape from inside the world.
  ui.appFrame.addEventListener('load', onFrameLoad);
  ui.appFrame.addEventListener('error', () => { ui.appFallback.hidden = false; });

  trapFocus(ui.app);
}

function openApp(slug, trigger) {
  const world0 = WORLDS.find((w) => w.slug === slug);
  if (!world0) return;

  if (ui.app.hidden) lastFocus = trigger ?? document.activeElement;
  current = slug;

  ui.appTitle.textContent = world0.name;
  ui.appTrade.textContent = world0.trade;
  ui.appLogo.innerHTML = `<svg viewBox="0 0 96 112" aria-hidden="true" focusable="false">${iconMarkup(slug)}</svg>`;
  $$('[data-app-direct]').forEach((a) => { a.href = worldUrl(slug); });

  const { prev, next } = neighbourOf(slug);
  $('[data-app-prev]').innerHTML = `<span aria-hidden="true">←</span> ${prev.name}`;
  $('[data-app-prev]').setAttribute('aria-label', `Previous business: ${prev.name} — ${prev.trade}`);
  $('[data-app-next]').innerHTML = `${next.name} <span aria-hidden="true">→</span>`;
  $('[data-app-next]').setAttribute('aria-label', `Next business: ${next.name} — ${next.trade}`);

  ui.appNotes.innerHTML = notesMarkup(world0);
  ui.app.hidden = false;
  ui.frame.classList.add('is-behind');
  setWallpaper(world0.accent);
  markSelected(slug);

  // Idempotent: re-mounting the world already in the frame is a no-op, so the
  // "raise the existing window" path costs nothing.
  world.mount(slug, ui.appFrame);

  announce(`${world0.name} window open. ${world0.trade}.`);
  $('[data-app-close]').focus();
}

function neighbourOf(slug) {
  const i = WORLDS.findIndex((w) => w.slug === slug);
  return {
    prev: WORLDS[(i - 1 + WORLDS.length) % WORLDS.length],
    next: WORLDS[(i + 1) % WORLDS.length],
  };
}

// The window carries the three notes the brief asks every app to show. Design
// and art direction come from the manifest; interaction and technology come
// from the same case study the overlay reads, so the two can never disagree.
function notesMarkup(w) {
  const rows = caseStudy(w.slug);
  const pick = (label) => rows.find(([k]) => k === label)?.[1] ?? '';
  return [
    ['design direction', pick('Design direction')],
    ['art direction', w.line],
    ['interaction', pick('Interaction concept')],
    ['technology', pick('Implementation stack')],
  ].map(([k, v]) => `<div class="app__note"><dt>${k}</dt><dd>${v}</dd></div>`).join('');
}

function markSelected(slug) {
  $$('.icon', ui.grid).forEach((el) => {
    const on = el.dataset.slug === slug;
    el.classList.toggle('is-selected', on);
    if (on) el.setAttribute('aria-current', 'true');
    else el.removeAttribute('aria-current');
  });
}

function closeApp() {
  if (ui.app.hidden) return;
  const slug = current;
  ui.app.hidden = true;
  ui.frame.classList.remove('is-behind');
  current = null;
  world.close();
  exitPreview({ quiet: true });

  if (slug) {
    markSelected(null);
    setWallpaper('#6B5B8E');
    puff(slug);
  }
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
  else $('.icon', ui.grid)?.focus({ preventScroll: true });
  announce('window closed. back to the desktop.');
}

function puff(slug) {
  if (!motionOK()) return;
  const icon = iconFor(slug);
  if (!icon || !ui.frame) return;
  const dot = document.createElement('i');
  dot.className = 'puff';
  dot.style.setProperty('--accent', WORLDS.find((w) => w.slug === slug).accent);
  ui.frame.append(dot);
  window.setTimeout(() => dot.remove(), 700);
}

function iconFor(slug) {
  return ui.grid.querySelector(`.icon[data-slug="${slug}"]`) ?? null;
}

function step(dir) {
  if (!current) return;
  const i = WORLDS.findIndex((w) => w.slug === current);
  const next = WORLDS[(i + dir + WORLDS.length) % WORLDS.length];
  openApp(next.slug, iconFor(next.slug));
}

// ── the world preview, and getting the keyboard in and out of it ───────────

// An iframe swallows Tab: focus walks its own document and never comes back,
// which is how "enter experience", "how it was made" and "open in a new tab"
// ended up reachable by mouse only. So the frame is not in the tab order until
// someone asks for it, and Escape from inside it hands focus straight back.

function enterPreview() {
  ui.appFrame.removeAttribute('tabindex');
  inFrame = true;
  ui.appView.classList.add('is-entered');
  ui.appFrame.focus();
  announce('inside the live preview. press escape to come back to the window.');
}

function exitPreview({ quiet = false } = {}) {
  if (!inFrame) { ui.appFrame.tabIndex = -1; return; }
  inFrame = false;
  ui.appView.classList.remove('is-entered');
  ui.appFrame.tabIndex = -1;
  $('[data-app-preview]').focus({ preventScroll: true });
  if (!quiet) announce('back to the window controls');
}

function onFrameLoad() {
  ui.appView.classList.add('is-painted');
  wireInsideFrame();
}

// Escape has to work where the keyboard actually is, which is inside the
// world. Same origin, so the handler goes straight into the document.
function wireInsideFrame() {
  let doc;
  try { doc = ui.appFrame.contentDocument; } catch { return; }
  if (!doc) return;
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    if (!ui.full.hidden) leaveFull();
    else exitPreview();
  });
}

function paintStatus(state) {
  const { status, slug } = state ?? {};
  if (!ui.appStatus) return;
  const failed = status === STATUS.ERROR;
  ui.appStatus.hidden = status === STATUS.READY;
  ui.appFallback.hidden = !failed;
  if (failed && slug) {
    const a = $('a', ui.appFallback);
    if (a) a.href = worldUrl(slug);
  }
}

// ── full-screen expansion ──────────────────────────────────────────────────
// The frame never moves: js/lazy.js pins it to the viewport in place, because
// reparenting a live iframe unloads its browsing context and refetches the
// whole world. The window itself becomes the full-screen layer, and
// css/os-fullscreen.css supplies the accent wash and the collapse.

function enterFull() {
  if (!current || !ui.full.hidden) return;
  const w = WORLDS.find((x) => x.slug === current);

  ui.full.hidden = false;
  ui.full.style.setProperty('--accent', w.accent);
  ui.full.dataset.fullTitle = w.name;
  $$('[data-full-direct]').forEach((a) => { a.href = worldUrl(current); });

  world.promote(ui.appFrame, 'is-expanded');
  document.body.classList.add('is-full');
  ui.app.classList.add('is-expanded');
  ui.appFrame.classList.remove('is-loaded');

  announce(`${w.name}, full screen. Back to desktop returns here.`);
  $('[data-full-back]').focus();
}

function leaveFull() {
  if (ui.full.hidden) return;
  const back = $('[data-full-back]');
  const hadFocus = document.activeElement === back;

  // Run the collapse before the element leaves the screen, or the exit is a
  // cut. The animation is decoration; everything below it is not.
  ui.full.classList.add('is-leaving');
  ui.app.classList.add('is-leaving');
  const settle = () => {
    ui.full.classList.remove('is-leaving');
    ui.app.classList.remove('is-leaving');
  };
  ui.full.addEventListener('animationend', settle, { once: true });
  window.setTimeout(settle, 460);

  world.demote(ui.appFrame, 'is-expanded');
  document.body.classList.remove('is-full');
  ui.app.classList.remove('is-expanded');
  ui.full.hidden = true;
  ui.full.removeAttribute('style');
  delete ui.full.dataset.fullTitle;

  (hadFocus ? $('[data-app-enter]') : document.activeElement)?.focus({ preventScroll: true });
  announce('back to the desktop');
}

// ── case study ─────────────────────────────────────────────────────────────

function openCase() {
  const w = WORLDS.find((x) => x.slug === current);
  if (!w) return;

  const rows = caseStudy(w.slug);
  const decision = rows.find(([k]) => k === 'The decision');

  ui.caseTitle.textContent = `${w.name} — how it was made`;
  ui.caseLede.textContent = decision?.[1] ?? w.line;
  ui.caseRows.replaceChildren(...rows.map(([term, text]) => {
    const row = document.createElement('div');
    row.className = 'case__row';
    const dt = document.createElement('dt');
    dt.textContent = term;
    const dd = document.createElement('dd');
    dd.textContent = text;
    row.append(dt, dd);
    return row;
  }));
  ui.case.hidden = false;
  document.body.classList.add('is-case');
  trapFocus(ui.case);
  announce(`case study for ${w.name}`);
  $('[data-case-close]').focus();
}

function closeCase() {
  if (ui.case.hidden) return;
  ui.case.hidden = true;
  document.body.classList.remove('is-case');
  announce('case study closed');
  (ui.full.hidden ? $('[data-app-case]') : $('[data-full-case]'))?.focus({ preventScroll: true });
}

// ── focus, Escape, announcements ───────────────────────────────────────────

// A dialog marked aria-modal that never contains focus is not modal. Tab wraps
// inside it, so the desktop behind cannot be reached by accident.
function trapFocus(dialog) {
  const SEL = 'a[href], button:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';
  dialog.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const stops = $$(SEL, dialog).filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!stops.length) return;
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!ui.case.hidden) return closeCase();
  if (!ui.full.hidden) return leaveFull();
  if (inFrame) return exitPreview();
  if (!ui.app.hidden) return closeApp();
  if (!ui.bin.hidden) { ui.bin.hidden = true; return; }
});

function announce(text) {
  polite ??= document.createElement('p');
  polite.setAttribute('role', 'status');
  polite.setAttribute('aria-live', 'polite');
  polite.className = 'sr-only';
  if (!polite.isConnected) document.body.append(polite);
  polite.textContent = text;
}

window.addEventListener('pagehide', () => world.dispose());
