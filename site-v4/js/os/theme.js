// os/theme.js — system appearance: wallpaper, accent, icon size, day/night,
// and the Settings app that edits them.
//
// The ten businesses each carry their own accent in the manifest. The idea this
// module protects is that the accent is not decoration on an icon — it is the
// room's light. Focus a different business and the whole environment answers in
// its colour. So the accent setting defaults to `world`: whatever you last
// focused owns the chrome until you pin a colour of your own.
//
// Everything here is additive and opt-in. Every rule in STYLE is scoped behind a
// state attribute on <html> (data-wallpaper, data-daynight, data-icon-size,
// data-motion), so with no settings chosen this file renders exactly what
// css/os.css rendered before, and it cannot fight a peer's stylesheet.
//
// Contracts:
//   css/os.css   reads --accent, --ink, --paper, --paper-2, --line. Sets
//                .icon__art width and .frame background, which this module
//                only re-declares under its own state attributes.
//   js/worlds.js  the ten accents. MINE, read-only, the single source of colour.
//   js/os.js      owns all other behaviour. This file never mutates its DOM and
//                never claims Escape while the Settings window is open.
//
// Persistence is localStorage under one key. A corrupt or hostile value is
// discarded rather than trusted: every field is validated against an allowlist
// before it reaches the DOM, and the accent is checked against a hex pattern
// before it reaches a CSS custom property.

import { WORLDS } from '../worlds.js';

/* ══ vocabulary ═══════════════════════════════════════════════════════════ */

// Wallpapers. Each is a four-stop painted gradient plus the glow the wallpaper
// element throws at the bottom of the screen and the hill tint behind the
// icons. `dusk` is the shipped violet and is the default, so choosing nothing
// reproduces the desktop exactly as it was.
const WALLPAPERS = {
  dusk: {
    label: 'Dusk',
    note: 'the shipped violet hill',
    stops: ['#6B5B8E', '#8E7ACB', '#6A5A9E', '#4A3F72'],
    glow: '#6B5B8E',
    hill: 'rgba(23, 21, 31, .16)',
    near: 'rgba(23, 21, 31, .26)',
    spark: '#FFF3D6',
  },
  tide: {
    label: 'Tide',
    note: 'cold water, deep shelf',
    stops: ['#0E5C73', '#2E93A8', '#155F72', '#08303C'],
    glow: '#0B6E8C',
    hill: 'rgba(6, 28, 36, .28)',
    near: 'rgba(4, 20, 27, .38)',
    spark: '#CFF6FF',
  },
  moss: {
    label: 'Moss',
    note: 'forest floor, overcast',
    stops: ['#3F5A3C', '#6B8A5E', '#3E5A45', '#22361F'],
    glow: '#4F6B4A',
    hill: 'rgba(18, 30, 16, .26)',
    near: 'rgba(12, 22, 11, .36)',
    spark: '#EFF7D8',
  },
  ink: {
    label: 'Ink',
    note: 'paper, almost unlit',
    stops: ['#2A2632', '#443C52', '#262230', '#141119'],
    glow: '#4E4468',
    hill: 'rgba(10, 8, 14, .3)',
    near: 'rgba(6, 5, 9, .42)',
    spark: '#E8E2F5',
  },
};

// The accent a person can pin instead of letting the worlds drive it. Every
// colour is drawn from the ten businesses' own palette so a pinned accent still
// looks like it belongs on this desktop.
const ACCENTS = [
  { value: '#6D5BD0', label: 'Soluna violet' },
  { value: '#4F6B4A', label: 'Moss green' },
  { value: '#FF2E88', label: 'Neon pink' },
  { value: '#0B6E8C', label: 'Tide blue' },
  { value: '#C2410C', label: 'Vanta rust' },
  { value: '#E0A21A', label: 'Miel honey' },
  { value: '#7C5CFF', label: 'Aerie lilac' },
  { value: '#9A6B3F', label: 'Pomelo clay' },
];

const ICON_SIZES = {
  small: { label: 'Small', scale: 0.82 },
  medium: { label: 'Medium', scale: 1 },
  large: { label: 'Large', scale: 1.18 },
};

// Day and night re-tint the paper, the ink and the chrome together. `auto`
// follows the operating system and keeps following it while the page is open.
const DAYNIGHT = {
  day: { label: 'Day', paper: '#F6F1E7', paper2: '#EFE7D9', ink: '#17151F', line: 'rgba(23, 21, 31, .16)', sky: '#FFF8EA' },
  night: { label: 'Night', paper: '#1B1826', paper2: '#232030', ink: '#EDE7F6', line: 'rgba(237, 231, 246, .22)', sky: '#F2ECFF' },
};

const MOTION = {
  auto: 'Follow the system setting',
  reduce: 'Hold still',
  full: 'Allow movement',
};

export const THEME_DEFAULTS = Object.freeze({
  wallpaper: 'dusk',
  accentMode: 'world', // 'world' | 'pin'
  accent: '#6D5BD0',
  iconSize: 'medium',
  dayNight: 'day',
  motion: 'auto',
});

const STORAGE_KEY = 'aarav.works.theme';
const HEX = /^#[0-9a-f]{6}$/i;
const oneOf = (v, table) => (Object.hasOwn(table, v ?? '') ? v : null);

/* ══ the hand-drawn sliders mark ══════════════════════════════════════════ */

// Drawn rather than typed: the rest of the icons are ink-outlined stickers and a
// cog glyph would break that. Three faders in a rounded case.
const MARK = `
<svg viewBox="0 0 96 112" aria-hidden="true" focusable="false">
  <rect x="14" y="16" width="68" height="80" rx="14" fill="#F6F1E7" stroke="#17151F" stroke-width="3"/>
  <rect x="14" y="16" width="68" height="18" rx="14" fill="#6D5BD0"/>
  <rect x="14" y="26" width="68" height="8" fill="#6D5BD0"/>
  <circle cx="36" cy="25" r="3.2" fill="#FFF3D6"/>
  <g stroke="#17151F" stroke-width="3" stroke-linecap="round">
    <path d="M26 52h44"/>
    <path d="M26 72h44"/>
    <path d="M26 92h44"/>
  </g>
  <g fill="#17151F">
    <circle cx="58" cy="52" r="7"/>
    <circle cx="38" cy="72" r="7"/>
    <circle cx="62" cy="92" r="7"/>
  </g>
</svg>`;

/* ══ stylesheet ═══════════════════════════════════════════════════════════ */

// Injected by this module rather than shipped as a stylesheet, because the
// Settings window is a module-level app and its styles travel with it. Every
// selector is inert until its state attribute is on <html>.

const STYLE = `
.thm-settings {
  width: min(600px, calc(100vw - 1.5rem));
  max-height: min(88vh, 780px);
  margin: auto;
  padding: 0;
  border: 3px solid var(--thm-ink, #17151F);
  border-radius: 18px;
  background: var(--thm-paper, #F6F1E7);
  color: var(--thm-ink, #17151F);
  font-family: var(--sans, system-ui, sans-serif);
  overflow: hidden;
}
.thm-settings::backdrop { background: rgba(23, 21, 31, .55); }

.thm-bar {
  display: flex; align-items: center; gap: .7rem;
  padding: .7rem clamp(.8rem, 3vw, 1.2rem);
  border-bottom: 2px solid var(--thm-ink, #17151F);
  background: var(--thm-paper2, #EFE7D9);
}
.thm-mark { width: 26px; flex: none; }
.thm-mark svg { width: 100%; height: auto; display: block; }
.thm-title { margin: 0; font-family: var(--serif, Georgia, serif); font-size: 1.02rem; letter-spacing: -.01em; }
.thm-close {
  margin-left: auto; flex: none;
  padding: .35rem .8rem; border: 1.5px solid var(--thm-ink, #17151F); border-radius: 999px;
  background: var(--thm-ink, #17151F); color: var(--thm-paper, #F6F1E7);
  font: inherit; font-size: .76rem; font-weight: 700; cursor: pointer;
}
.thm-close:hover { background: transparent; color: var(--thm-ink, #17151F); }

.thm-body {
  max-height: calc(min(88vh, 780px) - 3.4rem);
  overflow: auto;
  padding: clamp(.9rem, 3vw, 1.4rem);
  display: grid; gap: 1.35rem;
}

.thm-group { margin: 0; padding: 0; border: 0; min-width: 0; }
.thm-legend {
  padding: 0; margin: 0 0 .1rem;
  font-family: var(--mono, monospace); font-size: .64rem;
  letter-spacing: .16em; text-transform: uppercase;
  color: color-mix(in srgb, var(--thm-ink, #17151F) 64%, transparent);
}
.thm-hint { margin: .1rem 0 .55rem; font-size: .78rem; color: color-mix(in srgb, var(--thm-ink, #17151F) 66%, transparent); }
.thm-opts { display: flex; flex-wrap: wrap; gap: .45rem; }

/* Real radios, visually replaced. Native arrow-key movement and a real checked
   state are worth more than a hand-rolled listbox here. */
.thm-opt { position: relative; }
.thm-opt input {
  position: absolute; inset: 0; width: 100%; height: 100%;
  margin: 0; opacity: 0; cursor: pointer;
}
.thm-chip {
  display: block;
  padding: .42rem .75rem; border: 1.5px solid var(--thm-ink, #17151F); border-radius: 9px;
  background: var(--thm-paper, #F6F1E7); color: var(--thm-ink, #17151F);
  font-size: .8rem; font-weight: 600; cursor: pointer;
}
.thm-chip:hover { background: var(--thm-paper2, #EFE7D9); }
.thm-opt input:checked + .thm-chip {
  background: var(--thm-accent, #6D5BD0);
  border-color: var(--thm-accent, #6D5BD0);
  color: #fff;
  box-shadow: inset 0 0 0 2px var(--thm-paper, #F6F1E7);
}
.thm-opt input:focus-visible + .thm-chip { outline: 3px solid var(--thm-accent, #6D5BD0); outline-offset: 3px; }

/* Wallpaper and accent swatches are a tile grid that reflows, never a fixed
   row, so 390px has room for it. */
.thm-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: .5rem; }
.thm-tile { position: relative; }
.thm-tile input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.thm-tile-art {
  display: block; height: 58px;
  border: 1.5px solid var(--thm-ink, #17151F); border-radius: 9px;
}
.thm-tile-text { display: grid; margin-top: .25rem; font-size: .72rem; line-height: 1.3; }
.thm-tile-name { font-weight: 700; }
.thm-tile-note { color: color-mix(in srgb, var(--thm-ink, #17151F) 62%, transparent); }
.thm-tile input:checked + .thm-tile-art { box-shadow: inset 0 0 0 3px var(--thm-paper, #F6F1E7), 0 0 0 3px var(--thm-accent, #6D5BD0); }
.thm-tile input:focus-visible + .thm-tile-art { outline: 3px solid var(--thm-accent, #6D5BD0); outline-offset: 3px; }

.thm-foot {
  display: flex; flex-wrap: wrap; align-items: center; gap: .6rem;
  padding-top: .9rem; border-top: 1.5px dashed var(--thm-line, rgba(23, 21, 31, .16));
}
.thm-reset {
  padding: .4rem .8rem; border: 1.5px solid var(--thm-ink, #17151F); border-radius: 999px;
  background: none; color: var(--thm-ink, #17151F);
  font: inherit; font-size: .76rem; font-weight: 700; cursor: pointer;
}
.thm-reset:hover { background: var(--thm-paper2, #EFE7D9); }
.thm-current { margin: 0; font-family: var(--mono, monospace); font-size: .68rem; color: color-mix(in srgb, var(--thm-ink, #17151F) 62%, transparent); }

.thm-sr {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0;
  border: 0; clip-path: inset(50%); overflow: hidden; white-space: nowrap;
}

.thm-trigger {
  display: inline-flex; align-items: center; gap: .3rem;
  padding: .3rem .55rem; border: 1.5px solid transparent; border-radius: 9px;
  background: none; color: var(--thm-ink, #17151F);
  font: inherit; font-size: .74rem; font-weight: 700; cursor: pointer; white-space: nowrap;
}
.thm-trigger:hover { background: var(--thm-paper2, #EFE7D9); border-color: var(--thm-ink, #17151F); }
.thm-trigger-glyph { font-size: .9rem; line-height: 1; }
.thm-float {
  position: fixed; right: 1rem; bottom: 1rem; z-index: 500;
  display: inline-flex; align-items: center; gap: .35rem;
  padding: .45rem .7rem; border: 2px solid var(--thm-ink, #17151F); border-radius: 999px;
  background: var(--thm-paper, #F6F1E7); color: var(--thm-ink, #17151F);
  font: inherit; font-size: .76rem; font-weight: 700; cursor: pointer;
  box-shadow: 3px 3px 0 color-mix(in srgb, var(--thm-ink, #17151F) 28%, transparent);
}

/* Focus ring: 3px solid, on every interactive part (CONTRACTS.md floor). */
.thm-settings :focus-visible,
.thm-trigger:focus-visible,
.thm-float:focus-visible { outline: 3px solid var(--thm-accent, #6D5BD0); outline-offset: 2px; }

/* ── state-driven repaints of the desktop ───────────────────────────────── */

/* The first stop is the accent on purpose: it is what makes focusing a
   different business visibly re-tint the desktop. The wallpaper setting picks
   the rest of the ramp. */
html[data-wallpaper] .frame {
  background: linear-gradient(168deg,
    var(--accent) 0%, var(--wall-2) 38%, var(--wall-3) 72%, var(--wall-4) 100%);
}
/* At rest the wallpaper glow answers the theme accent rather than the violet it
   shipped with; js/os.js sets this inline while a world is hovered, which is
   the same signal the theme reads, so the two agree. */
html .wallpaper { --accent: var(--thm-accent, #6B5B8E); }
:where(html[data-wallpaper]) .wall__hill--far { background: var(--wall-hill); }
:where(html[data-wallpaper]) .wall__hill--near { background: var(--wall-near); }
:where(html[data-wallpaper]) .wall__spark { background: var(--wall-spark); box-shadow: 0 0 12px 3px var(--wall-spark); }

:where(html[data-icon-size]) .icon__art { width: calc(clamp(64px, 7.4vw, 104px) * var(--icon-scale, 1)); }
:where(html[data-icon-size]) .icon { max-width: calc(148px * var(--icon-scale, 1)); }

/* Not :where() here. These have to out-rank the plain ":root { --paper }" in
   os.css, and a zero-specificity :where() loses that comparison on source
   order alone. The attribute selector is what carries the weight. */
html[data-daynight="day"] {
  --paper: #F6F1E7; --paper-2: #EFE7D9; --ink: #17151F;
  --line: rgba(23, 21, 31, .16); --sky: #FFF8EA;
}
html[data-daynight="night"] {
  --paper: #1B1826; --paper-2: #232030; --ink: #EDE7F6;
  --line: rgba(237, 231, 246, .22); --sky: #F2ECFF;
}

/* Night needs the ink-outlined chrome inverted too, or dark-on-dark. These also
   have to out-rank os.css's own .dock / .frame__bar rules, so no :where(). */
html[data-daynight="night"] .dock,
html[data-daynight="night"] .frame__bar {
  background: color-mix(in srgb, var(--paper-2) 88%, transparent);
  color: var(--ink);
  border-color: var(--ink);
}
html[data-daynight="night"] .note,
html[data-daynight="night"] .bin,
html[data-daynight="night"] .pointer__hint {
  background: var(--paper-2); color: var(--ink); border-color: var(--ink);
}
html[data-daynight="night"] .frame { border-color: var(--ink); }
html[data-daynight="night"] .app,
html[data-daynight="night"] .case__panel { border-color: var(--ink); }
html[data-daynight="night"] .icon__name { color: var(--sky); }
html[data-daynight="night"] .icon__trade { color: color-mix(in srgb, var(--sky) 74%, transparent); }
/* Motion. The \`reduce\` setting sets data-reduce-motion, the same attribute
   js/os/a11y.js owns, so one selector covers both. The media query below is
   what actually guarantees the floor: the system preference kills movement
   whether or not any script ran. */
:where(html[data-reduce-motion]) *,
:where(html[data-reduce-motion]) *::before,
:where(html[data-reduce-motion]) *::after {
  animation-duration: .001ms !important;
  animation-iteration-count: 1 !important;
  transition-duration: .001ms !important;
  scroll-behavior: auto !important;
}
:where(html[data-reduce-motion]) .icon { opacity: 1; translate: none; scale: 1; rotate: none; }
:where(html[data-reduce-motion]) .pointer { animation: none; }

/* The floor, enforced by CSS alone: if the person asked for less movement, they
   get less movement whether or not any script ever ran. The settings toggle can
   only ever add movement back under explicit opt-in, never remove the guard. */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: .001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .001ms !important;
    scroll-behavior: auto !important;
  }
  .icon { opacity: 1; translate: none; scale: 1; rotate: none; }
  .pointer { animation: none; }
}

@media (max-width: 420px) {
  .thm-tiles { grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); }
  .thm-settings { border-radius: 14px; }
}
`;

/* ══ the controller ═══════════════════════════════════════════════════════ */

/**
 * @param {object} [opts]
 * @param {HTMLElement} [opts.root]   element carrying the state attributes (default <html>)
 * @param {Storage} [opts.storage]    anything with getItem/setItem/removeItem
 * @param {string} [opts.key]         storage key
 * @param {Array} [opts.worlds]       manifest, for the accent-by-slug lookup
 * @param {object} [opts.bus]         ctx.bus, for 'theme:changed'
 */
export function createTheme(opts = {}) {
  const root = opts.root ?? document.documentElement;
  const storage = opts.storage ?? safeStorage();
  const key = opts.key ?? STORAGE_KEY;
  const worlds = Array.isArray(opts.worlds) ? opts.worlds : WORLDS;

  let bus = opts.bus ?? null;
  const reduced = safeMedia('(prefers-reduced-motion: reduce)');
  const scheme = safeMedia('(prefers-color-scheme: dark)');

  let state = load();
  let panel = null;
  let trigger = null;
  let polite = null;
  let lastFocus = null;
  let worldSlug = null;      // the world currently holding the room's light
  const listeners = new Set();

  /* ── validation ── */

  function sanitise(raw) {
    const out = { ...THEME_DEFAULTS };
    if (!raw || typeof raw !== 'object') return out;
    out.wallpaper = oneOf(raw.wallpaper, WALLPAPERS) ?? THEME_DEFAULTS.wallpaper;
    out.accentMode = oneOf(raw.accentMode, { world: 1, pin: 1 }) ?? THEME_DEFAULTS.accentMode;
    out.accent = typeof raw.accent === 'string' && HEX.test(raw.accent) ? raw.accent : THEME_DEFAULTS.accent;
    out.iconSize = oneOf(raw.iconSize, ICON_SIZES) ?? THEME_DEFAULTS.iconSize;
    out.dayNight = oneOf(raw.dayNight, DAYNIGHT) ?? THEME_DEFAULTS.dayNight;
    out.motion = oneOf(raw.motion, MOTION) ?? THEME_DEFAULTS.motion;
    return out;
  }

  function load() {
    try {
      const text = storage?.getItem(key);
      if (!text) return { ...THEME_DEFAULTS };
      return sanitise(JSON.parse(text));
    } catch {
      return { ...THEME_DEFAULTS }; // unreadable or corrupt: start clean, never throw
    }
  }

  function save() {
    try {
      storage?.setItem(key, JSON.stringify(state));
    } catch { /* private mode, quota, disabled storage: the session still works */ }
  }

  /* ── the paint ── */

  /** The accent actually in force: the world's if one owns the room, else the pin. */
  function activeAccent() {
    if (state.accentMode === 'world') {
      const w = worlds.find((x) => x.slug === worldSlug);
      if (w && HEX.test(w.accent)) return w.accent;
    }
    return HEX.test(state.accent) ? state.accent : THEME_DEFAULTS.accent;
  }

  function effectiveDayNight() {
    if (state.dayNight !== 'auto') return state.dayNight;
    return scheme.matches ? 'night' : 'day';
  }

  function effectiveMotion() {
    if (state.motion === 'reduce') return 'reduce';
    if (state.motion === 'full') return reduced.matches ? 'reduce' : 'full';
    return reduced.matches ? 'reduce' : 'full';
  }

  function paint() {
    const wall = WALLPAPERS[state.wallpaper] ?? WALLPAPERS.dusk;
    const accent = activeAccent();

    // --accent on <html> is the whole point: css/os.css reads it for the frame
    // gradient, so pinning a colour or focusing a world re-tints the room.
    root.style.setProperty('--accent', accent);
    // Peers can opt in to the tint without re-deriving it.
    root.style.setProperty('--thm-accent', accent);
    root.style.setProperty('--thm-accent-soft', `color-mix(in srgb, ${accent} 30%, transparent)`);

    root.setAttribute('data-wallpaper', state.wallpaper);
    root.style.setProperty('--wall-1', wall.stops[0]);
    root.style.setProperty('--wall-2', wall.stops[1]);
    root.style.setProperty('--wall-3', wall.stops[2]);
    root.style.setProperty('--wall-4', wall.stops[3]);
    root.style.setProperty('--wall-hill', wall.hill);
    root.style.setProperty('--wall-near', wall.near);
    root.style.setProperty('--wall-glow', wall.glow);
    root.style.setProperty('--wall-spark', wall.spark);

    root.setAttribute('data-icon-size', state.iconSize);
    root.style.setProperty('--icon-scale', String(ICON_SIZES[state.iconSize]?.scale ?? 1));

    const dn = effectiveDayNight();
    root.setAttribute('data-daynight', dn);
    const pal = DAYNIGHT[dn] ?? DAYNIGHT.day;
    // Mirror the palette onto the panel's own custom properties so the Settings
    // window reads the same values as the rest of the desktop.
    root.style.setProperty('--thm-paper', pal.paper);
    root.style.setProperty('--thm-paper2', pal.paper2);
    root.style.setProperty('--thm-ink', pal.ink);
    root.style.setProperty('--thm-line', pal.line);

    // One spelling, shared with js/os/a11y.js: data-reduce-motion is set only
    // when movement is actually off, and removed when it is not, so the CSS in
    // this file and the a11y stylesheet cannot disagree about the state.
    if (effectiveMotion() === 'reduce') root.setAttribute('data-reduce-motion', 'true');
    else root.removeAttribute('data-reduce-motion');
    root.setAttribute('data-motion', effectiveMotion());

    syncPanel();
    for (const fn of listeners) fn(state, { accent, dayNight: dn, motion: effectiveMotion() });
    // Both channels: ctx.bus for modules inside the OS, the DOM event for
    // anything that mounts outside the bus.
    bus?.emit?.('theme:changed', { accent, mode: state.accentMode });
    document.dispatchEvent(new CustomEvent('works:themechange', {
      detail: { ...state, accent, dayNight: dn },
    }));
  }

  /* ── mutation ── */

  function set(patch, { announce } = {}) {
    const next = sanitise({ ...state, ...patch });
    const changed = Object.keys(next).some((k) => next[k] !== state[k]);
    state = next;
    if (changed || patch.force) save();
    paint();
    if (announce) say(announce);
    return state;
  }

  function setAccent(value, opts) {
    const hex = typeof value === 'string' && HEX.test(value) ? value : THEME_DEFAULTS.accent;
    return set({ accent: hex, accentMode: 'pin' }, { announce: opts?.announce });
  }

  function setWallpaper(name, opts) {
    if (!Object.hasOwn(WALLPAPERS, name ?? '')) return state;
    return set({ wallpaper: name }, { announce: opts?.announce ?? `${WALLPAPERS[name].label} wallpaper` });
  }

  function setIconSize(size, opts) {
    if (!Object.hasOwn(ICON_SIZES, size ?? '')) return state;
    return set({ iconSize: size }, { announce: opts?.announce ?? `icons ${ICON_SIZES[size].label.toLowerCase()}` });
  }

  function setDayNight(value, opts) {
    if (value !== 'auto' && !Object.hasOwn(DAYNIGHT, value)) return state;
    return set({ dayNight: value }, { announce: opts?.announce ?? (value === 'auto' ? 'appearance follows the system' : `${DAYNIGHT[value].label} appearance`) });
  }

  /** Hand the room's light to a world, or take it back with null. */
  function applyWorldAccent(slug) {
    const next = worlds.some((w) => w.slug === slug) ? slug : null;
    if (next === worldSlug) return state;
    worldSlug = next;
    paint();
    return state;
  }

  function accentOf(slug) {
    const w = worlds.find((x) => x.slug === slug);
    return w && HEX.test(w.accent) ? w.accent : null;
  }

  function reset(opts) {
    Object.assign(state, THEME_DEFAULTS);
    worldSlug = null;
    save();
    paint();
    say(opts?.announce ?? 'appearance reset');
    return state;
  }

  /* ── announcements ── */

  function say(text) {
    polite ??= document.createElement('p');
    if (!polite.isConnected) {
      polite.className = 'thm-sr';
      polite.setAttribute('role', 'status');
      polite.setAttribute('aria-live', 'polite');
      document.body.append(polite);
    }
    polite.textContent = text;
  }

  /* ══ the Settings app ══════════════════════════════════════════════════ */

  function buildPanel() {
    const dlg = document.createElement('dialog');
    dlg.className = 'thm-settings';
    dlg.setAttribute('aria-labelledby', 'thm-title');
    dlg.innerHTML = `
<div class="thm-bar">
  <span class="thm-mark" aria-hidden="true">${MARK}</span>
  <h2 class="thm-title" id="thm-title">Settings</h2>
  <button type="button" class="thm-close" data-thm-close>close</button>
</div>
<div class="thm-body">
  <fieldset class="thm-group">
    <legend class="thm-legend">Wallpaper</legend>
    <div class="thm-tiles" data-thm-wallpapers role="radiogroup" aria-label="Wallpaper"></div>
  </fieldset>

  <fieldset class="thm-group">
    <legend class="thm-legend">Accent colour</legend>
    <p class="thm-hint" data-thm-accent-hint></p>
    <div class="thm-opts" data-thm-accentmode role="radiogroup" aria-label="Accent source"></div>
    <div class="thm-tiles" data-thm-accents role="radiogroup" aria-label="Pinned accent colour"></div>
  </fieldset>

  <fieldset class="thm-group">
    <legend class="thm-legend">Icon size</legend>
    <div class="thm-opts" data-thm-iconsize role="radiogroup" aria-label="Icon size"></div>
  </fieldset>

  <fieldset class="thm-group">
    <legend class="thm-legend">Day or night</legend>
    <div class="thm-opts" data-thm-daynight role="radiogroup" aria-label="Day or night"></div>
  </fieldset>

  <fieldset class="thm-group">
    <legend class="thm-legend">Movement</legend>
    <div class="thm-opts" data-thm-motion role="radiogroup" aria-label="Movement"></div>
  </fieldset>

  <div class="thm-foot">
    <button type="button" class="thm-reset" data-thm-reset>Reset to defaults</button>
    <p class="thm-current" data-thm-current></p>
  </div>
</div>`;

    // Radio group helper. Real inputs, so arrows, Home/End and Space all work
    // without a line of key handling here.
    const group = (host, name, opts, current, onPick) => {
      host.replaceChildren(...opts.map((o) => {
        const label = document.createElement('label');
        label.className = o.tile ? 'thm-tile' : 'thm-opt';
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = `thm-${name}`;
        input.value = o.value;
        input.checked = o.value === current;
        input.addEventListener('change', () => { if (input.checked) onPick(o.value); });
        const face = document.createElement(o.tile ? 'span' : 'span');
        face.className = o.tile ? 'thm-tile-art' : 'thm-chip';
        if (o.tile && o.style) face.setAttribute('style', o.style);
        if (o.tile) {
          const text = document.createElement('span');
          text.className = 'thm-tile-text';
          text.innerHTML = `<span class="thm-tile-name"></span><span class="thm-tile-note"></span>`;
          text.querySelector('.thm-tile-name').textContent = o.label;
          text.querySelector('.thm-tile-note').textContent = o.note;
          label.append(input, face, text);
        } else {
          face.textContent = o.label;
          label.append(input, face);
        }
        return label;
      }));
    };

    group(dlg.querySelector('[data-thm-wallpapers]'), 'wallpaper',
      Object.entries(WALLPAPERS).map(([value, w]) => ({
        value, label: w.label, note: w.note, tile: true,
        style: `background: linear-gradient(168deg, ${w.stops.join(', ')})`,
      })),
      state.wallpaper, (v) => setWallpaper(v));

    group(dlg.querySelector('[data-thm-accentmode]'), 'accentmode', [
      { value: 'world', label: 'Follow the focused world' },
      { value: 'pin', label: 'Use my pinned colour' },
    ], state.accentMode, (v) => {
      if (v === 'pin') setAccent(state.accent, { announce: `accent pinned to ${state.accent}` });
      else set({ accentMode: 'world' }, { announce: 'accent follows the world under the pointer' });
    });

    group(dlg.querySelector('[data-thm-accents]'), 'accent', ACCENTS.map((a) => ({
      value: a.value, label: a.label, note: a.value, tile: true,
      style: `background: ${a.value}`,
    })), state.accent, (v) => setAccent(v, { announce: `accent ${v}` }));

    group(dlg.querySelector('[data-thm-iconsize]'), 'iconsize',
      Object.entries(ICON_SIZES).map(([value, s]) => ({ value, label: s.label })),
      state.iconSize, (v) => setIconSize(v));

    group(dlg.querySelector('[data-thm-daynight]'), 'daynight',
      [{ value: 'auto', label: 'Auto' }, ...Object.entries(DAYNIGHT).map(([value, d]) => ({ value, label: d.label }))],
      state.dayNight, (v) => setDayNight(v));

    group(dlg.querySelector('[data-thm-motion]'), 'motion',
      Object.entries(MOTION).map(([value, label]) => ({ value, label })),
      state.motion, (v) => set({ motion: v }, { announce: MOTION[v] }));

    dlg.querySelector('[data-thm-close]').addEventListener('click', () => closeSettings());
    dlg.querySelector('[data-thm-reset]').addEventListener('click', () => reset());

    // Native Escape fires `cancel` before closing. The desktop has its own
    // document-level Escape that would tear down a world window underneath us,
    // so the panel takes the key: stop it reaching the document, close here,
    // restore focus.
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); closeSettings(); });
    dlg.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSettings(); }
      e.stopPropagation(); // never let the desktop act on keys typed in Settings
    });

    return dlg;
  }

  /** Reflect state onto the panel without rebuilding it, so focus survives. */
  function syncPanel() {
    if (!panel?.isConnected) return;
    const check = (name, value) => {
      const input = panel.querySelector(`input[name="thm-${name}"][value="${CSS.escape(value)}"]`);
      if (input) input.checked = true;
    };
    check('wallpaper', state.wallpaper);
    check('accentmode', state.accentMode);
    check('accent', state.accent);
    check('iconsize', state.iconSize);
    check('daynight', state.dayNight);
    check('motion', state.motion);

    const hint = panel.querySelector('[data-thm-accent-hint]');
    const owner = worlds.find((w) => w.slug === worldSlug);
    if (hint) {
      hint.textContent = state.accentMode === 'world'
        ? (owner ? `${owner.name} is lighting the desktop right now.` : 'The desktop takes its colour from whichever world you focus or open.')
        : `Pinned to ${state.accent}. Focused worlds no longer change the room.`;
    }
    const cur = panel.querySelector('[data-thm-current]');
    if (cur) {
      cur.textContent = `accent ${activeAccent()} · ${WALLPAPERS[state.wallpaper]?.label ?? state.wallpaper} · ${effectiveDayNight()} · motion ${effectiveMotion()}`;
    }
    // In world mode the pinned swatches are inert; say so rather than let a
    // click appear to do nothing.
    const pinned = panel.querySelector('[data-thm-accents]');
    if (pinned) pinned.querySelectorAll('input').forEach((i) => { i.disabled = state.accentMode !== 'pin'; });
  }

  function openSettings(triggerEl) {
    if (!panel) panel = buildPanel();
    if (!panel.isConnected) document.body.append(panel);
    syncPanel();
    lastFocus = triggerEl ?? document.activeElement;
    if (!panel.open) panel.showModal();
    panel.querySelector('[data-thm-close]')?.focus({ preventScroll: true });
    say('Settings open. Escape closes it.');
  }

  function closeSettings() {
    if (!panel?.open) return;
    panel.close();
    const back = lastFocus && lastFocus.isConnected ? lastFocus : trigger;
    (back ?? document.querySelector('.icon'))?.focus?.({ preventScroll: true });
    say('Settings closed');
  }

  function toggleSettings(triggerEl) {
    if (panel?.open) closeSettings();
    else openSettings(triggerEl ?? trigger);
  }

  /** The button that opens Settings, placed in the dock if the desktop has one. */
  function mountTrigger() {
    if (trigger?.isConnected) return trigger;
    const dock = document.querySelector('[data-dock]');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = dock ? 'thm-trigger' : 'thm-trigger thm-float';
    btn.dataset.thmTrigger = '';
    btn.innerHTML = `<span class="thm-trigger-glyph" aria-hidden="true">☰</span><span>settings</span>`;
    btn.addEventListener('click', () => openSettings(btn));
    (dock ?? document.body).append(btn);
    trigger = btn;
    return btn;
  }

  /* ── the world's light ── */

  // Adopt the focused world's accent without touching js/os.js: it already tags
  // every icon and dock button with data-slug / data-dock-slug and sets an
  // inline --accent on each. Reading that attribute is enough.
  function slugFrom(node) {
    const host = node?.closest?.('[data-slug], [data-dock-slug]');
    if (!host) return null;
    const slug = host.dataset.slug ?? host.dataset.dockSlug;
    return worlds.some((w) => w.slug === slug) ? slug : null;
  }

  function onWorldSignal(e) {
    const slug = slugFrom(e.target);
    if (slug !== worldSlug) applyWorldAccent(slug);
  }

  function onWorldLeave(e) {
    // Moving between two world controls should not drop the light.
    if (slugFrom(e.relatedTarget)) return;
    if (state.accentMode === 'world' && worldSlug !== null) applyWorldAccent(null);
  }

  /** Whoever opens a window can hand the room its light explicitly. */
  function onOpenWorld(e) {
    const slug = e.detail?.slug;
    if (worlds.some((w) => w.slug === slug)) applyWorldAccent(slug);
  }

  function wire() {
    document.addEventListener('pointerover', onWorldSignal, { passive: true });
    document.addEventListener('focusin', onWorldSignal);
    document.addEventListener('pointerout', onWorldLeave, { passive: true });
    document.addEventListener('focusout', onWorldLeave);
    document.addEventListener('works:worldopen', onOpenWorld);
    reduced.addEventListener?.('change', paint);
    scheme.addEventListener?.('change', paint);
  }

  function unwire() {
    document.removeEventListener('pointerover', onWorldSignal);
    document.removeEventListener('focusin', onWorldSignal);
    document.removeEventListener('pointerout', onWorldLeave);
    document.removeEventListener('focusout', onWorldLeave);
    document.removeEventListener('works:worldopen', onOpenWorld);
    reduced.removeEventListener?.('change', paint);
    scheme.removeEventListener?.('change', paint);
  }

  /* ── public surface ── */

  let mounted = false;

  function init() {
    paint();
    if (!mounted) { wire(); mounted = true; }
    return api;
  }

  function destroy() {
    if (!mounted) return;
    unwire();
    mounted = false;
    closeSettings();
    trigger?.remove();
    trigger = null;
    listeners.clear();
  }

  // Styles travel with the module: a Settings window is useless unstyled, and
  // this file is its own owner, so the sheet is injected once and removed with
  // the module rather than left orphaned in the head.
  function ensureStyle() {
    if (document.getElementById('thm-style')) return;
    const el = document.createElement('style');
    el.id = 'thm-style';
    el.textContent = STYLE;
    document.head.append(el);
  }

  const api = {
    // Brand, so mount() can tell this instance apart from a foreign object that
    // merely happens to expose the same methods.
    __os11Theme: true,
    init,
    get: () => ({ ...state }),
    set,
    setAccent,
    setWallpaper,
    setIconSize,
    setDayNight,
    applyWorldAccent,
    accentOf,
    subscribe(fn) { if (typeof fn === 'function') { listeners.add(fn); fn(state, {}); } return () => listeners.delete(fn); },
    openSettings,
    closeSettings,
    toggleSettings,
    mountTrigger,
    destroy,
    ensureStyle,
    /** Adopt a ctx.bus after construction — mount() may arrive after import. */
    rebind(b) { bus = b ?? null; },
    reset,
    settingsEl: () => panel,
    isOpen: () => Boolean(panel?.open),
  };

  return api;
}

/* ══ helpers ══════════════════════════════════════════════════════════════ */

// Storage access throws in more situations than it should: Safari private
// browsing, disabled cookies, sandboxed iframes. A theme is not worth a crash.
function safeStorage() {
  try {
    const s = window.localStorage;
    const probe = '__thm__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

function safeMedia(query) {
  try {
    return window.matchMedia(query);
  } catch {
    return { matches: false, addEventListener() {}, removeEventListener() {} };
  }
}

/* ══ contract entry point ═════════════════════════════════════════════════
 * mount(ctx) is the shape every OS module exports (CONTRACTS.md). This one is
 * also safe to import and use standalone — createTheme() works with no ctx at
 * all — so a page that only wants the accent can skip the bus entirely.
 *
 * Every ctx field is treated as optional. A missing bus costs the theme:changed
 * broadcast, not the theme; a missing store costs nothing, since persistence
 * here is localStorage and deliberately independent of ctx.store. */

export function mount(ctx) {
  // ctx is documented as always present, but a boot sequence assembling a
  // partial context must not be able to take the desktop down over it.
  const c = (ctx && typeof ctx === 'object') ? ctx : {};
  ensureStyleFor(c);

  // Reuse the singleton only when ctx.theme is genuinely one of ours. A duck-typed
  // check is not enough: another module could satisfy it while lacking destroy(),
  // which would turn teardown into a TypeError. isOurs is the honest test.
  const instance = isOurs(c.theme) ? c.theme : getOrCreate(c);

  // Publish onto ctx. js/os/state.js hands every module a context whose subsystem
  // fields start null and are filled in by boot as each module mounts, so peers
  // read ctx.theme rather than importing it. Without this line every other module
  // sees null and silently loses the accent.
  c.theme = instance;

  try {
    instance.init();
    instance.mountTrigger();
  } catch {
    // A theme that cannot start must not take the desktop with it. The panel
    // still works if it is opened directly; the chrome just keeps its CSS
    // defaults. Degrade rather than throw.
  }

  // Two ways the room changes hands. `win:open` is the contracted event a
  // window emits when a business opens; `works:worldopen` is the lighter DOM
  // signal for callers outside the bus. Both are optional and both degrade to
  // simply not tracking.
  const slugOf = (e) => e?.slug ?? e?.appId ?? e?.detail?.slug ?? e?.detail?.appId ?? null;
  const off = [
    c.bus?.on?.('win:open', (e) => instance.applyWorldAccent(slugOf(e))),
    c.bus?.on?.('works:worldopen', (e) => instance.applyWorldAccent(slugOf(e))),
  ].filter((f) => typeof f === 'function');

  if (typeof window !== 'undefined') window.worksTheme = instance;

  return {
    destroy() {
      for (const f of off) { try { f(); } catch { /* peer already gone */ } }
      // Only tear down if this mount owns the singleton. A second mount reusing
      // the first one's instance must not kill the desktop out from under it.
      if (instance === singleton) instance.destroy();
    },
  };
}

function ensureStyleFor(ctx) {
  if (document.getElementById('thm-style')) return;
  const el = document.createElement('style');
  el.id = 'thm-style';
  el.textContent = STYLE;
  (ctx.root?.ownerDocument ?? document).head.append(el);
}

let singleton = null;

// True only for an object this module actually built. The brand property is what
// distinguishes it from a duck-typed impostor that happens to expose
// setWallpaper; reusing such an object would break every method we then call.
const isOurs = (t) => Boolean(t) && t.__os11Theme === true && typeof t.destroy === 'function';

function getOrCreate(ctx) {
  singleton ??= createTheme({
    root: document.documentElement,
    worlds: WORLDS,
    bus: ctx.bus ?? null,
  });
  if (singleton) singleton.rebind(ctx.bus ?? null);
  return singleton;
}

// Painted eagerly on import so a reload never flashes the wrong desktop before
// the OS finishes booting, and the trigger is mounted so Settings is reachable
// even where no boot sequence calls mount() (works/index.html today).
const theme = getOrCreate({});
theme.ensureStyle();
theme.init();
theme.mountTrigger();
if (typeof window !== 'undefined') window.worksTheme = theme;

export const THEMES = { WALLPAPERS, ACCENTS, ICON_SIZES, DAYNIGHT, MOTION };
export default theme;