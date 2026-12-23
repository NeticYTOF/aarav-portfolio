// gl-main.js — the main-thread renderer.
//
// Used when transferControlToOffscreen is unavailable or the Worker fails to
// start. Shares js/shader.js with the Worker path so the two cannot drift.

import { VERT, FRAG } from './shader.js';

export function initGL(canvas) {
  const gl =
    canvas.getContext('webgl', {
      antialias: false,
      alpha: true,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    }) || canvas.getContext('experimental-webgl');

  if (!gl) {
    // Software or no WebGL at all. The CSS fallback keeps the page whole.
    canvas.style.display = 'none';
    document.documentElement.classList.add('no-gl');
    return null;
  }

  // Detect a software rasteriser — if this is llvmpipe/SwiftShader we
  // drop to CSS entirely rather than melt the user's CPU.
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  if (dbg) {
    const r = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    if (/swiftshader|llvmpipe|software|microsoft basic/i.test(r)) {
      canvas.style.display = 'none';
      document.documentElement.classList.add('no-gl');
      return null;
    }
  }

  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn('shader compile failed:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  };

  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) {
    canvas.style.display = 'none';
    document.documentElement.classList.add('no-gl');
    return null;
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn('program link failed:', gl.getProgramInfoLog(prog));
    canvas.style.display = 'none';
    document.documentElement.classList.add('no-gl');
    return null;
  }
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const U = {
    res: gl.getUniformLocation(prog, 'uRes'),
    time: gl.getUniformLocation(prog, 'uTime'),
    mouse: gl.getUniformLocation(prog, 'uMouse'),
    scroll: gl.getUniformLocation(prog, 'uScroll'),
    camZ:   gl.getUniformLocation(prog, 'uCamZ'),
    energy: gl.getUniformLocation(prog, 'uEnergy'),
    dim:    gl.getUniformLocation(prog, 'uDim'),
  };

  // Reduced internal resolution on small/low-power screens. The effect is
  // soft and blurry anyway, so nobody can tell.
  const small = Math.min(window.innerWidth, window.innerHeight) < 820;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Under reduced motion the field is rendered as a still image, not a slower
  // animation. A continuously moving fullscreen field is precisely the kind of
  // motion this preference exists to stop, so dropping resolution alone was
  // not enough — the loop has to end too.
  const stillFrames = reduce ? 2 : Infinity;
  const scale = reduce ? 0.55 : small ? 0.62 : 0.8;

  // The shader is the hero's atmosphere. Below the fold it has to get out of
  // the way, so brightness is dialled down in the shader itself rather than
  // with an overlay — an overlay just greys the content instead of stopping
  // the light.
  // `p` is normalised page progress, 0 at the top and 1 at the bottom.
  // Squared so the glow dies quickly after the hero instead of tinting the
  // entire page for 9000px.
  const dimFor = (p) => {
    const f = Math.max(0, 1 - Math.max(0, p) / 0.16);
    return f * f;
  };

  const state = {
    camZ: 0,
    mx: 0.5, my: 0.5,
    tx: 0.5, ty: 0.5,
    scroll: 0,
    energy: 0,
    dim: 1,
    start: performance.now(),
    alive: true,
  };

  function resize() {
    const w = Math.max(1, Math.round(window.innerWidth * scale));
    const h = Math.max(1, Math.round(window.innerHeight * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  resize();

  let last = performance.now();
  function frame(now) {
    if (!state.alive) return;
    const dt = Math.min(64, now - last);
    last = now;

    // spring toward the pointer
    state.mx += (state.tx - state.mx) * Math.min(1, dt * 0.008);
    state.my += (state.ty - state.my) * Math.min(1, dt * 0.008);
    state.energy *= Math.pow(0.92, dt / 16.67);

    gl.uniform2f(U.res, canvas.width, canvas.height);
    gl.uniform1f(U.time, (now - state.start) / 1000);
    gl.uniform2f(U.mouse, state.mx, state.my);
    gl.uniform1f(U.scroll, state.scroll);
  gl.uniform1f(U.camZ, state.camZ || 0);
    gl.uniform1f(U.energy, state.energy);
    gl.uniform1f(U.dim, state.dim);

    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Reduced motion: draw the still frame, then stop. Pointer and scroll
    // handlers call requestFrame() directly when something actually changes,
    // so the scene still responds without animating on its own.
    state.frames = (state.frames || 0) + 1;
    state.raf = state.frames < stillFrames ? requestAnimationFrame(frame) : 0;
  }

  // Draw once on demand. Under reduced motion the loop is stopped, so input
  // handlers call this to keep the still frame in sync.
  const requestFrame = () => {
    if (!state.raf && state.alive) {
      last = performance.now();
      state.raf = requestAnimationFrame(frame);
    }
  };

  // Don't burn GPU when the tab is hidden.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(state.raf);
      state.raf = 0;
    } else if (!state.raf && state.alive) {
      last = performance.now();
      state.raf = requestAnimationFrame(frame);
    }
  });

  state.raf = requestAnimationFrame(frame);

  window.addEventListener('resize', resize, { passive: true });

  return {
    // main.js has called this on every pointermove since round 7 and gl.js
    // never exported it, so the whole prop-attraction path threw a TypeError
    // and silently did nothing. Headless screenshots could not catch it
    // because the field animates on its own, so two captures always differed.
    setMouse(x, y) { state.tx = x; state.ty = y; requestFrame(); },
    setScroll(v, progress, camZ) {
      state.scroll = v;
      state.dim = dimFor(progress);
      state.camZ = camZ || 0;
      requestFrame();
    },
    spike(amount = 1) { state.energy = Math.min(2.4, state.energy + amount); requestFrame(); },
    destroy() {
      state.alive = false;
      cancelAnimationFrame(state.raf);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    },
  };
}