// os/mobile.js — the phone. Not the desktop, smaller.
//
// The desktop answers questions a desktop asks: where is the pointer, which
// window is on top, how do I drag this titlebar left a bit. A phone asks none
// of those. It asks: what is in my hand, what did I leave open, how do I get
// rid of this with one thumb, and can I reach it without regripping.
//
// So this module replaces four desktop objects with their phone equivalents:
//
//   window (floating, draggable)      → full-screen card, no drag at all
//   titlebar (drag handle)            → grip bar, drag DOWN to dismiss
//   taskbar (always visible)          → edge swipe up, then a sheet
//   menu bar (top)                    → a fixed rail you reach by thumb
//
// Three properties hold everywhere below, and each is a place the "just shrink
// the desktop" version fails:
//
//   1. No window dragging. A window drag is a mouse affordance for a screen
//      with empty space around the window. A phone has neither. The desktop's
//      drag is not merely unstyled here — it is actively suppressed
//      (killWindowDrag), because a half-successful drag strands a card where
//      the user cannot reach it.
//
//   2. The switcher is summoned by an edge swipe, not a permanent strip.
//      Always-visible chrome on 390px is a tax on everything else.
//
//   3. Every dismiss has a non-gesture equivalent. Drag-to-dismiss is good on
//      touch and must never be the ONLY way out: it excludes keyboards,
//      switch devices and screen readers. The grip is a real <button>, the
//      rail has a real home control, the card keeps its own close. Drag is the
//      fast path, never the only one.
//
// ── contract (CONTRACTS.md) ────────────────────────────────────────────────
//
//   mount(ctx) -> { destroy() }   the single entry point, like every module
//   ctx.wm / ctx.bus              the sources of truth for what is open
//   data-window / data-window-id  the card root (legacy [data-app] tolerated)
//   z-index 700                   the switcher
//   css/os/mobile.css             styles, ownership granted to this module
//
// This module binds to ctx.wm and ctx.bus rather than scanning the DOM for
// open windows. A DOM scan would be a second source of truth — the exact bug
// class that has already broken this OS twice. Where ctx.wm is absent it
// degrades to the legacy os.js controls rather than throwing, per the contract's
// "degrade, do not throw": a missing subsystem must never white-screen the OS.
//
// It never opens a world. A world document loads only when an app is really
// opened, which stays js/lazy.js's job — the zero-fetch floor on /works/ is
// untouched by anything here.

import { WORLDS } from '../worlds.js';
import { iconMarkup } from '../os-shell.js';

export const MOBILE_MQ = '(max-width: 760px)';

const FOCUSABLE = 'button, [href], [tabindex]:not([tabindex="-1"])';

// This module's own stylesheet (ownership granted in CONTRACTS.md) and the
// phone layout sheet, which was authored but linked from nothing — without it
// the phone renders the desktop's five-column grid. Both are phone-only, so a
// desktop visitor downloads neither.
const CSS_OWN_HREF = new URL('../../css/os/mobile.css', import.meta.url).href;
const CSS_LAYOUT_HREF = new URL('../../css/os-mobile.css', import.meta.url).href;

// A card must travel this fraction of its own height to count as dismissed:
// far enough that a scroll fumble cannot close an app, short enough that a
// flick does not have to cross the screen.
const DISMISS_FRACTION = 0.25;
const DISMISS_VELOCITY = 0.55;  // px/ms — a fast flick commits even if short
const COMMIT_MIN = 56;          // below this the gesture is noise
const RECENT_COUNT = 5;         // what fits in the rail without scrolling

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const bySlug = (slug) => WORLDS.find((w) => w.slug === slug);

/** Is this a phone? Width decides. A coarse pointer alone does not — a
 *  touchscreen laptop is still a desktop and still wants a window. */
export function isMobileLayout() {
  return window.matchMedia(MOBILE_MQ).matches;
}

/** Which app is focused, per ctx.wm. Null when nothing is open. */
const focusedApp = (wm) => {
  if (!wm || typeof wm.list !== 'function') return null;
  try {
    const list = wm.list() || [];
    const win = list.find((w) => w && w.focused) || list[0] || null;
    return win && win.appId ? win : null;
  } catch { return null; }
};

let instance = null;

/**
 * Mount the phone layer.
 * @param {object} ctx  the shared OS context (CONTRACTS.md)
 * @returns {{destroy: () => void}}
 */
export function mount(ctx = {}) {
  // A second mount must not bind a second set of listeners.
  if (instance) return instance;

  const wm = ctx.wm;
  const bus = ctx.bus;
  const root = ctx.root || document.documentElement;

  root.classList.add('is-phone-os');

  // Mirror the flag onto <html> as well, gated on the actual media query.
  //
  // The class above is unconditional and lands on ctx.root, which is fine for
  // this module's own styles but useless to anyone whose selector is
  // :root.is-phone-os — and OS14ChromeCSS wrote exactly that form. Measured on
  // the assembled page: documentElement never carried the class at any width,
  // so every :root.is-phone-os rule was dead.
  //
  // The layout itself was never affected: the media query does the real
  // gating, and the grid measured 4 columns at 1440 and 1 at 390. This is
  // about the flag being honest for other modules rather than fixing the
  // layout, so it is deliberately additive — nothing is removed.
  document.documentElement.classList.toggle('is-phone-os', matchMedia(MOBILE_MQ).matches);
  ensureStyles();

  const os = ctx.root || $('#os-view') || document.body;
  const frame = $('[data-frame]') || os;
  const grid = $('[data-grid]');

  const recents = [];        // appIds, most recent first
  let switcher = null;
  let rail = null;
  let grip = null;
  let card = null;           // the window root the grip is currently attached to
  let lastFocus = null;
  let polite = null;

  const teardown = [];
  /** Register a listener and remember how to undo it. */
  const on = (target, type, fn, opts) => {
    if (!target) return;
    target.addEventListener(type, fn, opts);
    teardown.push(() => target.removeEventListener(type, fn, opts));
  };
  const listen = (event, fn) => {
    if (!bus || typeof bus.on !== 'function') return;
    bus.on(event, fn);
    teardown.push(() => bus.off && bus.off(event, fn));
  };

  // ── announcements ───────────────────────────────────────────────────────
  // Prefers the OS's own live region so the phone does not create a second
  // competing one; falls back to its own sr-only paragraph.
  function say(text) {
    if (ctx.a11y && typeof ctx.a11y.announce === 'function') {
      try { ctx.a11y.announce(text); return; } catch { /* fall through */ }
    }
    polite ??= document.createElement('p');
    polite.className = 'sr-only os-sr';
    polite.setAttribute('role', 'status');
    polite.setAttribute('aria-live', 'polite');
    if (!polite.isConnected) document.body.append(polite);
    polite.textContent = text;
  }

  // ── what is open ────────────────────────────────────────────────────────
  // ctx.wm is the source of truth. The legacy os.js selectors are a fallback
  // for a host that mounted this before wm.js existed, not a parallel truth.
  function openAppId() {
    const win = focusedApp(wm);
    if (win) return { appId: win.appId, id: win.id };
    const sel = grid && $('.icon.is-selected', grid);
    return { appId: sel ? sel.dataset.slug : null, id: null };
  }

  function cardRoot() {
    const win = focusedApp(wm);
    if (win && win.id) {
      const el = $(`[data-window][data-window-id="${CSS.escape(win.id)}"]`);
      if (el) return el;
    }
    const any = $('[data-window].is-focused') || $('[data-window]');
    if (any) return any;
    const legacy = $('[data-app]');       // os.js's original window
    return legacy && !legacy.hidden ? legacy : null;
  }

  function remember(appId) {
    if (!appId) return;
    const i = recents.indexOf(appId);
    if (i > -1) recents.splice(i, 1);
    recents.unshift(appId);
    if (recents.length > RECENT_COUNT) recents.length = RECENT_COUNT;
  }

  // ── driving the OS through its own controls ─────────────────────────────
  // ctx.wm when there is one, otherwise the control a person would click.
  // Delegating means there is never a second code path for opening a window,
  // and so never a way for the phone and the desktop to disagree.
  function openApp(appId) {
    if (!appId) return;
    closeSwitcher({ quiet: true });
    if (wm && typeof wm.open === 'function') {
      try { wm.open(appId); remember(appId); paintRail(); say(`${labelFor(appId)} open.`); return; }
      catch { /* fall through to the legacy control */ }
    }
    const icon = grid && $(`.icon[data-slug="${appId}"]`, grid);
    if (!icon) return;
    icon.click();
    remember(appId);
    paintRail();
    say(`${labelFor(appId)} open.`);
  }

  function closeCard({ viaGesture = false } = {}) {
    const { appId, id } = openAppId();
    const root0 = cardRoot();

    if (wm && typeof wm.close === 'function' && id) {
      try { wm.close(id); }
      catch { /* fall through */ }
    } else {
      const btn = root0 && $('[data-app-close]', root0);
      if (btn) btn.click();
    }
    if (viaGesture && ctx.onDismiss) { try { ctx.onDismiss(appId); } catch { /* ignore */ } }
    say('back to the shelf.');
    paintRail();
  }

  const labelFor = (appId) => {
    if (ctx.apps && typeof ctx.apps.get === 'function') {
      try {
        const a = ctx.apps.get(appId);
        if (a && a.title) return a.title;
      } catch { /* ignore */ }
    }
    return bySlug(appId)?.name ?? 'the app';
  };

  // ── the rail ────────────────────────────────────────────────────────────
  // Always visible, thumb-height, never wider than the screen it lives on.
  function buildRail() {
    rail = document.createElement('nav');
    rail.setAttribute('data-rail', '');
    rail.className = 'mswitch__rail';
    rail.setAttribute('aria-label', 'Open apps');
    frame.append(rail);
    paintRail();
  }

  function paintRail() {
    const open = cardRoot();
    card = open;

    // Move the grip to whichever card is current: one card at a time is the
    // premise of a phone, and a grip left on a closed card is a dead control.
    if (grip && open && grip.parentNode !== open) open.prepend(grip);
    if (grip && !open) { grip.remove(); }

    const appId = open ? openAppId().appId : null;
    if (grip) {
      // The grip is a pill of pure CSS with no text, so it must carry its own
      // name — and the name has to change with the app or it announces the
      // wrong world.
      grip.setAttribute('aria-label', appId ? `Close ${labelFor(appId)}` : 'Close this app');
    }
    if (!rail) return;

    rail.replaceChildren(...recents.map((aId) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mswitch__btn';
      btn.dataset.appId = aId;
      btn.setAttribute('aria-label', labelFor(aId));
      if (aId === appId) btn.classList.add('is-active');
      btn.innerHTML = bySlug(aId)
        ? `<svg viewBox="0 0 96 112" aria-hidden="true" focusable="false">${iconMarkup(aId)}</svg>` +
          `<span class="mswitch__name">${bySlug(aId).name}</span>`
        : `<span class="mswitch__name">${labelFor(aId)}</span>`;
      btn.addEventListener('click', () => {
        // Tapping the app you are already in goes home — the gesture every
        // phone has trained its users to expect.
        if (aId === appId) closeCard();
        else openApp(aId);
      });
      return btn;
    }));
  }

  // ── the switcher sheet ──────────────────────────────────────────────────
  function buildSwitcher() {
    switcher = document.createElement('div');
    switcher.className = 'mswitch';
    switcher.setAttribute('data-switcher', '');
    switcher.hidden = true;
    switcher.setAttribute('role', 'dialog');
    switcher.setAttribute('aria-modal', 'true');
    switcher.setAttribute('aria-label', 'All apps');
    switcher.innerHTML = `
      <div class="mswitch__bar">
        <h2 class="mswitch__heading">all apps</h2>
        <button type="button" class="mswitch__shut" data-mswitch-close>close</button>
      </div>
      <ul class="mswitch__grid" data-mswitch-grid></ul>
      <div class="mswitch__foot">
        <button type="button" class="mswitch__home" data-mswitch-home>back to the shelf</button>
      </div>`;
    document.body.append(switcher);

    const list = $('[data-mswitch-grid]', switcher);
    list.replaceChildren(...WORLDS.map((w) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mswitch__card';
      btn.dataset.appId = w.slug;
      btn.style.setProperty('--accent', w.accent);
      btn.setAttribute('aria-label', `${w.name} — ${w.trade}. ${w.line}`);
      btn.innerHTML =
        `<svg viewBox="0 0 96 112" aria-hidden="true" focusable="false">${iconMarkup(w.slug)}</svg>` +
        `<span><b>${w.name}</b><span>${w.trade}</span></span>`;
      btn.addEventListener('click', () => openApp(w.slug));
      li.append(btn);
      return li;
    }));

    $('[data-mswitch-close]', switcher)
      .addEventListener('click', () => closeSwitcher());
    $('[data-mswitch-home]', switcher).addEventListener('click', () => {
      closeSwitcher({ quiet: true });
      closeCard();
    });

    // Tapping the paper behind the list dismisses, as on any sheet.
    on(switcher, 'pointerdown', (e) => { if (e.target === switcher) closeSwitcher(); });

    // A dialog marked aria-modal that never holds focus is not modal.
    on(switcher, 'keydown', (e) => {
      if (e.key !== 'Tab' || !switcher.classList.contains('is-open')) return;
      const stops = $$(FOCUSABLE, switcher).filter((el) => el.offsetParent !== null);
      if (!stops.length) return;
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }

  function openSwitcher() {
    if (!switcher || !switcher.hidden) return;
    const appId = openAppId().appId;
    $$('.mswitch__card', switcher).forEach((el) => {
      const on_ = el.dataset.appId === appId;
      el.classList.toggle('is-active', on_);
      if (on_) el.setAttribute('aria-current', 'true');
      else el.removeAttribute('aria-current');
    });
    lastFocus = document.activeElement;
    switcher.hidden = false;
    requestAnimationFrame(() => switcher.classList.add('is-open'));
    say('all apps. ten worlds. escape closes.');
    $('[data-mswitch-close]', switcher)?.focus({ preventScroll: true });
  }

  function closeSwitcher({ quiet = false } = {}) {
    if (!switcher || switcher.hidden) return;
    switcher.classList.remove('is-open');
    const reduced = reducedMotion();
    if (reduced) switcher.hidden = true;
    else window.setTimeout(() => { if (switcher) switcher.hidden = true; }, 300);
    if (!quiet) say('app switcher closed.');
    // Focus must never be left inside a dialog that is on its way out: once
    // it is hidden, focus sits in a subtree nothing can reach or see, and the
    // next Tab starts from nowhere. lastFocus is often <body>, which is not
    // focusable, so a plain .focus() there is a silent no-op — hence the
    // check afterwards, and the fallback chain.
    const back = lastFocus && lastFocus !== document.body && document.contains(lastFocus)
      ? lastFocus
      : ($('.mswitch__btn', rail) || grip || null);
    if (back && back.focus) back.focus({ preventScroll: true });
    if (switcher.contains(document.activeElement)) {
      // Still trapped. Put focus somewhere real rather than nowhere.
      const os0 = frame;
      if (os0 && !os0.hasAttribute('tabindex')) os0.setAttribute('tabindex', '-1');
      (os0 || document.body).focus({ preventScroll: true });
    }
    lastFocus = null;
  }

  function reducedMotion() {
    // Two mechanisms, per CONTRACTS.md. The media query is the real user
    // preference and always works; the attribute is the manual in-OS override.
    // Both are checked because the attribute can land on <html>, on the OS
    // root, or on <body> depending on the host — and checking only one of them
    // is a reduced-motion failure that fails silently.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    return ['documentElement', 'body']
      .some((k) => document[k].hasAttribute('data-reduce-motion')) ||
      Boolean(ctx.root && ctx.root.hasAttribute?.('data-reduce-motion'));
  }

  // ── the grip, and drag-to-dismiss ───────────────────────────────────────
  function buildGrip() {
    grip = document.createElement('button');
    grip.type = 'button';
    grip.className = 'msheet-grip';
    grip.setAttribute('data-sheet-grip', '');
    grip.setAttribute('aria-label', 'Close this app');
    // Keyboard, switch device and screen reader all get a labelled control
    // that closes the card. The drag is layered on top, never underneath.
    grip.addEventListener('click', () => closeCard());

    let startY = 0, dy = 0, tracking = false;

    const target = () => cardRoot();
    const height = () => {
      const el = target();
      return (el && el.getBoundingClientRect().height) || window.innerHeight;
    };

    const reset = () => {
      const el = target();
      el?.classList.remove('is-dragging', 'is-settling', 'is-dismissing');
      el?.style.removeProperty('--drag-y');
      dy = 0;
      tracking = false;
    };

    on(grip, 'pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;   // a mouse has the close button
      const el = target();
      if (!el) return;
      tracking = true;
      dy = 0;
      startY = e.clientY;
      grip.setPointerCapture?.(e.pointerId);
    });

    on(grip, 'pointermove', (e) => {
      if (!tracking) return;
      const el = target();
      if (!el) return;
      // Downward only. Upward is not a dismissal and must not drag a card off
      // the top of a screen where there is nothing above it.
      dy = Math.max(0, e.clientY - startY);
      el.classList.add('is-dragging');
      el.classList.remove('is-settling', 'is-dismissing');
      el.style.setProperty('--drag-y', `${dy}px`);
    });

    const finish = (e) => {
      if (!tracking) return;
      tracking = false;
      const el = target();
      if (!el) return;
      const moved = Math.abs(e.clientY - startY);
      const elapsed = Math.max(1, e.timeStamp - (e.__downAt ?? e.timeStamp));
      const velocity = moved / elapsed;
      const far = dy >= Math.max(COMMIT_MIN, height() * DISMISS_FRACTION);

      if (far || (velocity >= DISMISS_VELOCITY && dy >= 12)) {
        el.classList.remove('is-dragging');
        el.classList.add('is-dismissing');
        closeCard({ viaGesture: true });
        // The card is already gone from the OS's point of view by the time the
        // transition would end, so cleanup is on a timer, not an event.
        window.setTimeout(reset, reducedMotion() ? 0 : 240);
        return;
      }
      el.classList.remove('is-dragging');
      el.classList.add('is-settling');
      el.style.setProperty('--drag-y', '0px');
      window.setTimeout(() => {
        if (el.classList.contains('is-settling')) reset();
      }, reducedMotion() ? 0 : 280);
    };

    on(grip, 'pointerup', finish);
    on(grip, 'pointercancel', () => { tracking = false; reset(); });
  }

  // ── no window dragging, on a phone, ever ────────────────────────────────
  // Not merely unstyled by CSS: a `touch-action: none` on the titlebar still
  // lets a pointer handler move the card. So the drag is stopped in the
  // CAPTURE phase on document, before it reaches whatever is listening.
  // Capturing on an ancestor — not on the titlebar — is what makes it reliable
  // no matter when, or whether, that listener was bound.
  function killWindowDrag() {
    on(document, 'pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;    // desktop dragging stays intact
      const el = cardRoot();
      if (!el || !el.contains(e.target)) return;
      // Only the chrome. A touch inside the app body must still scroll, select
      // and tap inside the world, which is a live document of its own.
      if (e.target.closest('.win__body, [data-app-view], iframe')) return;
      if (e.target.closest('button, a, input, select, textarea')) return;
      e.stopPropagation();
    }, true);
  }

  // ── the edge swipe ──────────────────────────────────────────────────────
  // Up from the very bottom opens the switcher: the phone's most natural
  // gesture, costing no permanently visible pixels.
  function buildEdgeSwipe() {
    let y0 = 0, x0 = 0, active = false;
    const EDGE = 24;
    on(document, 'pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      if (switcher && !switcher.hidden) return;
      if (e.clientY > window.innerHeight - EDGE) {
        active = true; y0 = e.clientY; x0 = e.clientX;
      }
    });
    on(document, 'pointerup', (e) => {
      if (!active) return;
      active = false;
      const dy = e.clientY - y0;
      const dx = Math.abs(e.clientX - x0);
      if (dy < -48 && dx < 56) openSwitcher();
    });
  }

  // ── Escape ──────────────────────────────────────────────────────────────
  // Topmost layer first. os.js and wm.js own the layers below this one.
  function wireEscape() {
    on(document, 'keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (switcher && !switcher.hidden) { e.preventDefault(); closeSwitcher(); }
    }, true);
  }

  // ── reacting to the OS opening and closing ──────────────────────────────
  function sync() {
    const appId = cardRoot() ? openAppId().appId : null;
    if (appId) remember(appId);
    paintRail();
    if (cardRoot() && switcher && !switcher.hidden) closeSwitcher({ quiet: true });
  }

  function watchWindows() {
    // ctx.wm is the contract's source of truth. onChange is preferred; the bus
    // events are the documented equivalent. Neither, and we fall back to
    // watching the legacy card — degrade, never throw.
    if (wm && typeof wm.onChange === 'function') {
      try {
        const off = wm.onChange(() => sync());
        if (typeof off === 'function') teardown.push(off);
        return;
      } catch { /* fall through */ }
    }
    listen('win:open', sync);
    listen('win:close', sync);
    listen('win:focus', sync);

    const el = $('[data-app]');
    if (!el) return;
    const mo = new MutationObserver(sync);
    mo.observe(el, { attributes: true, attributeFilter: ['hidden'] });
    teardown.push(() => mo.disconnect());
  }

  // ── rotation ────────────────────────────────────────────────────────────
  // The layout is width-driven, so a phone turned sideways must re-decide what
  // it is without a reload.
  function watchLayout() {
    const mq = window.matchMedia(MOBILE_MQ);
    const onChange = (e) => { if (!e.matches) api.destroy(); };
    mq.addEventListener('change', onChange);
    teardown.push(() => mq.removeEventListener('change', onChange));
  }

  // ── go ──────────────────────────────────────────────────────────────────
  buildGrip();
  buildRail();
  buildSwitcher();
  killWindowDrag();
  buildEdgeSwipe();
  wireEscape();
  watchWindows();
  watchLayout();
  sync();

  const api = {
    openSwitcher,
    closeSwitcher,
    /** Dismiss the current card by whatever route the caller has. */
    dismiss: () => closeCard({ viaGesture: true }),
    destroy() {
      for (const off of teardown.splice(0)) { try { off(); } catch { /* ignore */ } }
      grip?.remove();
      switcher?.remove();
      rail?.remove();
      polite?.remove();
      root.classList.remove('is-phone-os');
      instance = null;
    },
  };
  instance = api;
  return api;
}

/** Whether the phone layer is mounted. */
export function isMobileActive() {
  return Boolean(instance);
}

/** Unmount if mounted. Safe to call when it is not. */
export function destroyMobileOS() {
  instance?.destroy();
}

/** Idempotent, phone-only stylesheet loading. A desktop visitor fetches neither. */
function ensureStyles() {
  for (const [id, href] of [
    ['os-phone-css', CSS_LAYOUT_HREF],
    ['os-phone-own', CSS_OWN_HREF],
  ]) {
    if (document.getElementById(id)) continue;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = href;
    document.head.append(link);
  }
}