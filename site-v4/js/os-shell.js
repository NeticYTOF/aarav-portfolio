// os-shell.js — the OS's static furniture: app icons, window anatomy and
// case-study text for each of the ten worlds.
//
// Everything here is data plus markup builders. No behaviour, no DOM lookups,
// so the desktop (os.js) owns all state. The worlds manifest is the source of
// truth for slugs, names, trades and icon descriptions; the icons below are
// drawn by hand from those descriptions rather than from one shared template —
// a generic rounded square per business is exactly the failure the brief names.

import { WORLDS } from './worlds.js';

// Resolved from this module's own URL so it stays correct wherever the works
// page is mounted, and so every generated href is a real URL a user can open.
const WORLDS_ROOT = new URL('../worlds/', import.meta.url);

/** Absolute URL of a world's own site — the portal the desktop opens. */
export const worldUrl = (slug) => new URL(`${slug}/`, WORLDS_ROOT).href;

/** Neighbours in manifest order, so windows can page between businesses. */
export const neighbours = (slug) => {
  const i = WORLDS.findIndex((w) => w.slug === slug);
  return {
    prev: WORLDS[(i - 1 + WORLDS.length) % WORLDS.length],
    next: WORLDS[(i + 1) % WORLDS.length],
  };
};

// ── app icons ──────────────────────────────────────────────────────────────
// 3:4 silhouettes on a 96×112 field. Each icon is the object its business is
// named after, ink-outlined like a screen-printed sticker.

const INK = '#17151F';

const ICONS = {
  // sun rising over a purple horizon
  'soluna-house': `
    <rect x="8" y="34" width="80" height="30" rx="3" fill="#EFE7FF"/>
    <path d="M8 46h80" stroke="${INK}" stroke-width="2" fill="none"/>
    <path d="M8 40c10-6 20-6 30 0s20 6 30 0 14-2 14-2v14H8z" fill="#B9A8F2" opacity=".55"/>
    <circle cx="48" cy="46" r="15" fill="#F7B267"/>
    <path d="M48 46a15 15 0 0 1 15-15" stroke="#FFF3DE" stroke-width="2.5" fill="none"/>
    <g stroke="${INK}" stroke-width="2" stroke-linecap="round">
      <path d="M48 20v6"/><path d="M30 27l4 5"/><path d="M66 27l-4 5"/><path d="M20 44h6"/><path d="M76 44h-6"/>
    </g>
    <path d="M8 64h80v30a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3z" fill="#6D5BD0"/>
    <path d="M8 64h80" stroke="${INK}" stroke-width="2"/>
    <g fill="#F4E9D8"><rect x="18" y="74" width="10" height="10"/><rect x="34" y="74" width="10" height="10"/><rect x="52" y="74" width="10" height="10"/><rect x="68" y="74" width="10" height="10"/></g>
    <g fill="#3E3384"><rect x="21" y="77" width="4" height="7"/><rect x="37" y="77" width="4" height="7"/><rect x="55" y="77" width="4" height="7"/><rect x="71" y="77" width="4" height="7"/></g>
    <path d="M8 88c14-5 26 5 40 0s26-5 40 0v9H8z" fill="#4E4098"/>`,

  // a leaf grown into a floor plan
  'moss-and-form': `
    <path d="M48 104C22 96 12 72 20 44c4-14 14-24 28-28 18 6 28 18 28 34 0 30-12 48-28 54z" fill="#7C9A6E"/>
    <path d="M48 104C22 96 12 72 20 44c4-14 14-24 28-28 18 6 28 18 28 34 0 30-12 48-28 54z" fill="none" stroke="${INK}" stroke-width="2.4"/>
    <path d="M48 100V22" stroke="${INK}" stroke-width="2"/>
    <g stroke="${INK}" stroke-width="1.8" fill="#EDF3E4">
      <rect x="50" y="34" width="18" height="16" rx="1.5"/>
      <rect x="50" y="54" width="18" height="16" rx="1.5"/>
      <rect x="30" y="46" width="16" height="14" rx="1.5"/>
      <rect x="30" y="64" width="16" height="14" rx="1.5"/>
    </g>
    <g stroke="#4F6B4A" stroke-width="1.6">
      <path d="M54 42h10"/><path d="M54 62h10"/><path d="M34 53h8"/><path d="M34 71h8"/>
    </g>
    <path d="M26 30c4-6 10-8 14-7" stroke="#F1F5EA" stroke-width="2" fill="none" stroke-linecap="round"/>`,

  // a steaming bowl under a pink sign
  'neon-noodle-club': `
    <rect x="16" y="10" width="64" height="18" rx="4" fill="#2A0E20" stroke="${INK}" stroke-width="2"/>
    <path d="M24 19h48" stroke="#FF2E88" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M24 19h18" stroke="#FFC6E2" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M30 28v10M66 28v10" stroke="${INK}" stroke-width="2"/>
    <g stroke="#FF8FC4" stroke-width="2.2" fill="none" stroke-linecap="round">
      <path d="M40 40c-4-5 4-8 0-13"/>
      <path d="M50 38c-4-5 4-8 0-13"/>
      <path d="M60 41c-4-5 4-8 0-13"/>
    </g>
    <path d="M18 52h60c0 20-13 32-30 32S18 72 18 52z" fill="#F4EFE6" stroke="${INK}" stroke-width="2.4"/>
    <path d="M18 52h60" stroke="${INK}" stroke-width="2.4"/>
    <path d="M26 62c6 6 14 9 22 9s16-3 22-9" stroke="#FF2E88" stroke-width="2.6" fill="none"/>
    <g stroke="${INK}" stroke-width="2" stroke-linecap="round"><path d="M52 46 68 22"/><path d="M60 46 76 24"/></g>
    <path d="M14 92h68" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
    <path d="M22 98h52" stroke="#C9BFB0" stroke-width="2" stroke-linecap="round"/>`,

  // a wave curling into a circle
  'tide': `
    <circle cx="48" cy="58" r="40" fill="#E4F3F8" stroke="${INK}" stroke-width="2.4"/>
    <path d="M48 18a40 40 0 1 0 40 40c0-11-6-18-15-18-8 0-13 5-13 12 0 6 4 10 9 10 5 0 8-3 8-7"
          fill="none" stroke="#0B6E8C" stroke-width="4" stroke-linecap="round"/>
    <g fill="none" stroke="#2E9CBE" stroke-width="2.6" stroke-linecap="round">
      <path d="M18 70c8 6 18 8 28 5"/>
      <path d="M16 84c9 7 21 9 32 6"/>
      <path d="M62 46c5 1 9 4 11 8"/>
    </g>
    <circle cx="66" cy="46" r="3.4" fill="#0B6E8C"/>
    <path d="M20 22c6-6 13-9 20-10" stroke="#FFFFFF" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,

  // a crescent moon over a page
  'paper-moon-press': `
    <rect x="14" y="34" width="68" height="66" rx="3" fill="#FBF7EE" stroke="${INK}" stroke-width="2.4"/>
    <g stroke="#C9BEA8" stroke-width="2.4" stroke-linecap="round">
      <path d="M24 48h34"/><path d="M24 58h44"/><path d="M24 68h44"/><path d="M24 78h30"/><path d="M24 88h38"/>
    </g>
    <path d="M60 8a20 20 0 1 0 16 30 17 17 0 0 1-16-30z" fill="#2F2A4A"/>
    <circle cx="84" cy="26" r="4" fill="#2F2A4A" opacity=".55"/>
    <g fill="#F5D98A"><circle cx="26" cy="20" r="2.6"/><circle cx="40" cy="12" r="1.8"/><circle cx="16" cy="32" r="1.6"/></g>`,

  // a spoked wheel with a lamp
  'vanta-cycleworks': `
    <circle cx="42" cy="64" r="30" fill="#F6EDE4" stroke="${INK}" stroke-width="2.6"/>
    <circle cx="42" cy="64" r="6" fill="#C2410C" stroke="${INK}" stroke-width="2"/>
    <g stroke="#8A6A55" stroke-width="1.8">
      <path d="M42 34v24M42 70v24M12 64h24M48 64h24M20.9 42.9l17 17M46.1 68.1l17 17M63.1 42.9l-17 17M37.9 68.1l-17 17"/>
    </g>
    <path d="M70 30l14-12 8 10-14 12z" fill="#F6C15A" stroke="${INK}" stroke-width="2.4"/>
    <path d="M92 28l-4 12M96 30l-2 12" stroke="#F6C15A" stroke-width="3" stroke-linecap="round" opacity=".8"/>
    <path d="M70 30l-6 6" stroke="${INK}" stroke-width="2.4"/>
    <path d="M8 100h80" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`,

  // a vessel with a sprig on it
  'pomelo-studios': `
    <path d="M36 44h24c0 10 6 14 10 18s6 10 6 16c0 12-12 20-28 20S20 90 20 78c0-6 2-10 6-14s10-8 10-18z"
          fill="#E7D7C3" stroke="${INK}" stroke-width="2.4"/>
    <path d="M36 44h24" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M26 82c8 6 16 9 22 9s14-3 22-9" stroke="#9A6B3F" stroke-width="2.4" fill="none"/>
    <path d="M22 66c6 4 12 6 26 6s20-2 26-6" stroke="#9A6B3F" stroke-width="2.2" fill="none" opacity=".7"/>
    <path d="M48 44V22" stroke="#4F6B4A" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M48 30c-8-2-13-8-13-14 7 0 12 4 13 10" fill="#7C9A6E" stroke="#4F6B4A" stroke-width="1.8"/>
    <path d="M48 24c7-2 11-8 11-14-6 0-10 4-11 10" fill="#96B189" stroke="#4F6B4A" stroke-width="1.8"/>
    <path d="M48 16v-8" stroke="#4F6B4A" stroke-width="2" stroke-linecap="round"/>`,

  // a small satellite over a grid
  'orbital-common': `
    <g stroke="#7E8AC4" stroke-width="1.4" opacity=".85">
      <path d="M8 96h80M12 88h72M20 80h56M30 72h36"/>
      <path d="M10 96 48 68 86 96" fill="none"/>
      <path d="M48 68v28M28 96l20-28 20 28" fill="none"/>
    </g>
    <g transform="rotate(-18 48 40)">
      <rect x="38" y="34" width="20" height="14" rx="3" fill="#C8F36B" stroke="${INK}" stroke-width="2"/>
      <rect x="8" y="34" width="28" height="14" rx="2" fill="#4338CA" stroke="${INK}" stroke-width="2"/>
      <rect x="60" y="34" width="28" height="14" rx="2" fill="#4338CA" stroke="${INK}" stroke-width="2"/>
      <g stroke="#A98CFF" stroke-width="1.2">
        <path d="M14 34v14M22 34v14M30 34v14M66 34v14M74 34v14M82 34v14"/>
      </g>
      <path d="M48 48v8" stroke="${INK}" stroke-width="2"/>
      <path d="M44 58a8 8 0 0 1 8 0l-4 8z" fill="#FF8A5B" stroke="${INK}" stroke-width="1.8"/>
    </g>
    <ellipse cx="48" cy="40" rx="40" ry="14" fill="none" stroke="#A98CFF" stroke-width="1.6" transform="rotate(-18 48 40)"/>`,

  // a honey jar with a price tag
  'miel-market': `
    <path d="M26 26h44v10H26z" fill="#B4762A" stroke="${INK}" stroke-width="2.2"/>
    <rect x="24" y="36" width="48" height="62" rx="6" fill="#F3C24E" stroke="${INK}" stroke-width="2.4"/>
    <path d="M24 56h48v42a6 6 0 0 1-6 6H30a6 6 0 0 1-6-6z" fill="#E0A21A"/>
    <g fill="none" stroke="#B4762A" stroke-width="2">
      <path d="M34 46h20M34 66l8 8 8-8 8 8"/>
    </g>
    <g fill="#FFF3D0"><circle cx="36" cy="84" r="4"/><circle cx="48" cy="80" r="4"/><circle cx="60" cy="86" r="4"/></g>
    <path d="M68 44 84 40a3 3 0 0 1 4 4l-4 16-18 4z" fill="#FBF7EE" stroke="${INK}" stroke-width="2.2"/>
    <circle cx="70" cy="58" r="2.6" fill="none" stroke="${INK}" stroke-width="1.8"/>
    <path d="M74 50h6" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M24 36h48" stroke="${INK}" stroke-width="2.4"/>`,

  // a lavender radio with a peach antenna
  'aerie-radio': `
    <path d="M60 42 84 12" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="86" cy="10" r="6" fill="#FFB08A" stroke="${INK}" stroke-width="2.2"/>
    <path d="M18 34a14 14 0 0 1 28 0" fill="#CFC3FF" stroke="${INK}" stroke-width="2.4"/>
    <rect x="10" y="34" width="76" height="56" rx="8" fill="#CFC3FF" stroke="${INK}" stroke-width="2.6"/>
    <path d="M10 78h76v4a8 8 0 0 1-8 8H18a8 8 0 0 1-8-8z" fill="#A98CFF"/>
    <circle cx="30" cy="58" r="12" fill="#F4F0FF" stroke="${INK}" stroke-width="2.2"/>
    <circle cx="30" cy="58" r="4" fill="#7C5CFF"/>
    <g stroke="#7C5CFF" stroke-width="1.8" stroke-linecap="round">
      <path d="M30 48v-4M30 68v4M20 58h-4M40 58h4M23 51l-3-3M37 51l3-3"/>
    </g>
    <rect x="50" y="46" width="30" height="14" rx="3" fill="#F4F0FF" stroke="${INK}" stroke-width="2"/>
    <path d="M54 58c4-8 8-8 12 0s8 6 10 0" fill="none" stroke="#7C5CFF" stroke-width="2"/>
    <circle cx="58" cy="76" r="5" fill="#FFB08A" stroke="${INK}" stroke-width="2"/>
    <circle cx="72" cy="76" r="5" fill="#F4F0FF" stroke="${INK}" stroke-width="2"/>`,
};

/** Hand-drawn icon markup for a slug, or nothing if the manifest gained a new one. */
export const iconMarkup = (slug) => ICONS[slug] ?? '';

// ── case studies ───────────────────────────────────────────────────────────
// Design thinking, not invented metrics. These demos are fiction; the value
// worth showing is the reasoning behind each direction.

const CASE = {
  'soluna-house': {
    brief: 'A nine-room hotel on a cold coast, run by two people who open slowly on purpose. The site had to feel unhurried without feeling empty, and sell a stay nobody has booked yet.',
    audience: 'Couples planning a long weekend, and travellers who read a whole page before they trust it.',
    direction: 'Dawn as a scrubbable object. The hero is a horizon the guest moves, so the page starts in blue night and ends in a low warm sunrise.',
    palette: 'Dawn violet #6D5BD0 as the anchor, sand and salt-cream for type surfaces, one sunrise amber used only for the light itself — so colour means time of day, never decoration.',
    typography: 'One high-contrast serif for room names and a plain sans for the practical copy. Large scale jumps rather than many weights.',
    interaction: 'Drag, keyboard arrows or the time slider all move the same sunrise; the sky, shadow direction and copy warmth stay locked together.',
    responsive: 'The horizon stays full-bleed at every width. On a phone the room grid collapses to a single column and the scrub control becomes a bottom bar within thumb reach.',
    performance: 'The sky is layered CSS gradients, not images, so the whole hero costs no requests. The gradient stops animate on the compositor only.',
    stack: 'Static HTML and CSS with vanilla ES modules. No framework, no image pipeline.',
    hardest: 'Making a gradient driven by one numeric value that also feeds shadow angle and text warmth, so scrubbing feels like one physical object rather than several effects.',
  },
  'moss-and-form': {
    brief: 'A botanical architecture practice that wants to sound like a studio, not a landscaping firm. The work is drawings and photographs of buildings that grow.',
    audience: 'Developers, architects and private clients looking for a practice that reasons about plants and light as structure.',
    direction: 'Plans instead of pictures. Each project opens on a floor plan that draws itself, with the photographs hung on it like pinned prints.',
    palette: 'Moss #4F6B4A as ground, three earth pigments for depth, and paper off-white. Greens are desaturated so they read as material, not as wellness branding.',
    typography: 'A measured serif for project titles and a mono for drawing annotations, which lets the plans carry genuine labels.',
    interaction: 'Hovering a plan block raises it and reveals the photo pinned to that corner — the drawing is the navigation, not a wrapper around one.',
    responsive: 'On narrow screens the plan keeps its aspect ratio and the pins move to a stacked list beneath it, so nothing is clipped or scaled into illegibility.',
    performance: 'Plans are inline SVG, so they stay crisp at any density and animate without repaint. Photography is lazy and sized to its slot.',
    stack: 'Static HTML and CSS with vanilla ES modules.',
    hardest: 'Keeping an inline SVG plan readable and tappable when it is the entire navigation, including at phone widths and under a screen reader.',
  },
  'neon-noodle-club': {
    brief: 'A late-night ramen bar that also runs a listening room. It needs to feel open at 2am, and the food and the record side of the business need equal weight.',
    audience: 'Night-shift regulars, people deciding where to go right now, and the musicians whose records the room plays.',
    direction: 'Signage at night. Everything is lit from above by one pink source, the way a shopfront is, with the rest of the page in near-dark.',
    palette: 'Neon pink #FF2E88 for light, near-black plum for the room, and warm bone for the menu so the food reads as food.',
    typography: 'A tall condensed face for the sign board, ordinary sans for the menu so prices scan quickly.',
    interaction: 'The menu is a stack of bowls you can lift; the schedule is a horizontal night that moves left. Nothing autoplays — audio is opt-in and off by default.',
    responsive: 'The bowl stack becomes a single column and the night strip scrolls horizontally, because the horizontal read is the whole point on a phone.',
    performance: 'Steam and glow are CSS transforms and blur filters kept on the compositor; the night strip uses scroll snap rather than a custom inertia loop.',
    stack: 'Static HTML and CSS with vanilla ES modules.',
    hardest: 'Making a glow that reads as light on a dark room without spending paint on every frame, so the page still holds 60fps while steam is animating.',
  },
  'tide': {
    brief: 'A surf school and club with a shop attached. The hard part is that lessons sell to people who have never surfed, while the room itself sells to people who already do.',
    audience: 'First-timers booking a lesson, and regulars checking what is on and whether the wetsuits arrived.',
    direction: 'Tide charts and swell. The page has a horizon and a waterline, and information sits where it would sit on a beach report.',
    palette: 'Deep water #0B6E8C, wet-sand neutral, and a single buoy orange for anything you can act on — booking, times, what is in stock.',
    typography: 'A broad sans for the waterline copy, tabular numerals for every time and temperature so the data lines up.',
    interaction: 'The swell readout is a live-tilting line that follows the pointer or a finger, and doubles as the drag handle for the lesson picker.',
    responsive: 'The chart becomes a vertical strip at phone width; the lesson cards keep one tap target each and lose nothing but their second image.',
    performance: 'The swell line is a single path redrawn per frame on the compositor-friendly axis; no canvas, no library, no scroll hijack.',
    stack: 'Static HTML and CSS with vanilla ES modules.',
    hardest: 'One pointer gesture doing two jobs — reading the swell and scrubbing a booking — without the two feeling like they fight.',
  },
  'paper-moon-press': {
    brief: 'A small press that prints in runs of a few hundred. The site has to sell the care of the object, not volume or discounts.',
    audience: 'Independent booksellers, a few hundred readers who already trust the press, and people who buy paper as gifts.',
    direction: 'Press sheets. The page is a proof: type set on the page, wide margins, and the book treated as an object under good light.',
    palette: 'Ink #2F2A4A on paper cream, with one brass foil accent used exactly once per page, the way foil is used on a cover.',
    typography: 'The subject of the site. Real book faces at reading size, and a serif that does the display work without shouting.',
    interaction: 'Pages turn by drag or arrow key, and a margin note can be opened beside any spread to say why a book was made that way.',
    responsive: 'The spread keeps its two-page shape at desktop and becomes a single page on a phone, with the margin note folding into the gutter.',
    performance: 'Type is the artwork, so there are no hero images to load. Ink density is a colour blend rather than an overlay texture.',
    stack: 'Static HTML and CSS with vanilla ES modules.',
    hardest: 'A page-turn interaction that behaves identically for a drag, an arrow key and a screen reader, and never traps a reader mid-page.',
  },
  'vanta-cycleworks': {
    brief: 'A workshop that builds frames meant to be repaired in ten years. The site has to argue for repairability to people who have never thought about a frame.',
    audience: 'Daily riders who want something that lasts, and mechanics-in-training who might apply to work there.',
    direction: 'The bench. Parts are laid out as on a workbench, and every product is shown as a set of components that could be taken apart.',
    palette: 'Frame orange #C2410C on warm steel and grease grey, with a brass highlight for the parts that are the point.',
    typography: 'A sturdy grotesk for shop copy, mono for the frame geometry numbers, which are treated as specifications rather than decoration.',
    interaction: 'The frame rotates as you drag, and any component can be selected to show the exploded view and the service that keeps it alive.',
    responsive: 'The exploded view keeps its axis and loses labels to numbered callouts on a phone; nothing is removed, only re-annotated.',
    performance: 'Rotation is a 3D transform on one layer with a static shadow, so dragging stays cheap; no WebGL is needed for a wireframe frame.',
    stack: 'Static HTML and CSS with vanilla ES modules.',
    hardest: 'Drag-to-rotate that hands control cleanly to the keyboard and to touch, and never fights the page scroll.',
  },
  'pomelo-studios': {
    brief: 'Two people throwing stoneware for tables people actually eat at. The work is quiet and functional, and the site should not pretend otherwise.',
    audience: 'People buying a single bowl for a real table, and the few shops that stock them.',
    direction: 'Still life, not showroom. Glaze and clay shown under one light, the way a pot looks on a table at breakfast.',
    palette: 'Clay and bisque tones, one kiln-orange for firing, and glazes that only ever appear as the object itself.',
    typography: 'A warm serif for object names, plain sans for sizes and care instructions, because care is the actual product information.',
    interaction: 'Cards turn in place to show the base and the throwing rings, and a piece can be placed on a table diagram at its real size.',
    responsive: 'Cards go to one column with the table diagram beneath; the size comparison stays because it is the reason people hesitate.',
    performance: 'Glaze depth is layered gradients with one image per piece, lazy-loaded and sized, so a full shelf does not stall the page.',
    stack: 'Static HTML and CSS with vanilla ES modules.',
    hardest: 'Showing true scale without a full 3D pipeline, and doing it without letting the comparison dominate a page that is otherwise about form.',
  },
  'orbital-common': {
    brief: 'A small research lab building tools for people who make things on screens. The site has to look like the tools it ships rather than like a consultancy.',
    audience: 'Creative technologists and designers who will judge the work by using it, plus a few research partners.',
    direction: 'Bench diagrams. The page behaves like an instrument panel you can read at a glance, and every control on the site does something.',
    palette: 'Deep navy ground, one acid-lime signal colour for live values, and violet for the orbital diagrams — signal means something is running.',
    typography: 'One sans with tabular numerals for anything measured, and mono only where an instrument would use it.',
    interaction: 'The hero field runs three modes the reader actually drives, and the values it reports are the same values the page styles itself with.',
    responsive: 'The instrument panel stacks into a single column; the field keeps its aspect ratio and drops to a lower ring count rather than shrinking text.',
    performance: 'Rings are SVG paths animated with transforms and opacity, and the panel updates text on a rAF budget rather than per event.',
    stack: 'Static HTML and CSS with vanilla ES modules.',
    hardest: 'Driving the visual design itself from the same numbers the instruments display, so the page cannot lie about what it is doing.',
  },
  'miel-market': {
    brief: 'A neighbourhood grocery that knows its regulars. The site is mostly a way to answer two questions fast: is it open, and what do they actually stock.',
    audience: 'People within walking distance, most of them on a phone, arriving mid-shop and in a hurry.',
    direction: 'Shelf tickets. The page looks like the handwritten labels in the shop, which is the friendliest thing it owns.',
    palette: 'Honey #E0A21A for anything about the shop itself, shelf neutrals for produce, and a shelf-edge red used only for the one thing that is genuinely urgent.',
    typography: 'A shop-sign sans for headings and a price face with tabular numerals, so a shelf reads as a column.',
    interaction: 'The basket is always one tap away and survives a reload, and the page remembers what you bought last week instead of making you search again.',
    responsive: 'One column, larger price targets, and the shop status pinned to the top because it is the question everybody arrives with.',
    performance: 'The storefront renders from static markup with no client data fetch; the basket is local state, so it works offline once loaded.',
    stack: 'Static HTML and CSS with vanilla ES modules.',
    hardest: 'Persistence that is genuinely useful — remembering the basket and the usuals — without inventing accounts or asking anyone to sign in.',
  },
  'aerie-radio': {
    brief: 'Independent internet radio run by one person choosing what plays next. The site is mostly a way to listen and a way to see what is being chosen right now.',
    audience: 'Listeners who arrive from a share link, and the small community that keeps the stream going.',
    direction: 'A room with a lamp. Warm, close, and low-lit — the visual language of a space with one person in it, not a media player.',
    palette: 'Lavender #7C5CFF for the room, peach for the one live lamp, and near-black for the rest, so the live signal is the only warm thing on screen.',
    typography: 'A friendly sans for the room and a mono for the schedule, which is the part people actually scan.',
    interaction: 'One control plays audio, with volume and mute always visible. The schedule can be followed live as it updates, and the current track is announced politely rather than shouted.',
    responsive: 'The schedule becomes a single readable column and the transport sticks within thumb reach, since the phone is where this is mostly heard.',
    performance: 'Audio is opt-in, so the page loads silent and light; the level animation is a transform on one element, not a per-frame canvas.',
    stack: 'Static HTML and CSS with vanilla ES modules.',
    hardest: 'Making silence a designed state rather than an empty one, so a visitor who has not pressed play still gets a complete page.',
  },
};

/** Case-study rows for a world. Sections are ordered by how they were decided. */
export const caseStudy = (slug) => {
  const c = CASE[slug];
  if (!c) return [];
  return [
    ['Creative brief', c.brief],
    ['Audience', c.audience],
    ['Design direction', c.direction],
    ['Palette', c.palette],
    ['Typography', c.typography],
    ['Interaction concept', c.interaction],
    ['Responsive strategy', c.responsive],
    ['Performance notes', c.performance],
    ['Implementation stack', c.stack],
    ['Hardest technical idea', c.hardest],
  ];
};

export { WORLDS };
