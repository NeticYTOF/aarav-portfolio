// taskbar.js — the desktop's taskbar and tray.
//
// One button per open window, a focused-window indicator, a search menu, and
// click-to-minimise / click-to-restore. Hovering or keyboard-focusing a button
// peeks that window before you commit to it.
//
// PEEK, WITHOUT A LIBRARY. The reference implementation reaches for
// html-to-image and rasterises the window into a data URL. There is a cheaper
// trick that is also more truthful: the window you are peeking at is *already
// on screen*, so instead of copying it, scale the real element with a CSS
// transform and let the browser composite. The preview is live by
// construction — an animated world keeps animating inside the peek — and the
// cost is one composited transform instead of a DOM walk, a canvas encode and
// a base64 string. No library, no clone, no second request for the world.
//
// The transform uses the individual `translate` / `scale` properties rather
// than `transform`, because those apply *before* `transform` in the cascade and
// therefore compose with whatever transform the window manager already runs on
// the same element. The tween is a Web Animations call, which keeps it out of
// the stylesheet and makes prefers-reduced-motion a duration of 0 rather than a
// special case.
//
// It follows CONTRACTS.md: `mount(ctx)` in, `{ destroy() }` out, windows read
// from `ctx.wm` and never from the DOM. A window record is data; the element
// behind it is looked up by its pinned `data-window-id` only when the peek
// needs to measure something, so the window manager stays the one truth.
//
// The bar's appearance belongs to css/os/chrome.css. The block injected at the
// bottom of this file is layout only — no colour — and deliberately does NOT
// set `position` on the bar: chrome.css parents it inside a fixed chrome layer
// whose height IS the bar's, and a fixed child would collapse that layer to
// zero and throw the peek and the search panel off the top of the screen.

const clamp = (n, lo, hi) => (n < lo ? lo : n > hi ? hi : n);

const pad2 = (n) => String(n).padStart(2, '0');


/** How long a peek takes to open, and to fall back to where it was. */
const PEEK_MS = 170;
const RELEASE_MS = 150;

/**
 * Every class the bar emits, per CONTRACTS.md — full BEM, one vocabulary.
 *
 * css/os/chrome.css still carries grouped selectors for the older `.task-btn`
 * and `.tray` spellings, so those aliases keep working until the OS is stable.
 * Nothing here emits them: one name per part, and the stylesheet does the
 * tolerating.
 */
export const TASKBAR_CLASSES = Object.freeze({
  root: 'taskbar',
  start: 'taskbar__start',
  tasks: 'taskbar__tasks',
  task: 'taskbar__task',
  taskIcon: 'taskbar__task-icon',
  taskLabel: 'taskbar__task-label',
  taskBar: 'taskbar__task-bar',
  search: 'taskbar__search',
  tray: 'taskbar__tray',
  trayIndicator: 'taskbar__tray-indicator',
  clock: 'taskbar__clock',
  peek: 'taskbar__peek',
  peekTitle: 'taskbar__peek-title',
  peekName: 'taskbar__peek-name',
  panel: 'taskbar__search-panel',
  panelInput: 'taskbar__search-input',
  panelResults: 'taskbar__search-results',
  panelRow: 'taskbar__search-row',
  panelEmpty: 'taskbar__search-empty',
});

const el = (tag, cls, attrs) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};

const text = (cls, value) => {
  const node = el('span', cls);
  node.textContent = value;
  return node;
};

/** `icon` is an inline SVG string per the contract; be forgiving about the rest. */
const iconNode = (value) => {
  const span = el('span', `${TASKBAR_CLASSES.taskIcon} taskbar__task-icon`);
  span.setAttribute('aria-hidden', 'true');
  if (value instanceof Element) span.append(value.cloneNode(true));
  else if (typeof value === 'string' && value.trim()) {
    span.innerHTML = value.trim().startsWith('<svg')
      ? value
      : `${VIEWBOX_OPEN}${value}</svg>`;
  }
  return span;
};

/**
 * Mount the taskbar. Returns `{ destroy }`.
 *
 * ctx.root  HTMLElement  where the chrome layer lives
 * ctx.wm    window manager — the only source of window truth. Optional: with no
 *            wm the bar still mounts and shows an empty strip rather than
 *            throwing, because a missing subsystem must never white-screen.
 * ctx.bus   { on, off, emit } — used only to listen out, and only defensively.
 * ctx.apps  app registry, for the search menu's index beyond open windows.
 */
export function mount(ctx = {}) {
  const wm = ctx.wm;
  const bus = ctx.bus;
  const apps = ctx.apps;
  const scope = ctx.root instanceof Element ? ctx.root : document.body;

  const reducedMotion = () =>
    document.documentElement.hasAttribute('data-reduce-motion') ||
    (typeof matchMedia === 'function' &&
      matchMedia('(prefers-reduced-motion: reduce)').matches);

  let root = null;
  let tasks = null;
  let peekBox = null;
  let peekName = null;
  let panel = null;
  let input = null;
  let results = null;
  let empty = null;
  let clockEl = null;
  let clockDate = null;
  let clockTime = null;
  let tray = null;
  let trayIndicator = null;

  /** id -> window record, exactly as the window manager describes it. */
  let wins = [];
  /** id -> button, so a repaint reuses the node and focus survives it. */
  const buttons = new Map();

  let roving = 0;
  let peekId = null;
  let peekState = null;
  let openAnim = null;
  /** In-flight release tweens, by window id. */
  let releaseAnims = new Map();
  /** Backstop timers that settle a release even if its tween never starts. */
  let releaseTimers = new Map();

  let dwellTimer = 0;
  let leaveTimer = 0;
  let panelOpen = false;
  let hits = [];
  let cursor = -1;
  let clockTimer = 0;
  let unsubscribe = null;
  let styleEl = null;
  let onWindowMenu = null;

  // ── peek ──────────────────────────────────────────────────────────────────

  /**
   * The element behind a window id. Looked up by the pinned attribute, and only
   * for geometry — the window's existence and state come from ctx.wm, never
   * from whether an element happens to be in the document.
   */
  const windowEl = (id) =>
    scope.querySelector(`[data-window][data-window-id="${CSS.escape(String(id))}"]`) ||
    document.querySelector(`[data-window][data-window-id="${CSS.escape(String(id))}"]`) ||
    null;

  const clearTimers = () => {
    clearTimeout(dwellTimer); clearTimeout(leaveTimer);
    dwellTimer = 0; leaveTimer = 0;
  };

  const barZ = () => {
    const own = parseInt(getComputedStyle(root).zIndex, 10);
    return Number.isFinite(own) && own !== 0 ? own : 500;
  };

  /**
   * Geometry for the peeking transform.
   *
   * Scaling about `center bottom` leaves the window's bottom edge exactly where
   * it was, so parking it above the bar is a plain subtraction rather than an
   * inverse-scaled one. It also keeps the scale honest: the window shrinks
   * toward the bar instead of drifting toward the middle of the screen.
   */
  const placePeek = (id, { animate = true } = {}) => {
    const node = windowEl(id);
    if (!node) return false;
    const bar = root.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    if (!box.width || !box.height) return false;

    const gap = 12;
    const room = bar.top - gap - 8;
    if (room < 80) return false;

    const maxW = Math.min(window.innerWidth - 24, 620);
    const scale = clamp(Math.min(maxW / box.width, room / box.height, 1), 0.14, 1);

    // Centre the shrunken window over the peeking button, then keep it inside
    // the viewport — a preview clipped by an edge is worse than no preview.
    const btn = buttons.get(id);
    const br = btn?.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const half = (box.width * scale) / 2;
    const anchor = br ? br.left + br.width / 2 : window.innerWidth / 2;
    const left = clamp(anchor - half, 12, window.innerWidth - 12 - half);

    const to = { translate: `${(left + half - cx).toFixed(2)}px ${(bar.top - gap - box.bottom).toFixed(2)}px`,
                 scale: String(scale) };
    const from = peekState?.to ?? { translate: '0px 0px', scale: '1' };

    node.style.translate = to.translate;
    node.style.scale = to.scale;
    node.style.transformOrigin = 'center bottom';
    node.style.pointerEvents = 'none';
    // Only lift it out of its own layer when nothing between it and the bar
    // creates a stacking context — otherwise the number does nothing, and
    // pretending otherwise would hide the bar behind a window.
    if (node.offsetParent === scope || node.offsetParent === document.body) {
      node.style.zIndex = String(barZ() + 1);
    }
    node.classList.add('is-peeking');

    // Re-peeking the same window restarts only this window's OPEN tween, and
    // never touches a release another window is still running.
    openAnim?.cancel();
    openAnim = null;
    if (animate && !reducedMotion() && typeof node.animate === 'function') {
      openAnim = node.animate([from, to], {
        duration: PEEK_MS, easing: 'cubic-bezier(.2,.9,.25,1)', fill: 'none',
      });
      openAnim.onfinish = () => { openAnim = null; };
    }
    peekState = { to, id };
    return true;
  };

  const settle = (node, id) => {
    releaseAnims.get(id)?.cancel();
    releaseAnims.delete(id);
    if (!node.isConnected) return;
    node.style.translate = '';
    node.style.scale = '';
    node.style.transformOrigin = '';
    node.style.pointerEvents = '';
    node.style.zIndex = '';
    node.classList.remove('is-peeking');
  };

  /**
   * Put a peeking window back exactly where it was.
   *
   * The tween is decoration. Cleanup is scheduled on a TIMER, not on the
   * animation's `finish` event, because a Web Animation only fires that once
   * its timeline actually starts it — and an animation on a window that is
   * display:none, in a background tab, or off a throttled compositor stays
   * `pending` forever. Trusting `onfinish` for state that must be true leaves
   * windows permanently scaled down and unclickable, which is the one failure
   * a peek must never have. So: animate, and settle on time regardless.
   */
  const releaseNode = (node, id, from) => {
    releaseAnims.get(id)?.cancel();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(releaseTimers.get(id));
      releaseTimers.delete(id);
      settle(node, id);
    };
    releaseTimers.set(id, setTimeout(finish, RELEASE_MS));

    if (reducedMotion() || !node.isConnected || typeof node.animate !== 'function') {
      finish();
      return;
    }
    const anim = node.animate([from, { translate: '0px 0px', scale: '1' }], {
      duration: RELEASE_MS, easing: 'cubic-bezier(.4,0,.7,.4)', fill: 'none',
    });
    releaseAnims.set(id, anim);
    // Either ending settles; the timer is the backstop for "never started".
    anim.onfinish = finish;
    anim.oncancel = finish;
  };

  const endPeek = () => {
    clearTimers();
    const state = peekState;
    peekId = null;
    peekState = null;
    openAnim?.cancel();
    openAnim = null;
    root?.classList.remove('is-peeking');
    if (peekBox) { peekBox.hidden = true; peekBox.classList.remove('is-peeking'); }
    if (!state) return;
    const node = windowEl(state.id);
    if (!node) return;
    releaseNode(node, state.id, { translate: state.to.translate, scale: state.to.scale });
  };

  const startPeek = (id) => {
    if (!root || peekId === id) return;
    const rec = wins.find((w) => w.id === id);
    if (!rec) return;
    endPeek();
    if (!placePeek(id)) return;
    peekId = id;
    root.classList.add('is-peeking');

    if (!peekBox) return;
    peekName.textContent = rec.title ?? '';
    // The caption card is anchored over the middle of the BAR, so tracking the
    // pointer means sliding the card, not moving its anchor. `--peek-slide` is
    // composed into the stylesheet's own `translate`, never replacing it.
    const btn = buttons.get(id);
    const bar = root.getBoundingClientRect();
    const br = btn?.getBoundingClientRect();
    const width = peekBox.offsetWidth || 200;
    const anchor = br ? br.left + br.width / 2 : window.innerWidth / 2;
    const wanted = anchor - width / 2 - bar.left;
    peekBox.style.setProperty('--peek-slide',
      `${clamp(wanted, 0, Math.max(0, bar.width - width)).toFixed(1)}px`);
    peekBox.hidden = false;
    peekBox.classList.add('is-peeking');
  };

  /** Dwell before peeking, so a cursor crossing the bar does not strobe it. */
  const peekLater = (ms, id) => {
    clearTimers();
    dwellTimer = setTimeout(() => startPeek(id), ms);
  };

  const peekGoAway = (ms = 160) => {
    clearTimeout(dwellTimer); dwellTimer = 0;
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(endPeek, ms);
  };

  // ── window manager commands ───────────────────────────────────────────────

  /**
   * Activate a task button. The three-way read is the whole interaction:
   * minimised restores, focused minimises, anything else comes forward.
   */
  const activate = (id) => {
    const rec = wins.find((w) => w.id === id);
    if (!rec || !wm) return;
    if (rec.state === 'minimized') wm.focus?.(id);
    else if (rec.focused) wm.minimize?.(id);
    else wm.focus?.(id);
  };

  // ── render ────────────────────────────────────────────────────────────────

  const ids = () => wins.map((w) => w.id);

  const render = () => {
    if (!tasks) return;

    const focusedId = wins.find((w) => w.focused && w.state !== 'minimized')?.id ?? null;
    const seen = new Set();

    wins.forEach((w, i) => {
      const id = String(w.id);
      seen.add(id);
      let btn = buttons.get(id);
      if (!btn) {
        btn = el('button', TASKBAR_CLASSES.task, {
          type: 'button', 'data-task-btn': '', 'data-id': id, tabindex: '-1',
        });
        btn.append(iconNode(w.icon),
          text(TASKBAR_CLASSES.taskLabel, w.title ?? id),
          el('span', TASKBAR_CLASSES.taskBar));
        buttons.set(id, btn);
      }
      const minimized = w.state === 'minimized';
      const isFocused = id === focusedId;
      btn.classList.toggle('is-focused', isFocused);
      btn.classList.toggle('is-minimized', minimized);
      btn.classList.toggle('is-maximized', w.state === 'maximized');
      if (isFocused) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
      const name = `${w.title ?? id}${minimized ? ', minimised'
        : w.state === 'maximized' ? ', maximised'
        : isFocused ? ', active window' : ''}`;
      btn.setAttribute('aria-label', name);
      btn.title = name;
      // Exposed so a composition root can read intent without re-deriving it.
      btn.dataset.action = minimized ? 'restore' : isFocused ? 'minimize' : 'focus';
      if (tasks.children[i] !== btn) tasks.insertBefore(btn, tasks.children[i] ?? null);
    });

    for (const [id, btn] of buttons) {
      if (seen.has(id)) continue;
      btn.remove();
      buttons.delete(id);
      if (peekId === id) endPeek();
    }

    // The toolbar keeps exactly one tab stop, and it is the focused window:
    // Tab from the desktop should land on the window you are looking at.
    // (No aria-activedescendant here — that belongs to a combobox, and this is
    // a toolbar of real buttons that take real focus.)
    if (focusedId) roving = Math.max(0, ids().indexOf(focusedId));
    const all = ids();
    if (all.length) {
      roving = clamp(roving, 0, all.length - 1);
      all.forEach((id, i) => { buttons.get(id).tabIndex = i === roving ? 0 : -1; });
    }

    // A window can be minimised or closed out from under an open peek.
    if (peekId) {
      if (!wins.some((w) => String(w.id) === peekId)) endPeek();
      else if (wins.find((w) => String(w.id) === peekId).state === 'minimized') endPeek();
      else placePeek(peekId, { animate: false });
    }

    // One dot for the whole bar: lit while a window has focus, an empty ring
    // when nothing is open. One convention, per the contract.
    trayIndicator?.setAttribute('data-active', String(focusedId !== null));
    if (panelOpen) paintResults();
  };

  const read = () => {
    try {
      wins = (wm?.list?.() ?? []).filter(Boolean);
    } catch {
      wins = [];
    }
    render();
  };

  // ── roving tab stop ───────────────────────────────────────────────────────

  const focusAt = (i) => {
    const all = ids();
    if (!all.length) return;
    roving = (i + all.length) % all.length;
    all.forEach((id, n) => { buttons.get(id).tabIndex = n === roving ? 0 : -1; });
    buttons.get(all[roving])?.focus();
  };

  const onTasksKeys = (e) => {
    const all = ids();
    if (!all.length) return;
    const btn = e.target.closest?.('[data-task-btn]');
    const i = btn ? all.indexOf(btn.dataset.id) : roving;
    switch (e.key) {
      case 'ArrowRight': e.preventDefault(); focusAt(i + 1); break;
      case 'ArrowLeft': e.preventDefault(); focusAt(i - 1); break;
      case 'Home': e.preventDefault(); focusAt(0); break;
      case 'End': e.preventDefault(); focusAt(all.length - 1); break;
      case 'Enter':
      case ' ':
        if (btn) { e.preventDefault(); activate(btn.dataset.id); }
        break;
      case 'Delete':
      case 'Backspace':
        // Closing from the bar is a keyboard-only convenience; the same thing is
        // reachable from the window's own close control.
        if (btn) { e.preventDefault(); wm?.close?.(btn.dataset.id); }
        break;
      default: break;
    }
  };

  // ── search menu ───────────────────────────────────────────────────────────

  /**
   * The search index: open windows first, then whatever the app registry knows.
   * Both are optional; an empty index is a valid state and says so.
   */
  const indexWindows = () => {
    const rows = wins.map((w) => ({
      id: `win:${w.id}`,
      title: w.title ?? String(w.id),
      subtitle: w.state === 'minimized' ? 'window — minimised' : 'window',
      icon: w.icon,
      run: () => activate(w.id),
    }));
    let extra = [];
    try {
      const list = apps?.list?.();
      if (Array.isArray(list)) {
        extra = list.filter((a) => a && a.id).map((a) => ({
          id: `app:${a.id}`,
          title: a.name ?? a.title ?? a.id,
          subtitle: a.trade ?? 'application',
          icon: a.icon,
          run: () => apps?.open?.(a.id),
        }));
      }
    } catch { extra = []; }
    return rows.concat(extra);
  };

  const paintResults = () => {
    if (!results || panelOpen === false) return;
    const q = input.value.trim().toLowerCase();
    hits = indexWindows()
      .filter((r) => !q || `${r.title} ${r.subtitle ?? ''}`.toLowerCase().includes(q))
      .slice(0, 9);
    cursor = hits.length ? 0 : -1;

    results.replaceChildren(...hits.map((r, i) => {
      const row = el('button', TASKBAR_CLASSES.panelRow, {
        type: 'button', role: 'option', id: `taskbar-opt-${i}`, 'aria-selected': String(i === cursor),
      });
      row.append(iconNode(r.icon), text(TASKBAR_CLASSES.taskLabel, r.title));
      if (r.subtitle) {
        const sub = text('taskbar__search-sub', r.subtitle);
        sub.setAttribute('aria-hidden', 'true');
        row.append(sub);
      }
      row.addEventListener('click', () => { r.run?.(); closePanel(true); });
      row.addEventListener('pointerenter', () => setCursor(i));
      return row;
    }));

    empty.hidden = hits.length > 0;
    if (!hits.length) {
      empty.textContent = q
        ? `nothing matches “${input.value.trim()}”`
        : 'no windows open';
    }
    setCursor(cursor);
  };

  const setCursor = (i) => {
    cursor = i;
    if (!results) return;
    results.querySelectorAll(`.${TASKBAR_CLASSES.panelRow}`).forEach((row, n) => {
      row.classList.toggle('is-active', n === i);
      row.setAttribute('aria-selected', String(n === i));
      row.scrollIntoView?.({ block: 'nearest' });
    });
    input.setAttribute('aria-activedescendant', i >= 0 ? `taskbar-opt-${i}` : '');
  };

  const openPanel = () => {
    if (panelOpen || !panel) return;
    panelOpen = true;
    panel.hidden = false;
    panel.classList.add('is-open');
    root.querySelector('.taskbar__search')?.setAttribute('aria-expanded', 'true');
    input.value = '';
    paintResults();
    input.focus();
  };

  const closePanel = (refocus = false) => {
    if (!panelOpen || !panel) return;
    panelOpen = false;
    panel.hidden = true;
    panel.classList.remove('is-open');
    root.querySelector('.taskbar__search')?.setAttribute('aria-expanded', 'false');
    if (refocus) root.querySelector('.taskbar__search')?.focus();
  };

  const onPanelKeys = (e) => {
    switch (e.key) {
      case 'Escape':
        e.preventDefault(); e.stopPropagation();
        closePanel(true);
        break;
      case 'ArrowDown':
        e.preventDefault(); setCursor(Math.min(cursor + 1, hits.length - 1)); break;
      case 'ArrowUp':
        e.preventDefault(); setCursor(Math.max(cursor - 1, 0)); break;
      case 'Home':
        if (e.target === input) { e.preventDefault(); setCursor(0); } break;
      case 'End':
        if (e.target === input) { e.preventDefault(); setCursor(hits.length - 1); } break;
      case 'Enter': {
        e.preventDefault();
        const hit = hits[cursor];
        if (hit) { hit.run?.(); closePanel(true); }
        break;
      }
      default: break;
    }
  };

  // ── clock ─────────────────────────────────────────────────────────────────

  const tickClock = () => {
    if (!clockEl) return;
    const d = new Date();
    clockEl.dateTime = d.toISOString();
    clockDate.textContent = d.toLocaleDateString(undefined, {
      weekday: 'short', day: 'numeric', month: 'short',
    });
    clockTime.textContent = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    // Wake on the minute, not every minute from whenever we happened to mount.
    clockTimer = setTimeout(tickClock, (60 - d.getSeconds()) * 1000 + 150);
  };

  // ── outside dismissal ─────────────────────────────────────────────────────

  const onOutside = (e) => {
    if (!root) return;
    if (panelOpen && !root.contains(e.target)) closePanel(false);
    if (peekId && !root.contains(e.target)) endPeek();
  };

  const onEscape = (e) => {
    if (e.key !== 'Escape') return;
    if (panelOpen) { closePanel(true); return; }
    if (peekId) endPeek();
  };

  const onViewportChange = () => {
    // The peek's geometry is measured in viewport pixels; a scroll or resize
    // invalidates every one of them.
    if (peekId) endPeek();
  };

  const onTasksPointer = (e) => {
    const btn = e.target.closest?.('[data-task-btn]');
    if (!btn) return;
    clearTimeout(leaveTimer); leaveTimer = 0;
    // A touch is a commit, not an invitation to browse. Peeking on tap would
    // mean the preview opens on the same gesture that is meant to restore.
    if (e.pointerType === 'touch') return;
    peekLater(140, btn.dataset.id);
  };

  const onTasksFocus = (e) => {
    const btn = e.target.closest?.('[data-task-btn]');
    if (!btn) return;
    const all = ids();
    const i = all.indexOf(btn.dataset.id);
    if (i >= 0) { roving = i; all.forEach((id, n) => { buttons.get(id).tabIndex = n === roving ? 0 : -1; }); }
    // Keyboard focus peeks too — but only keyboard focus. A click also focuses,
    // and peeking there would fight the activation the click is about to do.
    if (!btn.matches(':focus-visible')) return;
    peekLater(90, btn.dataset.id);
  };

  // ── build ─────────────────────────────────────────────────────────────────

  const build = () => {
    root = el('div', TASKBAR_CLASSES.root, { 'data-taskbar': '' });

    const start = el('button', 'taskbar__start', {
      type: 'button', 'data-start-btn': '',
      'aria-haspopup': 'true', 'aria-expanded': 'false',
      'aria-label': 'Start menu',
    });
    start.append(text('taskbar__start-text', 'start'));
    start.addEventListener('click', () => {
      // The start menu is another module's. Fire and let it listen.
      if (bus?.emit) bus.emit('start:toggle', { source: 'taskbar' });
      else root.dispatchEvent(new CustomEvent('taskbar:start', { bubbles: true }));
    });

    // role=toolbar on the strip, not the bar: a toolbar may only own the
    // controls that manage one collection, and the search panel hanging above
    // the bar is not one of them.
    tasks = el('div', `${TASKBAR_CLASSES.tasks} taskbar__tasks`, {
      'data-taskbar-tasks': '', role: 'toolbar',
      'aria-label': 'Open windows', 'aria-orientation': 'horizontal',
    });

    const search = el('button', 'taskbar__search', {
      type: 'button', 'data-taskbar-search': '',
      'aria-haspopup': 'dialog', 'aria-expanded': 'false',
      'aria-label': 'Search windows and applications',
    });
    search.append(text('taskbar__search-glyph', '⌕'),
      text('taskbar__search-text', 'search'));
    search.addEventListener('click', () => (panelOpen ? closePanel(true) : openPanel()));

    tray = el('div', TASKBAR_CLASSES.tray, { 'data-tray': '' });
    // One dot, one flag: `[data-active="true"]` while any window has focus.
    // An empty ring is the honest state when nothing is open.
    trayIndicator = el('span', TASKBAR_CLASSES.trayIndicator, {
      'data-active': 'false', 'aria-hidden': 'true',
    });
    clockEl = el('time', TASKBAR_CLASSES.clock, { 'data-clock': '' });
    // Date and time are separate elements so the stylesheet can drop the date on
    // a narrow bar. As one text node the string is unbreakable and runs off the
    // right edge at 390.
    clockDate = text('taskbar__clock-date');
    clockTime = text('taskbar__clock-time');
    clockEl.append(clockDate, clockTime);
    tray.append(trayIndicator, clockEl);

    // The caption card and the search panel are CHILDREN of the bar. chrome.css
    // anchors both with `bottom: calc(100% - 0)` against the bar's own box and
    // paints them in the chrome layer's z-range; as siblings those percentages
    // would resolve against the wrong box.
    peekBox = el('div', TASKBAR_CLASSES.peek, {
      'data-taskbar-peek': '', hidden: '', 'aria-hidden': 'true',
    });
    peekName = text(TASKBAR_CLASSES.peekName);
    peekBox.append(text(TASKBAR_CLASSES.peekTitle, 'peek'), peekName);

    panel = el('div', TASKBAR_CLASSES.panel, {
      'data-taskbar-search-panel': '', hidden: '',
      role: 'dialog', 'aria-label': 'Search windows and applications',
    });
    input = el('input', TASKBAR_CLASSES.panelInput, {
      type: 'search', placeholder: 'search windows and apps',
      autocomplete: 'off', spellcheck: 'false', role: 'combobox',
      'aria-expanded': 'true', 'aria-autocomplete': 'list',
      'aria-controls': 'taskbar-search-results',
    });
    results = el('div', TASKBAR_CLASSES.panelResults, {
      id: 'taskbar-search-results', role: 'listbox', 'aria-label': 'Results',
    });
    empty = el('p', TASKBAR_CLASSES.panelEmpty);
    panel.append(input, results, empty);

    // The clock lives in the tray, not beside it — appending it twice is how it
    // ended up 18px past the viewport at 390.
    root.append(start, tasks, search, tray, peekBox, panel);
    scope.append(root);

    tasks.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-task-btn]');
      if (btn) activate(btn.dataset.id);
    });
    tasks.addEventListener('pointerover', onTasksPointer);
    tasks.addEventListener('pointerleave', () => peekGoAway());
    tasks.addEventListener('focusin', onTasksFocus);
    tasks.addEventListener('focusout', (e) => {
      if (!tasks.contains(e.relatedTarget)) peekGoAway(0);
    });
    tasks.addEventListener('keydown', onTasksKeys);
    tasks.addEventListener('contextmenu', (e) => {
      const btn = e.target.closest('[data-task-btn]');
      if (!btn) return;
      // Context menus are another module's; hand it the coordinates and let go.
      onWindowMenu = (ev) => {
        if (bus?.off) bus.off('taskbar:windowmenu', onWindowMenu);
        bus?.emit?.('ctx:open', {
          x: ev.clientX, y: ev.clientY, target: 'taskbar', windowId: btn.dataset.id,
        });
      };
      if (bus?.on) { bus.on('taskbar:windowmenu', onWindowMenu); onWindowMenu(e); }
      else root.dispatchEvent(new CustomEvent('taskbar:windowmenu', {
        bubbles: true, detail: { id: btn.dataset.id, x: e.clientX, y: e.clientY },
      }));
    });

    input.addEventListener('input', paintResults);
    panel.addEventListener('keydown', onPanelKeys);

    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onEscape, true);
    window.addEventListener('resize', onViewportChange, { passive: true });
    window.addEventListener('scroll', onViewportChange, { passive: true, capture: true });

    styleEl = injectLayout();
    tickClock();
  };

  const destroy = () => {
    clearTimers();
    clearTimeout(clockTimer);
    endPeek();
    openAnim?.cancel();
    // Releases are per-window; destroy settles all of them rather than
    // leaving any window stuck mid-peek with a live transform.
    for (const t of releaseTimers.values()) clearTimeout(t);
    releaseTimers.clear();
    for (const anim of releaseAnims.values()) anim.cancel();
    releaseAnims.clear();
    if (typeof unsubscribe === 'function') { try { unsubscribe(); } catch { /* gone */ } }
    unsubscribe = null;
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('keydown', onEscape, true);
    window.removeEventListener('resize', onViewportChange);
    window.removeEventListener('scroll', onViewportChange, true);
    styleEl?.remove();
    root?.remove();
    buttons.clear();
    wins = [];
    root = tasks = peekBox = panel = clockEl = clockDate = clockTime = tray = null;
  };

  build();
  read();
  // The window manager is the only source of truth; this subscription is the
  // only way the bar learns anything changed.
  try {
    if (typeof wm?.onChange === 'function') unsubscribe = wm.onChange(read);
  } catch { unsubscribe = null; }

  return {
    destroy,
    /** Re-read from the window manager. Harmless to call; used by tests. */
    refresh: read,
    /** Open or close the search panel. */
    toggleSearch: () => (panelOpen ? closePanel(true) : openPanel()),
    /** Peek a window id, or dismiss the peek when given nothing. */
    peek: (id) => (id ? startPeek(String(id)) : endPeek()),
    get element() { return root; },
    get tray() { return tray; },
    /** The ids currently on the bar, in bar order. */
    get ids() { return ids(); },
  };
}

// ── layout-only critical styles ─────────────────────────────────────────────
// No colour, no radius, no type: css/os/chrome.css owns the look. Two things
// are left because the bar genuinely does not work without them.
//
// HIDDEN. `[hidden]` has to beat `display: flex`, or every panel in the bar
// paints itself on load. That is the one declaration not worth leaving to the
// cascade.
//
// OVERFLOW. Deliberately NOT here. chrome.css makes the window strip
// `overflow: visible` so nothing clips the peek rising out of a task button,
// and wraps to a second row instead — which is what keeps the bar inside 390px.
// A scroll container here would win that argument and break the peek.
const LAYOUT_CSS = `
[data-taskbar]{box-sizing:border-box;max-width:100vw;min-width:0;}
[data-taskbar]>*{min-width:0;}
[data-taskbar-tasks]{min-width:0;}
[data-taskbar] .taskbar__task{position:relative;min-width:0;}
[data-taskbar] .taskbar__task-icon svg,
[data-taskbar] .taskbar__task-icon img{width:100%;height:100%;display:block;object-fit:contain;}
[data-taskbar] .taskbar__task-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
[data-taskbar] [hidden]{display:none!important}
[data-taskbar-peek]{translate:calc(-50% + var(--peek-slide,0px)) 8px;}
[data-taskbar-peek.is-peeking]{translate:calc(-50% + var(--peek-slide,0px)) 0;}
/* Below ~460px the date is the first thing to go: the time is what the clock is
   for, and an unbreakable date string is what pushed the bar past the viewport
   at 390. The two are separate elements precisely so this can happen. */
@media (max-width:460px){
  [data-taskbar] .taskbar__clock-date{display:none;}
}
`;

function injectLayout() {
  const existing = document.querySelector('style[data-taskbar-layout]');
  if (existing) return existing;
  const style = document.createElement('style');
  style.dataset.taskbarLayout = '';
  style.textContent = LAYOUT_CSS;
  document.head.append(style);
  return style;
}
