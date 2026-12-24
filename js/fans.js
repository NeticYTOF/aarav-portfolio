// Two more things he loves: gojo, and the nine-nine. Same rules as the rest, r(x, y, w, h, colour).
import { bubble, write, wide } from './luffy.js'
import { found } from './secrets.js'

const TAU = Math.PI * 2
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const still = matchMedia('(prefers-reduced-motion: reduce)')
function disc(r, x, y, n, c) {
  for (let j = -n | 0; j <= n; j++) { const w = Math.sqrt(Math.max(0, n * n + n * .8 - j * j)) | 0; r(x - w, y + j, w * 2 + 1, 1, c) }
}
function poly(r, pts, c) {
  const ys = pts.map((p) => p[1])
  for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
    const hit = []
    pts.forEach(([ax, ay], i) => { const [bx, by] = pts[(i + 1) % pts.length], m = y + .5; if ((ay <= m) !== (by <= m)) hit.push(ax + (m - ay) / (by - ay) * (bx - ax)) })
    hit.sort((a, b) => a - b)
    for (let i = 0; i + 1 < hit.length; i += 2) { const a = Math.round(hit[i]), b = Math.round(hit[i + 1]); if (b > a) r(a, y, b - a, 1, c) }
  }
}

/* ── gojo ── */
const HAIR = [[25, 52], [17, 47], [23, 42], [13, 34], [22, 31], [13, 20], [25, 21], [21, 8], [33, 13], [35, 1], [44, 9], [51, -3], [57, 9], [68, 1], [68, 13], [81, 8], [76, 21], [88, 20], [78, 31], [88, 35], [77, 42], [83, 48], [75, 52], [70, 38], [30, 38]]
const FRINGE = [[25, 28], [28, 49], [33, 38], [36, 46], [41, 36], [45, 48], [49, 37], [53, 51], [57, 36], [62, 46], [66, 37], [72, 49], [75, 28], [60, 18], [40, 18]]
const FACE = [[29, 32], [71, 32], [72, 50], [69, 61], [61, 71], [53, 77], [47, 77], [39, 71], [31, 61], [28, 50]]
const COAT = [[33, 73], [41, 82], [50, 86], [59, 82], [67, 73], [72, 87], [92, 94], [101, 126], [-1, 126], [8, 94], [28, 87]]
const HAND = [[2, 126], [-3, 96], [-5, 86], [-11, 73], [-8, 71], [-1, 81], [-3, 68], [1, 67], [5, 81], [11, 84], [12, 94], [17, 126]]
const EYE = [[30.5, 52], [35, 50], [41, 50], [48, 54.4], [46, 57.6], [41, 59.4], [35, 58]]
const flip = (pts) => pts.map(([x, y]) => [100 - x, y])

function portrait(k, wind, left, right) {
  const c = document.createElement('canvas'), pad = 16 * k; c.width = Math.ceil(124 * k); c.height = Math.ceil(136 * k)
  const g = c.getContext('2d'), r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h) }
  const at = (pts, dx = 0, dy = 0) => pts.map(([x, y]) => [x * k + pad + dx, (y + 6) * k + dy])
  const blown = HAIR.map(([x, y], i) => i % 2 && i < 22 ? [x + Math.sin(wind + i) * 1.6, y + Math.cos(wind + i * 1.3) * 1.2] : [x, y])
  const fill = (pts, col, dx, dy) => poly(r, at(pts, dx, dy), col)
  for (const p of [blown, COAT, HAND]) { fill(p, left, -2, 0); fill(p, right, 2, 0); fill(p, left, 0, -1) } // lit from both sides
  fill(blown, '#c3c9f5'); fill(blown.map(([x, y]) => [50 + (x - 50) * .88, 26 + (y - 26) * .88]), '#f4f6ff')
  fill([[41, 66], [59, 66], [61, 88], [39, 88]], '#cf9fa8')
  fill(FACE, '#fde6da'); fill([[62, 36], [71, 34], [72, 50], [69, 61], [61, 71], [53, 77], [60, 66], [65, 54]], '#efc4bf')
  fill([[29, 34], [71, 34], [71, 46], [60, 50], [53, 54], [46, 50], [37, 49], [29, 52]], '#e3b5bd')
  for (const [side, e] of [[0, EYE], [1, flip(EYE)]]) {
    const m = (x) => side ? 100 - x : x
    fill(e.map(([x, y]) => [x, y - (y < 55 ? 2 : -.5)]), '#191538'); fill(e, '#f2fdff')
    const X = m(40.4) * k + pad, Y = (54 + 6) * k
    // the six eyes: deep blue rim, electric middle, white-hot centre
    const inside = (n, col) => { for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (i * i + j * j <= n * n + n * .5) { const px = X + i | 0, py = Y + j | 0, u = (px - pad) / k, v = py / k - 6; if (v > 50.4 + Math.abs(u - m(40)) * .22 && v < 59.2) r(px, py, 1, 1, col) } }
    const n = Math.max(3, Math.round(5 * k))
    inside(n, '#003cff'); inside(n - 1, '#0090ff'); inside(Math.round(n * .55), '#18e0ff'); inside(Math.max(1, Math.round(n * .25)), '#052a9c')
    r(X - n * .5 | 0, Y - n * .5 | 0, Math.max(1, k * 1.6 | 0), Math.max(1, k * 1.6 | 0), '#ffffff')
    fill([[m(31.5), 46.5], [m(45), 49], [m(45), 47.2], [m(33), 44.2]], '#ffffff'); fill([[m(31.5), 47.6], [m(45), 50], [m(45), 49], [m(31.5), 46.6]], '#8d8fc6')
  }
  fill([[50, 60], [52, 65], [48.5, 65]], '#dba6a6')
  fill([[42, 67.5], [50, 69], [60, 65], [57.5, 71], [50, 73.5], [45, 71.5]], '#7c2d4b'); fill([[44, 68.8], [50, 70.2], [58.3, 67], [56.5, 70], [50, 72]], '#ffffff')
  fill(FRINGE, '#c3c9f5'); fill(FRINGE.map(([x, y]) => [50 + (x - 50) * .97 - .6, y - 2.4]), '#f7f8ff')
  fill(COAT, '#17152f'); fill([[33, 73], [41, 82], [50, 86], [50, 96], [36, 90], [30, 84]], '#2c2a55'); fill([[67, 73], [59, 82], [50, 86], [50, 96], [64, 90], [70, 84]], '#232147')
  fill([[49.3, 88], [51, 88], [51, 126], [49.3, 126]], '#3b3870'); fill([[63, 97], [68, 97], [68, 102], [63, 102]], '#d9b54a')
  fill(HAND, '#17152f'); fill([[-3, 95], [-5, 86], [-11, 73], [-8, 71], [-1, 81], [-3, 68], [1, 67], [5, 81], [11, 84], [12, 95]], '#fde6da'); fill([[4, 86], [11, 84], [12, 95], [5, 95]], '#e3b5bd')
  return c
}

const BLUE = ['#0b2cff', '#0088ff', '#4fe3ff', '#ffffff'], RED = ['#a3002b', '#ff1f46', '#ff8a78', '#ffffff'], PURPLE = ['#4a08b8', '#9a1fff', '#e07bff', '#ffffff']
function orb(r, x, y, n, c, t) {
  if (n < 1) return
  for (let k = 0; k < 9; k++) { const a = k * TAU / 9 + t * .35, d = n * (1.25 + .25 * Math.sin(t * .8 + k * 2)); r(x + Math.cos(a) * d, y + Math.sin(a) * d, 2, 2, c[1]) }
  disc(r, x, y, n * (1 + Math.sin(t) * .05), c[0]); disc(r, x, y, n * .78, c[1]); disc(r, x, y, n * .52, c[2]); disc(r, x, y, n * .3, c[3])
}
const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647
function bolt(r, x, y, a, n, c, dice) { for (let k = 0; k < n; k++) { x += Math.cos(a) * 2; y += Math.sin(a) * 2; if (k % 3 === 0) a += (dice() - .5) * 1.8; r(x, y, 2, 1, c) } }

const LOOP = 190, VOID = 84
function place(W, H) {
  const big = W > 220, k = !big ? .88 : W < 330 ? 1 : Math.min(1.45, H / 150)
  const gx = (big ? Math.min(W * .58, W - 106 * k) : W - 99 * k) | 0, gy = Math.ceil(H - 126 * k) + 1
  return { big, k, gx, gy, hx: gx - 10 * k, hy: gy + 54 * k }
}
export function hollow(s) {
  const { r, g, W, H, t } = s, { big, k, gx, gy, hx, hy } = place(W, H), R = big ? 17 : 11
  const dice = seeded((t | 0) * 7919 + 13) // lightning changes shape a dozen times a second, however fast this draws
  s.start ??= t
  const inside = s.domain > t // infinite void
  if (inside) s.start = t
  const n = still.matches ? 112 : (t - s.start) % LOOP
  if (s.k !== k) { s.k = k; s.art = [['#1e6bff', '#ff2f6d'], ['#f3dcff', '#f3dcff']].map((rim) => [0, 1, 2, 3, 4, 5].map((w) => portrait(k, w / 6 * TAU, ...rim))) }
  // lavender melting into magenta, drawn once
  if (s.sky?.width !== W || s.sky.height !== H) {
    const c = s.sky = document.createElement('canvas'); c.width = W; c.height = H; const p = c.getContext('2d'), tall = 122
    const mix = ['#d6c1ff', '#dda6f8', '#e385ea', '#e562d2', '#e23fb4']
    for (let y = Math.max(0, H - tall); y < H; y++) for (let x = 0; x < W; x++) { const v = (y - H + tall) / (tall - 12) * 4, i = Math.min(4, (v | 0) + (v % 1 > (BAYER[(y & 3) * 4 + (x & 3)] + .5) / 16 ? 1 : 0)); p.fillStyle = mix[i]; p.fillRect(x, y, 1, 1) }
  }
  g.drawImage(s.sky, 0, 0)
  const X = gx + 50 * k, Y = gy + 46 * k, open = inside ? Math.min((t - s.domain + VOID) * W / 9, (s.domain - t) * W / 9) : 0
  if (inside) {
    if (open > W * 1.4) r(0, 0, W, H, '#05030f'); else disc(r, X, Y, open, '#05030f')
    for (let i = 0; i < W * H / 130; i++) { // everything, all at once
      const a = i * 2.399, m = (i * 53.3 + t * (1.5 + i % 4)) % (W * 1.1); if (m > open || m < 60 * k) continue
      for (let q = 0; q < 1 + m / 40; q++) r(X + Math.cos(a) * (m + q * 2), Y + Math.sin(a) * (m + q * 2), 1, 1, ['#ffffff', '#5fd4ff', '#c79bff', '#ff8fd8'][i % 4])
    }
  }
  for (let i = 0; i < W * H / 260 && !inside; i++) {
    const a = i * 2.399, far = Math.max(W, H) * 1.1, d = ((i * 37.7 % far) - t * (.5 + i % 5 * .2) * (n > 80 && n < 122 ? 3 : 1)) % far, m = d < 0 ? d + far : d
    const len = 1 + m / 60 | 0
    if (i % 4 === 0) { // bits of files, getting pulled in
      const z = m > 60 ? 5 : m > 25 ? 4 : 2, px = hx + Math.cos(a) * m, py = hy + Math.sin(a) * m
      r(px, py, z, z, ['#2b6cff', '#18c8e8', '#fff3a6', '#ffffff'][(i >> 2) % 4]); if (z > 3) r(px + 1, py + 1, z - 2, 1, '#5a2a9a')
      continue
    }
    for (let q = 0; q < len; q++) r(hx + Math.cos(a) * (m + q * 2), hy + Math.sin(a) * (m + q * 2), 1, 1, ['#ffffff', '#c04bff', '#f4e4ff'][i % 3])
  }
  const lit = n > 84 && n < 160
  const mx = gx + 50 * k, my = gy + 46 * k, z = 58 * k // the moon, right behind his head
  if (inside) { disc(r, mx, my, z + 4, '#5fd4ff'); disc(r, mx, my, z + 2, '#ffffff'); disc(r, mx, my, z - 2, '#000000') } else {
  disc(r, mx, my, z + 3, lit ? '#f7b8ff' : '#e9a2ee'); disc(r, mx, my, z, '#b3128a'); disc(r, mx - z * .06, my - z * .05, z * .9, '#cb1f9b')
  for (const [cx, cy, n] of [[-.72, -.3, .11], [.72, .1, .12], [-.45, -.7, .08], [.52, -.62, .13], [-.7, .32, .08]]) disc(r, mx + cx * z, my + cy * z, n * z, '#a50d7e')
  }
  const shake = !still.matches && n > 112 && n < 134 ? (t & 1 ? 1 : -1) : 0
  g.drawImage(s.art[lit ? 1 : 0][(t >> 1) % 6], gx - 16 * k + shake | 0, gy - 6 * k | 0)
  // eyes that light up the dark
  const glow = .5 + .5 * Math.sin(t * .16) + (lit ? .5 : 0)
  for (const [ex, side] of [[40.4, -1], [59.6, 1]]) {
    const x = gx + ex * k + shake, y = gy + 54 * k, out = (7 + glow * 9) * k
    for (let q = 0; q < out; q++) { const a = 1 - q / out; g.globalAlpha = a; r(x + side * (9 * k + q), y - q * .22, 1, a > .6 ? 2 : 1, a > .7 ? '#5fe9ff' : '#0a8cff') } // light trailing off the corners
    g.globalAlpha = 1
  }
  // blue, then red, then both at once
  const [dx, dy] = s.aim ?? [-1, .04]
  if (n < 98) {
    const join = Math.max(0, (n - 72) / 26), gap = (big ? 40 : 21) * (1 - join) ** 1.4, a = join * 9
    orb(r, hx - Math.cos(a) * gap, hy - Math.sin(a) * gap, Math.min(1, Math.max(0, (n - 14) / 16)) * R * .62, BLUE, t)
    orb(r, hx + Math.cos(a) * gap * (big ? .55 : .8), hy + Math.sin(a) * gap - (1 - join) * R * 1.7, Math.min(1, Math.max(0, (n - 40) / 16)) * R * .62, RED, t + 4)
  } else if (n < 122) {
    const up = Math.min(1, (n - 96) / 14)
    orb(r, hx, hy, R * (.6 + up * .75), PURPLE, t)
    for (let q = 0; q < 4; q++) bolt(r, hx, hy, dice() * TAU, 8 + up * 12, q & 1 ? '#f3c4ff' : '#a63dff', dice)
  } else if (n < 164) {
    const f = n - 122, fade = Math.max(0, 1 - Math.max(0, f - 22) / 18), far = Math.min(W * 1.3, f * 24)
    for (const [w, c] of [[1.35, PURPLE[0]], [1.05, PURPLE[1]], [.66, PURPLE[2]], [.32, PURPLE[3]]])
      for (let d = 0; d < far; d += 4) disc(r, hx + dx * d, hy + dy * d, R * w * fade * (.7 + d / W * .9) + Math.sin(d * .2 - t * 1.4) * 1.5 * fade, c)
    if (f < 20) for (let q = 0; q < 7; q++) { const d = dice() * far; bolt(r, hx + dx * d, hy + dy * d, dice() * TAU, 14, q & 1 ? '#f3c4ff' : '#a63dff', dice) }
  }
  for (let q = 0; q < 16 && n > 128 && n < 186; q++) { const d = q / 16 * W, f = n - 128; r(hx + dx * d + Math.sin(q * 5) * 5, hy + dy * d - f * (.3 + q % 4 * .18), 2, 2, PURPLE[q % 2]) }
  const say = inside ? (s.domain - t > VOID / 2 ? 'domain expansion.' : 'infinite void.') : n > 14 && n < 34 ? 'blue.' : n > 40 && n < 62 ? 'red.' : n > 98 && n < 136 ? 'hollow purple.' : null
  if (say) bubble(g, r, W, say, big ? gx - 22 * k - wide(say) : 4, big ? hy + 30 : H - 24)
}
export function fire(s, x, y) {
  if (s.domain > s.t) return
  const p = place(s.W, s.H)
  if (Math.hypot(x - p.gx - 50 * p.k, y - p.gy - 48 * p.k) < 34 * p.k) { found('hollow'); if (!still.matches) s.domain = s.t + VOID; return }
  const n = (s.t - s.start) % LOOP
  if (n > 72 && n < 164) return // he's busy
  const { hx, hy } = place(s.W, s.H), d = Math.hypot(x - hx, y - hy) || 1
  s.aim = [(x - hx) / d, (y - hy) / d]; s.start = s.t - 72
}

/* ── the nine-nine ── */
const SQUAD = [ // who, hair, skin, top, middle of the top, trousers, height, width, line
  { hair: '#4a2c1c', skin: '#f3c6a0', top: '#7a4a2c', mid: '#5f7fa8', legs: '#2f436b', h: 25, w: 9, line: 'cool cool cool' },
  { hair: '#241816', skin: '#e3ae84', top: '#3b4668', mid: '#f4f1ea', legs: '#3b4668', h: 23, w: 8, long: 1, line: 'binders!' },
  { hair: '#1c1a1c', skin: '#7b4f34', top: '#1f3566', mid: '#1f3566', legs: '#1b2b50', h: 26, w: 9, badge: 1, line: 'kwazy cupcakes' },
  { hair: '#17131c', skin: '#dba67c', top: '#1b1a20', mid: '#5b1c28', legs: '#26262e', h: 24, w: 8, long: 2, line: 'whatever.' },
  { hair: null, skin: '#6b432c', top: '#c9d6ea', mid: '#8a2b36', legs: '#4a4f5c', h: 29, w: 13, line: 'terry loves yogurt!' },
  { hair: '#6e4a33', skin: '#f3c6a0', top: '#b99a6b', mid: '#efe7d2', legs: '#6b5236', h: 21, w: 9, line: 'jakey!' },
  { hair: '#a8552c', skin: '#f6cfae', top: '#1f9a8c', mid: '#1f9a8c', legs: '#3a2350', h: 23, w: 8, long: 1, phone: 1, line: 'gina linetti!' },
]
function cop(r, x, y, o, hop, blink) {
  x |= 0; y = (y | 0) - hop; const { w, h } = o, top = y - h, K = '#17131c', c = x + w / 2 | 0, hd = c - 3
  if (o.long) r(hd - 1, top, 9, o.long === 2 ? 11 : 10, o.hair)
  r(hd, top, 7, 8, o.skin)
  if (o.hair) { r(hd, top - 1, 7, 2, o.hair); r(hd, top, 1, 3, o.hair); r(hd + 6, top, 1, 3, o.hair) }
  if (!blink) { r(hd + 1, top + 3, 1, 2, K); r(hd + 5, top + 3, 1, 2, K) }
  r(hd + 2, top + 6, 3, 1, o.badge ? K : hop ? '#ffffff' : '#a2543f')
  r(x, top + 8, w, h - 17, o.top); r(c - 1, top + 8, 3, h - 17, o.mid)
  if (w > 10) { r(x + 2, top + 8, 1, h - 17, '#4a2a1a'); r(x + w - 3, top + 8, 1, h - 17, '#4a2a1a') }
  const arm = w > 10 ? 3 : 2, up = hop ? -6 : 0 // arms go up for the cheer
  for (const ax of [x - arm, x + w]) { r(ax, top + 8 + up, arm, 9, o.top); r(ax, top + (hop ? 0 : 16), arm, 2, o.skin) }
  r(x, y - 9, w, 8, o.legs); r(c, y - 7, 1, 6, K); r(x, y - 1, w, 1, K)
  if (o.badge) { r(x + 1, top + 10, 2, 2, '#ffd23f'); r(c, top + 9, 1, 5, K) } else r(c + 2, y - 10, 2, 2, '#ffd23f')
  if (o.phone && !hop) r(x + w, top + 13, 2, 4, '#e8f6ff')
}
export function ninenine(s) {
  const { r, g, W, H, t } = s, big = W > 335, ground = H - 20
  const bw = big ? 158 : Math.min(170, W - 14), bh = big ? Math.min(112, H - 52) : s.px > 3 ? 56 : 72, bx = big ? W * .52 | 0 : (W - bw) / 2 | 0, by = ground - bh
  const mid = bx + bw / 2 | 0, name = '99th precinct', sy = ground - 50
  g.drawImage(s.once((r) => { // brooklyn stays put
  for (let k = 0, x = 0; x < W; k++) { const w = 13 + k * 7 % 12, h = 26 + k * 37 % 31; r(x, ground - h, w - 1, h, '#f0b72a'); if (k % 3 === 0) r(x + w / 2, ground - h - 6, 1, 6, '#f0b72a'); for (let j = 5; j < h - 3; j += 6) for (let i = 3; i < w - 3; i += 4) r(x + i, ground - h + j, 1, 2, '#ffde73'); x += w }
  if (big) { // the bridge
    const a = W * .1 | 0, b = W * .38 | 0, d = ground - 21, c = '#b5742a'
    r(0, d, W * .5, 2, c)
    for (let x = 0; x < W * .48; x += 1) { const m = (x - a) / (b - a), y = d - 3 - 30 * (2 * Math.min(1, Math.abs(m - .5)) ) ** 2; if (x >= a && x <= b) { r(x, y, 1, 1, c); if (x % 5 === 0) r(x, y, 1, d - y, c) } else { const e = x < a ? a - x : x - b, z = d - 33 + e * .8; if (z < d) { r(x, z, 1, 1, c); if (x % 5 === 0) r(x, z, 1, d - z, c) } } }
    for (const x of [a, b]) { r(x - 5, d - 36, 11, 57, c); r(x - 3, d - 27, 3, 22, '#ffd23f'); r(x + 1, d - 27, 3, 22, '#ffd23f'); r(x - 6, d - 37, 13, 2, '#8f5520') }
  }
  // the precinct
  r(bx, by, bw, bh, '#a8452f'); for (let y = 3, k = 0; y < bh; y += 4, k++) for (let x = k % 2 * 5; x < bw - 5; x += 10) r(bx + x, by + y, 5, 1, '#963a27')
  r(bx - 3, by - 4, bw + 6, 5, '#f1e3c6'); r(bx - 3, by + 1, bw + 6, 1, '#bfa77f')
  for (let y = by + 8; y < sy - 16; y += 21) for (let i = 0; i < Math.floor(bw / 26); i++) { const x = bx + 9 + i * 26; r(x - 1, y - 1, 14, 16, '#f1e3c6'); r(x, y, 12, 14, '#26375f'); if ((i * 7 + y) % 3) r(x, y, 12, 14, '#ffe28a'); r(x + 5, y, 1, 14, '#f1e3c6'); r(x, y + 6, 12, 1, '#f1e3c6') }
  r(mid - wide(name) / 2 - 6, sy - 5, wide(name) + 12, 13, '#17274f'); write(r, name, mid - wide(name) / 2, sy - 1, '#ffffff')
  r(mid - 16, sy + 12, 32, 38, '#f1e3c6'); r(mid - 13, sy + 15, 26, 35, '#17274f'); r(mid - 11, sy + 17, 10, 18, '#ffe28a'); r(mid + 1, sy + 17, 10, 18, '#ffe28a')
  for (const x of [mid - 25, mid + 24]) { r(x, sy + 22, 2, 28, '#17274f'); disc(r, x, sy + 19, 4, '#2fbf71'); disc(r, x, sy + 18, 2, '#b8ffd6') }
  r(0, ground - 1, W, 21, '#4b5268'); r(0, ground - 1, W, 5, '#d9cdb4'); r(0, ground + 4, W, 1, '#8e8570'); for (let x = 3; x < W; x += 15) r(x, H - 6, 8, 1, '#ffd23f')
  }), 0, 0)
  // the squad
  const gap = Math.min(21, (W - 12) / 7), first = mid - gap * 3.5
  s.squad = SQUAD.map((o, i) => {
    const x = first + i * gap + (gap - o.w) / 2, on = s.all > t || (s.who === i && s.until > t)
    cop(r, x, ground + 3, o, on ? (t + i & 3) < 2 ? 4 : 1 : 0, (t + i * 23) % 70 < 2)
    return x + o.w / 2
  })
  // a patrol car, late to everything
  const cx = still.matches ? W * .12 : (t * 1.7) % (W + 160) - 60, y = H - 15
  r(cx + 9, y - 6, 22, 7, '#17274f'); r(cx + 11, y - 5, 8, 5, '#bfe9ff'); r(cx + 21, y - 5, 8, 5, '#bfe9ff'); r(cx, y, 44, 8, '#17274f'); r(cx + 10, y, 22, 8, '#ffffff'); r(cx, y + 6, 44, 2, '#0d1833')
  r(cx + 16, y - 8, 5, 2, t % 12 < 6 ? '#ff3148' : '#7a1c28'); r(cx + 21, y - 8, 5, 2, t % 12 < 6 ? '#1c3a8a' : '#3d8bff'); r(cx + 42, y + 1, 2, 3, '#fff3a8')
  for (const w of [8, 35]) { disc(r, cx + w, y + 8, 3, '#17131c'); disc(r, cx + w, y + 8, 1, '#b9bfcc') }
  cheddar(s, ground)
  if (s.all > t) bubble(g, r, W, 'nine-nine!', mid - 20, ground - 75)
  else if (s.until > t) bubble(g, r, W, SQUAD[s.who].line, s.squad[s.who] - 10, ground - SQUAD[s.who].h - 20)
}
// captain holt's corgi
const DOG = ['...........oo.o..', '..........oooooo.', 'w.........okooook', 'ww.ooooooooowwww.', '.wooooooooowwww..', '..oooooooowwww...', '..wwoooowwwww....', '..ww.ww..ww.ww...']
const COAT_OF = { o: '#d9853b', w: '#fffaf0', k: '#17131c' }
function cheddar(s, ground) {
  if (s.dog === undefined) return
  const x = (s.t - s.dog) * 3 - 20; if (x > s.W + 40) { s.dog = undefined; return }
  const up = s.t & 1
  DOG.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] !== '.') s.r(x + i + (j === 7 ? (up ? 1 : -1) : 0), ground - 4 + j - up, 1, 1, COAT_OF[row[i]]) })
  bubble(s.g, s.r, s.W, 'cheddar!!', x, ground - 26)
}
export function shout(s, x, y) {
  const who = s.squad.findIndex((q) => Math.abs(q - x) < 9)
  if (who >= 0 && y > s.H - 55) {
    s.who = who; s.until = s.t + 24; s.all = 0
    if ((s.met ??= new Set()).add(who).size === 7) { s.met.clear(); found('ninenine'); if (!still.matches) { s.dog = s.t; s.all = s.t + 40 } }
  } else { s.all = s.t + 26; s.until = 0 }
}
