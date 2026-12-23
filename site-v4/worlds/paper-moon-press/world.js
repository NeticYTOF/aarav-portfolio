/* ==========================================================================
   PAPER MOON PRESS — world.js

   Five behaviours, each of which earns its place. The press has no
   interface; it has a page, so the interactions are all about the page
   behaving like paper.

     1. registration  : the three plates drift against the window and fall
                        into register once the reader has moved through the
                        sheet. Pointer-driven, never required.
     2. the stack     : six spines, draggable or arrow-keyable. The order of
                        the shelf IS the order of the sentence, and the
                        permutation number tells you which of 720 you are on.
     3. the proof     : the crop mark expands into the full imposed sheet,
                        opening from the mark's own rectangle.
     4. the loupe     : a magnifier that holds still over the colophon, and
                        can be told to stop following.
     5. leaf turn     : each section's corner peels as it comes up the page.

   Everything degrades to a readable static page without JS: the sentence
   is written into the markup's own placeholders, the proof stays closed,
   the loupe stays hidden. Reduced motion keeps every function and drops
   every movement.
   ========================================================================== */

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/* ==========================================================================
   1. REGISTRATION — the plates drift, then lock
   ========================================================================== */

const reg = $('.reg');
const regStatus = $('.reg-status');
const regText = regStatus && $('.reg-status__text', regStatus);

if (reg) {
  let registered = false;
  let queued = false;

  const lockPlates = () => {
    if (registered) return;
    registered = true;
    reg.classList.add('is-registered');
    reg.style.setProperty('--drift-x', '0px');
    reg.style.setProperty('--drift-y', '0px');
    if (regStatus) regStatus.classList.add('is-registered');
    if (regText) regText.textContent = 'plates in register';
  };

  // Drift follows the pointer, damped hard: a misregistered plate by a few
  // pixels, never more.
  if (!reduceMotion.matches && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    addEventListener('pointermove', (e) => {
      if (registered) return;
      const x = clamp((e.clientX / innerWidth - 0.5) * 9, -4.5, 4.5);
      const y = clamp((e.clientY / innerHeight - 0.5) * 7, -3.5, 3.5);
      reg.style.setProperty('--drift-x', `${x.toFixed(2)}px`);
      reg.style.setProperty('--drift-y', `${y.toFixed(2)}px`);
    }, { passive: true });
  }

  // Reading past the front of the sheet is what knocks the plates home.
  const onScroll = () => {
    if (registered || queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const hero = $('.hero');
      const h = hero ? hero.offsetHeight : innerHeight;
      if (scrollY > h * 0.55) lockPlates();
    });
  };

  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

/* ==========================================================================
   2. THE STACK — six spines whose order is the order of the sentence
   ========================================================================== */

const SPINES = [
  { id: 'slow',     note: 'no. 41 · art book' },
  { id: 'printing', note: 'no. 42 · zine' },
  { id: 'still',    note: 'no. 43 · object' },
  { id: 'makes',    note: 'no. 44 · catalogue' },
  { id: 'honest',   note: 'no. 45 · letterpress' },
  { id: 'books',    note: 'no. 46 · proofs' },
];

const CANON = SPINES.map((s) => s.id);
const list = $('#stack-list');
const readingOut = $('#reading');
const sentenceOut = $('#sentence');
const permNote = $('#perm-note');
const shuffleBtn = $('#shuffle');
const restoreBtn = $('#restore');

let order = CANON.slice();

/** Where this permutation sits in the 720 possible ones, 1-based.
 *  A Lehmer code over the canonical ordering — the true lexicographic rank,
 *  so "slow printing still makes honest books" is not impression 1. */
function permutationRank(seq) {
  const pool = CANON.slice();
  let rank = 0;
  let n = seq.length;
  for (const id of seq) {
    const i = pool.indexOf(id);
    rank += i * factorial(n - 1);
    pool.splice(i, 1);
    n -= 1;
  }
  return rank + 1;
}

function factorial(n) {
  let r = 1;
  for (let i = 2; i <= n; i += 1) r *= i;
  return r;
}

/** The first word sitting where the canonical sentence did not put it.
 *  That word is the one the press would mark, so it is the one we mark. */
function firstMisplaced(seq) {
  for (let i = 0; i < seq.length; i += 1) {
    if (seq[i] !== CANON[i]) return seq[i];
  }
  return null;
}

function buildSpine(spine, index) {
  const li = document.createElement('li');
  li.className = 'spine';
  li.dataset.id = spine.id;
  li.tabIndex = 0;
  li.setAttribute('role', 'option');
  li.setAttribute('aria-selected', 'false');

  const num = document.createElement('span');
  num.className = 'spine__num';

  const body = document.createElement('span');
  body.className = 'spine__body';
  const word = document.createElement('span');
  word.className = 'spine__word';
  word.textContent = spine.id;
  const note = document.createElement('span');
  note.className = 'spine__note';
  note.textContent = spine.note;
  body.append(word, note);

  const grip = document.createElement('span');
  grip.className = 'spine__grip';
  grip.setAttribute('aria-hidden', 'true');

  const moves = document.createElement('span');
  moves.className = 'spine__moves';
  const up = document.createElement('button');
  up.type = 'button';
  up.className = 'spine__move';
  up.dataset.dir = '-1';
  up.textContent = '▲';
  up.setAttribute('aria-label', `Move "${spine.id}" up the stack`);
  const down = document.createElement('button');
  down.type = 'button';
  down.className = 'spine__move';
  down.dataset.dir = '1';
  down.textContent = '▼';
  down.setAttribute('aria-label', `Move "${spine.id}" down the stack`);
  moves.append(up, down);

  li.append(num, body, grip, moves);
  li._index = index;
  return li;
}

function render(focusId) {
  // Re-append the same nodes rather than rebuilding, so the element the
  // reader is on stays the element the reader is on.
  order.forEach((id, i) => {
    const el = list.querySelector(`.spine[data-id="${id}"]`);
    list.append(el);
    el._index = i;
    $('.spine__num', el).textContent = String(i + 1).padStart(2, '0');
    $('.spine__move[data-dir="-1"]', el).disabled = i === 0;
    $('.spine__move[data-dir="1"]', el).disabled = i === order.length - 1;
    el.setAttribute('aria-selected', String(i === 0));
  });

  const words = order.map((id) => SPINES.find((s) => s.id === id).id);
  const marked = firstMisplaced(order);

  readingOut.textContent = words.join(' · ');

  // The sentence is the same words, set solid, with the mis-set one marked.
  sentenceOut.textContent = '';
  words.forEach((w, i) => {
    if (i) sentenceOut.append(document.createTextNode(' '));
    if (w === marked) {
      const em = document.createElement('span');
      em.className = 'em';
      em.textContent = w;
      sentenceOut.append(em);
    } else {
      sentenceOut.append(document.createTextNode(w));
    }
  });
  const first = sentenceOut.firstChild;
  if (first && first.nodeType === 3) first.nodeValue = words[0][0].toUpperCase() + words[0].slice(1);

  permNote.textContent = `imposition ${permutationRank(order)} of 720`;

  if (focusId) {
    const el = list.querySelector(`.spine[data-id="${focusId}"]`);
    if (el) el.focus();
  }
}

/** Move the spine at `from` to index `to`, keeping focus on it. */
function move(from, to) {
  const to_ = clamp(to, 0, order.length - 1);
  if (to_ === from) return;
  const id = order.splice(from, 1)[0];
  order.splice(to_, 0, id);
  render(id);
}

if (list) {
  SPINES.forEach((s, i) => list.append(buildSpine(s, i)));
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'The stack, in reading order');
  render();

  // ---- pointer drag (mouse and pen; touch uses the printed buttons) ----
  let drag = null;

  const rowPitch = () => {
    const rows = $$('.spine', list);
    if (rows.length < 2) {
      const r = rows[0].getBoundingClientRect();
      return r.height + parseFloat(getComputedStyle(list).rowGap || 0) || r.height;
    }
    return rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top;
  };

  list.addEventListener('pointerdown', (e) => {
    // Touch keeps native panning; the ▲▼ buttons are its drag.
    if (e.pointerType === 'touch') return;
    if (e.button !== 0) return;
    if (e.target.closest('.spine__move')) return;
    const spine = e.target.closest('.spine');
    if (!spine) return;
    drag = {
      spine,
      from: spine._index,
      to: spine._index,
      startY: e.clientY,
      dy: 0,
      pitch: rowPitch(),
    };
    spine.classList.add('is-dragging');
    spine.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  list.addEventListener('pointermove', (e) => {
    if (!drag) return;
    drag.dy = e.clientY - drag.startY;
    const step = Math.round(drag.dy / drag.pitch);
    drag.to = clamp(drag.from + step, 0, order.length - 1);
    paintDrag();
  });

  const endDrag = (e) => {
    if (!drag) return;
    const { spine, from, to } = drag;
    spine.classList.remove('is-dragging');
    if (spine.hasPointerCapture?.(e.pointerId)) spine.releasePointerCapture(e.pointerId);
    clearTransforms();
    drag = null;
    move(from, to);
  };

  list.addEventListener('pointerup', endDrag);
  list.addEventListener('pointercancel', endDrag);

  /** The dragged spine follows the pointer; everything it passes slides
   *  one row out of the way, so the drop target is visible before release. */
  function paintDrag() {
    $$('.spine', list).forEach((el) => {
      el.classList.remove('is-sliding');
      let dy = 0;
      if (el === drag.spine) {
        dy = drag.dy;
      } else if (drag.from < drag.to && el._index > drag.from && el._index <= drag.to) {
        dy = -drag.pitch;
      } else if (drag.from > drag.to && el._index >= drag.to && el._index < drag.from) {
        dy = drag.pitch;
      }
      if (dy) {
        el.classList.add('is-sliding');
        el.style.transform = `translate3d(0, ${dy}px, 0)`;
      } else {
        el.style.transform = '';
      }
    });
  }

  function clearTransforms() {
    $$('.spine', list).forEach((el) => {
      el.style.transform = '';
      el.classList.remove('is-sliding');
    });
  }

  // ---- keyboard: arrows reorder, Home/End jump ----
  list.addEventListener('keydown', (e) => {
    const spine = e.target.closest('.spine');
    if (!spine) return;
    const at = spine._index;
    let next = null;
    if (e.key === 'ArrowUp') next = at - 1;
    else if (e.key === 'ArrowDown') next = at + 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = order.length - 1;
    if (next === null) return;
    e.preventDefault();
    if (next === at) {
      spine.focus();
      return;
    }
    move(at, next);
  });

  // ---- the printed move buttons, for touch and for everyone else ----
  list.addEventListener('click', (e) => {
    const btn = e.target.closest('.spine__move');
    if (!btn) return;
    const spine = btn.closest('.spine');
    move(spine._index, spine._index + Number(btn.dataset.dir));
  });
}

if (shuffleBtn) {
  shuffleBtn.addEventListener('click', () => {
    // Fisher–Yates, refusing the arrangement already on the shelf.
    let next = order.slice();
    do {
      for (let i = next.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
    } while (next.join() === order.join());
    order = next;
    render();
  });
}

if (restoreBtn) {
  restoreBtn.addEventListener('click', () => {
    order = CANON.slice();
    render();
  });
}

/* ==========================================================================
   3. THE PROOF — the crop mark opens into the imposed sheet
   ========================================================================== */

const proof = $('#proof');
const cropOpen = $('#crop-open');

if (proof && cropOpen) {
  const sheet = $('.proof__sheet', proof);
  let lastFocus = null;
  let closeTimer = 0;

  /** Size the opening so the sheet appears to grow out of the crop mark. */
  function originFromCropMark() {
    const btn = cropOpen.getBoundingClientRect();
    const to = sheet.getBoundingClientRect();
    const bcx = btn.left + btn.width / 2;
    const bcy = btn.top + btn.height / 2;
    proof.style.setProperty('--from-ox', `${(((bcx - to.left) / to.width) * 100).toFixed(2)}%`);
    proof.style.setProperty('--from-oy', `${(((bcy - to.top) / to.height) * 100).toFixed(2)}%`);
    proof.style.setProperty('--from-x', `${(bcx - (to.left + to.width / 2)).toFixed(1)}px`);
    proof.style.setProperty('--from-y', `${(bcy - (to.top + to.height / 2)).toFixed(1)}px`);
    const reach = Math.hypot(
      Math.max(btn.left - to.left, to.right - btn.right),
      Math.max(btn.top - to.top, to.bottom - btn.bottom),
    );
    proof.style.setProperty('--from-scale', clamp(reach / to.width, 0.15, 1).toFixed(3));
  }

  function open() {
    lastFocus = document.activeElement;
    proof.hidden = false;
    originFromCropMark();
    cropOpen.setAttribute('aria-expanded', 'true');
    // One frame with the sheet closed, so the transition has a start value.
    void proof.offsetWidth;
    proof.classList.add('is-open');
    proof.classList.remove('is-closing');
    const close = $('.proof__close', proof);
    if (close) close.focus();
  }

  function close() {
    if (proof.hidden) return;
    proof.classList.remove('is-open');
    cropOpen.setAttribute('aria-expanded', 'false');
    const done = () => {
      proof.hidden = true;
      proof.classList.remove('is-closing');
    };
    if (reduceMotion.matches) done();
    else {
      proof.classList.add('is-closing');
      clearTimeout(closeTimer);
      closeTimer = setTimeout(done, 340);
    }
    if (lastFocus && lastFocus.isConnected) lastFocus.focus();
    else cropOpen.focus();
  }

  cropOpen.addEventListener('click', open);
  proof.addEventListener('click', (e) => {
    if (e.target.closest('[data-proof-close]')) close();
  });

  // Esc closes; Tab stays inside the sheet.
  proof.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    const focusable = $$(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      sheet,
    ).filter((el) => el.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
}

/* ==========================================================================
   4. THE LOUPE — a magnifier over the colophon, and a way to stop it
   ========================================================================== */

const microWrap = $('#micro-wrap');
const loupe = $('#loupe');
const loupeInner = $('#loupe-inner');
const loupeRead = $('#loupe-read');
const loupeToggle = $('#loupe-toggle');

if (microWrap && loupe && loupeInner) {
  const MAGNIFY = 2.4;
  let held = false;
  let live = false;
  let queued = false;

  // The glass shows a real clone of the colophon, not a re-typeset copy.
  // #loupe-inner IS the .loupe__inner box (it carries the transform
  // origin), so the clone goes inside it — never in place of it.
  const clone = microWrap.cloneNode(true);
  clone.removeAttribute('id');
  clone.style.width = `${microWrap.offsetWidth}px`;
  $$('[id]', clone).forEach((el) => el.removeAttribute('id'));
  loupeInner.append(clone);
  const inner = loupeInner;

  function place(x, y) {
    const r = microWrap.getBoundingClientRect();
    const w = loupe.offsetWidth;
    const h = loupe.offsetHeight;
    const scale = held ? 1 : MAGNIFY;
    // Clamp the glass inside the sheet so it never hangs off the paper.
    const left = clamp(x - r.left, w / 2, r.width - w / 2);
    const top = clamp(y - r.top, h / 2, r.height - h / 2);
    loupe.style.transform = `translate3d(${left - w / 2}px, ${top - h / 2}px, 0)`;
    // Magnify about the point under the glass, in the clone's own space.
    inner.style.transform = `scale(${scale}) translate3d(${(-left + w / 2) / scale}px, ${(-top + h / 2) / scale}px, 0)`;
    if (loupeRead) loupeRead.textContent = `${scale.toFixed(1)}×`;
  }

  function setLive(on) {
    if (live === on) return;
    live = on;
    loupe.classList.toggle('is-live', on);
  }

  microWrap.addEventListener('pointerenter', () => setLive(true));
  microWrap.addEventListener('pointerleave', () => { if (!held) setLive(false); });
  microWrap.addEventListener('pointermove', (e) => {
    if (held || queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (!held) place(e.clientX, e.clientY);
    });
  }, { passive: true });

  if (loupeToggle) {
    loupeToggle.addEventListener('click', () => {
      held = !held;
      loupeToggle.setAttribute('aria-pressed', String(held));
      loupeToggle.textContent = held ? 'let the loupe follow' : 'hold the loupe still';
      if (held) setLive(true);
    });
  }

  // Centre the glass on load so a keyboard user who tabs here sees something.
  if (!reduceMotion.matches) {
    const r = microWrap.getBoundingClientRect();
    place(r.left + r.width / 2, r.top + r.height / 2);
  }
}

/* ==========================================================================
   5. LEAF TURN — each section's corner peels as it rises
   ========================================================================== */

const leaves = $$('.leaf');

if (leaves.length && !reduceMotion.matches) {
  let pending = false;

  const paint = () => {
    pending = false;
    const vh = innerHeight;
    for (const leaf of leaves) {
      const r = leaf.getBoundingClientRect();
      // 0 as the section's top reaches the fold, 1 as it leaves the bottom.
      const t = clamp((vh * 0.85 - r.top) / (r.height + vh * 0.45), 0, 1);
      leaf.style.setProperty('--turn', t.toFixed(3));
    }
  };

  const onScroll = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(paint);
  };

  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll, { passive: true });
  paint();
}

/* ==========================================================================
   NAV — the masthead rule follows the section you are reading
   ========================================================================== */

const navLinks = $$('.masthead__nav a[href^="#"]');

if (navLinks.length) {
  const sections = navLinks
    .map((a) => ({ a, el: document.getElementById(a.getAttribute('href').slice(1)) }))
    .filter((n) => n.el);

  const mark = () => {
    const line = scrollY + innerHeight * 0.35;
    let current = sections[0];
    for (const s of sections) {
      if (s.el.offsetTop <= line) current = s;
    }
    for (const s of sections) s.a.classList.toggle('is-current', s === current);
  };

  let pending = false;
  const onScroll = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; mark(); });
  };

  addEventListener('scroll', onScroll, { passive: true });
  mark();
}

/* ==========================================================================
   The peel, on the keyboard — a cover you cannot hover is a closed book
   The stylesheet already reveals .book__under on :focus-within, so the
   cover itself takes focus rather than inventing a button the CSS has
   never heard of.
   ========================================================================== */

$$('.book__cover').forEach((cover, i) => {
  if (cover.hasAttribute('tabindex')) return;
  const title = $('.book__title', cover);
  const name = title ? title.textContent.replace(/\s+/g, ' ').trim() : 'this book';
  const no = $('.book__kicker', cover);
  const ref = no ? no.textContent.replace(/\s+/g, ' ').trim() : `item ${i + 1}`;
  cover.tabIndex = 0;
  cover.setAttribute('role', 'button');
  // Focus alone lifts the corner: .book__cover:focus-within does the work.
  cover.setAttribute(
    'aria-label',
    `${ref}, ${name}. Focus to lift the corner and read what is underneath.`,
  );
});