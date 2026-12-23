// os-fallback.js — the only script on the no-JS index, and it does nothing the
// page needs.
//
// ../works/fallback.html is complete and correct the moment the HTML arrives:
// ten businesses, ten ordinary links, a link back to /works/. Everything below
// is additive, and every branch is written so that its absence changes nothing
// a reader can see except by losing a convenience.
//
// Two jobs:
//   1. deep links (spec §11: "query/hash may identify the selected business") —
//      /works/fallback.html?world=tide marks Tide as where you were headed;
//   2. drift guard — the static markup and the WORLDS registry are two copies of
//      the same ten entries, so compare them and complain in the console if they
//      ever diverge. Cheap, and it catches the failure nobody would otherwise
//      notice: a world added to the registry and forgotten here.

import { WORLDS } from './worlds.js';

const items = document.querySelectorAll('.fb__item[data-world]');

// ── 1. which world were we pointing at? ──────────────────────────────────────
const asked = new URLSearchParams(location.search).get('world')
  || decodeURIComponent(location.hash.replace(/^#/, ''));

if (asked) {
  const target = [...items].find((li) => li.dataset.world === asked);

  if (target) {
    target.setAttribute('aria-current', 'true');

    // The note is authored hidden so it never flashes in on load; this is the
    // only thing in the file that unhides it.
    const note = document.querySelector('.fb__note[data-js-only]');
    const body = note?.querySelector('[data-deep-body]');

    // Ordinal from the DOM, not a guess: 04 for Tide, the last one for Aerie Radio.
    const n = [...items].indexOf(target) + 1;
    const ordinal = n === WORLDS.length ? 'the last one' : `number ${String(n).padStart(2, '0')}`;
    const name = target.querySelector('.fb__name')?.textContent.trim() || asked;

    if (body) {
      body.textContent = `You asked for ${name} — that is ${ordinal} in the list.`;
    }
    if (note) {
      note.hidden = false;
      // Land on the entry itself rather than at the top of the document.
      target.querySelector('.fb__link')?.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center' });
    }
  } else {
    console.warn(`[os-fallback] no world called "${asked}"`);
  }
}

// ── 2. static markup vs. the registry ────────────────────────────────────────
const listed = [...items].map((li) => li.dataset.world);
const missing = WORLDS.filter((w) => !listed.includes(w.slug)).map((w) => w.slug);
const extra = listed.filter((slug) => !WORLDS.some((w) => w.slug === slug));

if (missing.length || extra.length || listed.length !== WORLDS.length) {
  console.warn('[os-fallback] index and registry disagree', { missing, extra, listed: listed.length, worlds: WORLDS.length });
}
