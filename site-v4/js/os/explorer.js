// explorer.js — File Explorer.
//
// A real file manager over the virtual filesystem, not a folder-shaped picture
// of one. It lists whatever `fs` actually holds, walks in and out of it, and
// every mutation goes through the filesystem module, so a folder made here is
// still there after a reload and a rename survives a restart of the whole OS.
//
// Four contracts this file keeps with its neighbours:
//   js/os/fs.js        the only place state lives. This file reads nodes and
//                      asks fs to mutate them; it never touches IndexedDB and
//                      never keeps its own copy of the tree. Change
//                      notification comes back in through fs.onChange, so a
//                      folder deleted from a desktop icon disappears here too.
//   js/worlds.js       not imported. fs seeds '/Applications/<slug>' with the
//                      whole manifest record in `meta`, so the ten businesses
//                      are read from the filesystem like any other directory
//                      and adding one needs no edit in this file.
//   js/os-shell.js     iconMarkup() draws the business icons. Everything else
//                      here is a glyph drawn in this file, because a folder and
//                      a text file have no manifest behind them.
//   js/os/shortcuts.js claims ArrowLeft/Right/Up/Down, Home, End and Enter
//                      inside any [role="listbox"]. This file is the owner of
//                      those keys while it has focus and calls stopPropagation()
//                      on the ones it acts on, so the desktop never also acts.
//   css/os/explorer.css  owns every pixel. The only inline styles written here
//                      are a per-row accent for a business, read from its own
//                      manifest record, and the two flex values a preview needs.
//
// Two deliberate choices worth naming:
//
// Business apps are entries, not a special case in the list. An app is a
// directory whose meta says it is an app; it sorts with the folders, renames
// like one, and opens by handing its slug to the injected launch(). Only the
// row that draws its icon and the badge beside its name asks what an app is.
//
// Selection is one roving tab stop over a listbox, not one tab stop per row.
// A folder with two hundred files must not put two hundred stops in the tab
// order; the arrows move within it and Tab leaves.

import { fs, join, dirname } from './fs.js';
import { iconMarkup } from '../os-shell.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/**
 * Window metadata the app registry can read without importing this module.
 *
 * The id is 'sys:explorer' — the one spelling CONTRACTS.md pins for a system
 * app. The store compares appId by exact string to dedupe singleton windows, so
 * a second spelling here would show two File Explorers.
 */
export const EXPLORER_APP = {
  id: 'sys:explorer',
  name: 'File Explorer',
  kind: 'system',
  window: { width: 900, height: 600, minWidth: 440, minHeight: 320, resizable: true },
};

// Preview cap. Files here are text, but a pasted one can be large, and a window
// that renders four megabytes of text is a window that stops responding.
const PREVIEW_MAX = 20000;

// Control characters are the only characters a filesystem path cannot carry
// that a person would not expect to be rejected. Not a space: "New folder 2"
// is a perfectly good name.
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

// ── glyphs ───────────────────────────────────────────────────────────────────
// The furniture of a file manager has no world behind it: a folder, a page, a
// text file, a drive, three arrows. 24×24, currentColor, so the chrome decides
// the ink.

const GLYPHS = {
  back: '<path d="M14 6l-6 6 6 6"/>',
  forward: '<path d="M10 6l6 6-6 6"/>',
  up: '<path d="M12 19V6"/><path d="M6 12l6-6 6 6"/>',
  pc: '<rect x="3" y="5" width="18" height="11" rx="2"/><path d="M8 20h8"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  text: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12h6M9 16h6"/>',
  newFolder: '<path d="M3 8a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 11v6M9 14h6"/>',
  newFile: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M12 11v6M9 14h6"/>',
  pencil: '<path d="M4 20h4L20 8l-4-4L4 16z"/>',
  bin: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>',
  open: '<path d="M4 7h6l2 2h8v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 7V6a2 2 0 0 1 2-2h4l2 2"/>',
};

const glyph = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" ` +
  `stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[name] ?? GLYPHS.file}</svg>`;

// ── small formatters ────────────────────────────────────────────────────────

const fmtSize = (bytes) => {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
};

const fmtDate = (ts) => {
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, {
    day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }),
  }) + ', ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
};

const isDir = (node) => node?.type === 'dir';
const isApp = (node) => isDir(node) && Boolean(node?.meta?.app);

let nextInputId = 0;   // two explorer windows must not share an input id

const extOf = (name = '') => {
  const i = String(name).lastIndexOf('.');
  return i > 0 ? String(name).slice(i).toLowerCase() : '';
};

/** CSS.escape is not in every engine this has to run in; paths are plain ASCII. */
const cssEscape = (value) =>
  (window.CSS?.escape ? CSS.escape(value) : String(value).replace(/["\\]/g, '\\$&'));

/**
 * Whether a name may be used inside a directory, and why not if it may not.
 * Deciding here means mkdir and rename never have to, and the inline editor can
 * explain a refusal before anything is written.
 */
function nameProblem(raw, siblings, selfPath) {
  const name = String(raw ?? '').trim();
  if (!name) return 'Give it a name first.';
  if (name.length > 80) return 'Names are capped at 80 characters.';
  if (/[/\\]/.test(name)) return 'A name cannot contain a slash.';
  if (name === '.' || name === '..') return `"${name}" is not a usable name.`;
  if (CONTROL_CHARS.test(name)) return 'A name cannot contain control characters.';
  const clash = siblings.some(
    (n) => n.path !== selfPath && n.name.toLowerCase() === name.toLowerCase());
  if (clash) return `Something called "${name}" is already in this folder.`;
  return null;
}

// ── the module entry point ───────────────────────────────────────────────────

/**
 * The contract entry point (CONTRACTS.md: every module exports mount(ctx) and
 * returns { destroy() }).
 *
 * File Explorer is an app, not a chrome subsystem, so mount() does not paint
 * anything by itself — it registers the app and gets out of the way. The window
 * is only built when someone opens the app, which is what keeps /works/ from
 * fetching this module at all.
 *
 * Every ctx field is treated as optional. A missing filesystem, window manager
 * or bus degrades this one window; it must never take the desktop down.
 */
export function mount(ctx = {}) {
  const opened = [];

  const api = {
    id: EXPLORER_APP.id,
    name: EXPLORER_APP.name,
    kind: EXPLORER_APP.kind,
    window: EXPLORER_APP.window,
    // ctx.apps is the registry; register lazily so nothing here runs at load.
    mount: (host, inner = {}) => {
      const el = mountFileExplorer(host, { ...ctx, ...inner });
      opened.push(el);
      return el;
    },
  };

  // Two registries, two shapes: a register() hook if the app registry offers
  // one, otherwise nothing to do here because ctx.wm.open('sys:explorer')
  // resolves the app through apps.js on its own.
  try { ctx.apps?.register?.(api); } catch { /* the registry is optional */ }

  return {
    destroy() {
      for (const el of opened) {
        el.destroy?.();
        el.remove();
      }
      opened.length = 0;
      try { ctx.apps?.unregister?.(EXPLORER_APP.id); } catch { /* already gone */ }
    },
  };
}

// ── the view ─────────────────────────────────────────────────────────────────

/**
 * Build File Explorer inside a window body (`.win__body`).
 *
 * @param {Element}  host                   the window's body element
 * @param {object}  [ctx]
 * @param {object}  [ctx.fs]                filesystem; defaults to the shared `fs`
 * @param {Function}[ctx.launch]            (slug, trigger) — open a business app
 * @param {object}  [ctx.bus]               { on, off, emit }
 * @param {string}  [ctx.startPath]         where to open; defaults to the root
 * @returns {Element} the mounted root, with `destroy()` on it
 */
export function mountFileExplorer(host, ctx = {}) {
  const store = ctx.fs ?? fs;
  const bus = ctx.bus ?? null;
  const say = (text) => {
    try { ctx.a11y?.announce?.(text); bus?.emit?.('os:announce', text); } catch { /* silent */ }
  };
  // Opening a business: ctx.launch when the host injected one, otherwise the
  // window manager by app id, otherwise the cancellable DOM event. Three tries
  // in descending order of directness, and no import of any of them.
  const launch = ctx.launch
    ?? ((slug, from) => { try { ctx.wm?.open?.(slug, { trigger: from }); } catch { defaultLaunch(slug, from); } });

  let path = ctx.startPath ?? '/';
  let entries = [];          // children of `path`, as fs returned them
  let places = [];           // the directories at the root, for the rail
  let cursor = 0;            // index into `entries`
  let selectedPath = null;   // what the context actions apply to
  let viewing = null;        // the file whose contents are on screen
  let renaming = null;       // path currently being renamed, or null
  let pendingDelete = null;  // path awaiting confirmation
  let dragging = null;       // path being dragged by a pointer

  const back = [];
  const forward = [];

  // Built once, then only ever written to. Rebuilding the whole list mid-rename
  // would drop focus, which is the one thing a file manager must never do.
  const ui = buildShell();
  const root = ui.root;
  const { listEl, emptyEl, viewerEl, crumbsEl, placesEl, statusCount, statusMsg, wrapEl } = ui;

  host.append(root);

  // ── status line ───────────────────────────────────────────────────────────

  function status(text) {
    statusMsg.replaceChildren();
    const span = document.createElement('span');
    span.className = 'fx-status-msg';
    span.textContent = text;
    statusMsg.append(span);
  }

  // ── navigation ────────────────────────────────────────────────────────────

  async function go(next, { record = true } = {}) {
    const target = next === '/' ? '/' : next.replace(/\/+$/, '');
    const node = await store.stat(target);
    if (!node || !isDir(node)) {
      refuse(`There is no folder at ${target}.`);
      return;
    }
    if (record && target !== path) {
      back.push(path);
      if (back.length > 50) back.shift();
      forward.length = 0;
    }
    path = target;
    viewing = null;
    pendingDelete = null;
    await refresh({ focus: true });
  }

  async function step(dir) {
    if (dir < 0 && !back.length) return;
    if (dir > 0 && !forward.length) return;
    if (dir < 0) { forward.push(path); path = back.pop(); }
    else { back.push(path); path = forward.pop(); }
    viewing = null;
    await refresh({ focus: true });
  }

  async function up() {
    if (path === '/') return;
    const target = dirname(path);
    back.push(path);
    if (back.length > 50) back.shift();
    forward.length = 0;
    path = target;
    viewing = null;
    await refresh({ selectPath: target, focus: true });
  }

  // ── render ────────────────────────────────────────────────────────────────

  async function refresh({ focus = false, selectPath = null } = {}) {
    if (selectPath) selectedPath = selectPath;

    // fs.list answers [] for a folder that is not there, which is the same
    // answer it gives for a folder that is genuinely empty. So existence is
    // checked first — otherwise a folder deleted from under this window is
    // indistinguishable from an empty one, and "this folder is empty" would be
    // a confident lie about a folder that no longer exists.
    if (path !== '/') {
      const node = await store.stat(path);
      if (!node || !isDir(node)) {
        const parent = dirname(path);
        status(`${path} is gone — showing ${parent}.`);
        path = parent;
        entries = [];
        return refresh({ focus });
      }
    }

    let list;
    try {
      list = await store.list(path);
    } catch (err) {
      entries = [];
      paintEmpty(`Could not read this folder: ${err?.message ?? err}`);
      return;
    }
    entries = list;

    // Keep the selection if the selected thing is still here, otherwise land on
    // the first row — never on nothing, because an empty selection is a state
    // the toolbar has to explain and the keyboard has to escape from.
    const at = entries.findIndex((n) => n.path === selectedPath);
    cursor = at >= 0 ? at : 0;
    selectedPath = entries[cursor]?.path ?? null;

    paintCrumbs();
    await paintPlaces();
    paintList();
    paintToolbar();
    paintStatus();

    ctx.onPathChange?.(path);
    if (focus) focusSelection();
  }

  function paintEmpty(message) {
    listEl.hidden = true;
    emptyEl.hidden = false;
    viewerEl.hidden = true;
    $('.fx-empty-title', emptyEl).textContent = 'This folder is empty';
    $('.fx-empty-note', emptyEl).textContent =
      `${message ? `${message} ` : ''}Make a folder, or write a note into it — both are saved to the filesystem and are still here when you come back.`;
    statusCount.textContent = '';
    paintToolbar();
  }

  function paintToolbar() {
    ui.backBtn.disabled = back.length === 0;
    ui.fwdBtn.disabled = forward.length === 0;
    ui.upBtn.disabled = path === '/';
    const node = viewing ? null : entryByPath(selectedPath);
    for (const btn of [ui.openBtn, ui.renameBtn, ui.deleteBtn]) btn.disabled = !node;
    if (node) {
      const what = isDir(node) ? 'folder' : 'file';
      ui.openBtn.title = `${isApp(node) ? 'Open app' : isDir(node) ? 'Open folder' : 'Open file'}: ${node.name}`;
      ui.renameBtn.title = `Rename ${what}: ${node.name}`;
      ui.deleteBtn.title = `Delete ${what}: ${node.name}`;
    }
  }

  function paintCrumbs() {
    crumbsEl.replaceChildren();
    const trail = path === '/' ? [] : path.slice(1).split('/');

    crumbsEl.append(crumb('/', 'This PC', 0, trail));
    trail.forEach((segment, i) => {
      const sep = document.createElement('span');
      sep.className = 'fx-crumb-sep';
      sep.setAttribute('aria-hidden', 'true');
      sep.textContent = '/';
      crumbsEl.append(sep, crumb(`/${trail.slice(0, i + 1).join('/')}`, segment, i + 1, trail));
    });
  }

  function crumb(target, text, depth, trail) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fx-crumb';
    btn.textContent = text;
    if (depth === trail.length) btn.setAttribute('aria-current', 'true');
    else btn.addEventListener('click', () => go(target));
    return btn;
  }

  async function paintPlaces() {
    // The rail is read from the root rather than hardcoded, so a folder fs
    // seeds — or that the user creates later — is somewhere to go.
    try {
      places = (await store.list('/')).filter(isDir);
    } catch {
      places = [];
    }
    for (const btn of $$('.fx-place', placesEl)) btn.remove();
    for (const dir of places) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fx-place';
      if (dir.path === path) btn.setAttribute('aria-current', 'true');
      btn.append(artFor(isApp(dir) || dir.name === 'Applications' ? 'pc' : 'folder'));
      const text = document.createElement('span');
      text.className = 'fx-place-label';
      text.textContent = isApp(dir) ? 'Applications' : dir.name;
      btn.append(text);
      btn.title = dir.name;
      btn.addEventListener('click', () => go(dir.path));
      placesEl.append(btn);
    }
  }

  function paintList() {
    listEl.replaceChildren();
    viewerEl.hidden = true;

    if (!entries.length) { paintEmpty(''); return; }
    emptyEl.hidden = true;
    listEl.hidden = false;

    const frag = document.createDocumentFragment();
    entries.forEach((node, i) => frag.append(rowFor(node, i)));
    listEl.append(frag);
  }

  function paintStatus() {
    if (viewing) { statusCount.textContent = '1 file open'; return; }
    const folders = entries.filter(isDir).length;
    const files = entries.length - folders;
    statusCount.textContent = entries.length
      ? `${entries.length} item${entries.length === 1 ? '' : 's'} · ${folders} folder${folders === 1 ? '' : 's'}, ${files} file${files === 1 ? '' : 's'}`
      : '';
  }

  function rowFor(node, i) {
    const li = document.createElement('li');
    li.setAttribute('role', 'presentation');

    const row = document.createElement('div');
    row.className = 'fx-row';
    row.id = `fx-row-${i}`;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(i === cursor));
    row.tabIndex = i === cursor ? 0 : -1;
    row.dataset.path = node.path;

    const app = isApp(node);
    const art = document.createElement('span');
    art.className = 'fx-art';
    // The manifest icon exists only for the ten businesses, which carry a slug.
    // A system app (File Explorer, seeded at /System/explorer) has meta.id and
    // no slug, so it draws the drawn glyph instead of an empty 96×112 frame.
    const slug = node.meta?.slug;
    if (app && slug && iconMarkup(slug)) {
      art.innerHTML =
        `<svg viewBox="0 0 96 112" aria-hidden="true" focusable="false" ` +
        `style="color:${cssEscape(node.meta.accent ?? 'currentColor')}">${iconMarkup(slug)}</svg>`;
      row.classList.add('fx-row--app');
    } else {
      art.innerHTML = glyph(isApp(node) ? 'pc' : isDir(node) ? 'folder' : extOf(node.name) === '.txt' ? 'text' : 'file');
    }
    if (app) row.dataset.appId = node.meta.id || slug || '';

    const text = document.createElement('span');
    text.className = 'fx-text';

    const name = document.createElement('span');
    name.className = 'fx-name';
    // fs names the app folder after its slug, because that is the key it is
    // installed under. The manifest's own name is what a person reads, and it
    // is sitting in the same record — so show that and keep the slug in the
    // row's data for anyone who needs the key.
    name.textContent = (app && node.meta.name) || node.name;

    const meta = document.createElement('span');
    meta.className = 'fx-meta';
    meta.textContent = describe(node);

    text.append(name, meta);
    row.append(art, text);

    if (app) {
      const badge = document.createElement('span');
      badge.className = 'fx-badge';
      badge.textContent = 'app';
      row.append(badge);
    }

    row.addEventListener('click', () => selectIndex(i, { focus: true }));
    row.addEventListener('dblclick', () => openSelected());
    row.addEventListener('keydown', onRowKey);
    wireDrag(row, node);

    li.append(row);
    return li;
  }

  function describe(node) {
    if (isApp(node)) return node.meta.trade || 'Application';
    if (isDir(node)) return `Folder · ${fmtDate(node.modified)}`;
    const kind = extOf(node.name).replace('.', '').toUpperCase() || 'File';
    const size = node.size ? ` · ${fmtSize(node.size)}` : '';
    return `${kind}${size} · ${fmtDate(node.modified)}`;
  }

  // ── selection ─────────────────────────────────────────────────────────────

  const entryByPath = (p) => entries.find((n) => n.path === p) ?? null;

  function selectIndex(i, { focus = false } = {}) {
    if (!entries.length) return;
    cursor = Math.max(0, Math.min(entries.length - 1, i));
    selectedPath = entries[cursor].path;
    for (const row of $$('.fx-row', listEl)) {
      const on = row.dataset.path === selectedPath;
      row.setAttribute('aria-selected', String(on));
      row.tabIndex = on ? 0 : -1;
    }
    paintToolbar();
    if (focus) focusSelection();
  }

  function select(p) {
    const i = entries.findIndex((n) => n.path === p);
    if (i >= 0) selectIndex(i);
  }

  function focusSelection() {
    const row = $('.fx-row[aria-selected="true"]', listEl);
    if (row) row.focus();
    else if (!listEl.hidden) listEl.focus();
  }

  function moveCursor(delta) {
    if (!entries.length) return;
    selectIndex((cursor + delta + entries.length) % entries.length, { focus: true });
    $('.fx-row[aria-selected="true"]', listEl)?.scrollIntoView({ block: 'nearest' });
  }

  // ── opening ───────────────────────────────────────────────────────────────

  async function openSelected() {
    const node = entryByPath(selectedPath);
    if (!node) return;

    if (isApp(node)) {
      // Which app this is comes from meta.id, falling back to the slug. The ten
      // businesses are identified by slug; a system app such as File Explorer
      // is identified by meta.id ('sys:explorer'). meta.app itself is only ever
      // tested for truthiness — it is a boolean, and string-matching it is the
      // silent-false failure this code must not have.
      const id = node.meta.id || node.meta.slug;
      if (!id) { status(`${node.meta.name ?? node.name} has no app id on disk.`); return; }
      launch(id, $('.fx-row[aria-selected="true"]', listEl));
      status(`Opening ${node.meta.name ?? node.name}…`);
      say(`${node.meta.name ?? node.name} opening.`);
      return;
    }
    if (isDir(node)) {
      await go(node.path);
      say(`${node.name} folder open.`);
      return;
    }
    await showFile(node);
  }

  async function showFile(node) {
    let body;
    try {
      body = await store.readFile(node.path);
    } catch (err) {
      status(`Could not read ${node.name}: ${err?.message ?? err}`);
      return;
    }
    viewing = node;

    listEl.hidden = true;
    emptyEl.hidden = true;
    viewerEl.hidden = false;
    viewerEl.replaceChildren();

    const backBtn = button('fx-btn fx-btn--wide', 'Back to folder', 'back', 'Back');
    backBtn.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp');
    backBtn.addEventListener('click', () => closeViewer());

    const head = document.createElement('div');
    head.className = 'fx-bar';
    const title = document.createElement('span');
    title.className = 'fx-name';
    title.style.flex = '1 1 auto';
    title.style.fontWeight = '700';
    title.textContent = node.name;
    const meta = document.createElement('span');
    meta.className = 'fx-meta';
    meta.textContent = `${fmtSize(node.size)} · modified ${fmtDate(node.modified)}`;
    head.append(backBtn, title, meta);

    const pre = document.createElement('pre');
    pre.className = 'fx-view';
    pre.tabIndex = 0;
    pre.setAttribute('role', 'region');
    pre.setAttribute('aria-label', `Contents of ${node.name}`);
    const clipped = body.length > PREVIEW_MAX;
    pre.textContent = (clipped ? body.slice(0, PREVIEW_MAX) : body) +
      (clipped ? '\n\n… the rest of this file is not shown.' : '');

    viewerEl.append(head, pre);
    paintStatus();
    paintToolbar();
    backBtn.focus();
    status(`${node.name} open.`);
    say(`${node.name} open, ${fmtSize(node.size)}.`);
  }

  function closeViewer() {
    if (!viewing) return;
    const was = viewing.path;
    viewing = null;
    viewerEl.hidden = true;
    viewerEl.replaceChildren();
    listEl.hidden = entries.length === 0;
    emptyEl.hidden = entries.length > 0;
    paintStatus();
    paintToolbar();
    select(was);
    focusSelection();
  }

  // ── create ────────────────────────────────────────────────────────────────

  async function makeFolder() {
    const typed = await askName('New folder', 'Untitled folder', 'Create folder');
    if (typed == null) return;
    const problem = nameProblem(typed, entries);
    if (problem) return refuse(problem);

    const name = typed.trim();
    const target = join(path, name);
    try {
      await store.mkdir(target);
    } catch (err) {
      return refuse(`Could not make that folder: ${err?.message ?? err}`);
    }
    await refresh();
    select(target);
    focusSelection();
    status(`Folder "${name}" created.`);
    say(`Folder ${name} created.`);
  }

  async function makeFile() {
    const typed = await askName('New note', 'Untitled note.txt', 'Create note');
    if (typed == null) return;
    const problem = nameProblem(typed, entries);
    if (problem) return refuse(problem);

    const name = typed.trim();
    const target = join(path, name);
    try {
      await store.writeFile(target, `${name}\n\nWritten in File Explorer.\n`);
    } catch (err) {
      return refuse(`Could not write that file: ${err?.message ?? err}`);
    }
    await refresh();
    select(target);
    focusSelection();
    status(`Note "${name}" written.`);
    say(`Note ${name} written.`);
  }

  /**
   * Copy the selected thing beside itself. The context menu offers Duplicate, so
   * either it works or the item is removed from the menu; backing it here is
   * cheaper than a cross-module argument.
   *
   * This clones by hand rather than calling fs.copy, because fs.copy keeps the
   * source's own name and refuses when that name is taken — which for the
   * thing you are duplicating it always is. The numbering is decided against
   * what is actually on disk, so duplicating three times gives "plan copy.txt",
   * "plan copy 2.txt", "plan copy 3.txt" instead of three files fighting over
   * one name.
   */
  async function duplicateSelected() {
    const node = entryByPath(selectedPath);
    if (!node) return;

    const ext = extOf(node.name);
    const stem = ext ? node.name.slice(0, -ext.length) : node.name;
    const taken = new Set(entries.map((n) => n.name.toLowerCase()));
    const free = (candidate) => !taken.has(candidate.toLowerCase());

    let name = `${stem} copy${ext}`;
    if (!free(name)) {
      for (let n = 2; ; n += 1) {
        name = `${stem} copy ${n}${ext}`;
        if (free(name)) break;
      }
    }

    try {
      await clone(node.path, join(path, name), node.meta);
    } catch (err) {
      return refuse(`Could not duplicate: ${err?.message ?? err}`);
    }
    await refresh();
    select(join(path, name));
    focusSelection();
    status(`Duplicated as "${name}".`);
    say(`Duplicated as ${name}.`);
  }

  /** Recreate a node — and everything under it — at a new path. */
  async function clone(from, to, meta = {}) {
    const node = await store.stat(from);
    if (!node) throw new Error(`${from} is gone`);

    if (isDir(node)) {
      await store.mkdir(to, { meta });
      for (const child of await store.list(from)) {
        await clone(child.path, join(to, child.name), child.meta);
      }
      return;
    }
    await store.writeFile(to, await store.readFile(from), { meta });
  }

  // ── rename ────────────────────────────────────────────────────────────────

  function beginRename() {
    const node = entryByPath(selectedPath);
    if (!node || renaming) return;

    const row = $(`.fx-row[data-path="${cssEscape(node.path)}"]`, listEl);
    const holder = row && $('.fx-text', row);
    if (!holder) return;

    renaming = node.path;
    const original = $('.fx-name', holder);
    const input = document.createElement('input');
    input.className = 'fx-input';
    input.type = 'text';
    input.value = node.name;
    input.setAttribute('aria-label', `New name for ${node.name}`);
    input.autocomplete = 'off';
    input.spellcheck = false;
    // Pre-select the stem so typing replaces "report" but leaves ".txt".
    input.setSelectionRange(0, node.name.length - extOf(node.name).length);

    let settled = false;
    const finish = (commit) => {
      if (settled) return;
      settled = true;
      const value = input.value;
      input.replaceWith(original);
      row.classList.remove('fx-row--renaming');
      renaming = null;
      if (commit) commitRename(node, value);
      else focusSelection();
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));

    original.replaceWith(input);
    row.classList.add('fx-row--renaming');
    input.focus();
    input.select();
  }

  async function commitRename(node, raw) {
    const typed = String(raw ?? '').trim();
    if (typed === node.name) { focusSelection(); return; }

    const problem = nameProblem(typed, entries, node.path);
    if (problem) return refuse(problem);

    const target = join(dirname(node.path), typed);
    try {
      await store.rename(node.path, target);
    } catch (err) {
      return refuse(`Could not rename: ${err?.message ?? err}`);
    }
    selectedPath = target;
    await refresh();
    select(target);
    focusSelection();
    status(`Renamed to "${typed}".`);
    say(`Renamed to ${typed}.`);
  }

  // ── delete ────────────────────────────────────────────────────────────────
  //
  // Permanent, and there is no trash, so it asks first — in the keyboard's own
  // path. Escape cancels, Enter confirms, and the confirm controls are real
  // buttons in the tab order rather than a pointer-only popover.

  function askDelete() {
    const node = entryByPath(selectedPath);
    if (!node) return;
    pendingDelete = node.path;

    const prompt = document.createElement('span');
    prompt.className = 'fx-status-msg';
    prompt.textContent =
      `Delete ${isDir(node) ? 'folder' : 'file'} "${node.name}"${isDir(node) ? ' and everything in it' : ''}?`;

    const yes = document.createElement('button');
    yes.type = 'button';
    yes.className = 'fx-btn';
    yes.textContent = 'Delete';
    yes.addEventListener('click', () => confirmDelete());

    const no = document.createElement('button');
    no.type = 'button';
    no.className = 'fx-btn';
    no.textContent = 'Keep';
    no.addEventListener('click', () => cancelDelete());

    statusMsg.replaceChildren(prompt, yes, no);
    yes.focus();
  }

  function cancelDelete() {
    pendingDelete = null;
    status('Nothing was deleted.');
    focusSelection();
  }

  async function confirmDelete() {
    const target = pendingDelete;
    if (!target) return;
    pendingDelete = null;
    const node = entryByPath(target) ?? (await store.stat(target));
    const name = node?.name ?? target;

    try {
      await store.remove(target, { recursive: true });
    } catch (err) {
      status(`Could not delete: ${err?.message ?? err}`);
      return;
    }
    if (selectedPath === target) selectedPath = null;
    await refresh();
    focusSelection();
    status(`"${name}" deleted.`);
    say(`${name} deleted.`);
  }

  // ── move, by pointer ──────────────────────────────────────────────────────
  //
  // Drag and drop is a shortcut layered on top of a move the toolbar and the
  // keyboard already offer, so losing it costs nothing.

  function wireDrag(row, node) {
    row.draggable = true;
    row.addEventListener('dragstart', (e) => {
      dragging = node.path;
      e.dataTransfer.setData('text/plain', node.path);
      e.dataTransfer.effectAllowed = 'move';
      row.classList.add('is-dragging');
    });
    row.addEventListener('dragend', () => {
      dragging = null;
      row.classList.remove('is-dragging');
    });
    if (!isDir(node)) return;

    row.addEventListener('dragover', (e) => {
      if (!dragging || dragging === node.path) return;
      if (node.path === path) return;                    // not into the current folder
      if (dragging.startsWith(node.path + '/')) return;  // not into itself
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      row.classList.add('is-drop');
    });
    row.addEventListener('dragleave', () => row.classList.remove('is-drop'));
    row.addEventListener('drop', (e) => {
      row.classList.remove('is-drop');
      e.preventDefault();
      e.stopPropagation();
      moveTo(dragging, node.path);
    });
  }

  async function moveTo(source, destDir) {
    if (!source || !destDir) return;
    if (source === destDir) return;
    // Never into itself, and never into its own subtree — fs would happily
    // re-key the subtree under a path that has just moved.
    if (source.startsWith(destDir + '/')) return;

    const node = entryByPath(source) ?? (await store.stat(source));
    if (!node) return;

    // The clash check has to be against the DESTINATION's listing, not the one
    // on screen — a name that is free here may already be taken there.
    const dest = destDir === path ? entries : await store.list(destDir);
    const problem = nameProblem(node.name, dest, source);
    if (problem) return refuse(problem);

    try {
      await store.move(source, destDir);
    } catch (err) {
      return refuse(`Could not move: ${err?.message ?? err}`);
    }
    if (selectedPath === source) selectedPath = null;
    await refresh();
    status(`Moved "${node.name}".`);
  }

  // Dropping on the background of the list means "into the folder I am in".
  wrapEl.addEventListener('dragover', (e) => {
    if (!dragging || e.target.closest('.fx-row')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    wrapEl.classList.add('is-dropping');
  });
  wrapEl.addEventListener('dragleave', (e) => {
    if (!wrapEl.contains(e.relatedTarget)) wrapEl.classList.remove('is-dropping');
  });
  wrapEl.addEventListener('drop', (e) => {
    wrapEl.classList.remove('is-dropping');
    if (e.target.closest('.fx-row')) return;
    e.preventDefault();
    moveTo(dragging, path);
  });

  // ── the name prompt ───────────────────────────────────────────────────────
  //
  // New folder and new note both need one name before they can exist. It is
  // asked in the status bar, so the folder being filled stays visible while it
  // is named, and Escape puts the focus back on the row it came from.

  function askName(verb, placeholder, confirmText) {
    return new Promise((resolve) => {
      statusMsg.replaceChildren();

      const label = document.createElement('label');
      label.className = 'fx-status-msg';
      label.textContent = `${verb}:`;

      const input = document.createElement('input');
      input.className = 'fx-input';
      input.id = `fx-name-${nextInputId++}`;
      input.type = 'text';
      input.placeholder = placeholder;
      input.autocomplete = 'off';
      label.htmlFor = input.id;

      const yes = document.createElement('button');
      yes.type = 'button';
      yes.className = 'fx-btn';
      yes.textContent = confirmText;

      const no = document.createElement('button');
      no.type = 'button';
      no.className = 'fx-btn';
      no.textContent = 'Cancel';

      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        statusMsg.replaceChildren();
        focusSelection();
        resolve(value);
      };

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); finish(input.value); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
      });
      yes.addEventListener('click', () => finish(input.value));
      no.addEventListener('click', () => finish(null));

      statusMsg.append(label, input, yes, no);
      input.focus();
      input.select();
    });
  }

  function refuse(problem) {
    status(problem);
    say(problem);
    focusSelection();
  }

  // ── keyboard ──────────────────────────────────────────────────────────────
  //
  // Two layers. The row handler owns navigation keys and marks them claimed,
  // because js/os/shortcuts.js also listens for them inside a [role="listbox"]
  // and two handlers acting on one keypress moves two cursors.

  function claim(e) { e.preventDefault(); e.stopPropagation(); }

  function onRowKey(e) {
    if (renaming) return;
    switch (e.key) {
      case 'ArrowDown': claim(e); moveCursor(1); break;
      case 'ArrowUp': claim(e); moveCursor(-1); break;
      case 'Home': claim(e); selectIndex(0, { focus: true }); break;
      case 'End': claim(e); selectIndex(entries.length - 1, { focus: true }); break;
      case 'ArrowRight':
        if (!isDir(entryByPath(selectedPath))) return;
        claim(e); openSelected(); break;
      case 'ArrowLeft': claim(e); up(); break;
      case 'PageDown': claim(e); moveCursor(8); break;
      case 'PageUp': claim(e); moveCursor(-8); break;
      case 'Enter': claim(e); openSelected(); break;
      case 'F2': claim(e); beginRename(); break;
      case 'Delete': claim(e); askDelete(); break;
      default: break;
    }
  }

  root.addEventListener('keydown', (e) => {
    if (renaming) return;
    const typing = e.target instanceof Element && e.target.matches('input, textarea');

    if (e.key === 'Escape') {
      if (pendingDelete) { claim(e); cancelDelete(); return; }
      if (viewing) { claim(e); closeViewer(); return; }
      // Otherwise Escape belongs to the window manager, which closes the window.
      return;
    }

    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      switch (e.key) {
        case 'ArrowLeft': claim(e); step(-1); return;
        case 'ArrowRight': claim(e); step(1); return;
        case 'ArrowUp': claim(e); closeViewer(); up(); return;
        case 'Enter': claim(e); openSelected(); return;
        case 'n': case 'N':
          claim(e);
          if (e.shiftKey) makeFile(); else makeFolder();
          return;
        default: break;
      }
    }

    if (typing) return;
    if (e.key === 'F2') { claim(e); beginRename(); return; }
    if (e.key === 'Delete' && selectedPath) { claim(e); askDelete(); return; }
    // Ctrl+S is a browser "save the page" chord, and a file manager that
    // renames on it would fight the one shortcut everybody already knows.
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') claim(e);
  });

  // ── wiring ────────────────────────────────────────────────────────────────

  ui.backBtn.addEventListener('click', () => step(-1));
  ui.fwdBtn.addEventListener('click', () => step(1));
  ui.upBtn.addEventListener('click', () => up());
  ui.openBtn.addEventListener('click', () => openSelected());
  ui.renameBtn.addEventListener('click', () => beginRename());
  ui.deleteBtn.addEventListener('click', () => askDelete());
  $('[data-fx-new-folder]', root).addEventListener('click', () => makeFolder());
  $('[data-fx-new-file]', root).addEventListener('click', () => makeFile());

  // A folder renamed or deleted by another window repaints here. This is the
  // whole reason the list is never the source of truth.
  const offFs = store.onChange?.(() => { refresh(); });

  // Right-click is offered the same verbs the toolbar and the keyboard have.
  // The menu asks by dispatching a cancellable os:context-action on the row;
  // claiming it here is the only way those items are not a dead list of labels.
  const onContextAction = (e) => {
    const action = e.detail?.action;
    if (!action) return;
    const row = e.target instanceof Element ? e.target.closest('.fx-row') : null;
    if (!row) return;
    const target = row.dataset.path;
    if (target !== selectedPath) select(target);
    switch (action) {
      case 'open': e.preventDefault(); openSelected(); break;
      case 'rename': e.preventDefault(); beginRename(); break;
      case 'delete': e.preventDefault(); askDelete(); break;
      case 'duplicate': e.preventDefault(); duplicateSelected(); break;
      default: break; // properties and the rest belong to their owners
    }
  };
  root.addEventListener('os:context-action', onContextAction);

  // The bus is the cross-window signal. fs:changed is the contract event; the
  // listener is dropped by destroy() rather than left to repaint a dead root.
  const offBus = bus?.on?.('fs:changed', () => { refresh(); });

  // A window opened at a folder that has since been deleted must not open onto
  // an empty list — "this folder is empty" would be a lie about a folder that
  // is not there. Fall back to the root, and say what happened.
  store.open?.()
    .then(async () => {
      if (path !== '/') {
        const node = await store.stat(path);
        if (!node || !isDir(node)) {
          status(`${path} is no longer there — showing the top of the disk.`);
          path = '/';
        }
      }
      return refresh({ focus: true });
    })
    .catch((err) => paintEmpty(`The filesystem did not open: ${err?.message ?? err}`));

  root.destroy = () => {
    offFs?.();
    offBus?.();
    root.removeEventListener('os:context-action', onContextAction);
  };
  return root;
}

// ── fallbacks and markup ─────────────────────────────────────────────────────

function defaultLaunch(slug, from) {
  document.dispatchEvent(new CustomEvent('os:launch', {
    detail: { id: slug, slug, trigger: from }, cancelable: true, bubbles: true,
  }));
}

function artFor(name) {
  const span = document.createElement('span');
  span.className = 'fx-art';
  span.innerHTML = glyph(name);
  return span;
}

/** A toolbar button. `text` is optional; the title carries the key anyway. */
function button(cls, title, icon, text) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = cls;
  btn.title = title;
  btn.setAttribute('aria-label', title);
  btn.innerHTML = glyph(icon);
  if (text) {
    const span = document.createElement('span');
    span.className = 'fx-btn-text';
    span.textContent = text;
    btn.append(span);
  }
  return btn;
}

function buildShell() {
  const root = document.createElement('div');
  root.className = 'fx-root';
  root.setAttribute('data-app', 'file-explorer');

  root.innerHTML = `
    <div class="fx-bar">
      <div class="fx-nav">
        <button type="button" class="fx-btn" data-fx-back title="Back (Alt+Left)" aria-label="Back" aria-keyshortcuts="Alt+Left">${glyph('back')}</button>
        <button type="button" class="fx-btn" data-fx-fwd title="Forward (Alt+Right)" aria-label="Forward" aria-keyshortcuts="Alt+Right">${glyph('forward')}</button>
        <button type="button" class="fx-btn" data-fx-up title="Up one folder (Alt+Up)" aria-label="Up one folder" aria-keyshortcuts="Alt+Up">${glyph('up')}</button>
      </div>
      <nav class="fx-crumbs" data-fx-crumbs aria-label="Path"></nav>
      <div class="fx-nav">
        <button type="button" class="fx-btn fx-btn--wide" data-fx-new-folder title="New folder (Alt+N)" aria-label="New folder" aria-keyshortcuts="Alt+N">${glyph('newFolder')}<span class="fx-btn-text">New folder</span></button>
        <button type="button" class="fx-btn fx-btn--wide" data-fx-new-file title="New note (Alt+Shift+N)" aria-label="New note" aria-keyshortcuts="Alt+Shift+N">${glyph('newFile')}<span class="fx-btn-text">New note</span></button>
        <button type="button" class="fx-btn" data-fx-open title="Open" aria-label="Open">${glyph('open')}</button>
        <button type="button" class="fx-btn" data-fx-rename title="Rename (F2)" aria-label="Rename" aria-keyshortcuts="F2">${glyph('pencil')}</button>
        <button type="button" class="fx-btn" data-fx-delete title="Delete (Delete)" aria-label="Delete" aria-keyshortcuts="Delete">${glyph('bin')}</button>
      </div>
    </div>

    <div class="fx-body">
      <div class="fx-places" data-fx-places>
        <p class="fx-places-title">Places</p>
      </div>
      <div class="fx-list-wrap">
        <ul class="fx-list" data-fx-list role="listbox" tabindex="-1" aria-label="Items in this folder"></ul>
        <div class="fx-empty" hidden>
          <span class="fx-empty-art">${glyph('folder')}</span>
          <p class="fx-empty-title"></p>
          <p class="fx-empty-note"></p>
        </div>
        <div class="fx-viewer" data-fx-viewer hidden></div>
      </div>
    </div>

    <div class="fx-status">
      <span class="fx-status-count" data-fx-count></span>
      <span class="fx-status-msg" data-fx-msg role="status" aria-live="polite"></span>
    </div>
  `;

  return {
    root,
    wrapEl: $('.fx-list-wrap', root),
    listEl: $('[data-fx-list]', root),
    emptyEl: $('.fx-empty', root),
    viewerEl: $('[data-fx-viewer]', root),
    crumbsEl: $('[data-fx-crumbs]', root),
    placesEl: $('[data-fx-places]', root),
    statusCount: $('[data-fx-count]', root),
    statusMsg: $('[data-fx-msg]', root),
    backBtn: $('[data-fx-back]', root),
    fwdBtn: $('[data-fx-fwd]', root),
    upBtn: $('[data-fx-up]', root),
    openBtn: $('[data-fx-open]', root),
    renameBtn: $('[data-fx-rename]', root),
    deleteBtn: $('[data-fx-delete]', root),
  };
}
