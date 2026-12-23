/* ============================================================
   VANTA CYCLEWORKS — world.js
   Vanilla ES module. No dependencies, no network calls.

   The drawing is generated, not hand-placed: a single geometry
   model turns four size tables into tube coordinates, which both
   the exploded assembly and the configurator preview read from.
   Change the size and everything downstream moves together.
   ============================================================ */

const SVG_NS = 'http://www.w3.org/2000/svg';
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const el = (name, attrs = {}, parent = null) => {
  const node = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
};

const money = (n) => '$' + Math.round(n).toLocaleString('en-US');

/* ------------------------------------------------------------
   1. Geometry model
   Frame drawn in a 1180 x 790 viewBox. Ground datum at y = 720.
   Sizes are millimetres, then scaled to drawing units by 0.40.
   ------------------------------------------------------------ */

const SCALE = 0.4;
const GROUND = 720;

const SIZES = {
  S:  { stack: 505, reach: 372, wheelbase: 986, chainstay: 409, head: 100, rider: '158–168' },
  M:  { stack: 545, reach: 384, wheelbase: 1002, chainstay: 412, head: 130, rider: '166–176' },
  L:  { stack: 586, reach: 396, wheelbase: 1018, chainstay: 414, head: 155, rider: '174–184' },
  XL: { stack: 627, reach: 409, wheelbase: 1034, chainstay: 416, head: 180, rider: '182–194' },
};

const WHEEL_R = 350; // 700c in drawing units before scale

/** Turn one size row into concrete drawing coordinates. */
function frameFor(size) {
  const s = SIZES[size];
  const bbX = 538;
  const bbY = GROUND - 46 * SCALE * 2.2;
  const wheelR = WHEEL_R * SCALE * 2.2;

  const rearAxle = { x: bbX - s.chainstay * SCALE * 2.2, y: bbY - 10 * SCALE * 2.2 };
  const frontAxle = { x: rearAxle.x + s.wheelbase * SCALE * 2.2, y: rearAxle.y };

  // Seat cluster sits up the seat tube at 73.5deg from horizontal.
  const seatAngle = (73.5 * Math.PI) / 180;
  const seatTubeLen = s.stack * SCALE * 2.2 * 0.98;
  const seatTop = {
    x: bbX + Math.cos(seatAngle) * seatTubeLen,
    y: bbY - Math.sin(seatAngle) * seatTubeLen,
  };

  // Head tube: 72deg from horizontal, leaning forward at the bottom.
  const headAngle = (72 * Math.PI) / 180;
  const headLen = s.head * SCALE * 2.2;
  const headTop = {
    x: bbX + s.reach * SCALE * 2.2,
    y: bbY - s.stack * SCALE * 2.2,
  };
  const headBottom = {
    x: headTop.x + Math.sin(headAngle) * headLen,
    y: headTop.y + Math.cos(headAngle) * headLen,
  };

  const forkEnd = frontAxle;
  const saddle = {
    x: seatTop.x - 12,
    y: seatTop.y - 62 * SCALE * 2.2,
  };

  return {
    size, spec: s, bb: { x: bbX, y: bbY },
    seatTop, headTop, headBottom, rearAxle, frontAxle, saddle, forkEnd,
    wheelR,
  };
}

/* Explode offsets: how far each component sits from the assembly. */
const EXPLODE = {
  seattube:   { x: -74,  y: -46,  label: 'A', at: 'seattube' },
  toptube:    { x: 10,   y: -96,  label: 'B', at: 'toptube' },
  downtube:   { x: 46,   y: 74,   label: 'C', at: 'downtube' },
  headtube:   { x: 122,  y: -74,  label: 'D', at: 'headtube' },
  seatstay:   { x: -118, y: -58,  label: 'E', at: 'seatstay' },
  chainstay:  { x: -92,  y: 92,   label: 'F', at: 'chainstay' },
  fork:       { x: 108,  y: 46,   label: 'G', at: 'fork' },
  cockpit:    { x: 66,   y: -128, label: 'H', at: 'cockpit' },
  saddle:     { x: -66,  y: -146, label: 'I', at: 'saddle' },
  wheel:      { x: 0,    y: 158,  label: 'J', at: 'wheel' },
};

const COMPONENTS = {
  seattube: {
    code: 'VT-07·A', name: 'Seat tube',
    material: 'Reynolds 725 stainless, butted 0.6 / 0.35 / 0.6',
    rows: [['Taper', '31.8 → 34.9 mm'], ['Wall', '0.35 mm at the clamp'], ['Insert', '31.6 mm, braze-on'], ['Weight', '238 g']],
    price: 0,
  },
  toptube: {
    code: 'VT-07·B', name: 'Top tube',
    material: 'Air-hardened steel, drawn to a 34 × 28 oval',
    rows: [['Profile', '34 × 28 mm oval'], ['Wall', '0.6 mm'], ['Clearance', '78 mm at the bar'], ['Weight', '204 g']],
    price: 0,
  },
  downtube: {
    code: 'VT-07·C', name: 'Down tube',
    material: 'Butted 6319 stainless, asymmetric oval for stiffness per gram',
    rows: [['Profile', '42 × 32 mm oval'], ['Wall', '0.7 / 0.5 mm stepped'], ['Routing', 'Internal, rear-entry'], ['Weight', '361 g']],
    price: 0,
  },
  headtube: {
    code: 'VT-07·D', name: 'Head tube',
    material: 'Tapered 1-1/8 → 1-3/2, machined from solid 4130',
    rows: [['Bearings', 'IS42 / EC34'], ['Length', '100–180 mm by size'], ['Angle', '72.0°'], ['Weight', '212 g']],
    price: 0,
  },
  seatstay: {
    code: 'VT-07·E', name: 'Seat stays',
    material: 'Matched pair, drawn and gauged individually on the jig',
    rows: [['Profile', '15 × 12 mm tapered'], ['Bridge', 'Bridge at the brake mount'], ['Tyre clear', '42 mm'], ['Weight', '176 g both']],
    price: 0,
  },
  chainstay: {
    code: 'VT-07·F', name: 'Chain stays',
    material: 'Butted 725, flattened at the rear for stiffness',
    rows: [['Profile', '19 × 14 mm'], ['Dropout', 'Replaceable, 12 mm steel'], ['BB clear', 'T47'], ['Weight', '289 g both']],
    price: 0,
  },
  fork: {
    code: 'VT-07·G', name: 'Fork',
    material: 'Matched steel or carbon bladed fork, raked and faced by hand',
    rows: [['Rake', '47 mm'], ['Axle-to-crown', '395 mm'], ['Clearance', '45 mm'], ['Weight', '512 g']],
    price: 460,
  },
  cockpit: {
    code: 'VT-07·H', name: 'Cockpit',
    material: 'Narrow-grip bar on a custom-length quill stem, cut to your reach',
    rows: [['Bar', '400 mm, 125 mm drop'], ['Grip', '110 mm, 3.5 mm'], ['Stem', 'Cut to the rider'], ['Weight', '298 g both']],
    price: 180,
  },
  saddle: {
    code: 'VT-07·I', name: 'Saddle',
    material: 'Broken in before it leaves the shop. We fit it, you ride it, we adjust it.',
    rows: [['Rails', '7 × 7 mm steel'], ['Shell', 'Carbon composite'], ['Angle', 'Set from your pelvis'], ['Weight', '184 g']],
    price: 220,
  },
  wheel: {
    code: 'VT-07·J', name: 'Wheelset',
    material: 'Hand-built: 24-spoke, 3-cross, tubeless, built in-house',
    rows: [['Rim depth', '30 / 45 / 65 mm'], ['Hubs', 'Sealed, 24 points'], ['Spokes', 'Sapim, 2.0 mm'], ['Weight', '1,540–1,980 g']],
    price: 780,
  },
};

/* ------------------------------------------------------------
   2. Drawing the frame
   ------------------------------------------------------------ */

function tubePath(a, b, wA, wB) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const p = (pt, w) => ({
    x: pt.x + nx * w, y: pt.y + ny * w,
  });
  const q = (pt, w) => ({
    x: pt.x - nx * w, y: pt.y - ny * w,
  });
  const a1 = p(a, wA), a2 = q(a, wA), b1 = p(b, wB), b2 = q(b, wB);
  return `M${a1.x.toFixed(2)} ${a1.y.toFixed(2)}L${b1.x.toFixed(2)} ${b1.y.toFixed(2)}` +
         `L${b2.x.toFixed(2)} ${b2.y.toFixed(2)}L${a2.x.toFixed(2)} ${a2.y.toFixed(2)}Z`;
}

const lerp = (a, b, t) => a + (b - a) * t;

/** Anchor + direction of each tube, used by both the assembly and preview. */
function tubesOf(f) {
  const mid = lerp(f.seatTop.x, f.headTop.x, 0.5);
  return [
    { id: 'seattube',  d: tubePath(f.bb, f.seatTop, 13, 11), c: f.seatTop },
    { id: 'toptube',   d: tubePath(f.seatTop, f.headTop, 10, 9), c: { x: mid, y: (f.seatTop.y + f.headTop.y) / 2 - 14 } },
    { id: 'downtube',  d: tubePath(f.bb, f.headBottom, 15, 12), c: { x: lerp(f.bb.x, f.headBottom.x, 0.55), y: lerp(f.bb.y, f.headBottom.y, 0.55) + 22 } },
    { id: 'headtube',  d: tubePath(f.headTop, f.headBottom, 14, 14), c: f.headTop },
    { id: 'seatstay',  d: tubePath(f.seatTop, f.rearAxle, 8, 5.5), c: { x: lerp(f.seatTop.x, f.rearAxle.x, 0.55), y: lerp(f.seatTop.y, f.rearAxle.y, 0.55) - 16 } },
    { id: 'chainstay', d: tubePath(f.bb, f.rearAxle, 9.5, 6), c: { x: lerp(f.bb.x, f.rearAxle.x, 0.5), y: lerp(f.bb.y, f.rearAxle.y, 0.5) + 20 } },
    { id: 'fork',      d: tubePath(f.headBottom, f.forkEnd, 8.5, 5), c: { x: lerp(f.headBottom.x, f.forkEnd.x, 0.5), y: lerp(f.headBottom.y, f.forkEnd.y, 0.5) + 18 } },
  ];
}

/* ----- exploded assembly ----- */

const DRAW = {};

function buildAssembly() {
  const svg = DRAW.frameSvg;
  const parts = $('#frameParts', svg);
  const callouts = $('#frameCallouts', svg);
  const furniture = $('#frameFurniture', svg);
  parts.replaceChildren();
  callouts.replaceChildren();
  furniture.replaceChildren();

  DRAW.parts = {};
  DRAW.callouts = {};

  for (const [id, ex] of Object.entries(EXPLODE)) {
    const g = el('g', {
      class: `part part-${id}`,
      'data-part': id,
      tabindex: '0',
      role: 'button',
      'aria-label': `${COMPONENTS[id].name}. Show specification.`,
    }, parts);

    const inner = el('g', { transform: `translate(${ex.x} ${ex.y})` }, g);

    if (id === 'wheel') {
      el('circle', { class: 'part-tyre', cx: 0, cy: 0, r: f_WHEEL }, inner);
      el('circle', { class: 'part-wheel-rim', cx: 0, cy: 0, r: f_WHEEL - 9 }, inner);
      el('circle', { class: 'part-hub', cx: 0, cy: 0, r: 9 }, inner);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const cross = a + (i % 2 ? 0.42 : -0.42);
        el('line', {
          class: 'part-spoke',
          x1: (Math.cos(a) * 9).toFixed(2), y1: (Math.sin(a) * 9).toFixed(2),
          x2: (Math.cos(cross) * (f_WHEEL - 10)).toFixed(2),
          y2: (Math.sin(cross) * (f_WHEEL - 10)).toFixed(2),
        }, inner);
      }
    } else if (id === 'cockpit') {
      el('rect', { class: 'part-tube', x: -78, y: -5, width: 156, height: 9, rx: 4 }, inner);
      el('rect', { class: 'part-tube', x: 34, y: -40, width: 9, height: 38, rx: 4 }, inner);
      el('rect', { class: 'part-tube', x: -40, y: -34, width: 74, height: 8, rx: 4 }, inner);
    } else if (id === 'saddle') {
      el('path', { class: 'part-tube', d: 'M-56 -4 C-56 -16 -34 -20 -4 -18 L46 -12 C60 -10 60 4 46 6 L-4 12 C-34 14 -56 8 -56 -4 Z' }, inner);
    } else {
      const tube = tubesOf(DRAW.frame || frameFor(CONFIG.size)).find((t) => t.id === id);
      const path = el('path', { class: 'part-tube', d: tube.d }, inner);
      if (id === 'seattube' || id === 'headtube' || id === 'toptube') {
        path.setAttribute('stroke-linejoin', 'round');
      }
    }

    const comp = COMPONENTS[id];
    el('text', {
      class: 'part-label', x: 14, y: -14, 'text-anchor': 'start',
    }, inner).textContent = `${ex.label} · ${comp.code}`;

    DRAW.parts[id] = { group: g, inner, ex };

    const line = el('line', { class: 'part-leader' }, callouts);
    const text = el('text', { class: 'callout-text' }, callouts);
    DRAW.callouts[id] = { line, text };
  }

  bindPartEvents();
}

function updateAssembly() {
  const f = DRAW.frame;
  const tubes = tubesOf(f);
  const wheelX = (f.rearAxle.x + f.frontAxle.x) / 2;
  const wheelY = (f.rearAxle.y + f.frontAxle.y) / 2;

  const centreOf = (id) => {
    if (id === 'wheel') return { x: wheelX, y: wheelY };
    if (id === 'cockpit') return { x: f.headTop.x + 40, y: f.headTop.y - 44 };
    if (id === 'saddle') return f.saddle;
    return tubes.find((t) => t.id === id).c;
  };

  for (const [id, ref] of Object.entries(DRAW.parts)) {
    const c = centreOf(id);
    ref.inner.setAttribute(
      'transform',
      `translate(${(c.x + ref.ex.x).toFixed(2)} ${(c.y + ref.ex.y).toFixed(2)})`
    );
    if (id === 'wheel') {
      const wref = ref.inner;
      Array.from(wref.childNodes).forEach((n) => {
        if (n.classList && n.classList.contains('part-tyre')) {
          n.setAttribute('r', f.wheelR);
        }
        if (n.classList && n.classList.contains('part-wheel-rim')) {
          n.setAttribute('r', f.wheelR - 9);
        }
      });
      Array.from(wref.querySelectorAll('.part-spoke')).forEach((s) => {
        const x2 = Number(s.getAttribute('x2')), y2 = Number(s.getAttribute('y2'));
        const scale = (f.wheelR - 10) / (f_WHEEL - 10);
        s.setAttribute('x2', (x2 * scale).toFixed(2));
        s.setAttribute('y2', (y2 * scale).toFixed(2));
      });
      ref.inner.setAttribute(
        'transform',
        `translate(${(wheelX).toFixed(2)} ${(wheelY + ref.ex.y).toFixed(2)})`
      );
    }

    const co = DRAW.callouts[id];
    const target = { x: c.x + ref.ex.x * 1.06, y: c.y + ref.ex.y * 1.06 };
    co.line.setAttribute('x1', c.x.toFixed(2));
    co.line.setAttribute('y1', c.y.toFixed(2));
    co.line.setAttribute('x2', target.x.toFixed(2));
    co.line.setAttribute('y2', target.y.toFixed(2));
    co.text.setAttribute('x', (target.x + (ref.ex.x < 0 ? -10 : 10)).toFixed(2));
    co.text.setAttribute('y', (target.y - 12).toFixed(2));
    co.text.setAttribute('text-anchor', ref.ex.x < 0 ? 'end' : 'start');
    co.text.textContent = EXPLODE[id].label;
  }

  // Wheels in place, un-exploded, so the silhouette is readable.
  const furn = $('#frameFurniture');
  furn.replaceChildren();
  el('circle', { cx: f.rearAxle.x, cy: f.rearAxle.y, r: f.wheelR, fill: 'none', stroke: 'rgba(201,200,196,0.13)', 'stroke-width': 2 }, furn);
  el('circle', { cx: f.frontAxle.x, cy: f.frontAxle.y, r: f.wheelR, fill: 'none', stroke: 'rgba(201,200,196,0.13)', 'stroke-width': 2 }, furn);
  const dim = (y, text) => {
    el('line', { x1: f.rearAxle.x, y1: y, x2: f.frontAxle.x, y2: y, stroke: 'rgba(169,221,242,0.3)', 'stroke-width': 1 }, furn);
    const t = el('text', { x: (f.rearAxle.x + f.frontAxle.x) / 2, y: y - 8, 'text-anchor': 'middle' }, furn);
    t.textContent = text;
  };
  dim(GROUND + 4, `WHEELBASE ${f.spec.wheelbase} mm`);
  dim(GROUND + 32, `SIZE ${f.size} · REACH ${f.spec.reach} · STACK ${f.spec.stack}`);
}

/* ----- configurator preview ----- */

const FINISH_FILL = {
  raw: 'url(#alu)',
  graphite: '#2A2C30',
  orange: 'url(#paint)',
  ice: 'url(#ti)',
};

const PRICE = {
  base: 1840,
  material: { steel: 0, ti: 1180, carbon: 2100 },
  finish: { raw: 0, graphite: 120, orange: 160, ice: 140 },
  wheels: { shallow: 780, mid: 1040, deep: 1320 },
  group: { mech: 640, elec: 1480 },
  size: { S: -60, M: 0, L: 60, XL: 140 },
};

const MATERIALS = {
  steel: { label: 'stainless steel', mod: 'part-steel', depth: null },
  ti: { label: 'titanium', mod: 'part-ti', depth: null },
  carbon: { label: 'carbon', mod: 'part-carbon', depth: null },
};

function drawPreview() {
  const svg = $('#configSvg');
  svg.replaceChildren();
  const f = frameFor(CONFIG.size);
  const mat = MATERIALS[CONFIG.material];
  const tubes = tubesOf(f);

  // ground line
  el('line', { x1: 30, y1: GROUND, x2: 1150, y2: GROUND, stroke: 'rgba(169,221,242,0.2)', 'stroke-width': 1, 'stroke-dasharray': '10 6' }, svg);

  const wheelDepth = { shallow: 9, mid: 15, deep: 24 }[CONFIG.wheels];
  for (const ax of [f.rearAxle, f.frontAxle]) {
    el('circle', { cx: ax.x, cy: ax.y, r: f.wheelR, fill: 'none', stroke: '#1B1D20', 'stroke-width': 15 }, svg);
    el('circle', { cx: ax.x, cy: ax.y, r: f.wheelR - 8, fill: 'none', stroke: CONFIG.wheels === 'deep' ? '#FF6A2A' : '#9C9B97', 'stroke-width': wheelDepth }, svg);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const cross = a + (i % 2 ? 0.42 : -0.42);
      el('line', {
        x1: ax.x + Math.cos(a) * 9, y1: ax.y + Math.sin(a) * 9,
        x2: ax.x + Math.cos(cross) * (f.wheelR - 9),
        y2: ax.y + Math.sin(cross) * (f.wheelR - 9),
        stroke: 'rgba(201,200,196,0.28)', 'stroke-width': 1.3,
      }, svg);
    }
  }

  for (const t of tubes) {
    const path = el('path', { class: `part-tube ${mat.mod}`, d: t.d, stroke: 'rgba(17,18,20,0.5)', 'stroke-width': 1, 'stroke-linejoin': 'round' }, svg);
    path.setAttribute('fill', FINISH_FILL[CONFIG.finish]);
  }

  // cockpit + saddle
  el('rect', { class: `part-tube ${mat.mod}`, x: f.headTop.x - 76, y: f.headTop.y - 48, width: 152, height: 9, rx: 4, fill: FINISH_FILL[CONFIG.finish] }, svg);
  el('rect', { class: `part-tube ${mat.mod}`, x: f.headTop.x + 34, y: f.headTop.y - 84, width: 9, height: 38, rx: 4, fill: FINISH_FILL[CONFIG.finish] }, svg);
  el('path', { class: `part-tube ${mat.mod}`, d: `M${f.saddle.x - 54} ${f.saddle.y + 4}C${f.saddle.x - 54} ${f.saddle.y - 8} ${f.saddle.x - 30} ${f.saddle.y - 14} ${f.saddle.x} ${f.saddle.y - 12}L${f.saddle.x + 44} ${f.saddle.y - 8}C${f.saddle.x + 58} ${f.saddle.y - 6} ${f.saddle.x + 58} ${f.saddle.y + 6} ${f.saddle.x + 44} ${f.saddle.y + 8}L${f.saddle.x} ${f.saddle.y + 13}C${f.saddle.x - 30} ${f.saddle.y + 15} ${f.saddle.x - 54} ${f.saddle.y + 12} ${f.saddle.x - 54} ${f.saddle.y + 4}Z`, fill: '#202225' }, svg);

  // drivetrain: chainring at the BB, cassette at the rear axle
  const ringR = 34;
  el('circle', { cx: f.bb.x, cy: f.bb.y, r: ringR, fill: 'none', stroke: '#7A7976', 'stroke-width': 4 }, svg);
  el('line', { x1: f.bb.x, y1: f.bb.y, x2: f.bb.x - 26, y2: f.bb.y + 26, stroke: '#9C9B97', 'stroke-width': 5, 'stroke-linecap': 'round' }, svg);
  el('circle', { cx: f.rearAxle.x, cy: f.rearAxle.y, r: 21, fill: 'none', stroke: '#5C5B58', 'stroke-width': 3 }, svg);
  el('path', {
    d: `M${f.bb.x} ${f.bb.y - ringR}L${f.rearAxle.x} ${f.rearAxle.y - 21}M${f.bb.x} ${f.bb.y + ringR}L${f.rearAxle.x} ${f.rearAxle.y + 21}`,
    stroke: 'rgba(201,200,196,0.5)', 'stroke-width': 2, fill: 'none',
  }, svg);

  const label = el('text', { x: 40, y: GROUND + 44, fill: '#5A5A57', 'font-family': 'var(--mono)', 'font-size': 22, 'letter-spacing': 2 }, svg);
  label.textContent = `${CONFIG.material.toUpperCase()} · ${CONFIG.finish.toUpperCase()} · ${CONFIG.wheels.toUpperCase()} · SIZE ${CONFIG.size}`;
}

function priceBreakdown() {
  const lines = [
    ['Frame, size ' + CONFIG.size, money(PRICE.base + PRICE.size[CONFIG.size])],
    ['Material · ' + MATERIALS[CONFIG.material].label, money(PRICE.material[CONFIG.material])],
    ['Finish · ' + CONFIG.finish, money(PRICE.finish[CONFIG.finish])],
    ['Wheelset · ' + CONFIG.wheels, money(PRICE.wheels[CONFIG.wheels])],
    ['Drivetrain · ' + CONFIG.group, money(PRICE.group[CONFIG.group])],
    ['Fitting session', '$90'],
  ];
  const total = PRICE.base + PRICE.size[CONFIG.size] + PRICE.material[CONFIG.material] +
    PRICE.finish[CONFIG.finish] + PRICE.wheels[CONFIG.wheels] + PRICE.group[CONFIG.group] + 90;
  return { lines, total };
}

function renderPrice() {
  const { lines, total } = priceBreakdown();
  const list = $('#configLines');
  list.replaceChildren();
  for (const [k, v] of lines) {
    const li = document.createElement('li');
    const b = document.createElement('b');
    b.textContent = k;
    li.append(b, document.createTextNode(v));
    list.appendChild(li);
  }
  $('#configPrice').textContent = money(total);
  $('#configName').textContent =
    `Vanta VT-07 · size ${CONFIG.size} · ${MATERIALS[CONFIG.material].label}`;
  $('#leadTime').textContent = PRICE.material[CONFIG.material] === 0 ? '94' : '118';
  $('#specPrice').textContent = `From ${money(PRICE.base + PRICE.size[CONFIG.size])}`;
}

/* ------------------------------------------------------------
   3. Gearing
   ------------------------------------------------------------ */

const FRONT = [50, 34];
const COGS = [34, 28, 24, 21, 19, 17, 15, 14, 13, 12, 11];
const RING_R = 92, COG_R = 46;

function buildGearing() {
  const ring = $('#chainring');
  ring.replaceChildren();
  for (let i = 0; i < 50; i++) {
    const a = (i / 50) * Math.PI * 2;
    el('rect', {
      x: Math.cos(a) * RING_R - 4, y: Math.sin(a) * RING_R - 4,
      width: 8, height: 8,
      transform: `rotate(${(a * 180 / Math.PI).toFixed(1)} ${(Math.cos(a) * RING_R).toFixed(2)} ${(Math.sin(a) * RING_R).toFixed(2)})`,
      class: 'cog-tooth',
    }, ring);
  }
  el('circle', { r: RING_R - 9, fill: 'none', stroke: '#7A7976', 'stroke-width': 5 }, ring);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    el('line', {
      x1: 0, y1: 0, x2: Math.cos(a) * (RING_R - 9), y2: Math.sin(a) * (RING_R - 9),
      stroke: '#5C5B58', 'stroke-width': 6, 'stroke-linecap': 'round',
    }, ring);
  }
  el('circle', { r: 11, fill: '#8E8D89' }, ring);

  const cogG = $('#cassette');
  cogG.replaceChildren();
  DRAW.cogs = {};
  COGS.slice().reverse().forEach((t, idx) => {
    const r = (t / COGS[0]) * COG_R;
    const g = el('g', {}, cogG);
    el('circle', { r, fill: 'none', stroke: '#6E6D6A', 'stroke-width': 3 }, g);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + idx;
      el('line', {
        x1: Math.cos(a) * (r - 4), y1: Math.sin(a) * (r - 4),
        x2: Math.cos(a) * (r + 4), y2: Math.sin(a) * (r + 4),
        stroke: '#6E6D6A', 'stroke-width': 2.4,
      }, g);
    }
    DRAW.cogs[t] = g;
  });

  const list = $('#gearCogs');
  list.replaceChildren();
  COGS.slice().sort((a, b) => a - b).forEach((t) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.cog = t;
    b.textContent = t;
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', `${t} tooth cog`);
    b.addEventListener('click', () => selectCog(t));
    li.appendChild(b);
    list.appendChild(li);
  });

  const chain = $('#chainLine');
  chain.replaceChildren();
  el('path', { class: 'chain-line', d: `M400 ${215 - RING_R + 8}L140 ${215 - COG_R + 6}M400 ${215 + RING_R - 8}L140 ${215 + COG_R - 6}` }, chain);
}

function selectCog(t) {
  CONFIG.cog = t;
  $$('#gearCogs button').forEach((b) => {
    b.setAttribute('aria-pressed', String(Number(b.dataset.cog) === t));
  });
  Object.entries(DRAW.cogs).forEach(([cog, g]) => {
    const isSel = Number(cog) === t;
    g.querySelector('circle').setAttribute('stroke', isSel ? '#FF6A2A' : '#6E6D6A');
    g.querySelectorAll('line').forEach((l) => l.setAttribute('stroke', isSel ? '#FF6A2A' : '#6E6D6A'));
  });
  $('#gearCogLabel').textContent = `${t} t`;

  const ratio = FRONT[0] / t;
  $('#ratioValue').textContent = ratio.toFixed(2);

  // The cassette must turn faster as the cog gets smaller — same chain speed.
  const ringTime = 3.4;
  const cogTime = ringTime * ratio;
  const ringSpin = $('#chainringSpin'), cogSpin = $('#cassetteSpin');
  if (!REDUCED.matches) {
    ringSpin.style.animationDuration = ringTime + 's';
    cogSpin.style.animationDuration = cogTime + 's';
  }

  const wheelCirc = 2.107; // metres per revolution, 700 x 28
  const body = $('#gearMath');
  body.replaceChildren();
  for (const cadence of [80, 95, 110]) {
    const tr = document.createElement('tr');
    const speed = (cadence * ratio * wheelCirc * 60) / 1000;
    tr.innerHTML =
      `<th scope="row">${cadence} rpm</th><td>${speed.toFixed(1)} km/h</td><td>${ratio.toFixed(2)} turns</td>`;
    body.appendChild(tr);
  }
}

/* ------------------------------------------------------------
   4. Route + elevation
   ------------------------------------------------------------ */

const ELEV = [4, 9, 6, 18, 41, 22, 13, 58, 96, 64, 30, 44, 21, 12, 8, 16, 35, 12, 6, 3];

function buildRoute() {
  const grid = $('.route-grid', $('#routeSvg'));
  for (let x = 60; x <= 900; x += 60) {
    el('line', { x1: x, y1: 20, x2: x, y2: 430 }, grid);
  }
  for (let y = 40; y <= 420; y += 60) {
    el('line', { x1: 40, y1: y, x2: 920, y2: y }, grid);
  }

  const marks = $('#routeMarks');
  const nodes = [
    [120, 372, 'WORKSHOP'],
    [470, 118, 'RESERVOIR +610 m'],
    [792, 300, 'QUARRY'],
    [470, 396, 'RETURN'],
  ];
  for (const [x, y, label] of nodes) {
    el('rect', { x: x - 6, y: y - 6, width: 12, height: 12, class: 'route-node' }, marks);
    el('text', { x: x + 14, y: y + 5, class: 'route-node-label' }, marks).textContent = label;
  }

  // Elevation profile
  const p = $('#profileSvg');
  p.replaceChildren();
  const w = 520, h = 150, max = Math.max(...ELEV);
  const pts = ELEV.map((v, i) => {
    const x = (i / (ELEV.length - 1)) * w;
    const y = h - 12 - (v / max) * (h - 30);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  el('polygon', { class: 'profile-fill', points: `0,${h} ${pts.join(' ')} ${w},${h}` }, p);
  el('polyline', { class: 'profile-line', points: pts.join(' ') }, p);
  const peak = el('text', {
    x: (10 / (ELEV.length - 1)) * w, y: h - 12 - (max / max) * (h - 30) - 8,
    fill: '#FF6A2A', 'font-family': 'var(--mono)', 'font-size': 11, 'text-anchor': 'middle',
  }, p);
  peak.textContent = '610 m';
}

/* ------------------------------------------------------------
   5. Counters
   ------------------------------------------------------------ */

function runCounters() {
  const nodes = $$('[data-count]');
  if (REDUCED.matches) {
    nodes.forEach((n) => { n.textContent = Number(n.dataset.count).toLocaleString('en-US') + (n.dataset.suffix || ''); });
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      const node = e.target;
      const to = Number(node.dataset.count);
      const suffix = node.dataset.suffix || '';
      const dur = 1400;
      const start = performance.now();
      const tick = (now) => {
        const p = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        node.textContent = Math.round(to * eased).toLocaleString('en-US') + suffix;
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, { threshold: 0.4 });
  nodes.forEach((n) => io.observe(n));
}

/* ------------------------------------------------------------
   6. Drafting-grid parallax
   ------------------------------------------------------------ */

function bindParallax() {
  if (REDUCED.matches) return;
  const layers = $$('.gridfield-layer');
  let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;

  const loop = () => {
    cx += (tx - cx) * 0.08;
    cy += (ty - cy) * 0.08;
    layers.forEach((l) => {
      const d = Number(l.dataset.depth);
      l.style.transform = `translate3d(${(cx * d * 100).toFixed(2)}px, ${(cy * d * 100).toFixed(2)}px, 0)`;
    });
    if (Math.abs(tx - cx) > 0.0005 || Math.abs(ty - cy) > 0.0005) {
      raf = requestAnimationFrame(loop);
    } else {
      raf = 0;
    }
  };

  const onMove = (e) => {
    tx = e.clientX / window.innerWidth - 0.5;
    ty = e.clientY / window.innerHeight - 0.5;
    if (!raf) raf = requestAnimationFrame(loop);
  };
  window.addEventListener('pointermove', onMove, { passive: true });
}

/* ------------------------------------------------------------
   7. Wiring
   ------------------------------------------------------------ */

const CONFIG = { size: 'M', material: 'steel', finish: 'raw', wheels: 'mid', group: 'mech', cog: 17 };

let f_WHEEL = 350;

function setSize(size) {
  CONFIG.size = size;
  const f = frameFor(size);
  DRAW.frame = f;
  updateAssembly();
  $$('.size-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.size === size)));
  $$('#geoBody tr').forEach((tr) => tr.classList.toggle('is-current', tr.dataset.size === size));
  $('#fSize').value = size === 'XL' ? 'XL' : size;
  drawPreview();
  renderPrice();
}

function buildGeoTable() {
  const body = $('#geoBody');
  body.replaceChildren();
  for (const [size, s] of Object.entries(SIZES)) {
    const tr = document.createElement('tr');
    tr.dataset.size = size;
    tr.innerHTML =
      `<th scope="row">${size}</th><td>${s.stack}</td><td>${s.reach}</td>` +
      `<td>${s.wheelbase}</td><td>${s.chainstay}</td><td>${s.head}</td><td>${s.rider} cm</td>`;
    body.appendChild(tr);
  }
}

function showSpec(id) {
  const comp = COMPONENTS[id];
  const ex = EXPLODE[id];
  $$('.part').forEach((p) => p.classList.toggle('is-active', p.dataset.part === id));
  $('#specCode').textContent = `${comp.code} · COMPONENT ${ex.label}`;
  $('#specTitle').textContent = comp.name;
  $('#specMat').textContent = comp.material;
  const list = $('#specList');
  list.replaceChildren();
  for (const [k, v] of comp.rows) {
    const div = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = v;
    div.append(dt, dd);
    list.appendChild(div);
  }
  $('#specPrice').textContent = comp.price ? `Option · ${money(comp.price)}` : 'Included in the frame';
  const panel = $('#specPanel');
  panel.classList.remove('flash');
  void panel.offsetWidth;
  panel.classList.add('flash');
}

function showAssemblySpec() {
  $$('.part').forEach((p) => p.classList.remove('is-active'));
  $('#specCode').textContent = 'VT-07 · ASSEMBLY';
  $('#specTitle').textContent = 'Full assembly';
  $('#specMat').textContent = 'Select a component on the drawing to read its material and specification.';
  const list = $('#specList');
  list.replaceChildren();
  const rows = [
    ['Sizes in build', 'S · M · L · XL'],
    ['Angles', '72.0° head · 73.5° seat'],
    ['Lead time', '94 days'],
  ];
  for (const [k, v] of rows) {
    const div = document.createElement('div');
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    div.append(dt, dd);
    list.appendChild(div);
  }
  $('#specPrice').textContent = `From ${money(PRICE.base)}`;
}

function bindPartEvents() {
  $$('.part').forEach((p) => {
    const id = p.dataset.part;
    p.addEventListener('mouseenter', () => showSpec(id));
    p.addEventListener('focus', () => showSpec(id));
    p.addEventListener('click', () => showSpec(id));
    p.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showSpec(id); }
    });
  });
}

function bindControls() {
  $$('.size-btn').forEach((b) => b.addEventListener('click', () => setSize(b.dataset.size)));

  $$('.opt-row').forEach((row) => {
    const key = row.dataset.opt;
    row.addEventListener('click', (e) => {
      const btn = e.target.closest('.opt-btn');
      if (!btn) return;
      $$('.opt-btn', row).forEach((b) => b.setAttribute('aria-checked', String(b === btn)));
      CONFIG[key] = btn.dataset.value;
      if (key === 'size') setSize(btn.dataset.value);
      else { drawPreview(); renderPrice(); }
    });
  });

  $('#specPanel').addEventListener('click', (e) => {
    if (e.target.closest('.specpanel-link')) return;
  });

  // Fitting form — validates and keeps the text locally. Sends nothing.
  const form = $('#fitForm');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    let ok = true;
    for (const field of $$('.field', form)) {
      const input = $('input, select, textarea', field);
      const good = input.checkValidity();
      field.classList.toggle('has-error', !good);
      if (!good && ok) { input.focus(); ok = false; }
    }
    if (!ok) {
      $('#formStatus').textContent = 'Check the highlighted fields.';
      return;
    }
    const payload = {
      name: $('#fName').value.trim(),
      email: $('#fEmail').value.trim(),
      size: $('#fSize').value,
      note: $('#fNote').value.trim(),
    };
    try {
      localStorage.setItem('vanta.fitting.request', JSON.stringify(payload));
    } catch { /* private mode — the confirmation still stands */ }
    $('#formStatus').textContent =
      'Held on this device only. Nothing left your browser — call the workshop to actually book.';
    form.reset();
  });
}

function bindReveals() {
  if (REDUCED.matches || !('IntersectionObserver' in window)) return;
  const targets = $$('.sheet-head, .sheet-lede, .geo-table-wrap, .sheet-notes, .docket-head, .config-controls, .config-preview, .console-fig, .console-strip, .console-lower, .route-map, .route-table, .profile, .ledger-margin, .weeks, .record-strip, .record-bars, .record-table-wrap, .house-head, .fit-form, .hero-figures');
  targets.forEach((t) => t.classList.add('reveal'));
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      io.unobserve(e.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
  targets.forEach((t) => io.observe(t));
}

function bindRouteDraw() {
  const map = $('.route-map');
  if (!('IntersectionObserver' in window)) { map.classList.add('is-drawn'); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-drawn');
      io.unobserve(e.target);
    });
  }, { threshold: 0.3 });
  io.observe(map);
}

/* ------------------------------------------------------------
   8. Boot
   ------------------------------------------------------------ */

function init() {
  DRAW.frameSvg = $('#frameSvg');
  f_WHEEL = frameFor('M').wheelR;

  buildGeoTable();
  buildGearing();
  buildRoute();
  buildAssembly();
  setSize('M');
  showAssemblySpec();
  selectCog(CONFIG.cog);
  bindControls();
  bindReveals();
  bindRouteDraw();
  runCounters();
  bindParallax();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}