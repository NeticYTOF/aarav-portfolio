// shader.js — the single source of truth for the fragment shader.
//
// Both renderers import this: the main-thread path in gl.js and the Worker
// in gl-worker.js. Round 9 kept two hand-copied copies and they drifted, which
// is why the Worker rendered dashed props. One source, no drift.

export const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

export const FRAG = `
// No #extension: GL_OES_standard_derivatives is not supported by every
// context we fall back to, and a missing fwidth kills the whole shader.
precision highp float;
varying vec2 vUv;
uniform vec2  uRes;
uniform float uTime;
uniform vec2  uMouse;
uniform float uScroll;
// Distance the camera has travelled forward through the world. Scroll drives
// this, so the floor and its lights flow toward the viewer instead of the
// whole scene merely fading. This is the depth the hero was missing.
uniform float uCamZ;
uniform float uEnergy;
uniform float uDim;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.02;
    a *= 0.5;
  }
  return v;
}

// The metaball field, factored out so it can be sampled at offsets to build
// a normal. GLSL has no closures, so the ball positions are passed in.
// Round 63. Rounds 50-58 failed to thin this field, and the round 61 re-run
// said why: there was no subject to be composed around, so removing glow just
// left an emptier frame. Round 62 put a platform under the props. Retesting
// the same reduction now that there is something to look at.
// Round 65 (user brief: the background looks bad, revamp it).
//
// The metaball sum is a smooth glow that never develops structure — no flow,
// no banding, no liquid surface. A liquid background needs the field itself to
// be warped: sample noise at a position that has itself been displaced by more
// noise. That is what turns a static blob into something that folds and flows.
// Two octaves of warp is enough at this resolution; a third costs real frames
// and shows almost nothing at 0.8 render scale.
// Round 68. The normal is a finite difference, so fieldAt is evaluated four
// times per pixel — and each of those ran the full three-warp liquid, which is
// 12 noise samples a call, 48 a pixel, on top of the visible field's own.
// That pushed the worst frame to 157ms and failed the frame-budget check.
// The taps only need the shape of the surface, not its fine detail, so they
// get a one-warp, two-octave version. The visible field keeps full quality.
float fbmCheap(vec2 p) {
  float v = 0.5 * noise(p);
  v += 0.25 * noise(p * 2.02);
  return v;
}

float liquidCheap(vec2 p, float t) {
  vec2 q = vec2(fbmCheap(p + vec2(0.0, t * 0.11)), fbmCheap(p + vec2(5.2, 1.3) - t * 0.07));
  return fbmCheap(p + 2.6 * q);
}

float liquid(vec2 p, float t) {
  vec2 q = vec2(fbm(p + vec2(0.0, t * 0.11)), fbm(p + vec2(5.2, 1.3) - t * 0.07));
  vec2 r = vec2(fbm(p + 3.4 * q + vec2(1.7, 9.2) + t * 0.16),
                fbm(p + 3.4 * q + vec2(8.3, 2.8) - t * 0.13));
  return fbm(p + 2.6 * r);
}

float fieldAt(vec2 p, vec2 warpP, vec2 grab, vec2 m, float t) {
  float f = 0.0;
  // The liquid term. Domain-warped, so it folds instead of pooling.
  f += liquidCheap(p * 0.55, t) * 1.9;
  // The pointer pulls the liquid toward it rather than adding a ball of light
  // on top of it — warping is what makes the surface feel wet.
  vec2 toM = p - m;
  f += 0.9 / (1.0 + dot(toM, toM) * 3.2);

  f += 1.35 / (1.0 + dot(p - m, p - m) * 4.2);
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    // Round 53. Sampling the field across its animation cycle showed the wash
    // was phase-dependent: the tighter cores helped at some moments, but the
    // balls beat into alignment and re-broadened into a full-frame haze at
    // others. Their speeds ran 0.32..0.66 — close enough to resonate. Widening
    // the spread decorrelates them so clustering is rarer and shallower.
    float sp = 0.21 + fi * 0.19;
    vec2 c = vec2(
      sin(t * sp + fi * 2.1) * (1.25 + fi * 0.16),
      cos(t * sp * 0.83 + fi * 1.4) * (0.85 + fi * 0.12)
    );
    // Round 52. A falloff of 2.1 gives each ball a radius of sqrt(1/2.1) =
    // 0.69 in a space spanning +-1.1 vertically — about 31% of the frame
    // height. Five of those, plus the grab and the cursor ball, overlap and
    // cover the whole frame. That geometry, not any single threshold, is what
    // flattened the hero. Tightening the falloff shrinks the cores and lets
    // the field read as distinct lights on black instead of a wash.
    f += (0.78 - fi * 0.08) / (1.0 + dot(p - c, p - c) * 8.5);
  }
  float gd = length(p - grab);
  f += 1.15 / (1.0 + gd * gd * 3.0);
  return f;
}

void main() {
  vec2 uv = vUv;
  vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0) * 2.2;
  float t = uTime * 0.28;

  // A receding floor plane with a grid. This is what turns a field into a
  // place: bruno-simon's hero has a ground you can stand on, and a horizon
  // is what the eye reads as depth. Cheap — two 1/x projections, no geometry.

  // vUv.y is bottom-up: 0 at the bottom of the screen, 1 at the top. The
  // horizon sits high in the frame so the floor owns the lower two thirds.
  float horizon = 0.58;
  float below = horizon - vUv.y;
  float floorMask = 0.0;
  float grid = 0.0;
  float markers = 0.0;
  // Viewport aspect. Without it the floor is stretched by the screen width
  // and the grid renders as diagonal streaks instead of receding lines.
  // Proven with a six-panel isolation harness in probe.html.
  float ar = uRes.x / uRes.y;
  if (below > 0.001) {
    float z = 0.32 / below;                 // perspective divide
    float x = (vUv.x - 0.5) * z * ar;
    // Round 67. 0.09 was tight enough to read as a horizontal seam where the
    // floor met the field. The floor has to arrive gradually — a hard onset
    // draws a straight line across the frame at the horizon, which is exactly
    // what it looked like.
    floorMask = smoothstep(0.0, 0.20, below);

    // reliably available, so the line width comes from the analytic
    // derivative of z instead — clamped, because unclamped it exceeds 1 near
    // the horizon and turns every pixel into a line.
    // z is distance from the camera; world depth adds the camera's own
    // travel, so the grid streams outward as the camera dollies in.
    float zc = (z + uCamZ) * 1.15 + t * 0.25;
    float dzdx = 0.32 / (below * below);
    float aa = clamp(0.012 + 0.055 * dzdx, 0.012, 0.30);
    vec2 g = abs(fract(vec2(x, zc)) - 0.5);
    vec2 w = vec2(aa, aa * 0.9);
    vec2 line = smoothstep(w, vec2(0.0), g);
    grid = clamp(line.x + line.y, 0.0, 1.0);
    grid *= 0.42;
    grid *= smoothstep(6.0, 1.0, z);            // fade only far out

    // Round 65. The bar's plane carries a small X at every grid intersection.
    // It is the signature of that ground — it reads as a measured surface
    // rather than as a lit floor. g is already the distance to each cell's
    // centre in both axes, so an X is the diagonal of that cell and the marker
    // size reuses the same analytic line width, which keeps it from aliasing
    // into a solid band near the horizon.
    float diag = abs(g.x - g.y);
    // aa is the grid LINE half-width, which is deliberately generous and
    // reaches 0.30 near the horizon — sizing markers from it made each one
    // swallow its whole cell, so they rendered as a faint wash and were
    // invisible. Markers need their own, much smaller footprint, with just
    // enough of aa in it to stay antialiased.
    float msize = clamp(0.035 + aa * 0.22, 0.035, 0.13);
    float marker = (1.0 - smoothstep(0.0, msize, max(g.x, g.y)))
                 * (1.0 - smoothstep(0.0, msize, diag));
    marker *= smoothstep(6.0, 1.0, z);
    markers = marker;
  }

  // Occupancy. A ground plane with nothing on it still reads as empty; the
  // reference has a car, a tree and a bench standing on it.
  //
  // The projection was derived numerically before it was written here, which
  // is the only reason these numbers work. For a point at floor depth Z with
  // height H above the floor, below shrinks as the object rises:
  //     below = S / (Z + H)      S = 0.32, K = 1.5
  // so a box spans vUv.y from (horizon - S/Z) up to (horizon - S/(Z+H)).
  // Volumetric props. Round 5 drew each object as ONE flat rectangle, which
  // read as cardboard. A box needs three visible planes: a front face, a side
  // face offset by its depth, and a top face catching the key light.
  //
  //     below   = 0.32 / (Z + H)        height of the top edge
  //     halfW   = W / (Z * 1.5)         half-width, measured at box depth
  //     sideOff = (D * 0.5) / (Z * 1.5) how far the side face peeks out
  //
  // Every constant below was solved numerically before it was written here.
  if (below > 0.001) {
    float zf = 0.32 / below;
    float xf = (vUv.x - 0.5) * zf * ar;
    float px = 1.0 / (zf * ar);   // world units -> vUv.x at this depth

  }

  // domain warp — the whole field breathes rather than moving rigidly
  vec2 warp = vec2(
    fbm(p * 0.9 + vec2(t, 0.0)),
    fbm(p * 0.9 + vec2(0.0, t + 1.7))
  ) - 0.5;

  p += warp * 1.35;

  float field = 0.0;

  // Round 65b. The liquid term was living only in fieldAt, which feeds the
  // LIGHTING normal. So the folds were shading geometry that the colour never
  // sampled, which is why they read as soft shading rather than as a liquid
  // surface. It has to be in the field that gates blob, or it is not visible
  // as liquid at all.
  // Round 83. The blind critic's verdict: our field spreads wider than the
  // bar's and the frame holds more than one idea. This term's scale IS the
  // spread — 0.55 gives features so large they blur into one broad haze.
  // Tightening it makes the same liquid read as a defined, contained form.
  field += liquid(p * 0.92, t) * 1.72;

  // pointer ball — pulled by the real cursor with a soft spring
  vec2 m = (uMouse - 0.5) * vec2(uRes.x / uRes.y, 1.0) * 2.2;
  float md = length(p - m);
  field += 1.05 / (1.0 + md * md * 1.7);

  // An autonomous core that orbits on its own. Without this the hero only
  // reacts to a cursor, which means it is dead on touch and dead until the
  // pointer moves — a wallpaper rather than a scene.
  vec2 grab = vec2(sin(t * 1.7) * 1.05, cos(t * 1.28) * 0.6);
  float gd = length(p - grab);
  field += 0.95 / (1.0 + gd * gd * 1.15);

  // autonomous balls so it lives without input
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    // Round 53. Sampling the field across its animation cycle showed the wash
    // was phase-dependent: the tighter cores helped at some moments, but the
    // balls beat into alignment and re-broadened into a full-frame haze at
    // others. Their speeds ran 0.32..0.66 — close enough to resonate. Widening
    // the spread decorrelates them so clustering is rarer and shallower.
    float sp = 0.21 + fi * 0.19;
    vec2 c = vec2(
      sin(t * sp + fi * 2.1) * (1.25 + fi * 0.16),
      cos(t * sp * 0.83 + fi * 1.4) * (0.85 + fi * 0.12)
    );
    float d = length(p - c);
    field += (0.62 - fi * 0.07) / (1.0 + d * d * 2.1);
  }

  // scroll pulls the field downward and stretches it
  field += uScroll * 0.28 * smoothstep(-1.0, 1.0, p.y);

  // Tight smoothstep edges give the field a defined liquid edge. A wide
  // halo here is what turned the hero into a formless smear.
  // blob is the dominant term at 0.66 intensity, so it — not the halo — is
  // what actually decides how much of the frame is lit. Raising its floor is
  // the change that buys negative space.
  float blob = smoothstep(1.15, 1.42, field);
  float core = smoothstep(1.15, 1.85, field);
  // Round 51, against the bar at the same viewport. The halo used to start at
  // 0.42, which put a 0.14-intensity wash across most of the frame — that haze
  // is what flattened the hero, and the vignette could not fix it because it
  // sits centre-right, not at the edges. Lifting the floor keeps the glow
  // hugging each core and gives the frame back its blacks.
  float halo = smoothstep(0.80, 1.30, field);

  // Colour discipline. Three hues drifting on independent sine waves is what
  // made this read as a muddy ramp. The reference runs on two hues and lets
  // white do all the relief: deep ground, hot light, white rim.
  vec3 base    = vec3(0.031, 0.031, 0.039);
  vec3 violet  = vec3(0.486, 0.361, 1.0);
  vec3 ferrari = vec3(1.0, 0.157, 0.0);

  // One slow mix between the two, not three. violet is the shadow, ferrari
  // is the light — a value relationship rather than a hue carousel.
  // Round 65b. mixA was clamped to [0.18, 0.62], so hot could never reach
  // either declared hue — it was permanently a blend of the two, which is why
  // the whole frame read as a single pink family no matter what violet was
  // declared. Worse, a straight RGB lerp from ferrari to violet passes through
  // a low-chroma dusty magenta, which is exactly the flat haze being reported.
  // A cosine palette sweeps hue continuously and never passes through grey.
  float phase = 0.16 * sin(t * 0.32 + p.x * 0.25 + p.y * 0.15)
              + 0.10 * sin(t * 0.21 + p.y * 0.4);
  // Round 92 — the owner asked for lavender, not yellow. The old phase triple
  // swept red -> orange -> gold, which is where the yellow came from. This one
  // sweeps violet, periwinkle and a cool lilac, with the phase amplitude pulled
  // in so the field stays a cool light rather than a bright pastel wash.
  // Lavender, not blue-white. A full-amplitude cosine palette saturated into
  // an icy blue with a blown core. Blending it most of the way toward a fixed
  // soft violet keeps the hue travel but stops it reaching white.
  vec3 lavender = vec3(0.86, 0.40, 1.0);   // purplish lavender, magenta leaning
  vec3 sweep = 0.5 + 0.5 * cos(6.28318 * (vec3(0.58, 0.72, 0.90) + phase * 0.85));
  vec3 hot = mix(lavender, sweep, 0.55);

  vec3 col = base;
  col += hot * halo * 0.14;
  col += hot * blob * 0.46;
  // White core only — no banana, no second accent.
  col += vec3(0.95, 0.80, 1.0) * core * 0.20;

  // energy spikes on fast scroll / click
  col += hot * blob * uEnergy * 0.35;

  // Scroll choreography: the palette drifts as the page is traversed. This
  // is the site's version of the day-cycle lighting in the bruno-simon
  // reference — cheap, frame-rate independent, and it gives the scroll a
  // reason to exist beyond moving content.
  float cycle = clamp(uScroll * 0.5 + 0.5, 0.0, 1.0);
  vec3 warm = ferrari;
  vec3 lit  = mix(warm, vec3(1.0, 0.55, 0.12), cycle * 0.55);
  hot = mix(hot, lit, 0.35);

  // A key light. bruno-simon's hero has a visible light source — the tree and
  // the car are lit from somewhere. Without one, a field can only ever be a
  // gradient. This is what turns it into an object.
  float e = 0.035;
  vec2 grabC = vec2(sin(t * 1.7) * 1.05, cos(t * 1.28) * 0.6);
  float fx = fieldAt(p + vec2(e, 0.0), p + vec2(e, 0.0), grabC, m, t)
           - fieldAt(p - vec2(e, 0.0), p - vec2(e, 0.0), grabC, m, t);
  float fy = fieldAt(p + vec2(0.0, e), p + vec2(0.0, e), grabC, m, t)
           - fieldAt(p - vec2(0.0, e), p - vec2(0.0, e), grabC, m, t);
  vec2 lightPos = vec2(0.85, 1.15);
  float lightD = length(p - lightPos);
  float lightFall = 1.0 / (1.0 + lightD * lightD * 1.15);

  vec3 nrm = normalize(vec3(-fx, -fy, 0.55));
  vec3 lightDir = normalize(vec3(lightPos - p, 1.1));
  float lambert = max(dot(nrm, lightDir), 0.0);

  // Specular glint off the wet edge. Kept low — a blown-out highlight reads
  // as a bug, not as polish.
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 hvec = normalize(lightDir + viewDir);
  float spec = pow(max(dot(nrm, hvec), 0.0), 34.0);

  col += hot * blob * lambert * lightFall * 0.55;
  col += vec3(0.90, 0.72, 1.0) * spec * blob * 0.26;
  col += hot * blob * lightFall * 0.18;

  // Composite the floor in. The glow spills onto it so the field sits ON the
  // ground rather than floating in front of it — that contact is what sells
  // the depth.
  // Keep the floor dark so the lines read as light, not as a grey wash. The
  // glow only spills near where it touches the ground.
  vec3 floorCol = base * 0.9;
  floorCol += hot * grid * 0.30;
  floorCol += mix(hot, vec3(0.72, 0.80, 1.0), 0.62) * markers * 0.85;
  floorCol += hot * lightFall * grid * 0.22;
  // Blend rather than replace, so the glow still reads as touching the floor.
  // Ease the composite in too, so the two regions cross-fade rather than
  // meeting at a boundary.
  float floorMix = floorMask * floorMask * (3.0 - 2.0 * floorMask);
  col = mix(col, floorCol, floorMix * 0.58);

  // Layout compression for narrow viewports, hoisted so the light pool and
  // the props agree on where the scene actually is.
  float fit = clamp(ar / 1.777, 0.26, 1.0);
  // A pool of light on the ground. In the reference this is what grounds
  // every object — a defined disc with a bright rim, not a diffuse wash.
  // Cheap here because the floor already has the projection: the pool is a
  // circle in WORLD space, so it foreshortens correctly on its own.
  if (below > 0.001) {
    float zp = 0.32 / below;
    float xp = (vUv.x - 0.5) * zp * ar * fit;
    vec2 d = vec2(xp - 0.16, zp - 0.62 - uCamZ) / vec2(0.62, 0.50);
    float pool = 1.0 - smoothstep(0.72, 1.0, length(d));
    // Round 62. The re-run A/B said the gap is containment, not negative
    // space: the bar has a small island the eye can land on, ours fills the
    // frame. The rim was here all along at 0.55 and too weak to define an edge.
    // Made it a tight, bright ring and dropped the interior fill, so the disc
    // reads as a bounded platform standing on the floor rather than a spill of
    // light across it — which is what gives the scene a subject.
    // Round 64. Side by side at the same viewport: the bar's island edge is a
    // thin, hard, bright line. Ours was a broad soft arc, which reads as glow
    // rather than as an edge. Narrowing the band by roughly five times and
    // brightening it is what turns the pool into a defined platform.
    float rim  = smoothstep(0.952, 0.972, length(d)) * (1.0 - smoothstep(0.986, 1.006, length(d)));
    float haloOuter = smoothstep(0.985, 1.0, length(d)) * (1.0 - smoothstep(1.0, 1.10, length(d)));
    // Same fade as the props — the pool is part of the scene, and it has no
    // business glowing under the about section.
    float poolVis = smoothstep(0.10, 0.55, uDim);
    // Round 86. Both blind critics, independently, said the bar's scene
    // separates its subject from the ground by VALUE rather than by outline.
    // Ours did the opposite: round 62 dropped this interior fill to 0.15 to
    // make the rim read as an edge, which left the platform defined only by
    // its bright outline around darkness. Both together — a lit surface AND a
    // crisp rim — is what makes a disc read as a solid object standing on the
    // floor rather than a glowing ring drawn on top of it.
    col += mix(hot, vec3(0.90, 0.87, 1.0), 0.40) * pool * 0.34 * poolVis;
    col += vec3(0.88, 0.66, 1.0) * rim * 1.60 * poolVis;
    col += mix(hot, vec3(0.88, 0.85, 1.0), 0.45) * haloOuter * 0.22 * poolVis;
  }

  // Wide viewports get the hard horizon edge — it is the strongest depth cue
  // in the frame. Phones do not: the field is dimmed there for legibility and
  // at full strength this line reads as a UI seam rather than a horizon.
  float wide = step(0.9, uRes.x / uRes.y);
  col += hot * smoothstep(0.012, 0.0, below) * 0.30 * uDim * wide;

  // Keep the text side dark. On a wide viewport that is the left third; on a
  // phone the copy fills the width, so the whole field is pushed down and
  // dimmed instead — otherwise the subtitle sits unreadable on top of it.
  // Round 66. The hero copy runs from roughly x 0.03 to x 0.45. This ramp
  // reached full brightness by x 0.52, so the right-hand end of every sentence
  // sat at 0.5-0.9 over the brightest part of the liquid and disappeared.
  // Pushing the shoulder out keeps the whole text column dark and leaves the
  // glow to its right, which is also the composition the bar uses.
  float textSide = mix(1.0, smoothstep(0.30, 0.74, vUv.x), wide);
  // Round 60. On a phone the copy sits in the middle of the frame, where this
  // ramp leaves it at roughly 0.2 against a bright field — and looking at a
  // real 390px render showed the body text and the nav links genuinely
  // illegible where they crossed the wash. Vertical dimming was never designed
  // for the narrow layout: the copy is not near the bottom, it is mid-band.
  // Darken that band explicitly rather than hoping the ramp covers it.
  // 0.62 was not enough: the copy sits at vUv.y 0.71-0.78, where the band was
  // already fully applied, and the words still disappeared into the wash. The
  // field under the copy is simply very bright on a phone, so the band has to
  // go most of the way to black rather than nudging it down.
  float copyBand = 1.0 - 0.90 * (1.0 - wide) * smoothstep(0.42, 0.72, vUv.y) * (1.0 - smoothstep(0.86, 0.99, vUv.y));
  col *= mix(mix(0.10, 0.42, 1.0 - vUv.y), mix(0.05, 1.0, textSide), wide) * copyBand;

  // Round 82. A blind critic put us second and named the reason: the bio
  // paragraph in the bottom right sits over the busiest part of the scene,
  // with the car and the lit floor right under it. Every other line of copy
  // is on clean black; that one is not, and it reads as mud. Calm the ground
  // under it rather than putting a panel behind the text — a visible box was
  // the other thing the critic criticised.
  float bioBand = smoothstep(0.24, 0.40, vUv.y) * (1.0 - smoothstep(0.52, 0.68, vUv.y))
                * smoothstep(0.40, 0.56, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
  col *= mix(1.0, 0.34, bioBand);

  // vignette + falloff so the corners stay black for text legibility
  // The old domain peaked at 1.03 at the corners of a 16:9 frame while
  // smoothstep did not reach 0 until 1.9, so the vignette was doing almost
  // nothing — corners were 0.64, not dark. Measured against real geometry,
  // aspect included.
  float vigR = length((vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0));
  float vig = smoothstep(1.05, 0.22, vigR);
  // Round 50, measured against bruno-simon.com at the same viewport: his frame
  // is close to 90% near-black, with one precise luminous element reading
  // against it. Ours spread a soft wash across most of the frame, which is
  // what flattened it. The periphery is held much darker so the light pool
  // and the props carry the contrast the way his ring does.
  col *= mix(0.10, 1.0, vig);

  // Fade with scroll, but keep a low ambient floor so the scroll-driven
  // palette still reads between sections instead of going pure black.
  // Round 70. The 0.14 floor was a leftover from before the idle fix, when a
  // frozen hero frame was meant to sit behind the page. Now that pause renders
  // a settled frame, that floor only smears a dim magenta haze across the
  // middle of sections, which reads as a stain rather than as depth.
  col *= max(uDim, 0.045);

  // The canvas is a fixed, full-viewport layer. Once the hero scrolls away
  // its top edge sat as a hard line against the page background, and the
  // warm ambient up there read as a red band rather than as scene. Fade the
  // alpha in step with the hero so the layer dissolves into the page instead
  // of ending at a seam. At full dim the fade is exactly 1 — the hero itself
  // is untouched.
  float topFade = smoothstep(1.0, 0.80, vUv.y);
  float a = clamp(mix(topFade, 1.0, uDim), 0.0, 1.0);
  // Premultiplied: the context defaults to premultipliedAlpha, so the colour
  // has to carry the fade too. Without this the edge blends wrong and the top
  // reads brighter than the hero above it.
  gl_FragColor = vec4(col * a, a);
}`;
