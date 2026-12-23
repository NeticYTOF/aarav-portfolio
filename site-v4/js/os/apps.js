// apps.js — the app registry.
//
// This is the one place that knows what is launchable on this desktop and what
// each launchable is. The ten businesses and the system apps are the same kind
// of thing here: an id, some metadata, a window default, and a function that
// puts content in a window body. Nothing else in the OS is allowed to invent
// an app.
//
// Two rules make this file the load-bearing one it is.
//
// 1. Opening an app costs exactly ONE world request. Not zero (the visitor
//    asked), not two (the classic double-load). The mechanism is the single
//    shared frame owned by this module: one <iframe>, created once, and moved
//    between window bodies only ever while it is sitting on about:blank.
//    Moving a frame that still has a live document in it unloads its browsing
//    context and refetches the world — that is a browser fact, not a bug in
//    this code, and it is why the frame is never reparented while mounted.
//    Maximising does not touch the frame at all; only a box around it changes.
//
// 2. Opening /works/ fetches nothing. js/lazy.js owns the one live world and
//    is not even constructed here at module scope — a module that fetches on
//    import is a module that breaks the performance floor for every module
//    that imports it. Every sibling module here is reached by dynamic import
//    at the moment its app is opened.
//
// Contract: see CONTRACTS.md. This module exports the standard mount(ctx) and
// the read-only registry data. Sibling modules are never imported statically.

import { WORLDS } from '../worlds.js';
import { iconMarkup as worldIconInner, worldUrl } from '../os-shell.js';
import { createWorldLoader, STATUS } from '../lazy.js';

// ── system app icons ────────────────────────────────────────────────────────
// Same 96×112 field as the business icons, hand-drawn per app. A generic
// rounded square per system app is exactly the sameness this desktop exists
// to avoid, and these ship as inner markup for the same reason: one shared
// template would make the OS furniture look like a template.

const INK = '#17151F';

const SYSTEM_ICONS = {
  'sys:explorer': `
    <rect x="14" y="34" width="68" height="58" rx="6" fill="#F4C96B" stroke="${INK}" stroke-width="2.4"/>
    <path d="M14 40a6 6 0 0 1 6-6h18l8 8h30a6 6 0 0 1 6 6v6H14z" fill="#F9DE9A" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
    <g fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round" opacity=".55">
      <path d="M28 60h40M28 70h28M28 80h34"/>
    </g>`,

  'sys:settings': `
    <rect x="16" y="24" width="64" height="72" rx="8" fill="#EDE9F7" stroke="${INK}" stroke-width="2.4"/>
    <g stroke="${INK}" stroke-width="2.4" stroke-linecap="round">
      <path d="M28 42h40M28 58h40M28 74h40"/>
    </g>
    <g fill="#6D5BD0" stroke="${INK}" stroke-width="2.4">
      <circle cx="56" cy="42" r="5.5"/>
      <circle cx="38" cy="58" r="5.5"/>
      <circle cx="52" cy="74" r="5.5"/>
    </g>`,

  'sys:about': `
    <rect x="12" y="22" width="72" height="52" rx="7" fill="#2C2A3A" stroke="${INK}" stroke-width="2.4"/>
    <path d="M12 62h72v6a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4z" fill="#4A4658" stroke="${INK}" stroke-width="2.4"/>
    <circle cx="66" cy="78" r="3" fill="#8F88A6"/>
    <path d="M30 84h20" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
    <path d="M24 44a10 10 0 0 1 14-9 8 8 0 0 1 15 6 8 8 0 0 1-5 12H24z" fill="#F7B267"/>
    <path d="M24 53h24" stroke="#B4703A" stroke-width="1.6" opacity=".6"/>`,

  'sys:shortcuts': `
    <rect x="10" y="34" width="76" height="52" rx="7" fill="#F1EDE4" stroke="${INK}" stroke-width="2.4"/>
    <g fill="#D8D2C4" stroke="${INK}" stroke-width="1.8">
      <rect x="18" y="42" width="13" height="11" rx="2.5"/>
      <rect x="35" y="42" width="13" height="11" rx="2.5"/>
      <rect x="52" y="42" width="13" height="11" rx="2.5"/>
      <rect x="69" y="42" width="9" height="11" rx="2.5"/>
      <rect x="18" y="57" width="18" height="11" rx="2.5"/>
      <rect x="40" y="57" width="13" height="11" rx="2.5"/>
      <rect x="57" y="57" width="21" height="11" rx="2.5"/>
    </g>
    <rect x="26" y="72" width="44" height="8" rx="3" fill="#C9C2B2" stroke="${INK}" stroke-width="1.8"/>`,
};

// ── window defaults ─────────────────────────────────────────────────────────
// Desktop geometry. A phone never gets a 960px window, so every default is
// clamped at placement time rather than baked in twice.

const clamp01 = (n) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

function windowDefault(width, height, extra = {}) {
  return {
    width,
    height,
    minWidth: extra.minWidth ?? 320,
    minHeight: extra.minHeight ?? 240,
    resizable: extra.resizable !== false,
    ...extra,
  };
}

// Cascade: each app opens a little further down-right than the last, wrapping
// back to the top-left rather than walking off a laptop screen.
function cascade(index) {
  const step = 26;
  const wrap = 6;
  const i = Math.max(0, index | 0);
  return { x: (i % wrap) * step, y: (i % wrap) * step };
}

// ── the ten businesses ──────────────────────────────────────────────────────
// Built from the manifest. Slug, name, trade, art direction and accent are
// read from js/worlds.js and never re-declared here — this registry describes
// how a business opens, not what it is.

const WORLD_APPS = WORLDS.map((w, i) => ({
  id: w.slug,
  kind: 'world',
  slug: w.slug,
  name: w.name,
  trade: w.trade,
  line: w.line,
  description: w.icon,
  accent: w.accent,
  keywords: [w.name, w.trade, w.line, 'business', 'website', 'world', w.slug],
  window: windowDefault(1000, 700, {
    minWidth: 360,
    minHeight: 320,
    x: cascade(i).x,
    y: cascade(i).y,
  }),
}));

// ── system apps ─────────────────────────────────────────────────────────────
// Each one names the sibling module that owns its content. The module is
// dynamic-imported on first open, so a system app that has not been opened
// costs the desktop nothing — the same floor the worlds sit on.

const SYSTEM_APPS = [
  {
    id: 'sys:explorer',
    kind: 'system',
    name: 'File Explorer',
    trade: 'browse the desktop',
    line: 'folders, documents, and the ten businesses as files',
    accent: '#C98A2E',
    keywords: ['files', 'explorer', 'folder', 'documents', 'browse', 'disk'],
    window: windowDefault(900, 600, { minWidth: 520, minHeight: 360, x: 40, y: 30 }),
    module: () => import('./explorer.js'),
    entry: 'mountFileExplorer',
  },
  {
    id: 'sys:settings',
    kind: 'system',
    name: 'Settings',
    trade: 'wallpaper, accent and motion',
    line: 'the look of the desktop, and how much of it moves',
    accent: '#6D5BD0',
    keywords: ['settings', 'preferences', 'theme', 'wallpaper', 'accent', 'motion', 'dark'],
    window: windowDefault(720, 560, { minWidth: 380, minHeight: 320, x: 70, y: 50 }),
    // Settings is not a module of its own. js/os/theme.js owns the theme
    // singleton and renders its panel as a self-centring native <dialog>,
    // because a panel sized to a window body would break at every viewport.
    // So this app hands over to the live singleton and its window explains
    // where the panel went, rather than pretending to host a second copy.
    use: (host, appCtx) => {
      const theme = appCtx.theme;
      if (typeof theme?.openSettings !== 'function') {
        throw new Error('the theme module is not available on this desktop');
      }
      host.append(panel('Settings', theme.line ?? 'The look of the desktop, and how much of it moves.'));
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'app-panel__action';
      btn.textContent = 'open settings';
      const holder = host.querySelector('.app-panel');
      holder?.append(btn);

      const open = () => theme.openSettings?.(btn);
      btn.addEventListener('click', open);
      open();   // opening the app should open the panel, not make you click twice

      return {
        destroy() {
          btn.removeEventListener('click', open);
          // Only close it if this window is the one that opened it.
          if (theme.isOpen?.()) theme.closeSettings?.();
        },
      };
    },
  },
  {
    id: 'sys:about',
    kind: 'system',
    name: 'About This Desktop',
    trade: 'what you are looking at',
    line: 'ten fictional businesses, each its own website, on one small computer',
    accent: '#F7B267',
    keywords: ['about', 'help', 'info', 'readme', 'what is this', 'desktop'],
    window: windowDefault(620, 520, { minWidth: 320, minHeight: 280, x: 110, y: 70 }),
    // No sibling module: this one is written here, because an About box that
    // needs a second network round trip to describe this page is silly.
    build: buildAbout,
  },
  {
    id: 'sys:shortcuts',
    kind: 'system',
    name: 'Keyboard Shortcuts',
    trade: 'drive it without a mouse',
    line: 'every command on this desktop, and the key that runs it',
    accent: '#4F6B4A',
    keywords: ['keyboard', 'shortcuts', 'keys', 'help', 'accessible', 'commands'],
    window: windowDefault(640, 520, { minWidth: 320, minHeight: 280, x: 90, y: 60 }),
    build: buildShortcuts,
  },
];

export const APPS = Object.freeze([...WORLD_APPS, ...SYSTEM_APPS].map(Object.freeze));

/** Every launchable app, in desktop order. */
export const listApps = () => APPS;

/** Just the ten businesses. */
export const worldApps = () => APPS.filter((a) => a.kind === 'world');

/** File Explorer and the rest of the system furniture. */
export const systemApps = () => APPS.filter((a) => a.kind === 'system');

/** Apps of one kind: byKind('world'), byKind('system'). */
export const byKind = (kind) => APPS.filter((a) => a.kind === kind);

/** One app by id, or undefined. Ids are world slugs or `sys:*` names. */
export const getApp = (id) => APPS.find((a) => a.id === id) ?? null;

/**
 * Inline SVG for an app id — the form the window data shape asks for.
 * Falls back to a neutral plate rather than an empty string, because a window
 * with a broken icon looks like a bug and a window with a plain one does not.
 */
export function appIcon(id, { size = 32 } = {}) {
  const app = getApp(id);
  const inner = app?.kind === 'world'
    ? worldIconInner(app.slug)
    : SYSTEM_ICONS[id] ?? '';
  const body = inner || `<rect x="18" y="24" width="60" height="72" rx="8" fill="#DCD7CB" stroke="${INK}" stroke-width="2.4"/>`;
  return `<svg viewBox="0 0 96 112" width="${size}" height="${Math.round((size * 112) / 96)}" aria-hidden="true" focusable="false">${body}</svg>`;
}

/** True for the ten business apps. */
export const isWorldApp = (id) => getApp(id)?.kind === 'world';

/** Absolute URL of a business's own site, for "open in a new tab". */
export const appUrl = (id) => {
  const app = getApp(id);
  return app?.kind === 'world' ? worldUrl(app.slug) : null;
};

// ── built-in system app content ─────────────────────────────────────────────

function panel(title, lede) {
  const root = document.createElement('div');
  root.className = 'app-panel';
  const h = document.createElement('h3');
  h.className = 'app-panel__title';
  h.textContent = title;
  root.append(h);
  if (lede) {
    const p = document.createElement('p');
    p.className = 'app-panel__lede';
    p.textContent = lede;
    root.append(p);
  }
  return root;
}

function buildAbout(host) {
  const root = panel('About This Desktop', WORLDS.length + ' fictional businesses, each built as its own website.');

  const list = document.createElement('ul');
  list.className = 'app-panel__list';
  for (const w of WORLDS) {
    const li = document.createElement('li');
    const b = document.createElement('b');
    b.textContent = w.name;
    const t = document.createElement('span');
    t.textContent = ` — ${w.trade}`;
    li.append(b, t);
    list.append(li);
  }
  root.append(list);

  const p = document.createElement('p');
  p.className = 'app-panel__foot';
  p.textContent =
    'Every one of them is a real, separate site. Opening an app here loads that site '
    + 'once, on purpose, and nothing at all until you ask for it.';
  root.append(p);

  host.append(root);
  return { destroy() {} };
}

const SHORTCUTS = [
  ['Meta', 'open the start menu'],
  ['Meta + A', 'show every app'],
  ['Alt + Tab', 'switch between open windows'],
  ['Escape', 'close the topmost thing, one layer at a time'],
  ['Meta + W', 'close the focused window'],
  ['Meta + M', 'minimise the focused window'],
  ['Enter', 'step into a window; Escape comes back out'],
  ['Arrow keys', 'move between desktop icons'],
  ['Tab / Shift + Tab', 'move between every control, in order'],
];

function buildShortcuts(host) {
  const root = panel('Keyboard Shortcuts', 'This desktop is fully operable without a mouse.');

  const dl = document.createElement('dl');
  dl.className = 'app-panel__keys';
  for (const [keys, what] of SHORTCUTS) {
    const dt = document.createElement('dt');
    const kbd = document.createElement('kbd');
    kbd.textContent = keys;
    dt.append(kbd);
    const dd = document.createElement('dd');
    dd.textContent = what;
    dl.append(dt, dd);
  }
  root.append(dl);

  host.append(root);
  return { destroy() {} };
}

// ── the registry ────────────────────────────────────────────────────────────

/**
 * Mount the app registry into a context.
 *
 * @param {object} ctx  the shared OS context (see CONTRACTS.md). Every field is
 *                      optional; a registry with no context still answers every
 *                      question it is asked, it just cannot open anything.
 * @returns {object} the registry api, plus destroy()
 */
export function mount(ctx = {}) {
  const bus = ctx.bus ?? null;

  // ctx peers are read LAZILY, every time. The composition root mounts apps
  // before wm (CONTRACTS.md mount order), so ctx.wm is still undefined at this
  // moment and ctx.theme is still undefined a moment later. Capturing them into
  // locals here would hand every system app a permanently empty context and
  // make the registry unable to open a window at all.
  const peer = (key) => ctx[key];

  // Created here, not at module scope: constructing the loader injects its
  // stylesheet, and a module that reaches the network on import breaks the
  // zero-fetch floor for every importer.
  let world = null;
  const ensureWorld = () => {
    if (!world) world = createWorldLoader({ onChange: onWorldStatus });
    return world;
  };

  // The one live frame. Created on first world open and never thrown away, so
  // the document inside it survives every window move and every maximise.
  let frame = null;
  let frameStage = null;

  /** Where a detached frame waits so it is never orphaned mid-document. */
  function stage() {
    if (frameStage?.isConnected) return frameStage;
    frameStage = document.createElement('div');
    frameStage.className = 'app-stage';
    frameStage.setAttribute('aria-hidden', 'true');
    (ctx.root ?? document.body).append(frameStage);
    return frameStage;
  }

  function ensureFrame() {
    if (frame?.isConnected || frame) return frame;
    frame = document.createElement('iframe');
    frame.className = 'app-world';
    frame.title = 'Business website';
    frame.loading = 'eager';       // this module owns the load strategy
    frame.referrerPolicy = 'no-referrer';
    frame.tabIndex = -1;           // stepping in is deliberate, never automatic
    frame.setAttribute('scrolling', 'no');
    stage().append(frame);
    return frame;
  }

  const liveWorld = () => (world ? world.state.slug : null);

  /**
   * Put a world in a window body, costing exactly one request.
   *
   * The ordering here is the whole trick and it is load-bearing:
   *   1. tear the previous world down first, which navigates the frame to
   *      about:blank — cheap, and it destroys the old browsing context;
   *   2. only then move the frame into its new parent, because moving a frame
   *      that still holds a live document refetches that document;
   *   3. mount, which is a single src assignment = a single request.
   *
   * A world that is already live somewhere else is never moved: the request is
   * reported back so the caller can raise the window that already holds it.
   */
  async function mountWorld(app, body) {
    const loader = ensureWorld();
    const f = ensureFrame();

    const sameWorld = loader.state.slug === app.slug;
    const alreadyHere = f.parentElement === body;

    // A live frame is never moved. Reopening a world that is already on screen
    // means raising the window that holds it, which is what every desktop
    // does and what costs nothing — moving the frame instead would destroy the
    // browsing context and refetch the world to show the same pixels.
    if (sameWorld && !alreadyHere) {
      bus?.emit?.('apps:already-open', { appId: app.id });
      return { slug: app.slug, status: loader.state.status, alreadyOpen: true };
    }

    if (!alreadyHere) loader.close(f);      // step 1 — frees the frame
    if (!alreadyHere) body.append(f);       // step 2 — safe, frame is blank
    const result = await loader.mount(app.slug, f); // step 3 — one request

    f.classList.toggle('is-painted', result?.status === STATUS.READY);
    return result;
  }

  /** Take a world full screen without moving its frame. */
  function promote(cls = 'is-expanded') {
    if (!frame || !world) return false;
    world.promote(frame, cls);
    return true;
  }

  /** Hand it back to its window. Same frame, same document, zero requests. */
  function demote(cls = 'is-expanded') {
    if (!frame || !world) return false;
    world.demote(frame, cls);
    return true;
  }

  function onWorldStatus(state) {
    bus?.emit?.('apps:world', { ...state });
  }

  // ── rendering an app into a window body ──────────────────────────────────

  /** Per-window bookkeeping, so one window is never rendered into twice. */
  const rendered = new Map();

  /**
   * Render an app into a window body element.
   *
   * @param {string} appId
   * @param {HTMLElement} body  a .win__body — app content never touches the
   *                            window root, so padding cannot fight.
   * @returns {object|null} the app's own handle, or null for an unknown id
   */
  function render(appId, body) {
    const app = getApp(appId);
    if (!app || !body) return null;

    const key = body.dataset.windowId ?? `${appId}:${rendered.size}`;
    if (rendered.has(key)) return rendered.get(key).api;

    // Any previous occupant of this body is torn down before the new one lands.
    rendered.get(key)?.disposeBody?.(true);

    const host = document.createElement('div');
    host.className = `app-host app-host--${app.kind}`;
    host.dataset.appId = app.id;
    body.append(host);

    const record = { app, host, api: null };
    record.disposeBody = (fromSwap = false) => {
      record.handle?.destroy?.();
      record.handle = null;
      record.api = null;
      if (fromSwap) rendered.delete(key);
    };
    rendered.set(key, record);

    if (app.kind === 'world') {
      const view = document.createElement('div');
      view.className = 'app-worldview';
      view.setAttribute('data-app-world', app.id);
      const status = document.createElement('p');
      status.className = 'app-worldview__status';
      status.setAttribute('role', 'status');
      status.textContent = 'loading this world…';
      view.append(status);
      host.append(view);

      record.handle = {
        destroy() {
          // Close the world only if this window is still the one holding it.
          // A window that has already been superseded must not tear down the
          // world its replacement has just mounted.
          if (frame && record.host.contains(frame)) world?.close(frame);
        },
      };
      record.api = { kind: 'world', slug: app.slug, url: worldUrl(app.slug), status };

      mountWorld(app, view).then((r) => {
        if (!status.isConnected) return;
        if (r?.status === STATUS.READY) status.hidden = true;
        else if (r?.status === STATUS.ERROR) {
          status.textContent = 'this world did not load.';
          status.hidden = false;
        }
      });

      return record.api;
    }

    // System app: its content lives in a sibling module, fetched now and only
    // now. If that module is missing or throws, the window still says
    // something useful instead of going blank.
    const boot = async () => {
      const ac = appCtx();
      try {
        // Three content sources, in order of how much they cost: content
        // written right here, content served by an already-booted singleton,
        // then a sibling module fetched on demand. Anything missing throws
        // into the same handler, so the window degrades instead of blanking.
        if (app.build) return app.build(host, ac) ?? { destroy() {} };
        if (app.use) {
          const handle = await app.use(host, ac);
          if (!handle) throw new Error('the theme module is not available');
          return handle;
        }
        const mod = await app.module();
        const fn = mod?.[app.entry];
        if (typeof fn !== 'function') {
          throw new TypeError(`${app.id}: ${app.entry} is not exported`);
        }
        return (await fn(host, ac)) ?? { destroy() {} };
      } catch (error) {
        bus?.emit?.('os:error', { module: 'apps', error });
        host.replaceChildren(unavailable(app, error));
        return { destroy() {} };
      }
    };

    record.api = { kind: 'system', appId: app.id };
    record.handle = { destroy() {} };
    record.ready = boot().then((h) => {
      record.handle = h;
      return h;
    });
    return record.api;
  }

  function unavailable(app, error) {
    const root = document.createElement('div');
    root.className = 'app-panel app-panel--error';
    const h = document.createElement('h3');
    h.className = 'app-panel__title';
    h.textContent = `${app.name} could not start`;
    const p = document.createElement('p');
    p.className = 'app-panel__lede';
    p.textContent = 'The rest of the desktop is unaffected.';
    const d = document.createElement('p');
    d.className = 'app-panel__foot';
    d.textContent = String(error?.message ?? error);
    root.append(h, p, d);
    return root;
  }

  /**
   * What a system app is allowed to know about the OS it runs inside.
   *
   * Built fresh on every call, with the peer subsystems resolved at that
   * moment, because an app can be opened long after mount and by then every
   * one of them exists. A context frozen at mount time is a context full of
   * undefined.
   */
  function appCtx() {
    const wmApi = peer('wm');
    return {
      root: ctx.root ?? document.body,
      bus,
      fs: peer('fs'),
      theme: peer('theme'),
      wm: wmApi,
      shortcuts: peer('shortcuts'),
      a11y: peer('a11y'),
      // Apps launch other apps through here, never by importing this module.
      launch: (id) => (typeof wmApi?.open === 'function' ? wmApi.open(id) : null),
      worlds: WORLDS,
      apps: { list: listApps, get: getApp, byKind, icon: appIcon, url: appUrl },
      announce: (text) => bus?.emit?.('a11y:announce', { text }),
    };
  }

  // If the window manager renders app bodies itself it will call render()
  // directly. If it does not, win:open is the contract's own signal and this
  // picks the body up. Both paths are guarded by `rendered`, so a window is
  // filled exactly once no matter which one runs.
  const offOpen = bus?.on?.('win:open', ({ id, appId }) => {
    if (!appId) return;
    const body = ctx.root?.querySelector(`[data-window-id="${CSS.escape(id)}"] .win__body`);
    if (body) render(appId, body);
  });

  function open(appId, opts) {
    const wmApi = peer('wm');
    if (typeof wmApi?.open !== 'function') return null;
    const app = getApp(appId);
    if (!app) return null;
    return wmApi.open(appId, {
      title: app.name,
      icon: appIcon(appId),
      appId,
      accent: app.accent,
      ...app.window,
      ...(opts ?? {}),
    });
  }

  /**
   * Every world document the browser actually fetched, counted from the
   * Resource Timing buffer rather than from this module's own opinion of
   * itself. This is the measurement behind the one-request floor.
   */
  function stats() {
    let requests = 0;
    try {
      const urls = new Set(WORLDS.map((w) => new URL(worldUrl(w.slug), location.href).pathname));
      for (const entry of performance.getEntriesByType('resource')) {
        if (entry.initiatorType !== 'iframe' && entry.initiatorType !== 'navigation') continue;
        if (!urls.has(new URL(entry.name, location.href).pathname)) continue;
        requests += 1;
      }
    } catch { /* no Resource Timing — stats degrades to loader state only */ }

    return {
      requests,
      slug: liveWorld(),
      status: world?.state.status ?? STATUS.IDLE,
      apps: APPS.length,
      worlds: worldApps().length,
      system: systemApps().length,
    };
  }

  function destroy() {
    offOpen?.();
    for (const rec of rendered.values()) {
      rec.handle?.destroy?.();
      rec.host.remove();
    }
    rendered.clear();
    frame = null;
    frameStage?.remove();
    frameStage = null;
    world?.dispose();
    world = null;
  }

  return {
    // contract-shaped surface
    list: listApps,
    get: getApp,
    byKind,
    icon: appIcon,
    url: appUrl,
    isWorldApp,

    // launch + render
    open,
    render,
    promote,
    demote,

    // internals worth exposing to the OS, not to app authors
    frameElement: () => frame,
    stats,
    destroy,
  };
}

export default mount;
