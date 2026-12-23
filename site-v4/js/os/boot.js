// boot.js — power-on for the works OS.
//
// A visitor's first impression of this portfolio is the boot, not the apps, so
// the boot is the thing that has to be fast. Budget: BOOT_BUDGET_MS. The
// sequence that plays inside it:
//
//   power-on → mark and POST log → desktop mounts behind the splash →
//   splash fades → icons settle → ready
//
// Entry point is the project contract's mount(ctx). The one rule everything
// obeys: this module can never leave a visitor standing on a splash screen.
// Every exit — normal completion, the skip button, Escape, a throwing desktop
// builder, a missing document.body, a background tab where rAF never fires —
// funnels into finish(), which always reveals the page underneath and always
// resolves. It never rejects and never throws. A boot that failed is a boot
// that got out of the way quickly, and ctx.bus says so.
//
// Three contracts with its neighbours:
//   ctx.bus   emits 'os:ready' with the report when the desktop is usable.
//   css       none. The splash's styles are injected here, scoped to
//             [data-boot], because the OS stylesheet is owned elsewhere and
//             the boot must not depend on a stylesheet it does not own.
//   the page  <html> gets .is-booting for the duration and data-boot-state
//             (booting | ready | failed). Sibling modules can key off both.
//
// No world asset is touched here. The whole point is that opening the OS
// fetches nothing but the shell.

/** Hard ceiling on the whole sequence. Past this the splash is torn down
 *  regardless of what is still in flight. */
export const BOOT_BUDGET_MS = 1500;

/** The sequence's clock, in ms from power-on. Exported so a test can assert
 *  the shape rather than re-deriving it. */
export const BOOT_SEQUENCE = Object.freeze({
  firstLine: 90,     // POST lines land on a stagger
  lineStep: 110,
  mountDesktop: 520, // every other module mounts here, splash still opaque
  reveal: 780,       // splash starts fading out
  fade: 320,         // …and is gone
  minOnScreen: 420,  // never flash: hold this long before revealing
});

const POST_LINES = [
  'works os · ten worlds',
  '10 worlds indexed · 0 bytes fetched',
  'file system mounted',
  'handing over to aarav singh',
];

const MARK = `<svg class="boot__mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path d="M8 21l8-11 8 11z" fill="#F7B267"/>
      <circle cx="16" cy="21" r="3" fill="#6D5BD0"/>
    </svg>`;

// ── styles ──────────────────────────────────────────────────────────────────
// css/os/boot.css, owned by this module and scoped entirely to [data-boot].
// It is LINKED rather than inlined: the splash is above the chrome z-index
// scale (windows 10–100, chrome 500, peek 600, mobile switch 700, search 700,
// start menu 800, context menu 900) at 1000, and that decision lives in the
// stylesheet where the rest of the OS keeps its z-index reasoning.
//
// The link is injected rather than sitting in the page's <head> so this module
// stays self-mounting, and it is a hard dependency by design: if the CSS 404s
// the splash is unstyled but still removed on schedule, because the reveal is
// driven by class changes in JS and never waits on paint.

const STYLE_URL = new URL('../../css/os/boot.css', import.meta.url).href;

const SKIP_KEYS = new Set(['Escape', 'Enter', ' ', 'Spacebar']);
const SESSION_KEY = 'os:booted';

const clamp01 = (n) => (n < 0 ? 0 : n > 1 ? 1 : n);
const prefersReducedMotion = () =>
  typeof matchMedia === 'function' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;

function injectStyles(doc) {
  if (doc.getElementById('os-boot-style')) return;
  const link = doc.createElement('link');
  link.id = 'os-boot-style';
  link.rel = 'stylesheet';
  link.href = STYLE_URL;
  doc.head.append(link);
}

function buildSplash(doc) {
  const root = doc.createElement('div');
  root.className = 'boot';
  root.dataset.boot = '';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Starting the works desktop');

  const lines = POST_LINES.map(
    (text) => `<li class="boot__line" data-boot-line>${text}</li>`
  ).join('');

  // The skip button is FIRST in the DOM even though it paints last: the splash
  // is inserted at the top of <body> (see runBoot), so on a portfolio where
  // nobody wants an animation, the first Tab press lands on "skip" rather than
  // on the page's own skip-to-content link. Escape works regardless.
  root.innerHTML = `
    <button type="button" class="boot__skip" data-boot-skip
            aria-label="Skip the startup animation and go straight to the desktop">
      skip <kbd aria-hidden="true">esc</kbd>
    </button>
    <div class="boot__inner">
      ${MARK}
      <p class="boot__who">aarav singh</p>
      <p class="boot__sub">ten businesses, one desktop</p>
      <ol class="boot__log" data-boot-log aria-hidden="true">${lines}</ol>
      <div class="boot__bar" aria-hidden="true"><span class="boot__bar-fill" data-boot-bar></span></div>
    </div>
    <p class="boot__hint" aria-hidden="true">press esc to skip</p>
    <p class="boot__live" data-boot-live role="status" aria-live="polite"></p>`;

  return root;
}

/**
 * The sequence itself. Takes the same options as before and resolves with a
 * report; never rejects, never throws, never leaves a splash up.
 *
 *   ready    function returning a promise — builds the desktop, called at
 *            BOOT_SEQUENCE.mountDesktop while the splash is still opaque.
 *   timeout  overall budget, defaults to BOOT_BUDGET_MS.
 *   root     element the splash is appended to, defaults to document.body.
 *   now      clock, injectable for tests.
 *   session  pass false to ignore an existing this-session "already booted".
 *   reducedMotion  force the reduced-motion path, for tests.
 *
 * Report: { ok, reason, ms, reducedMotion, skipped, lines, phase, worldAssets }
 */
export function runBoot(options = {}) {
  const clock = options.now || (() => performance.now());
  const started = clock();
  const budget = Number.isFinite(options.timeout) && options.timeout > 0
    ? options.timeout
    : BOOT_BUDGET_MS;
  const reducedMotion = options.reducedMotion === undefined
    ? prefersReducedMotion()
    : !!options.reducedMotion;

  return new Promise((resolve) => {
    let settled = false;
    let splash = null;
    let raf = 0;
    let phase = 'power-on';
    let skipped = false;
    let readyCalled = false;
    let linesShown = 0;
    const timers = [];
    const listeners = [];

    const doc = options.document || document;
    const rootEl = options.root === undefined ? doc.body : options.root;

    const report = (ok, reason) => ({
      ok,
      reason,
      phase,
      ms: Math.round(clock() - started),
      reducedMotion,
      skipped,
      lines: linesShown,
      worldAssets: 0,
    });

    // The single exit. Everything else in this function is a route to it.
    const finish = (ok, reason) => {
      if (settled) return;
      settled = true;
      timers.forEach((id) => clearTimeout(id));
      if (raf) cancelAnimationFrame(raf);

      for (const [target, type, fn] of listeners) {
        target.removeEventListener(type, fn);
      }
      listeners.length = 0;

      const html = doc.documentElement;
      html.classList.remove('is-booting');
      html.dataset.bootState = ok ? 'ready' : 'failed';

      const live = splash && splash.querySelector('[data-boot-live]');
      if (live) live.textContent = 'Desktop ready.';

      if (splash) {
        splash.classList.add('is-out');
        splash.setAttribute('aria-hidden', 'true');
        // Removed after the fade, but never let a missed transitionend — or a
        // tab that was backgrounded straight through it — keep the splash in
        // the tree. That is how a splash becomes a trap.
        const drop = () => {
          if (splash && splash.parentNode) splash.parentNode.removeChild(splash);
        };
        const fadeTimer = setTimeout(drop, reducedMotion ? 0 : BOOT_SEQUENCE.fade + 60);
        const onEnd = (e) => { if (e.target === splash) { clearTimeout(fadeTimer); drop(); } };
        splash.addEventListener('transitionend', onEnd, { once: true });
      }

      const payload = report(ok, reason);
      resolve(payload);
      return payload;
    };

    const on = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      listeners.push([target, type, fn]);
    };

    // Called at most once, and never able to stop the sequence: a desktop that
    // throws or never settles is a desktop that is late, not a boot that fails.
    const mountDesktop = () => {
      if (readyCalled) return;
      readyCalled = true;
      const fn = options.ready;
      if (typeof fn !== 'function') return;
      phase = 'desktop';
      try {
        Promise.resolve(fn()).catch(() => {});
      } catch { /* same rule */ }
    };

    // Nothing to boot into, or already booted this session, or a tab nobody is
    // looking at: go straight to ready. A splash with no audience is a stall.
    const alreadyBooted = (() => {
      if (options.session === false) return false;
      try { return sessionStorage.getItem(SESSION_KEY) === '1'; } catch { return false; }
    })();

    if (!rootEl || !rootEl.appendChild) { finish(true, 'no-root'); return; }
    if (doc.visibilityState === 'hidden') { finish(true, 'hidden-tab'); return; }
    if (reducedMotion || alreadyBooted) {
      phase = reducedMotion ? 'reduced-motion' : 'repeat-visit';
      mountDesktop();
      finish(true, reducedMotion ? 'reduced-motion' : 'repeat-visit');
      return;
    }

    // ── the sequence ───────────────────────────────────────────────────────
    try {
      injectStyles(doc);
      splash = buildSplash(doc);
      // Prepended, not appended: it puts the skip button ahead of the page's
      // own skip-to-content link in the tab order. prependChild is the one DOM
      // guarantee that matters here and it costs nothing.
      rootEl.insertBefore(splash, rootEl.firstChild);

      const html = doc.documentElement;
      html.classList.add('is-booting');
      html.dataset.bootState = 'booting';

      const lineEls = splash.querySelectorAll('[data-boot-line]');
      const bar = splash.querySelector('[data-boot-bar]');
      const skipBtn = splash.querySelector('[data-boot-skip]');
      const after = (ms, fn) => timers.push(setTimeout(fn, ms));

      // POST log, on a stagger
      lineEls.forEach((el, i) => {
        after(BOOT_SEQUENCE.firstLine + i * BOOT_SEQUENCE.lineStep, () => {
          el.classList.add('is-shown');
          linesShown = i + 1;
        });
      });

      // progress bar, driven off the reveal moment rather than the budget so it
      // never sits at 99% while the splash is already gone
      if (bar) {
        const start = BOOT_SEQUENCE.mountDesktop;
        const span = Math.max(1, BOOT_SEQUENCE.reveal - start);
        const tick = () => {
          const t = clamp01((clock() - started - start) / span);
          bar.style.transform = `scaleX(${t})`;
          if (t < 1 && !settled) raf = requestAnimationFrame(tick);
        };
        after(start, () => { raf = requestAnimationFrame(tick); });
      }

      // the rest of the OS mounts behind an opaque splash
      after(BOOT_SEQUENCE.mountDesktop, mountDesktop);

      // the watchdog: past the budget, whatever is in flight stops mattering
      after(budget, () => finish(false, 'budget-exceeded'));

      // reveal, held to minOnScreen so the splash can never flash
      after(Math.max(BOOT_SEQUENCE.reveal, BOOT_SEQUENCE.minOnScreen), () => {
        phase = 'reveal';
        finish(true, 'sequence-complete');
      });

      // mounted on the next frame so the fade-in has something to fade from
      requestAnimationFrame(() => { if (splash) splash.classList.add('is-mounted'); });

      // ── the ways out, all of them the visitor's to take ──────────────────
      const skip = (reason) => {
        if (settled) return;
        skipped = true;
        mountDesktop();
        finish(true, reason);
      };
      if (skipBtn) on(skipBtn, 'click', () => skip('skip-button'));
      on(doc, 'keydown', (e) => {
        // No preventDefault: a visitor who presses Enter on a link underneath
        // meant to follow that link, and the boot getting out of the way is not
        // a reason to override them.
        if (SKIP_KEYS.has(e.key)) skip('keyboard');
      });
      on(splash, 'pointerdown', () => skip('pointer'));

      // An error anywhere during the sequence is a reason to stop waiting, not
      // a reason to leave a splash up.
      const win = doc.defaultView || window;
      on(win, 'error', () => finish(false, 'window-error'));
      on(win, 'unhandledrejection', () => finish(false, 'unhandled-rejection'));

      // A visitor who scrolls has decided the boot is not what they came for.
      // It gets out of the way without eating the gesture.
      on(doc, 'wheel', () => skip('wheel'), { passive: true, once: true });

      try { sessionStorage.setItem(SESSION_KEY, '1'); } catch { /* private mode */ }
    } catch {
      // DOM unavailable, CSS injection refused, CustomEvent unsupported… the
      // splash may already be half-painted. finish() tears it down.
      finish(false, 'threw');
    }
  });
}

/**
 * Contract entry point. Mounts the boot sequence and emits 'os:ready' on
 * ctx.bus when the desktop is usable.
 *
 * ctx is optional and every field may be undefined: a boot that cannot reach
 * its context still plays, still falls through, and still reports. ctx.ready,
 * if given, is called at the mount beat to build the rest of the OS.
 */
export function mount(ctx = {}) {
  const bus = ctx && ctx.bus;
  const root = ctx && ctx.root;
  const ready = ctx && typeof ctx.ready === 'function' ? ctx.ready : undefined;

  const promise = runBoot({ ready, root: root || undefined });

  promise.then((report) => {
    if (bus && typeof bus.emit === 'function') {
      try { bus.emit('os:ready', report); } catch { /* the bus is not load-bearing */ }
    }
    // The same signal as a DOM event, for anything not holding ctx.
    try {
      document.dispatchEvent(
        new CustomEvent('os:boot:ready', { detail: report, bubbles: true })
      );
    } catch { /* no CustomEvent in this environment */ }
  });

  return {
    ready: promise,
    destroy() {
      // Tearing down must not leave the splash or the scroll lock behind.
      const splash = document.querySelector('[data-boot]');
      if (splash && splash.parentNode) splash.parentNode.removeChild(splash);
      const html = document.documentElement;
      html.classList.remove('is-booting');
      if (html.dataset.bootState === 'booting') html.dataset.bootState = 'failed';
    },
  };
}

export default mount;
