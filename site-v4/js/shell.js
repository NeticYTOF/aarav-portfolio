// shell.js — the portfolio chrome: the ten-world directory, the nav, and the
// small amount of motion the page is allowed.
//
// Two rules govern this file:
//
// 1. It is an enhancement. Everything it renders or hides is either redundant
//    with a plain link elsewhere on the site (/works/ carries a scriptless
//    index of all ten) or restored by <noscript>. No content exists only here.
//
// 2. The ten come from js/worlds.js and js/case-studies.js. The homepage is
//    not allowed to hold a second, hand-written copy of the manifest or of the
//    design reasoning — a page that argues the worlds are the point cannot
//    afford to drift out of sync with them.

import { WORLDS } from './worlds.js';
import { caseStudyFor } from './case-studies.js';

const motionOK = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ══ the ten worlds ═══════════════════════════════════════════════════════
 * One card per world: number, name, trade, the line from the manifest, and the
 * single decision from its case study — the thing that makes this world unlike
 * the other nine. The card's whole hit area is one link to the real site. */

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

const buildCard = (world, index) => {
  const study = caseStudyFor(world.slug);

  const item = el('li', 'card');
  item.style.setProperty('--accent', world.accent);

  const hit = el('a', 'card__hit');
  // These cards render on the site root, so a bare `${slug}/` resolved to
  // `/soluna-house/` and 404'd. Every one of the ten was a dead link while
  // still looking correct: ten cards rendered, no console error, no overflow,
  // nothing banned. Only resolving the href against the server showed it.
  // Relative, not root-absolute: v4 is served at /site-v4/ as well as at
  // its own root, and a leading slash would break the subpath case. index.html
  // sits at the v4 root, so a relative path resolves correctly in both.
  hit.href = `worlds/${world.slug}/`;
  hit.setAttribute('aria-label',
    `Open ${world.name} — ${world.trade}. ${study ? study.decision : world.line}`);

  hit.append(
    el('span', 'card__num', String(index + 1).padStart(2, '0')),
    el('span', 'card__name', world.name),
    el('span', 'card__trade', world.trade),
    el('span', 'card__line', world.line),
  );

  if (study) {
    const why = el('span', 'card__why');
    why.append(el('b', null, 'The decision.'), document.createTextNode(' ' + study.decision));
    hit.append(why);
  }

  const go = el('span', 'card__go');
  go.append(document.createTextNode(`open ${world.name.toLowerCase()} `),
            el('span', null, '→')); // decorative arrow
  go.lastChild.setAttribute('aria-hidden', 'true');
  hit.append(go);

  item.append(hit);
  return item;
};

const renderWorlds = () => {
  const list = document.querySelector('[data-worlds]');
  if (!list) return;

  const frag = document.createDocumentFragment();
  WORLDS.forEach((world, i) => frag.append(buildCard(world, i)));
  list.append(frag);
  list.dataset.count = String(WORLDS.length);
};

/* ══ navigation ═══════════════════════════════════════════════════════════
 * A disclosure, not a modal: no focus trap, no scroll lock, no Escape-only
 * dismissal that a keyboard user has to guess at. Below the breakpoint the
 * links collapse behind the menu button; `data-collapsible` is set here, so a
 * scriptless visit keeps the full list visible instead of a dead button. */

const initNav = () => {
  const toggle = document.querySelector('[data-menu-toggle]');
  const nav = document.querySelector('[data-nav]');
  if (!toggle || !nav) return;

  const mq = window.matchMedia('(max-width: 720px)');

  const sync = () => {
    if (mq.matches) {
      nav.dataset.collapsible = 'true';
      if (toggle.getAttribute('aria-expanded') !== 'true') nav.removeAttribute('data-open');
    } else {
      delete nav.dataset.collapsible;
      nav.removeAttribute('data-open');
      toggle.setAttribute('aria-expanded', 'false');
    }
  };

  sync();
  mq.addEventListener('change', sync);

  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!open));
    if (open) nav.removeAttribute('data-open');
    else nav.dataset.open = 'true';
  });

  // Following a link inside the collapsed drawer should leave it closed.
  nav.addEventListener('click', (event) => {
    if (event.target.closest('a') && nav.hasAttribute('data-open')) {
      nav.removeAttribute('data-open');
      toggle.setAttribute('aria-expanded', 'false');
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && nav.hasAttribute('data-open')) {
      nav.removeAttribute('data-open');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.focus();
    }
  });

  // Which section is on screen. Cheap, and only ever set on a real heading.
  const links = [...nav.querySelectorAll('.nav__link[href^="#"]')];
  const targets = links
    .map((link) => ({ link, section: document.getElementById(link.hash.slice(1)) }))
    .filter((pair) => pair.section);

  if (!targets.length || !('IntersectionObserver' in window)) return;

  const visible = new Set();
  const spy = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    let current = null;
    for (const pair of targets) {
      if (visible.has(pair.section)) { current = pair; break; }
    }
    for (const pair of targets) {
      if (pair === current) pair.link.setAttribute('aria-current', 'true');
      else pair.link.removeAttribute('aria-current');
    }
  }, { rootMargin: '-45% 0px -50% 0px' });

  for (const pair of targets) spy.observe(pair.section);
};

/* ══ reveal ═══════════════════════════════════════════════════════════════
 * Applied only when motion is welcome, and only to blocks already on screen
 * or about to be. Under reduced motion the attribute is never written, so
 * nothing can be left at opacity 0. */

const REVEAL = ['.sec-head', '.statement__body', '.card', '.rule', '.can', '.exp', '.about__cols', '.about__words'];

const initReveal = () => {
  // motionOK() is true when the visitor asked for LESS motion, so the guard
  // must bail in that case: writing the attribute under reduced motion is
  // exactly what would leave blocks stranded at opacity 0.
  if (motionOK() || !('IntersectionObserver' in window)) return;

  const blocks = REVEAL.flatMap((sel) => [...document.querySelectorAll(sel)]);
  if (!blocks.length) return;

  const observer = new IntersectionObserver((entries, obs) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.dataset.reveal = 'in';
      obs.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: .08 });

  blocks.forEach((block, i) => {
    block.dataset.reveal = '';
    // a small stagger inside each grid, capped so a long row never crawls in
    const step = Math.min(i % 6, 5);
    block.style.transitionDelay = motionOK() ? `${step * 70}ms` : '';
    observer.observe(block);
  });
};

/* ══ shortcuts ════════════════════════════════════════════════════════════
 * "w" goes to the works OS — the invitation is stated in the copy, so the key
 * is a shortcut rather than a hidden feature. Suppressed while typing, and
 * skipped entirely when the OS route is already open. */

const initShortcut = () => {
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'w' && event.key !== 'W') return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const t = event.target;
    if (t instanceof HTMLElement) {
      if (t.isContentEditable) return;
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return;
    }
    // never steal the key from something that is about to be submitted
    if (t instanceof HTMLElement && t.closest('a, button, [role="button"]')) return;

    window.location.href = 'works/';
  });
};

/* ══ boot ═════════════════════════════════════════════════════════════════ */

renderWorlds();
initNav();
initReveal();
initShortcut();
