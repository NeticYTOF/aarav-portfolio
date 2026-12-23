// gl-worker.js — the renderer, off the main thread.
//
// Context creation and shader compilation on the page's thread cost ~890ms of
// blocking time at load, which is 30% of the performance score. The canvas is
// handed over with transferControlToOffscreen() so none of that work touches
// the main thread.
//
// The shader comes from js/shader.js — the same module gl-main.js imports. In
// round 9 the two copies were hand-maintained and drifted, and the Worker
// rendered dashed props. There is now only one copy.
//
// This module is loaded as a classic worker (not type=module) so it works from
// file:// as well as over http. That means the shader arrives in the init
// message rather than via import.

let gl = null;
let canvas = null;
let raf = 0;
let alive = true;

const state = {
  mx: 0.5, my: 0.5,
  tx: 0.5, ty: 0.5,
  scroll: 0,
  camZ: 0,
  energy: 0,
  dim: 1,
  start: 0,
  scale: 0.8,
  frames: 0,
  paused: false,
  stillFrames: Infinity,
  raf: 0,
};

const U = {};
let last = 0;

function compile(type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(sh) || 'shader compile failed');
  }
  return sh;
}

function requestFrame() {
  // Idled because the hero is out of view. The last frame stays on screen —
  // the shader floors at 14% brightness — but there is no reason to keep a
  // fullscreen fragment shader running for the other 84% of the page.
  if (state.paused) return;
  if (!state.raf && alive) {
    last = performance.now();
    state.raf = requestAnimationFrame(frame);
  }
}

function resize() {
  // Size from the CSS display size the main thread sends, NEVER from
  // canvas.width. A canvas element starts at its default 300x150 backing
  // store, so scaling that gave 186x93 — aspect 2.0 — on a 390x844 phone.
  // The shader was then running at the wrong aspect entirely: wide read as 1
  // on phones, the floor projection was distorted, and the narrow-layout
  // copy-band darkening could never activate because it is gated on
  // 1.0 - wide. Every viewport assertion in the suite passed regardless,
  // since none of them looked at the backing store.
  const w = Math.max(1, Math.round(state.dispW * state.scale));
  const h = Math.max(1, Math.round(state.dispH * state.scale));
  canvas.width = w;
  canvas.height = h;
  gl.viewport(0, 0, w, h);
}

function frame(now) {
  if (!alive) return;
  if (state.paused) { state.raf = 0; return; }
  const dt = Math.min(64, now - last);
  last = now;

  state.mx += (state.tx - state.mx) * Math.min(1, dt * 0.008);
  state.my += (state.ty - state.my) * Math.min(1, dt * 0.008);
  state.energy *= Math.pow(0.92, dt / 16.67);

  gl.uniform2f(U.res, canvas.width, canvas.height);
  gl.uniform1f(U.time, (now - state.start) / 1000);
  gl.uniform2f(U.mouse, state.mx, state.my);
  gl.uniform1f(U.scroll, state.scroll);
  gl.uniform1f(U.camZ, state.camZ);
  gl.uniform1f(U.energy, state.energy);
  gl.uniform1f(U.dim, state.dim);

  gl.drawArrays(gl.TRIANGLES, 0, 3);

  state.frames++;
  state.raf = state.frames < state.stillFrames ? requestAnimationFrame(frame) : 0;
}

self.onmessage = (e) => {
  const m = e.data;

  if (m.type === 'init') {
    try {
      canvas = m.canvas;
      gl = canvas.getContext('webgl', {
        antialias: false, alpha: true, depth: false, stencil: false,
        powerPreference: 'high-performance',
      });
      if (!gl) throw new Error('no webgl context in worker');

      // A software rasteriser in a worker is worse than none: the whole point
      // is offloading real GPU work. Refuse it so the page can fall back.
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const r = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
        if (/swiftshader|llvmpipe|software|microsoft basic/i.test(r)) {
          throw new Error('software renderer: ' + r);
        }
      }

      const vs = compile(gl.VERTEX_SHADER, m.vert);
      const fs = compile(gl.FRAGMENT_SHADER, m.frag);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.bindAttribLocation(prog, 0, 'aPos');
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog) || 'link failed');
      }
      gl.useProgram(prog);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      U.res = gl.getUniformLocation(prog, 'uRes');
      U.time = gl.getUniformLocation(prog, 'uTime');
      U.mouse = gl.getUniformLocation(prog, 'uMouse');
      U.scroll = gl.getUniformLocation(prog, 'uScroll');
      U.camZ = gl.getUniformLocation(prog, 'uCamZ');
      U.energy = gl.getUniformLocation(prog, 'uEnergy');
      U.dim = gl.getUniformLocation(prog, 'uDim');

      state.dispW = m.width || 1280;
      state.dispH = m.height || 720;
      const small = Math.min(state.dispW, state.dispH) < 820;
      state.scale = m.reduce ? 0.55 : small ? 0.62 : 0.8;
      state.stillFrames = m.reduce ? 2 : Infinity;
      state.start = performance.now();
      last = performance.now();

      resize();
      state.raf = requestAnimationFrame(frame);
      self.postMessage({ type: 'ready' });
    } catch (err) {
      self.postMessage({ type: 'error', message: String(err && err.message || err) });
    }
    return;
  }

  if (m.type === 'pause') {
    state.paused = true;
    // Draw one final frame BEFORE stopping. Round 48 set the flag and cancelled
    // outright, so the canvas kept whatever was last on it — which, on a jump
    // past the hero, was a full-brightness hero frame with its props. That
    // stale hero image then sat behind every section of the page for the rest
    // of the session. Pausing has to land on the current state, not the
    // previous one.
    if (gl) {
      gl.uniform2f(U.res, canvas.width, canvas.height);
      gl.uniform1f(U.time, (performance.now() - state.start) / 1000);
      gl.uniform2f(U.mouse, state.mx, state.my);
      gl.uniform1f(U.scroll, state.scroll);
      gl.uniform1f(U.camZ, state.camZ);
      gl.uniform1f(U.energy, state.energy);
      gl.uniform1f(U.dim, state.dim);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    cancelAnimationFrame(state.raf);
    state.raf = 0;
    return;
  }
  if (m.type === 'resume') {
    state.paused = false;
    requestFrame();
    return;
  }
  if (m.type === 'pointer') { state.tx = m.x; state.ty = m.y; requestFrame(); return; }
  if (m.type === 'scroll')  { state.scroll = m.v; state.dim = m.dim; state.camZ = m.camZ || 0; requestFrame(); return; }
  if (m.type === 'spike')   { state.energy = Math.min(2.4, state.energy + m.amount); requestFrame(); return; }
  if (m.type === 'resize') {
    state.dispW = m.width || state.dispW;
    state.dispH = m.height || state.dispH;
    const small = Math.min(state.dispW, state.dispH) < 820;
    state.scale = m.reduce ? 0.55 : small ? 0.62 : 0.8;
    if (gl) resize();
    return;
  }
  if (m.type === 'destroy') { alive = false; cancelAnimationFrame(state.raf); }
};