// ═══════════════════════════════════════════════════════════════
// MIEL MARKET — behaviour
//
//   1. the awning follows the pointer like fabric  (signature)
//   2. clicking the storefront opens the market
//   3. produce bounces, the basket prints a receipt
//   4. the opening-hours clock turns
//   5. seasonal mode swaps the produce illustrations
//   6. the footer is a grocery receipt, nav and all
//
// No dependencies, no build. Every illustration is drawn here.
// ═══════════════════════════════════════════════════════════════

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const INK = '#3B2B24';
const HONEY = '#F2B94B';
const TOMATO = '#E65E4C';
const MINT = '#A8D8B0';
const CREAM = '#FFF6E6';
const BERRY = '#9B4963';
const PAPER = '#FFFCF3';

/* ───────────────────────────────────────────────────────────────
   ART — every crate of produce, drawn as inline SVG.
   ─────────────────────────────────────────────────────────────── */

const k = (w = 4, c = INK, fill = 'none') =>
  `fill="${fill}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

const art = (inner) =>
  `<svg viewBox="0 0 120 120" focusable="false" aria-hidden="true">${inner}</svg>`;

const blossom = (cx, cy, r, colour) => {
  let out = '';
  for (let i = 0; i < 5; i += 1) {
    const a = (Math.PI * 2 * i) / 5 - Math.PI / 2;
    out += `<circle cx="${(cx + Math.cos(a) * r * 0.72).toFixed(1)}" cy="${(cy + Math.sin(a) * r * 0.72).toFixed(1)}" r="${(r * 0.56).toFixed(1)}" ${k(3, INK, colour)}/>`;
  }
  return out + `<circle cx="${cx}" cy="${cy}" r="${(r * 0.42).toFixed(1)}" ${k(3, INK, HONEY)}/>`;
};

const ART = {
  tomato: art(`
    <circle cx="60" cy="68" r="30" ${k(4, INK, TOMATO)}/>
    <path d="M60 42V26M60 42l15-9M60 42l-15-9" ${k(6, MINT)}/>
    <path d="M46 56q-7 9-3 18" ${k(5, CREAM)}/>`),

  peach: art(`
    <path d="M60 92c-23 0-33-14-33-29s13-31 33-31 33 16 33 31-10 29-33 29z" ${k(4, INK, TOMATO)}/>
    <path d="M60 34v56" stroke="${INK}" stroke-width="2.4" opacity=".35" stroke-linecap="round"/>
    <path d="M60 34c0-9 1-15 3-19" ${k(5, INK)}/>
    <path d="M64 22q15-11 26-3-11 13-26 3z" ${k(3, INK, MINT)}/>
    <path d="M45 50q-6 8-3 17" ${k(5, CREAM)}/>`),

  corn: art(`
    <g stroke="${INK}" stroke-width="11" stroke-linecap="round">
      <path d="M60 100V40"/>
    </g>
    <path d="M40 44h40a8 8 0 0 1 8 8v40a8 8 0 0 1-8 8H40a8 8 0 0 1-8-8V52a8 8 0 0 1 8-8z" ${k(4, INK, HONEY)}/>
    <g fill="${INK}" opacity=".38">
      <circle cx="46" cy="62" r="3.4"/><circle cx="60" cy="62" r="3.4"/><circle cx="74" cy="62" r="3.4"/>
      <circle cx="46" cy="76" r="3.4"/><circle cx="60" cy="76" r="3.4"/><circle cx="74" cy="76" r="3.4"/>
      <circle cx="46" cy="90" r="3.4"/><circle cx="60" cy="90" r="3.4"/><circle cx="74" cy="90" r="3.4"/>
    </g>
    <path d="M32 100c-6-20 2-34 12-40-4 14-2 30 6 40z" ${k(3, INK, MINT)}/>
    <path d="M88 100c6-20-2-34-12-40 4 14 2 30-6 40z" ${k(3, INK, MINT)}/>
    <path d="M60 40V26" ${k(6, MINT)}/>`),

  strawberry: art(`
    <path d="M60 98C38 89 28 75 28 61c0-15 15-25 32-25s32 10 32 25c0 14-10 28-32 37z" ${k(4, INK, TOMATO)}/>
    <path d="M32 42l14 7M60 32v13M88 42l-14 7" ${k(6, MINT)}/>
    <g fill="${CREAM}">
      <circle cx="48" cy="58" r="2.6"/><circle cx="72" cy="58" r="2.6"/><circle cx="60" cy="72" r="2.6"/>
      <circle cx="46" cy="76" r="2.6"/><circle cx="74" cy="76" r="2.6"/><circle cx="60" cy="88" r="2.6"/>
    </g>`),

  radish: art(`
    <path d="M60 40c-9-13-5-25 0-30 5 5 9 17 0 30z" ${k(3, INK, MINT)}/>
    <path d="M60 40c-11-9-19-8-23-3 8 5 17 5 23 3zM60 40c11-9 19-8 23-3-8 5-17 5-23 3z" ${k(3, INK, MINT)}/>
    <circle cx="60" cy="66" r="26" ${k(4, INK, CREAM)}/>
    <path d="M60 92c-2 11-9 17-16 19 9 2 16-3 18-10" ${k(3, INK)}/>
    <path d="M46 56q-6 8-3 17" ${k(5, BERRY)}/>`),

  asparagus: art(`
    <g stroke="${MINT}" stroke-width="11" stroke-linecap="round">
      <path d="M42 104V50"/><path d="M60 104V36"/><path d="M78 104V56"/>
    </g>
    <g stroke="${INK}" stroke-width="11" stroke-linecap="round">
      <path d="M42 48V34"/><path d="M60 34V20"/><path d="M78 54V40"/>
    </g>
    <rect x="32" y="72" width="56" height="13" rx="6" ${k(3, INK, BERRY)}/>`),

  eggs: art(`
    <path d="M42 84c-12 0-21-10-21-23 0-15 11-31 22-31s21 16 21 31c0 13-9 23-22 23z" ${k(4, INK, CREAM)}/>
    <path d="M80 84c-10 0-18-9-18-20 0-13 9-27 18-27s18 14 18 27c0 11-8 20-18 20z" ${k(4, INK, '#FFFDF7')}/>
    <path d="M20 90h80a40 40 0 0 1-80 0z" ${k(4, INK, MINT)}/>`),

  blossom: art(`
    <path d="M22 102q28-8 44-38" ${k(4, INK)}/>
    ${blossom(70, 44, 13, BERRY)}
    ${blossom(46, 70, 10, CREAM)}
    ${blossom(90, 66, 9, TOMATO)}
    <path d="M44 92q-14-2-18 6 12 6 18-6z" ${k(3, INK, MINT)}/>`),

  preserve: art(`
    <rect x="28" y="30" width="64" height="17" rx="6" ${k(4, INK, TOMATO)}/>
    <path d="M34 47h52v46a11 11 0 0 1-11 11H45a11 11 0 0 1-11-11z" ${k(4, INK, BERRY)}/>
    <rect x="42" y="60" width="36" height="28" rx="4" ${k(3, INK, CREAM)}/>
    ${blossom(60, 74, 9, TOMATO)}`),

  pumpkin: art(`
    <ellipse cx="60" cy="70" rx="36" ry="29" ${k(4, INK, HONEY)}/>
    <path d="M60 42c-9 8-9 50 0 57M60 42c9 8 9 50 0 57" stroke="${INK}" stroke-width="3" opacity=".45" fill="none"/>
    <path d="M60 42V28q0-8 9-9" ${k(5, INK)}/>
    <path d="M70 24q14-6 20 2-12 8-20-2z" ${k(3, INK, MINT)}/>`),

  apple: art(`
    <path d="M60 36c8-6 23-4 29 7 8 15 2 45-15 55-8 5-14 2-14 2s-6 3-14-2c-17-10-23-40-15-55 6-11 21-13 29-7z" ${k(4, INK, BERRY)}/>
    <path d="M60 36c0-9 2-15 6-19" ${k(5, INK)}/>
    <path d="M66 24q15-10 25-2-11 12-25 2z" ${k(3, INK, MINT)}/>
    <path d="M44 52q-6 9-3 18" ${k(5, CREAM)}/>`),

  mushroom: art(`
    <path d="M22 62a38 38 0 0 1 76 0z" ${k(4, INK, BERRY)}/>
    <path d="M50 62h20v24a10 10 0 0 1-20 0z" ${k(4, INK, CREAM)}/>
    <g fill="${CREAM}">
      <circle cx="42" cy="52" r="5"/><circle cx="62" cy="46" r="4"/><circle cx="78" cy="56" r="4.5"/>
    </g>`),

  honeyjar: art(`
    <rect x="26" y="28" width="68" height="18" rx="6" ${k(4, INK, TOMATO)}/>
    <path d="M32 46h56v48a11 11 0 0 1-11 11H43a11 11 0 0 1-11-11z" ${k(4, INK, HONEY)}/>
    <rect x="42" y="60" width="36" height="28" rx="4" ${k(3, INK, CREAM)}/>
    ${blossom(60, 74, 9, HONEY)}`),

  lemon: art(`
    <g transform="rotate(-16 60 66)">
      <path d="M26 66a34 24 0 0 1 68 0 34 24 0 0 1-68 0z" ${k(4, INK, HONEY)}/>
      <path d="M94 58q8-6 10 4M26 74q-8 6-10-4" ${k(4, INK)}/>
    </g>
    <path d="M60 40q15-13 26-5-11 13-26 5z" ${k(3, INK, MINT)}/>`),

  kale: art(`
    <path d="M60 102C36 98 20 76 25 53c4-19 22-31 35-29 13-2 31 10 35 29 5 23-11 45-35 49z" ${k(4, INK, MINT)}/>
    <path d="M60 24v78M38 42l22 24M82 42L60 66" stroke="${CREAM}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`),

  loaf: art(`
    <path d="M14 68c0-19 21-32 46-32s46 13 46 32v20a9 9 0 0 1-9 9H23a9 9 0 0 1-9-9z" ${k(4, INK, HONEY)}/>
    <path d="M40 48l13 15M64 46l13 15" stroke="${CREAM}" stroke-width="5.5" stroke-linecap="round" fill="none"/>
    <path d="M14 80h92" ${k(3, INK)}/>`),

  beans: art(`
    <rect x="30" y="34" width="60" height="11" rx="5" ${k(3, INK, BERRY)}/>
    <path d="M34 45h52v56a9 9 0 0 1-9 9H43a9 9 0 0 1-9-9z" ${k(4, INK, MINT)}/>
    <rect x="34" y="58" width="52" height="24" ${k(3, INK, CREAM)}/>
    <g fill="${HONEY}" stroke="${INK}" stroke-width="2.5">
      <ellipse cx="50" cy="78" rx="9" ry="5"/><ellipse cx="70" cy="76" rx="9" ry="5"/><ellipse cx="60" cy="90" rx="9" ry="5"/>
    </g>`),

  onion: art(`
    <path d="M60 42c19 0 29 15 29 30s-13 34-29 34-29-19-29-34 10-30 29-30z" ${k(4, INK, HONEY)}/>
    <path d="M50 44c-7 17-7 45 0 58M70 44c7 17 7 45 0 58" stroke="${INK}" stroke-width="3" opacity=".4" fill="none"/>
    <path d="M60 42V26" ${k(6, MINT)}/>
    <path d="M48 56q-5 8-3 16" ${k(5, CREAM)}/>`),
};

/* ───────────────────────────────────────────────────────────────
   THE SEASONS
   ─────────────────────────────────────────────────────────────── */

const AISLES = [
  { id: 'fruitveg', label: 'Fruit & Veg' },
  { id: 'pantry', label: 'Pantry' },
  { id: 'bakery', label: 'Bakery' },
  { id: 'flowers', label: 'Flowers' },
  { id: 'dairy', label: 'Dairy & Eggs' },
  { id: 'honey', label: 'Honey' },
];

const SEASONS = {
  spring: {
    label: 'Spring',
    note: 'Spring is short here — first outdoor radishes, bundles of asparagus, and eggs from the Oram road.',
    items: [
      { id: 'radish', name: 'Breakfast Radish', unit: 'per bunch', price: 3.4, stall: 'Oram Road Allotment', aisle: 'fruitveg' },
      { id: 'asparagus', name: 'Asparagus, pencil', unit: 'per bunch', price: 5.25, stall: 'Hallow Fields', aisle: 'fruitveg' },
      { id: 'eggs', name: 'Speckled Hen Eggs', unit: 'per half dozen', price: 4.6, stall: 'Fenwick Brow', aisle: 'dairy' },
      { id: 'blossom', name: 'Blossom, cut short', unit: 'per bunch', price: 6.0, stall: 'Miel counter', aisle: 'flowers' },
    ],
  },
  summer: {
    label: 'Summer',
    note: 'Everything at once and nothing keeps: tomatoes that still smell of the crate, early peaches, sweetcorn picked at six.',
    items: [
      { id: 'tomato', name: 'Heirloom Tomato', unit: 'per lb', price: 4.2, stall: "Frayne's Allotment", aisle: 'fruitveg' },
      { id: 'peach', name: 'Early Peach', unit: 'per lb', price: 5.8, stall: 'Sowerby Hill', aisle: 'fruitveg' },
      { id: 'corn', name: 'Sweetcorn', unit: 'per two', price: 2.95, stall: 'Hallow Fields', aisle: 'fruitveg' },
      { id: 'preserve', name: 'Apricot Preserve', unit: '340g jar', price: 7.5, stall: 'Mrs. Alvarez', aisle: 'pantry' },
    ],
  },
  autumn: {
    label: 'Autumn',
    note: 'Preserves weather. Pumpkins, the last sour apples off the old tree, and the week we all take a jar of somebody’s honey home.',
    items: [
      { id: 'pumpkin', name: 'Miel Pumpkin', unit: 'each', price: 3.9, stall: 'Oram Road Allotment', aisle: 'fruitveg' },
      { id: 'apple', name: 'Ashmead’s Kernel', unit: 'per lb', price: 3.15, stall: 'Old Tree, Fig Row', aisle: 'fruitveg' },
      { id: 'mushroom', name: 'Field Mushroom', unit: 'per lb', price: 9.4, stall: 'Coppice Wood', aisle: 'fruitveg' },
      { id: 'honeyjar', name: 'Raw Honey, small jar', unit: '340g', price: 12.0, stall: 'Hive 4, Lindley Lane', aisle: 'honey' },
    ],
  },
  winter: {
    label: 'Winter',
    note: 'Short list, long shelf life. Lemons, kale that stands up to the cold, and bread that keeps four days if you leave it alone.',
    items: [
      { id: 'lemon', name: 'Meyer Lemon', unit: 'each', price: 0.9, stall: 'Sowerby Hill', aisle: 'fruitveg' },
      { id: 'kale', name: 'Cavolo Nero', unit: 'per bunch', price: 2.75, stall: 'Fenwick Brow', aisle: 'fruitveg' },
      { id: 'loaf', name: 'Sourdough, plain', unit: 'per loaf', price: 6.8, stall: 'The Bakehouse, 5am', aisle: 'bakery' },
      { id: 'beans', name: 'Butter Beans, dried', unit: '500g tin', price: 3.35, stall: 'Pantry shelf 2', aisle: 'pantry' },
    ],
  },
};

const money = (n) => `$${n.toFixed(2)}`;

/* ───────────────────────────────────────────────────────────────
   THE SHELVES — render a season, filter by aisle
   ─────────────────────────────────────────────────────────────── */

const shelves = $('#shelves');
const grid = $('#shelfGrid');
const marketBody = $('#marketBody');
const countLine = $('#shelfCount');
const live = $('#live');

let season = 'spring';
let filter = 'all';

const aisleLabel = (id) => (AISLES.find((a) => a.id === id) || {}).label || id;
const aisleNo = (id) => pad2(AISLES.findIndex((a) => a.id === id) + 1);
const pad2 = (n) => String(n).padStart(2, '0');

function shelfCard(item, i) {
  const li = document.createElement('li');
  li.className = 'shelf';
  li.dataset.aisle = item.aisle;
  li.dataset.id = item.id;
  li.style.setProperty('--pop', i);
  li.innerHTML = `
    <div class="shelf__art">${ART[item.id] || ''}</div>
    <p class="tag">${money(item.price)}</p>
    <h3 class="shelf__name">${item.name}</h3>
    <p class="shelf__unit">${item.unit} &middot; aisle ${aisleNo(item.aisle)}</p>
    <p class="shelf__stall">${item.stall}</p>
    <button class="btn btn--berry shelf__btn" type="button"
      data-add="${item.id}" data-name="${item.name}" data-price="${item.price}">Add to basket</button>`;
  return li;
}

function renderShelves() {
  const data = SEASONS[season];
  grid.replaceChildren(...data.items.map(shelfCard));
  $('#seasonNote').textContent = data.note;
  applyFilter();
}

function applyFilter() {
  const items = SEASONS[season].items;
  let shown = 0;
  $$('.shelf', grid).forEach((card) => {
    const match = filter === 'all' || card.dataset.aisle === filter;
    card.hidden = !match;
    if (match) shown += 1;
  });
  countLine.textContent = shown
    ? `${shown} ${shown === 1 ? 'thing' : 'things'} on the shelves · ${filter === 'all' ? 'all aisles' : aisleLabel(filter)}`
    : `Nothing from ${aisleLabel(filter)} this week — try another aisle.`;
}

/* filter chips, one per aisle plus All */
const chips = $('#filterChips');
AISLES.forEach((a) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip';
  b.dataset.filter = a.id;
  b.textContent = a.label;
  b.setAttribute('aria-pressed', 'false');
  chips.append(b);
});

function setFilter(id, { scroll = false } = {}) {
  filter = id;
  $$('.chip', chips).forEach((c) => {
    const on = c.dataset.filter === id;
    c.classList.toggle('is-on', on);
    c.setAttribute('aria-pressed', String(on));
  });
  $$('.aisle').forEach((a) => a.setAttribute('aria-pressed', String(a.dataset.aisle === id)));
  applyFilter();
  if (scroll) shelves.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
}

chips.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  setFilter(chip.dataset.filter);
  if (!marketOpen) openMarket({ scroll: false });
});

$$('.aisle').forEach((btn) => {
  btn.setAttribute('aria-pressed', 'false');
  btn.addEventListener('click', () => {
    setFilter(btn.dataset.aisle);
    openMarket({ scroll: true });
    say(`${aisleLabel(btn.dataset.aisle)} — narrowing the shelves.`);
  });
});

$('#seasonBtns').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-season]');
  if (!btn || btn.dataset.season === season) return;
  season = btn.dataset.season;
  $$('#seasonBtns button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
  renderShelves();
  say(`${SEASONS[season].label} shelves — ${SEASONS[season].items.length} things in today.`);
});

/* ───────────────────────────────────────────────────────────────
   THE BASKET — the receipt that prints itself
   ─────────────────────────────────────────────────────────────── */

const basket = new Map();
const slipLines = $('#slipLines');
const slipTotal = $('#slipTotal');
const slipFoot = $('#slipFoot');
const emptyBtn = $('#emptyBtn');
const basketCount = $('#basketCount');
const basketBtn = $('#basketBtn');

const USUAL = [
  { id: 'usual-honey', name: 'Raw Honey, small jar', price: 12.0 },
  { id: 'usual-loaf', name: 'Sourdough, plain', price: 6.8 },
  { id: 'usual-greens', name: 'Greens, whatever looks happiest', price: 4.25 },
];

function addToBasket(id, name, price, { bounce = true } = {}) {
  const line = basket.get(id);
  if (line) line.qty += 1;
  else basket.set(id, { name, price, qty: 1 });

  if (bounce && !reduceMotion.matches) {
    const card = $(`.shelf[data-id="${id}"]`, grid);
    if (card) {
      card.classList.add('is-bought');
      card.querySelector('.shelf__art')?.animate?.(
        [{ transform: 'translateY(-10px) scale(1.05,.95)' }, { transform: 'none' }],
        { duration: 380, easing: 'cubic-bezier(.3,1.4,.5,1)' }
      );
    }
  }
  renderSlip();
  basketBtn.classList.remove('is-bumped');
  void basketBtn.offsetWidth;
  basketBtn.classList.add('is-bumped');
}

function removeFromBasket(id) {
  const line = basket.get(id);
  if (!line) return;
  if (line.qty > 1) line.qty -= 1;
  else basket.delete(id);
  renderSlip();
}

let announced = false;

function renderSlip() {
  const entries = [...basket.entries()];
  const total = entries.reduce((sum, [, l]) => sum + l.price * l.qty, 0);
  const count = entries.reduce((sum, [, l]) => sum + l.qty, 0);

  slipLines.replaceChildren(...entries.map(([id, l]) => {
    const li = document.createElement('li');
    li.innerHTML = `
      <span class="slip__qty">${l.qty}×</span>
      <span class="slip__name">${l.name}</span>
      <span class="slip__dots" aria-hidden="true"></span>
      <span class="slip__sum">${money(l.price * l.qty)}</span>`;
    const drop = document.createElement('button');
    drop.type = 'button';
    drop.className = 'slip__drop';
    drop.textContent = '×';
    drop.setAttribute('aria-label', `Take one ${l.name} out of the basket`);
    drop.addEventListener('click', () => removeFromBasket(id));
    li.append(drop);
    return li;
  }));

  slipTotal.textContent = money(total);
  basketCount.textContent = count;
  basketBtn.setAttribute('aria-label', `Basket, ${count} ${count === 1 ? 'item' : 'items'}`);
  emptyBtn.hidden = count === 0;
  slipFoot.textContent = count
    ? 'Carried home in your own bag. Feet get five percent off.'
    : 'Nothing in the basket yet. The little honey is on aisle 6.';
  if (announced) say(count ? `${count} ${count === 1 ? 'item' : 'items'} in the basket, ${money(total)}.` : 'Basket emptied.');
}

grid.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-add]');
  if (!btn) return;
  addToBasket(btn.dataset.add, btn.dataset.name, Number(btn.dataset.price));
});

emptyBtn.addEventListener('click', () => { basket.clear(); renderSlip(); });

$('#usualBtn').addEventListener('click', () => {
  USUAL.forEach((item, i) => {
    setTimeout(() => addToBasket(item.id, item.name, item.price, { bounce: false }), i * 130);
  });
  say('Added your usual.');
});

basketBtn.addEventListener('click', () => {
  $('#counter').scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
});

function say(message) {
  if (live) live.textContent = message;
}

/* ───────────────────────────────────────────────────────────────
   OPENING THE MARKET — shutters up, awning lifts, doors swing
   ─────────────────────────────────────────────────────────────── */

const storefront = $('#storefront');
const doorHit = $('#doorHit');
const shutter = $('#shutter');
let marketOpen = false;

function openMarket({ scroll = true, focus = true } = {}) {
  if (marketOpen) {
    if (scroll) shelves.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
    return;
  }
  marketOpen = true;

  storefront.classList.add('is-open');
  doorHit.setAttribute('aria-expanded', 'true');
  doorHit.setAttribute('aria-label', 'The market is open');

  shelves.classList.remove('is-shut');
  shelves.classList.add('is-open');
  marketBody.removeAttribute('inert');
  shutter.setAttribute('aria-hidden', 'true');
  shutter.setAttribute('inert', '');

  if (scroll) {
    shelves.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
  }
  if (focus && !scroll) $('.shelf__btn', grid)?.focus({ preventScroll: true });
  say('The market is open. Today’s shelves are in.');
}

function shutMarket() {
  if (!marketOpen) return;
  marketOpen = false;
  storefront.classList.remove('is-open');
  doorHit.setAttribute('aria-expanded', 'false');
  doorHit.setAttribute('aria-label', 'Open the market');
  shelves.classList.add('is-shut');
  shelves.classList.remove('is-open');
  marketBody.setAttribute('inert', '');
  shutter.removeAttribute('aria-hidden');
  shutter.removeAttribute('inert');
  shutter.querySelector('button')?.focus({ preventScroll: true });
  say('Shuttered.');
}

doorHit.addEventListener('click', () => { openMarket({ scroll: true, focus: false }); });
shutter.addEventListener('click', (e) => { if (e.target.closest('[data-open-market]')) openMarket({ scroll: false }); });
$('#shutBtn').addEventListener('click', shutMarket);

/* ───────────────────────────────────────────────────────────────
   THE AWNING — nine panels of fabric that follow the pointer
   ─────────────────────────────────────────────────────────────── */

const hero = $('.hero');
const stripes = $$('.awning__stripe');
const n = stripes.length;

const cloth = stripes.map(() => ({ lift: 0, skew: 0 }));
let pointer = { active: false, x: 0.5, y: 0.5, speed: 0 };
let impulse = 0;
let lastX = null;

hero.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  const box = storefront.getBoundingClientRect();
  const nx = (e.clientX - box.left) / box.width;
  const ny = (e.clientY - box.top) / box.height;
  if (lastX !== null) impulse = Math.min(14, impulse + Math.abs(nx - lastX) * 90);
  lastX = nx;
  pointer = { active: true, x: nx, y: ny, speed: 0 };
});

hero.addEventListener('pointerleave', () => { pointer.active = false; lastX = null; });

function clothFrame(t) {
  const sway = reduceMotion.matches || !marketOpen ? 0 : 1;
  const centre = pointer.x * (n - 1);

  for (let i = 0; i < n; i += 1) {
    const dx = (i - centre);
    const near = Math.exp(-(dx * dx) / (2 * 1.05 * 1.05));
    const drag = pointer.active ? -(pointer.y - 0.42) * 30 * (0.22 + 0.78 * near) : 0;
    const wave = Math.sin(t * 0.0072 - i * 0.55) * 2.1 * sway;
    const wobble = Math.sin(t * 0.011 - i * 0.42) * impulse;
    const tilt = pointer.active ? Math.max(-7, Math.min(7, -dx * 2.1)) * (0.35 + 0.65 * near) : 0;

    cloth[i].lift += (drag + wave + wobble - cloth[i].lift) * 0.16;
    cloth[i].skew += (tilt + Math.sin(t * 0.0016 - i * 0.3) * 0.5 * sway - cloth[i].skew) * 0.14;

    const s = stripes[i];
    s.style.setProperty('--lift', `${cloth[i].lift.toFixed(2)}px`);
    s.style.setProperty('--skew', `${cloth[i].skew.toFixed(2)}deg`);
  }
  impulse *= 0.9;
}

let running = false;
function runCloth(t) {
  clothFrame(t);
  if (running) requestAnimationFrame(runCloth);
}

if (!reduceMotion.matches) {
  const io = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !running) {
      running = true;
      requestAnimationFrame(runCloth);
    } else if (!entry.isIntersecting && running) {
      running = false;
    }
  }, { threshold: 0.05 });
  io.observe(storefront);
} else {
  clothFrame(0);
}

/* ───────────────────────────────────────────────────────────────
   THE CLOCK — opening hours, drawn as a turning shop clock
   ─────────────────────────────────────────────────────────────── */

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const OPEN = { 0: [480, 1080], 1: [420, 1200], 2: [420, 1200], 3: [420, 1200], 4: [420, 1200], 5: [420, 1200], 6: [450, 1200] };
const BREAD_BREAK = { day: 2, from: 840, to: 900 };
const pad = (n) => String(n).padStart(2, '0');
const stamp = (mins) => `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;

function nextOpening(day, mins) {
  if (mins < OPEN[day][0]) return { day, at: OPEN[day][0] };
  const tomorrow = (day + 1) % 7;
  return { day: tomorrow, at: OPEN[tomorrow][0] };
}

function tickClock() {
  const now = new Date();
  const day = now.getDay();
  const mins = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const [from, to] = OPEN[day];
  const onBreak = day === BREAD_BREAK.day && mins >= BREAD_BREAK.from && mins < BREAD_BREAK.to;
  const isOpen = mins >= from && mins < to && !onBreak;
  $('#handHour').style.setProperty('--deg', `${(mins / 720) * 360}deg`);
  $('#handMin').style.setProperty('--deg', `${(mins / 60) * 360}deg`);
  $('#handSec').style.setProperty('--sec', `${(now.getSeconds() / 60) * 360}deg`);
  $('#clockNow').textContent = `${DAYS[day]} · ${pad(now.getHours())}:${pad(now.getMinutes())}`;

  const pill = $('#statusPill');
  if (onBreak) {
    pill.textContent = 'Shut while the bread comes — back at 15:00';
    pill.classList.add('is-shut');
  } else if (isOpen) {
    pill.textContent = mins > to - 30 ? `Open — ${Math.max(1, Math.round((to - mins) / 5))} minutes to closing` : `Open now, till ${stamp(to)}`;
    pill.classList.remove('is-shut');
  } else {
    const next = nextOpening(day, mins);
    pill.textContent = `Shuttered — opens ${next.day === day ? 'today' : DAYS[next.day]} at ${stamp(next.at)}`;
    pill.classList.add('is-shut');
  }
}

tickClock();
setInterval(tickClock, 20000);

/* ───────────────────────────────────────────────────────────────
   THE RECEIPT FOOTER — torn paper and a barcode
   ─────────────────────────────────────────────────────────────── */

function tearPath(steps = 34) {
  let d = 'M0 12 L0 0';
  for (let i = 1; i <= steps; i += 1) {
    d += ` L${((i * 1000) / steps).toFixed(1)} ${i % 2 ? 0 : 12}`;
  }
  return `${d} L1000 12 Z`;
}

$$('.tear path').forEach((path) => {
  path.setAttribute('d', tearPath());
  path.setAttribute('fill', PAPER);
  path.setAttribute('stroke', INK);
  path.setAttribute('stroke-width', '1.4');
  path.setAttribute('vector-effect', 'non-scaling-stroke');
});

const BARS = '1101100101101001011010011010011001101001011011010010110100101101001101';
const barcode = $('#barcode');
let bx = 0;
for (const bit of BARS) {
  if (bit !== '1') continue;
  const w = 1 + (bx % 3);
  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  rect.setAttribute('x', String(bx));
  rect.setAttribute('y', '2');
  rect.setAttribute('width', String(w));
  rect.setAttribute('height', '40');
  rect.setAttribute('fill', INK);
  barcode.append(rect);
  bx += w + 1;
}

/* ───────────────────────────────────────────────────────────────
   FIRST LOAD
   ─────────────────────────────────────────────────────────────── */

renderShelves();
renderSlip();
announced = true;
shelves.classList.add('is-shut');
marketBody.setAttribute('inert', '');