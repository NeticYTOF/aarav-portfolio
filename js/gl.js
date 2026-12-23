// ─────────────────────────────────────────────────────────────
// gl.js — renderer entry point.
//
// Prefers a Web Worker via transferControlToOffscreen(). Context creation and
// shader compilation on the page's thread cost ~890ms of blocking time at
// load — 30% of the performance score. The worker moves all of it off.
//
// Round 9 attempted this, measured it against a Lighthouse baseline that was
// itself measuring the no-WebGL fallback, concluded it was "neutral", and
// reverted it. Against the real baseline it addresses exactly the right thing.
//
// Both paths import the shader from js/shader.js, so they cannot drift.
//
// Falls back to the main-thread renderer when the browser lacks
// transferControlToOffscreen or the worker fails to start, so the site is
// never without its hero.
// ─────────────────────────────────────────────────────────────

import { VERT, FRAG } from './shader.js';
import { initGL as initMainThread } from './gl-main.js';

const reduce = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initGL(canvas) {
  // Round 89. There was no context-loss handling at all. A GPU driver reset, or
  // an OS reclaiming the context of a backgrounded tab, silently kills the
  // WebGL context — and the hero then stays black for the rest of the session
  // with nothing to recover it. Restoring a worker-owned context is a large
  // piece of work; degrading gracefully is small and guarantees the page never
  // shows a dead black canvas. So on loss, take the no-WebGL path that is
  // already built and tested.
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();          // required for restoration to ever be possible
    canvas.style.display = 'none';
    document.documentElement.classList.add('no-gl');
    document.documentElement.classList.add('gl-lost');
    try { canvas.dataset.glLost = '1'; } catch {}
  }, false);

  // Reduced motion, or no offscreen transfer: take the simple path.
  if (!canvas.transferControlToOffscreen || reduce()) {
    return initMainThread(canvas);
  }

  let worker;
  try {
    // Classic worker on purpose — a module worker is blocked under file://,
    // and the shader travels in the init message instead of an import.
    // Must resolve against the module, not the document: the worker lives
    // in /js/ and a bare './gl-worker.js' would 404 at the site root.
    worker = new Worker(new URL('./gl-worker.js', import.meta.url));
  } catch {
    return initMainThread(canvas);
  }

  let fellBack = false;
  let pending = null;

  // The hero's own height is the dolly's travel budget and the idle threshold.
  const heroEl = document.querySelector('.hero');
  let heroHeight = heroEl ? heroEl.offsetHeight || innerHeight : innerHeight;

  // The hero's own height is the dolly's travel budget.

  // Once the canvas is transferred it cannot be reused, so a failure needs a
  // replacement element before the main-thread renderer can take it.
  const recover = (why) => {
    if (fellBack) return;
    fellBack = true;
    try { worker.terminate(); } catch {}

    const fresh = canvas.cloneNode(false);
    canvas.replaceWith(fresh);
    // initMainThread returns null when there is genuinely no WebGL — and it
    // flags that itself. Calling setMouse on null threw here and aborted
    // recover() before it could flag anything, leaving a dead canvas visible.
    api._fallback = initMainThread(fresh);
    if (api._fallback) {
      api._fallback.setMouse(0.5, 0.5);
      document.documentElement.classList.add('gl-fallback');
    }
    if (pending) { const fn = pending; pending = null; fn(); }
    if (why) console.warn('gl worker failed, using main thread:', why);
  };

  // Every method below may be called after the fallback has failed too, and
  // then there is nothing behind it to call. Route through one place.
  const forward = (name, ...args) => {
    if (!fellBack) return false;
    api._fallback?.[name]?.(...args);
    return true;
  };

  let idlePaused = false;
  const idle = (wantPause) => {
    if (fellBack || wantPause === idlePaused) return;
    idlePaused = wantPause;
    if (wantPause) worker.postMessage({ type: 'pause' });
    else worker.postMessage({ type: 'resume' });
  };

  const api = {
    _fallback: null,
    get workerBacked() { return !fellBack; },

    setMouse(x, y) {
      if (!forward('setMouse', x, y)) worker.postMessage({ type: 'pointer', x, y });
    },
    setScroll(v, progress) {
      const dim = Math.max(0, 1 - Math.max(0, progress) / 0.16);
      // The camera pushes into the world as the hero scrolls away.
      //
      // This must be measured against the HERO, not the document. The hero is
      // ~1000px but the page scrolls ~7400px, so a document-relative ramp only
      // reached 0.216 of its range by the time the hero had faded out — the
      // dolly was running at a sixth of its intended strength, on a scene that
      // was already invisible.
      const camZ = Math.max(0, Math.min(1, (window.scrollY || 0) / heroHeight)) * 0.35;
      if (!forward('setScroll', v, dim * dim, camZ)) {
        worker.postMessage({ type: 'scroll', v, dim: dim * dim, camZ });
      }
      // Past the hero the shader is floored at 14% brightness and contributes
      // nothing a visitor can see, yet a fullscreen fragment shader would keep
      // running for the other 84% of the page. Freeze the last frame instead.
      idle((window.scrollY || 0) > heroHeight);
    },
    spike(amount = 1) {
      if (!forward('spike', amount)) worker.postMessage({ type: 'spike', amount });
    },
    destroy() {
      try { worker.postMessage({ type: 'destroy' }); worker.terminate(); } catch {}
    },
  };

  worker.onerror = (e) => recover(e.message || 'worker error');
  worker.onmessageerror = () => recover('message error');
  worker.onmessage = (e) => {
    if (e.data.type === 'error') recover(e.data.message);
  };

  let offscreen;
  try {
    offscreen = canvas.transferControlToOffscreen();
  } catch (err) {
    return initMainThread(canvas);   // transfer refused; canvas is still ours
  }

  worker.postMessage({
    type: 'init',
    canvas: offscreen,
    vert: VERT,
    frag: FRAG,
    width: innerWidth,
    height: innerHeight,
    reduce: reduce(),
  }, [offscreen]);

  addEventListener('resize', () => {
    heroHeight = heroEl ? heroEl.offsetHeight || innerHeight : innerHeight;
    if (!fellBack) {
      worker.postMessage({
        type: 'resize', width: innerWidth, height: innerHeight, reduce: reduce(),
      });
    }
  }, { passive: true });

  return api;
}