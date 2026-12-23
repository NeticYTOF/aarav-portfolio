// worlds.js — the registry of the ten fictional businesses.
//
// Each world is a self-contained site under /worlds/<slug>/ with its own
// design system. This file exists only so the OS can list them, route into
// them, and describe each one. It deliberately holds NO colour, type or
// layout values: a shared palette here would be the "one template for all ten"
// failure the design brief calls out by name.
//
// `icon` is a description, not markup. The OS draws it.

export const WORLDS = [
  { slug: 'soluna-house',      name: 'Soluna House',      trade: 'boutique coastal hotel',
    line: 'slow mornings, sea air, and a sunrise you can scrub through',
    icon: 'a sun rising over a purple horizon', opens: 'dawn', accent: '#6D5BD0' },
  { slug: 'moss-and-form',     name: 'Moss & Form',      trade: 'botanical architecture studio',
    line: 'buildings designed around plants, light and earth',
    icon: 'a leaf grown into a floor plan', opens: 'ground', accent: '#4F6B4A' },
  { slug: 'neon-noodle-club',  name: 'Neon Noodle Club',  trade: 'late-night ramen & listening bar',
    line: 'noodles until 3am, records till the sun comes up',
    icon: 'a steaming bowl under a pink sign', opens: 'night', accent: '#FF2E88' },
  { slug: 'tide',              name: 'Tide / Tide',       trade: 'surf school & ocean club',
    line: 'lessons, wetsuits, and a room with a very big window',
    icon: 'a wave curling into a circle', opens: 'swell', accent: '#0B6E8C' },
  { slug: 'paper-moon-press',  name: 'Paper Moon Press',  trade: 'independent publishing',
    line: 'books made slowly, by hand, in small runs',
    icon: 'a crescent moon over a page', opens: 'typeset', accent: '#2F2A4A' },
  { slug: 'vanta-cycleworks',   name: 'Vanta Cycleworks',   trade: 'boutique bicycle workshop',
    line: 'frames built to be repaired in ten years, not thrown away',
    icon: 'a spoked wheel with a lamp', opens: 'workshop', accent: '#C2410C' },
  { slug: 'pomelo-studios',    name: 'Pomelo Studios',    trade: 'ceramics & home objects',
    line: 'thrown stoneware for tables you actually eat at',
    icon: 'a vessel with a sprig on it', opens: 'kiln', accent: '#9A6B3F' },
  { slug: 'orbital-common',    name: 'Orbital Common',    trade: 'creative technology research',
    line: 'tools for people who make things on screens',
    icon: 'a small satellite over a grid', opens: 'orbit', accent: '#4338CA' },
  { slug: 'miel-market',       name: 'Miel Market',       trade: 'neighbourhood grocery',
    line: 'the shop that knows what you buy every week',
    icon: 'a honey jar with a price tag',
    opens: 'aisle', accent: '#E0A21A' },
  { slug: 'aerie-radio',       name: 'Aerie Radio',       trade: 'independent internet radio',
    line: 'someone in a room, choosing what plays next',
    icon: 'a lavender radio with a peach antenna', opens: 'live', accent: '#7C5CFF' },
];


export const bySlug = (slug) => WORLDS.find((w) => w.slug === slug);
