// cloud-shapes.js — the original cloud artwork.
//
// Five silhouettes, generated rather than hand-typed. Each is described by a
// profile: a row of masses of varying width and height, and a base that
// scallops. The outline is closed automatically, which is the whole point —
// a hand-written path that fails to land back on its start point draws a
// long diagonal across the shape, and that is exactly the kind of bug that
// hides until you screenshot it.
//
// Nothing here is a circle or a border-radius pill. The reference
// artwork's cloud is built from pills, and reusing that construction is the
// failure the design brief names. These are asymmetric lobed masses with
// scalloped bases, and no two of the five share a profile.
//
// A silhouette is
//   box    [w, h] viewBox in user units
//   lift   how far the underside copy sits below the body, in user units
//   mass   [x, r, rise] — x is the lobe centre across the width, r its
//          radius, rise how far it pushes the outline above the base line.
//          Listed left to right.
//   sag    how far the base dips below the base line at its lowest, as a
//          fraction of r — 0 is a straight base, .5 is a deep scallop.
//
// The profile is sampled densely and smoothed, rather than threaded through
// a handful of hand-placed points. Sparse points through a Catmull-Rom
// spline overshoot into spikes between them — which reads as a mountain
// range, not weather — so the lobes are sampled finely enough that the
// spline only has to round what is already round.

const round = (n) => Math.round(n * 100) / 100;

/** Cosine lobe: 1 at the centre, 0 at r either side. */
const lobe = (d, r) => (d >= r ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * d) / r));

/** How high the outline sits above the base line at `x`.
 *
 * The lobes are combined with a soft union rather than `max`. A plain max
 * meets each lobe's shoulder at a hard cusp, and a row of cusps reads as a
 * mountain range rather than as weather; raising each lobe to a fractional
 * power before taking the root blends the masses into one another the way
 * real cumulus merge, instead of butting them together at a seam.
 */
function heightAt(spec, x) {
  let sum = 0;
  for (const [cx, r, rise] of spec.mass) {
    sum += Math.pow(rise * lobe(Math.abs(x - cx), r), spec.k);
  }
  return Math.pow(sum, 1 / spec.k);
}

/**
 * Closed outline through `pts`, smoothed with Catmull-Rom converted to cubic
 * beziers. The curve is generated in `closed` mode so the last point flows
 * back into the first; that is what keeps the silhouette sealed.
 */
function outline(pts, tension = 1) {
  const n = pts.length;
  let d = `M${round(pts[0][0])} ${round(pts[0][1])}`;

  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    // Standard Catmull-Rom to bezier control points.
    const c1x = p1[0] + ((p2[0] - p0[0]) / 6) * tension;
    const c1y = p1[1] + ((p2[1] - p0[1]) / 6) * tension;
    const c2x = p2[0] - ((p3[0] - p1[0]) / 6) * tension;
    const c2y = p2[1] - ((p3[1] - p1[1]) / 6) * tension;

    d += `C${round(c1x)} ${round(c1y)} ${round(c2x)} ${round(c2y)} ` +
         `${round(p2[0])} ${round(p2[1])}`;
  }
  return d + 'Z';
}

/** Build one silhouette's outline from its profile. */
function shape(spec) {
  const [w, h] = spec.box;
  const base = h - spec.inset;
  const step = 4;

  // Up the left flank, over the sampled profile, down the right flank, then
  // back along the scalloped base. Sampling the profile rather than
  // interpolating through lobe control points is what keeps the lobes round:
  // Catmull-Rom through sparse points overshoots between them and grows
  // spikes, and a spiked cloud reads as a mountain range.
  const top = [];
  for (let x = 0; x <= w; x += step) top.push([x, base - heightAt(spec, x)]);

  // Base scallops, right to left. These dip below the base line in the
  // notches the profile already has, which is what keeps the underside
  // offset from reading as a plate laid under a shape.
  const under = [];
  for (let x = w; x >= 0; x -= step) {
    under.push([x, base + nearestRadius(spec, x) * spec.sag * dipAt(spec, x)]);
  }

  return outline([
    [0, base - heightAt(spec, 0)],
    ...top,
    [w, base - heightAt(spec, w)],
    ...under,
  ], spec.tension ?? 1);
}

/** Radius of the lobe covering `x` most closely. */
function nearestRadius(spec, x) {
  let best = Infinity;
  let r = 20;
  for (const [cx, cr] of spec.mass) {
    const d = Math.abs(x - cx);
    if (d < best) { best = d; r = cr; }
  }
  return r;
}

/**
 * How far the base dips at `x`, as a fraction of the local radius. Driven by
 * how LOW the profile is there, not by a separate lobe test: where a mass
 * sits above, the base is close to straight; in the notches between masses
 * the base drops away. Tying the two to one function is what guarantees the
 * scallop lands in the notch the drawing already has instead of somewhere
 * unrelated, which is what leaves a flat line ruled under the cloud.
 */
function dipAt(spec, x) {
  let top = 0;
  for (const rise of spec.mass) top = Math.max(top, rise[2]);
  return 1 - heightAt(spec, x) / top;
}

// Radii are wide relative to rise on purpose. A lobe much taller than it is
// wide comes to a point, and pointed lobes are exactly how these shapes
// stopped looking like weather and started looking like terrain.
const PROFILES = {
  // A cumulus tower. Masses climb left to right, the tallest sits well right
  // of centre, and the left shoulder stays low so it never sits square.
  cairn: {
    box: [200, 140], lift: 6, inset: 8, sag: 0.34, tension: 0.9, k: 2.4,
    mass: [[28, 40, 46], [74, 46, 84], [124, 44, 100], [166, 42, 76]],
  },

  // Stratus. Long, low, almost a horizon that came loose — the one
  // silhouette that could be mistaken for weather rather than for drawing.
  shelf: {
    box: [260, 72], lift: 4, inset: 6, sag: 0.26, tension: 1, k: 3,
    mass: [[26, 40, 26], [76, 44, 38], [130, 42, 30], [184, 44, 40], [232, 36, 30]],
  },

  // Cirrus. A torn ribbon with no underside worth the name, only two frayed
  // edges. Reads as distance even when it is the nearest thing on screen.
  veil: {
    box: [300, 40], lift: 3, inset: 4, sag: 0.4, tension: 1.1, k: 3.8,
    mass: [[24, 36, 11], [80, 40, 17], [140, 38, 12], [200, 40, 18], [258, 34, 13]],
  },

  // A squall cell: a wide flat top on a narrow column. The only silhouette
  // with weather going upward out of it.
  anvil: {
    box: [220, 130], lift: 6, inset: 8, sag: 0.3, tension: 0.85, k: 1.9,
    mass: [[36, 46, 40], [92, 52, 88], [152, 54, 104], [196, 40, 74]],
  },

  // A fragment. Torn top, deep scalloped base, close enough to see breaks.
  shard: {
    box: [160, 88], lift: 5, inset: 7, sag: 0.44, tension: 1, k: 2.8,
    mass: [[28, 38, 32], [78, 44, 54], [130, 40, 38]],
  },
};

/** Silhouettes, each with its outline ready for svgFor(). */
export const SHAPES = Object.fromEntries(
  Object.entries(PROFILES).map(([name, spec]) => [name, {
    box: `0 0 ${spec.box[0]} ${spec.box[1]}`,
    lift: spec.lift,
    d: shape(spec),
  }]),
);