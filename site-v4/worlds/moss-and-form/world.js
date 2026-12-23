/* ═══════════════════════════════════════════════════════════════════════
   MOSS & FORM — world.js
   Vanilla ES module. No dependencies, no network, no globals.

   Four interactions:
     1. the sheet   flat blueprint ⇄ isometric room on project-zone hover
     2. the pencil  the cursor draws graphite that fades off the blueprint
     3. materials   swatches and the edge drawer redraw each project render
     4. sequence    the timeline scrubs construction stages
   plus the daylight study: drag the beam, the shadow moves.
   ═══════════════════════════════════════════════════════════════════════ */

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');

/* ── the five materials ───────────────────────────────────────────────
   Every value here is a mix of the studio's own six, so a swapped
   material can never push the page off-palette.                        */
const MATERIALS = [
  { key: 'limestone', short: 'LIME', name: 'Limestone',
    spec: '2600 kg/m³ · bedded, sawn face',
    src: 'Portland bed, Cotswold quarry',
    c: '#EDE7DA', wall: '#EDE7DA', roof: '#C8D0BA', floor: '#DCD3C0',
    glass: '#C8D0BA', plant: '#5E6F4D', sky: '#FAF8F1' },
  { key: 'timber', short: 'WD', name: 'Douglas fir',
    spec: '520 kg/m³ · sawn, oiled',
    src: 'Managed woodland, Welsh border',
    c: '#B8795B', wall: '#B8795B', roof: '#9A6247', floor: '#8E5B42',
    glass: '#E0C9A8', plant: '#5E6F4D', sky: '#FAF8F1' },
  { key: 'glass', short: 'GL', name: 'Low-iron glass',
    spec: '10 mm · triple, argon filled',
    src: 'Pilkington, St Helens',
    c: '#C8D0BA', wall: '#C8D0BA', roof: '#EDE7DA', floor: '#DDE2D2',
    glass: '#8FA07E', plant: '#7E8F6B', sky: '#FAF8F1' },
  { key: 'moss', short: 'MS', name: 'Living moss',
    spec: '180 kg/m³ · 40 mm felt',
    src: 'Grown on site, north flank',
    c: '#5E6F4D', wall: '#6E7F5C', roof: '#4F6144', floor: '#3E4C38',
    glass: '#C8D0BA', plant: '#263126', sky: '#EDE7DA' },
  { key: 'concrete', short: 'CN', name: 'Lime concrete',
    spec: '2150 kg/m³ · board-marked',
    src: 'Cliffe Hill, near Leek',
    c: '#B4B0A4', wall: '#C6C3B8', roof: '#A8A49A', floor: '#9A968C',
    glass: '#D8D4C6', plant: '#5E6F4D', sky: '#FAF8F1' },
];

const byKey = Object.fromEntries(MATERIALS.map((m) => [m.key, m]));

/* ── 1. THE SHEET · flat plan builds into an isometric room ─────────── */

(() => {
  const sheet = $('#sheet');
  const say   = $('#build-say');
  const reset = $('#reset');
  if (!sheet) return;

  const NAMES = {
    a: 'Ryegrass Pavilion — a 340 m² glasshouse with its bays set to ryegrass vigour.',
    b: 'The Understory — a 118 m² reading room beneath twenty-two retained beeches.',
    c: 'Seed Vault Annex — a 1,940 m² cold store wrapped around a planted lightwell.',
  };

  let hovered = null;
  let pinned  = null;

  const apply = () => {
    const on = hovered || pinned;
    sheet.dataset.built = on || '';
    if (say) {
      say.textContent = on
        ? `Zone ${on === 'a' ? '01' : on === 'b' ? '02' : '03'} built. ${NAMES[on]}`
        : 'The plan is flat.';
    }
  };

  $$('.zone', sheet).forEach((btn) => {
    const key = btn.dataset.zone;

    btn.addEventListener('pointerenter', () => { hovered = key; apply(); });
    btn.addEventListener('pointerleave', () => {
      if (hovered === key) hovered = null;
      apply();
    });
    btn.addEventListener('focus', () => { hovered = key; apply(); });
    btn.addEventListener('blur',  () => {
      if (hovered === key) hovered = null;
      apply();
    });
    btn.addEventListener('click', () => {
      pinned = pinned === key ? null : key;
      btn.setAttribute('aria-pressed', String(pinned === key));
      apply();
    });
  });

  if (reset) {
    reset.addEventListener('click', () => {
      pinned = null; hovered = null;
      $$('.zone', sheet).forEach((b) => b.setAttribute('aria-pressed', 'false'));
      apply();
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pinned) {
      pinned = null;
      $$('.zone', sheet).forEach((b) => b.setAttribute('aria-pressed', 'false'));
      apply();
    }
  });
})();

/* ── 2. THE PENCIL · temporary graphite over the blueprint ──────────── */

(() => {
  const sheet   = $('#sheet');
  const overlay = $('#pencil');
  if (!sheet || !overlay || REDUCED.matches) return;

  const NS = 'http://www.w3.org/2000/svg';
  const live = document.createElementNS(NS, 'path');
  const faded = document.createElementNS(NS, 'path');
  faded.classList.add('fade');
  overlay.append(faded, live);

  let pts = [];
  let settle = 0;

  const draw = () => {
    if (pts.length < 2) return;
    let d = `M${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const m = { x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2 };
      d += `Q${pts[i].x} ${pts[i].y} ${m.x} ${m.y}`;
    }
    live.setAttribute('d', d);
    live.classList.add('live');
  };

  const retire = () => {
    live.classList.remove('live');
    faded.setAttribute('d', live.getAttribute('d') || '');
    pts = [];
    clearTimeout(settle);
  };

  sheet.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const r = sheet.getBoundingClientRect();
    const p = { x: e.clientX - r.left, y: e.clientY - r.top };
    const last = pts[pts.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 2.4) return;
    pts.push(p);
    if (pts.length > 220) pts.shift();
    draw();
    clearTimeout(settle);
    settle = setTimeout(retire, 900);
  });

  sheet.addEventListener('pointerleave', retire);
  window.addEventListener('blur', retire);
})();

/* ── 3. MATERIALS · swatches and the edge drawer ───────────────────── */

(() => {
  const works = $$('.work');
  if (!works.length) return;

  /* one state per project, seeded from the markup so it works without JS */
  const state = new Map(
    works.map((w) => [w.id, byKey[w.dataset.material] || MATERIALS[0]])
  );

  const paint = (work, m) => {
    const svg = $('.render', work);
    if (svg) {
      svg.style.setProperty('--r-wall', m.wall);
      svg.style.setProperty('--r-roof', m.roof);
      svg.style.setProperty('--r-floor', m.floor);
      svg.style.setProperty('--r-glass', m.glass);
      svg.style.setProperty('--r-plant', m.plant);
      svg.style.setProperty('--r-sky', m.sky);
    }
    work.dataset.material = m.key;
    const out = $('.work__matv', work);
    if (out) out.textContent = `${m.name} — ${m.spec}`;
    $$('.swatch', work).forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.mat === m.key));
    });
    if (active === work) syncDrawer();
  };

  /* chips inside each project card */
  works.forEach((work) => {
    const row = $('.swatches', work);
    if (!row) return;
    MATERIALS.forEach((m) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `swatch chip--${m.key}`;
      b.dataset.mat = m.key;
      b.dataset.short = m.short;
      b.title = `${m.name} — ${m.spec}`;
      b.setAttribute('aria-label', `Specify ${m.name}`);
      b.addEventListener('click', () => {
        state.set(work.id, m);
        paint(work, m);
      });
      row.append(b);
    });
  });

  /* the drawer: slides out of the left edge, dresses whichever project
     is currently on screen */
  const drawer  = $('#drawer');
  const tab     = $('#drawer-tab');
  const body    = $('#drawer-body');
  const list    = $('#drawer-list');
  const target  = $('#drawer-target');
  if (!drawer || !tab || !body || !list) return;

  let active = works[0];

  const syncDrawer = () => {
    const m = state.get(active.id);
    $$('.samp', list).forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.mat === m.key));
    });
    if (target) {
      const idx = works.indexOf(active) + 1;
      target.textContent = `${String(idx).padStart(2, '0')} — ${$('h3', active).textContent}`;
    }
  };

  MATERIALS.forEach((m) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'samp';
    b.dataset.mat = m.key;

    const chip = document.createElement('span');
    chip.className = `samp__chip chip--${m.key}`;
    chip.setAttribute('aria-hidden', 'true');

    const txt = document.createElement('span');
    txt.innerHTML =
      `<b class="samp__name">${m.name}</b>` +
      `<span class="samp__spec">${m.spec}</span>` +
      `<span class="samp__src">${m.src}</span>`;

    b.append(chip, txt);
    b.addEventListener('click', () => {
      state.set(active.id, m);
      paint(active, m);
    });
    li.append(b);
    list.append(li);
  });

  const setOpen = (open) => {
    drawer.dataset.open = String(open);
    tab.setAttribute('aria-expanded', String(open));
    body.hidden = false;
    if (!open) {
      const done = () => { if (drawer.dataset.open !== 'true') body.hidden = true; };
      REDUCED.matches ? done() : setTimeout(done, 420);
    } else {
      syncDrawer();
    }
  };
  setOpen(false);
  tab.addEventListener('click', () => setOpen(drawer.dataset.open !== 'true'));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer.dataset.open === 'true') setOpen(false);
  });

  /* whichever project owns the middle of the screen is the one being dressed */
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const found = works.find((w) => w.id === en.target.id);
      if (found && found !== active) { active = found; syncDrawer(); }
    });
  }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
  works.forEach((w) => io.observe(w));

  /* first paint */
  works.forEach((w) => paint(w, state.get(w.id)));
  syncDrawer();
})();

/* ── 4. SEQUENCE · scrub construction stages ───────────────────────── */

(() => {
  const tl    = $('#tl');
  const scrub = $('#scrub');
  const out   = $('#stage-out');
  const list  = $('#stages');
  if (!tl || !scrub || !out || !list) return;

  const STAGES = [
    ['Site survey',      'Setting out, tree survey, soil and hydrology. Two weeks on site before anything is drawn.'],
    ['Groundworks',      'Excavation to formation, lime-concrete raft, French drain away from the retained root plates.'],
    ['Frame',            'Douglas fir glulam grid at 1.8 m, decked before the envelope so the roof can dry the walls.'],
    ['Envelope',         'Lime render, low-iron glazing, warm roof build-up. Laid open to weather for one winter.'],
    ['Services',         'Heat-pump loop, mechanical ventilation, and the lighting circuit that follows the canopy.'],
    ['Planting',         'Substrate trays installed, then planting. The trees go in the week the scaffold comes down.'],
    ['Completion',       'Furniture, thresholds, snagging. We return at one, three and ten years.'],
  ];

  STAGES.forEach(([name], i) => {
    const li = document.createElement('li');
    li.textContent = name;
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    const go = () => { scrub.value = String(i + 1); scrub.dispatchEvent(new Event('input')); };
    li.addEventListener('click', go);
    li.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
    });
    list.append(li);
  });

  const render = () => {
    const n = Number(scrub.value);
    tl.dataset.stage = String(n);
    const [name, text] = STAGES[n - 1];
    out.innerHTML =
      `<b>Stage ${n} of ${STAGES.length} — ${name}</b><span>${text}</span>`;
    $$('li', list).forEach((li, i) => li.setAttribute('aria-current', String(i === n - 1)));
  };

  scrub.addEventListener('input', render);
  render();
})();

/* ── 5. DAYLIGHT · drag the beam, the shadow moves ─────────────────── */

(() => {
  const fig    = $('#sunfig');
  const beam   = $('#beam');
  const pool   = $('#pool');
  const shadow = $('#shadow');
  const handle = $('#handle');
  if (!fig || !beam || !pool || !shadow || !handle) return;

  const oTime = $('#so-time'), oAlt = $('#so-alt');
  const oRun  = $('#so-run'),  oNote = $('#so-note');

  /* room geometry, in the figure's own 640 × 380 user units */
  const WIN_X = 90, WIN_TOP = 120, WIN_BOT = 230;
  const FLOOR_Y = 300, WALL_X = 560, WALL_TOP = 78;
  const SCALE = 44;             /* user units per metre */
  const D2R = Math.PI / 180;

  const sun = document.querySelector('.su-sun', handle);
  const grip = document.querySelector('.su-grip', handle);
  const dot = document.querySelector('.su-dot', handle);

  /* the handle rides an arc outside the west wall, radius 96 from (14, 96) */
  const ARC_C = { x: 14, y: 96, r: 96 };
  const A0 = -118, A1 = -8;      /* arc sweep in degrees, morning → evening */

  let time = 12;

  const set = (t) => {
    time = Math.min(18, Math.max(7, t));
    const frac = (time - 7) / 11;                 /* 0 at 07:00, 1 at 18:00 */
    const a = A0 + (A1 - A0) * frac;

    /* move the sun handle along the arc */
    const rad = a * D2R;
    const sx = ARC_C.x + Math.cos(rad) * ARC_C.r * -1;
    const sy = ARC_C.y + Math.sin(rad) * ARC_C.r;
    if (sun)   { sun.setAttribute('cx', sx.toFixed(1)); sun.setAttribute('cy', sy.toFixed(1)); }
    if (grip)  grip.setAttribute('d', `M${sx.toFixed(1)} ${sy.toFixed(1)}v22`);
    if (dot)   { dot.setAttribute('cx', sx.toFixed(1)); dot.setAttribute('cy', sy.toFixed(1)); }

    /* altitude: 6° at the ends, 41° at solar noon */
    const alt = 6 + 35 * Math.sin(frac * Math.PI);
    const th = alt * D2R;
    const dx = Math.cos(th), dz = Math.sin(th);

    /* cast each edge of the aperture until it meets the floor or the back wall */
    const cast = (y) => {
      const tf = (FLOOR_Y - y) / dz;
      const tw = (WALL_X - WIN_X) / dx;
      return tf <= tw
        ? { x: WIN_X + dx * tf, y: FLOOR_Y, hit: 'floor' }
        : { x: WALL_X, y: y + dz * tw, hit: 'wall' };
    };

    const pTop = cast(WIN_TOP);
    const pBot = cast(WIN_BOT);
    beam.setAttribute('points',
      `${WIN_X},${WIN_TOP} ${pTop.x.toFixed(1)},${pTop.y.toFixed(1)} ` +
      `${pBot.x.toFixed(1)},${pBot.y.toFixed(1)} ${WIN_X},${WIN_BOT}`);

    /* the lit patch on the floor, and the shadow the room throws back */
    if (pTop.hit === 'floor' && pBot.hit === 'floor') {
      pool.setAttribute('points',
        `${pBot.x.toFixed(1)},${FLOOR_Y} ${pTop.x.toFixed(1)},${FLOOR_Y} ` +
        `${(pTop.x + 70).toFixed(1)},${FLOOR_Y} ${(pBot.x + 70).toFixed(1)},${FLOOR_Y}`);
      shadow.setAttribute('d', `M${(pBot.x + 70).toFixed(1)} ${FLOOR_Y}h${(WALL_X - pBot.x - 70).toFixed(1)}v-6h-${(WALL_X - pBot.x - 70).toFixed(1)}Z`);
      const run = (pTop.x - pBot.x) / SCALE;
      if (oRun) oRun.textContent = `${run.toFixed(1)} m`;
      if (oNote) oNote.textContent =
        time < 10 ? 'Low sun, deep into the room. The table at the east end is still dark.'
        : time < 14 ? 'Sun crosses the reading table.'
        : 'Sun leaves the table; the bench wall stays lit until dusk.';
    } else {
      /* the beam is climbing the back wall instead of the floor */
      const yTop = Math.max(pTop.y, pBot.y);
      pool.setAttribute('points', '0,0');
      shadow.setAttribute('d', `M${WALL_X} ${yTop.toFixed(1)}v${(FLOOR_Y - yTop).toFixed(1)}h-14v-${(FLOOR_Y - yTop).toFixed(1)}Z`);
      if (oRun) oRun.textContent = 'wall';
      if (oNote) oNote.textContent =
        time < 10 ? 'Low sun, deep into the room. The table at the east end is still dark.'
        : 'Sun leaves the floor and climbs the back wall — the room keeps working.';
    }
    if (grip) grip.setAttribute('d', `M${sx.toFixed(1)} ${sy.toFixed(1)}v22`);
    if (oTime) oTime.textContent =
      `${String(Math.floor(time)).padStart(2, '0')}:${String(Math.round((time % 1) * 60)).padStart(2, '0')}`;
    if (oAlt) oAlt.textContent = `${Math.round(alt)}°`;

    handle.setAttribute('aria-valuenow', String(Math.round(time)));
    handle.setAttribute('aria-valuetext',
      `${oTime ? oTime.textContent : time}, sun altitude ${Math.round(alt)} degrees`);
  };

  /* pointer drag anywhere on the figure maps to the arc */
  let dragging = false;
  const toArc = (e) => {
    const r = fig.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * 640;
    const py = ((e.clientY - r.top) / r.height) * 380;
    const dx = ARC_C.x - px;
    const dy = ARC_C.y - py;
    let a = Math.atan2(-dy, -dx) / D2R;      /* degrees, 0 = west, −90 = up */
    if (a > 0) a = -a;
    a = Math.min(A0, Math.max(A1, a));
    const frac = (a - A0) / (A1 - A0);
    set(7 + frac * 11);
  };

  fig.addEventListener('pointerdown', (e) => {
    dragging = true;
    fig.setPointerCapture(e.pointerId);
    toArc(e);
    e.preventDefault();
  });
  fig.addEventListener('pointermove', (e) => { if (dragging) toArc(e); });
  fig.addEventListener('pointerup', (e) => {
    dragging = false;
    if (fig.hasPointerCapture(e.pointerId)) fig.releasePointerCapture(e.pointerId);
  });
  fig.addEventListener('pointercancel', () => { dragging = false; });

  /* keyboard, on the handle itself */
  handle.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 1 : 0.25;
    if (e.key === 'ArrowLeft'  || e.key === 'ArrowDown') { set(time - step); e.preventDefault(); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp')   { set(time + step); e.preventDefault(); }
    if (e.key === 'Home') { set(7); e.preventDefault(); }
    if (e.key === 'End')  { set(18); e.preventDefault(); }
  });

  set(12);
})();