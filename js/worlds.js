// Every section gets a pixel world behind it. Text sits on solid patches of the section's
// own colour (see css), so whatever moves goes underneath the words.
import { luffy, ship, fist, meat, barrel, bubble } from './luffy.js'
import { hollow, fire, ninenine, shout } from './fans.js'
import { found, note } from './secrets.js'
import { clock, play } from './clock.js'

const still = matchMedia('(prefers-reduced-motion: reduce)')
const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const TAU = Math.PI * 2

function disc(r, x, y, n, c) {
  for (let j = -n; j <= n; j++) { const w = Math.sqrt(n * n + n * .8 - j * j) | 0; r(x - w, y + j, w * 2 + 1, 1, c) }
}

/* ── janem: a koi pond ── */
const KOI = [['#f4f0e6', '#ff6a3d'], ['#ffb347', '#ffdf9e'], ['#f4f0e6', '#e23d2e'], ['#ff8a4c', '#f4f0e6'], ['#e9e4d8', '#33302e'], ['#ffc53a', '#ff8a4c']]
function pond(s) {
  const { r, W, H, t, dt } = s
  if (!s.fish) {
    const q = seeded(12), n = Math.max(4, Math.min(10, W * H / 11000 | 0))
    s.fish = Array.from({ length: n }, (_, i) => {
      const a = q() * TAU, f = { x: q() * W, y: i % 3 ? H - 12 - q() * 62 : q() * H, low: i % 3 > 0, a, turn: 0, v: .55 + q() * .5, c: KOI[i % KOI.length], size: .8 + q() * .55, trail: [] }
      for (let k = 0; k < 60; k++) f.trail.push([f.x - Math.cos(a) * k * f.v, f.y - Math.sin(a) * k * f.v])
      return f
    })
    s.pads = Array.from({ length: Math.max(5, W / 30 | 0) }, (_, i) => ({ x: (i % 2 ? .9 + q() * .1 : q() * .1) * W, y: q() * H, n: 4 + q() * 5 | 0, flower: q() < .4 }))
    s.rings = []
  }
  for (let k = 0; k < 16; k++) { // slow light on the bottom of the pond
    const y0 = (k + .5) * H / 16
    for (let x = 0; x < W; x += 3) if (Math.sin(x * .05 + k * 2.1) > -.2) r(x, y0 + Math.sin(x * .06 + k * 1.7 + t * .025) * 6 + Math.sin(x * .021 - k) * 7, 3, 1, '#143532')
  }
  if (s.every(34)) s.rings.push({ x: Math.random() * W, y: Math.random() * H, n: 0 })
  s.rings = s.rings.filter((o) => (o.n += .5 * dt) < 16)
  for (const o of s.rings) for (let a = 0; a < TAU; a += .16) r(o.x + Math.cos(a) * o.n, o.y + Math.sin(a) * o.n * .7, 1, 1, '#2f6a60')
  for (const f of s.fish) {
    if (dt) {
      if (Math.random() < .03 * dt) f.turn = (Math.random() - .5) * .07
      f.a += (f.turn + Math.sin(t * .22) * .03) * dt; f.x += Math.cos(f.a) * f.v * dt; f.y += Math.sin(f.a) * f.v * .8 * dt
      let best = null; for (const o of s.food ?? []) { const d = Math.hypot(o.x - f.x, o.y - f.y); if (d < 80 && (!best || d < best.d)) best = { o, d } }
      if (best) { let d = Math.atan2(best.o.y - f.y, best.o.x - f.x) - f.a; d = Math.atan2(Math.sin(d), Math.cos(d)); f.a += Math.max(-.22 * dt, Math.min(.22 * dt, d)); f.x += Math.cos(f.a) * .5 * dt; f.y += Math.sin(f.a) * .5 * dt; if (best.d < 4) s.food.splice(s.food.indexOf(best.o), 1) }
      else if (f.low) { const want = f.y < H - 74 ? 1 : f.y > H - 10 ? -1 : 0; if (want) f.a += want * (Math.cos(f.a) > 0 ? .07 : -.07) * dt }
      const m = 26; let jump = false
      if (f.x < -m) { f.x = W + m; jump = true } if (f.x > W + m) { f.x = -m; jump = true }
      if (f.y < -m) { f.y = H + m; jump = true } if (f.y > H + m) { f.y = -m; jump = true }
      if (jump) f.trail = f.trail.map((_, k) => [f.x - Math.cos(f.a) * k * f.v, f.y - Math.sin(f.a) * k * f.v])
      f.age = (f.age ?? 0) + dt; if (f.age >= 1) { f.age -= 1; f.trail.unshift([f.x, f.y]); f.trail.pop() }
    }
    const gap = 2.1 * f.size / f.v, at = (i) => { // where it was a moment ago, in between the remembered spots
      const q = i * gap, age = f.age ?? 0, k = q - age
      const [a, b, u] = k < 0 ? [[f.x, f.y], f.trail[0], q / age] : [f.trail[Math.min(59, k | 0)], f.trail[Math.min(59, (k | 0) + 1)], k % 1]
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]
    }
    const shape = [1.6, 2.6, 3.3, 3.6, 3.5, 3.1, 2.6, 2, 1.4, 1, .7]
    shape.forEach((n, i) => { const [x, y] = at(i); disc(r, x + 3, y + 4, n * f.size | 0, '#071816') })
    const [fx, fy] = at(3), wag = Math.sin(t * .5 + f.x) * 1.5
    for (const side of [-1, 1]) for (let k = 0; k < 5; k++) r(fx + Math.cos(f.a + side * 1.9) * (3 + k) * f.size, fy + Math.sin(f.a + side * 1.9) * (3 + k) * f.size, 2, 2, f.c[0])
    for (let i = shape.length - 1; i >= 0; i--) { const [x, y] = at(i); disc(r, x, y, shape[i] * f.size | 0, [2, 3, 6, 7].includes(i) ? f.c[1] : f.c[0]) }
    const [ex, ey] = at(10)
    for (const side of [-1, 1]) for (let k = 0; k < 6; k++) r(ex - Math.cos(f.a + side * .45) * k * f.size, ey - Math.sin(f.a + side * .45) * k * f.size + wag * k / 6, 2, 1, f.c[0])
  }
  for (const o of s.food ?? []) r(o.x, o.y, 2, 2, '#ffe08a')
  for (const p of s.pads) {
    const y = p.y + Math.sin(t * .04 + p.x) * 1.2
    disc(r, p.x + 1, y + 2, p.n, '#071816'); disc(r, p.x, y, p.n, '#2f7d4f'); disc(r, p.x - 1, y - 1, p.n - 2, '#3f9a60')
    for (let k = 0; k <= p.n; k++) r(p.x + k, y - k * .5, 1, 2, '#0b211f')
    if (p.flower) { disc(r, p.x, y - 1, 3, '#ff9fc0'); disc(r, p.x, y - 2, 1, '#fff0f5'); r(p.x, y - 2, 1, 1, '#ffc53a') }
  }
}

// the old story: a koi that keeps going long enough becomes a dragon
function dragon(s) {
  if (s.rise === undefined) return
  const { r, W, H, t } = s, go = (t - s.rise) * 2.6, long = 46, at = (d) => [d - 10, H - 46 + Math.sin(d * .055) * 17 + Math.sin(d * .021) * 6]
  if (go > W + long * 3 + 30) { s.rise = undefined; return }
  for (let i = long; i >= 0; i--) { const [x, y] = at(go - i * 3); disc(r, x + 3, y + 5, i < 4 ? 5 : Math.max(1, 6 - i * .12) | 0, '#071816') }
  for (let i = long; i >= 0; i--) {
    const [x, y] = at(go - i * 3), n = Math.max(1, 6 - i * .12) | 0
    if (i % 3 === 0 && i > 2) { r(x - 1, y - n - 3, 2, 4, '#e23d2e'); r(x - 2, y - n - 4, 2, 2, '#ff8a4c') }
    if (i === 10 || i === 28) for (const q of [-3, 3]) { r(x + q, y + n, 2, 5, '#d98a1f'); r(x + q - 1, y + n + 5, 4, 1, '#fff6d8') }
    disc(r, x, y, n, i % 2 ? '#ffc53a' : '#f5a623'); r(x - 1, y + n - 2, 3, 2, '#fff0b8')
  }
  const [x, y] = at(go)
  disc(r, x + 2, y, 7, '#ffc53a'); r(x + 6, y - 2, 9, 6, '#ffc53a'); r(x + 6, y + 2, 9, 1, '#a35a20'); r(x + 13, y - 3, 2, 2, '#f5a623')
  r(x + 4, y - 4, 4, 3, '#ffffff'); r(x + 6, y - 4, 2, 3, '#17131c')
  for (let k = 0; k < 8; k++) { r(x - 1 - k, y - 7 - k * .8, 2, 2, '#fff6d8'); r(x + 14 - k * 1.6, y + 4 + Math.sin(k * .8 + t * .4) * 2 + k * .5, 2, 1, '#e23d2e') }
  for (let k = 0; k < 5; k++) r(x - 6 - k * 2, y - 2 + k + Math.sin(t * .5 + k) * 1.5, 4, 2, '#e23d2e')
}

/* ── orry: underground ── */
const MOLE = ['....YYYYY.....', '...YYYWYYY....', '..YYYYYYYYY...', '..GGGGGGGGG...', '.GGGKGGGGGGPP.', 'GGGGGGGGGGGPP.', 'GGGGGGGGGGG...', '.PP.GGG.PP....']
const MC = { Y: '#ffd23f', W: '#fffbe0', G: '#6e6f7c', K: '#0c0b18', P: '#ff9f93' }
const GEM = ['#59e0c8', '#ff6f91', '#ffd23f', '#9d8cff']
function mine(s) {
  const { r, W, H, t } = s, q = seeded(31), row = H - 22
  const specks = Math.ceil(W * H / 190)
  s.g.drawImage(once(s, (r) => {
    const q = seeded(31)
    for (let k = 0; k < 6; k++) { const y = H - 62 + k * 12; for (let x = 0; x < W; x += 4) r(x, y + Math.sin(x * .04 + k * 2) * 3, 4, 13, k % 2 ? '#4a2c1c' : '#54331f') }
    for (let k = 0; k < specks; k++) r(q() * W, q() * H, 1 + q() * 3, 1 + q() * 2, q() < .5 ? '#2e1a11' : '#5f3b25')
  }), 0, 0)
  for (let k = 0; k < specks * 5; k++) q()
  const mx = still.matches ? W * .6 : (t * .5 + W * .3) % (W + 90) - 30
  for (let x = 0; x < mx; x += 3) { const w = Math.sin(x * .3) * 1.5 + Math.sin(x * .11) * 1.5; r(x, row - 6 + w, 3, 15 - w, '#1a0e09') }
  for (let x = 6; x < W; x += 17 + q() * 22) {
    const y = H - 52 + q() * 44, c = GEM[q() * 4 | 0], eaten = Math.abs(y - row) < 11 && x < mx + 12
    if (eaten) continue
    r(x - 1, y - 2, 3, 5, c); r(x - 2, y - 1, 5, 3, c); r(x - 1, y - 1, 1, 2, '#ffffff')
    if ((t + x * 3 | 0) % 60 < 5) { r(x + 3, y - 5, 1, 5, '#fff'); r(x + 1, y - 3, 5, 1, '#fff') }
  }
  for (let k = 0; k < 26; k++) { s.g.globalAlpha = .3 * (1 - k / 26); r(mx + 13 + k, row - 4 - k * .28, 1, 8 + k * .56, '#ffe9a0') } s.g.globalAlpha = 1
  const hop = t >> 2 & 1
  MOLE.forEach((line, y) => [...line].forEach((c, x) => c !== '.' && r(mx + x, row - 3 + y - hop, 1, 1, MC[c])))
  s.mole = { x: mx + 7, y: row }
  if (s.cross > t) bubble(s.g, r, W, 'hey! my stash!', mx - 6, row - 26)
  for (let k = 0; k < 4; k++) r(mx + 13 + (t * 3 + k * 7) % 9, row + 3 - (t * 2 + k * 5) % 8, 1, 1, '#a8744d')
}

/* ── indev: the drive, moved by your scrolling ── */
const CAR = ['.....WWWWWWWW.....', '....WggWgggWWW....', '...WgggWggggWWWW..', '.WWWWWWWWWWWWWWWW.', 'rWWWWWWWWWWWWWWWWL', 'WWWWWWWWWWWWWWWWWW', 'WWkkkWWWWWWWkkkWWW', '..kok.......kok...']
const PAINT = { W: '#fffaf0', g: '#3b6b8a', k: '#1c1209', r: '#d8301f', L: '#fff7a8', o: '#8f8f8f' }
function road(s) {
  const { r, W, H } = s
  s.gust = Math.max(0, (s.gust ?? 0) - s.dt); const t = s.spin = (s.spin ?? 0) + (1 + s.gust / 9) * s.dt
  for (const [c, a, f, y] of [['#e2892f', 15, .017, 58], ['#c46a2b', 12, .031, 42], ['#8a4326', 8, .05, 29]])
    for (let x = 0; x < W; x += 2) { const h = y + Math.sin(x * f + y) * a * .6 + Math.sin(x * f * 2.3) * a * .3; r(x, H - h, 2, h, c) }
  for (let k = 0; k < Math.max(3, W / 60); k++) { // wind, seeing as it's electric
    const x = (k + .5) * 62 - 8, y = H - 62 - (k * 37 % 17), n = 17
    r(x, y, 2, H - 22 - y, '#fff3da')
    for (let b = 0; b < 3; b++) { const a = t * .06 + k + b * TAU / 3; for (let q = 1; q < n; q++) r(x + Math.cos(a) * q, y + Math.sin(a) * q, q < 9 ? 2 : 1, 1, '#fff3da') }
  }
  r(0, H - 22, W, 22, '#2a1a14'); r(0, H - 22, W, 1, '#fff3da'); for (let x = 2; x < W; x += 14) r(x, H - 9, 7, 1, '#ffd98a')
  const c = W * .5 | 0
  r(c, H - 40, 10, 18, '#fff3da'); r(c + 1, H - 39, 8, 11, '#1f8a5b')
  for (const [a, b, w] of [[5, 38, 1], [4, 37, 1], [3, 36, 1], [3, 35, 4], [5, 34, 1], [4, 33, 1], [3, 32, 1]]) r(c + a, H - b, w + 1, 1, '#ffe24a')
  const x = s.p * (W - 22) + 2, bump = t >> 1 & 1 && s.moving
  s.car = x + 9
  const u = s.hop > s.t ? 1 - (s.hop - s.t) / 24 : 0, high = Math.sin(u * Math.PI) * 27
  if (u) { for (let k = 0; k < 9; k++) r(x - 3 - k * 2, H - 15 - high + Math.sin(k * 2 + t) * 2, 3, 2, ['#ffffff', '#ffe24a', '#ff7a2f'][k / 3 | 0]); bubble(s.g, r, W, 'beep beep!', x - 12, H - 37 - high) }
  CAR.forEach((line, y) => [...line].forEach((k, i) => k !== '.' && r(x + i, H - 19 - high + y - (bump && y < 6 ? 1 : 0), 1, 1, PAINT[k])))
}

/* ── ting: rings and levels ── */
function sound(s) {
  const { r, W, H, t, dt } = s
  s.rings ??= [{ n: 0, c: '#4c3da8' }]
  if (s.every(26)) s.rings.push({ n: 0, c: '#4c3da8' })
  s.rings = s.rings.filter((o) => (o.n += (o.loud ? 3.4 : 1.3) * dt) < Math.max(W, H))
  const cx = s.ox ?? W * .8, cy = s.oy ?? H * .4
  for (const o of s.rings) { const d = Math.max(.012, 1.6 / (o.n + 1)); for (let a = 0; a < TAU; a += d) { const x = cx + Math.cos(a) * o.n, y = cy + Math.sin(a) * o.n; if (x > 0 && y > 0 && x < W && y < H) r(x, y, o.loud ? 2 : 1, o.loud ? 2 : 1, o.c) } }
  s.kick = (s.kick ?? 0) * .9 ** dt
  for (let x = 1, k = 0; x < W; x += 6, k++) {
    const n = (Math.sin(k * .55 + t * .13) + Math.sin(k * .23 - t * .09) + 2) / 4 * (7 + s.kick) + 1
    const hit = s.keys?.find((o) => Math.abs(o.x - x - 2) < 12), up = hit ? Math.max(0, 10 - (t - hit.t)) * (1 - Math.abs(hit.x - x - 2) / 14) : 0
    for (let j = 0; j < n + up; j++) r(x, H - 4 - j * 4, 4, 2, up > 1 ? '#ffffff' : x / W < .35 ? '#8fe0ff' : x / W < .7 ? '#8fb0ff' : '#c49bff')
  }
}

/* ── spectrum: flowers that grow as you scroll ── */
const BLOOM = [['#e2434f', '#7d1626'], ['#f4c430', '#8a4b1f'], ['#a585e8', '#f4c430'], ['#f0793c', '#7d1626'], ['#6f8df0', '#f4c430']]
function garden(s) {
  const { r, W, H, t } = s, q = seeded(41)
  for (let x = 4; x < W - 4; x += 4 + q() * 7) {
    const tall = 12 + q() * 42, late = q() * .4, bend = (q() - .5) * 10, b = BLOOM[q() * 5 | 0], n = 2 + q() * 3 | 0, sway = Math.sin(t * .05 + x * .07) * 1.6
    const grown = still.matches ? 1 : Math.max(0, Math.min(1, (s.p * 1.25 - late) / .55)), top = tall * grown
    let hx = x
    for (let y = 0; y < top; y++) {
      hx = x + Math.sin(y / tall * 2.4) * bend + sway * y / tall
      r(hx, H - 1 - y, 1, 1, '#4055a8')
      if (y % 9 === 5 && y < top - 4) { const d = y % 2 ? 1 : -4; r(hx + d, H - 2 - y, 4, 1, '#5b74d6'); r(hx + d + 1, H - 3 - y, 3, 1, '#5b74d6') }
    }
    if (grown > .7) {
      const y = H - 1 - top, z = Math.max(1, n * Math.min(1, (grown - .7) / .25))
      for (let k = 0; k < 6; k++) disc(r, hx + Math.cos(k / 6 * TAU) * z, y + Math.sin(k / 6 * TAU) * z, Math.max(0, z / 2 | 0), b[0])
      disc(r, hx, y, z / 2 | 0, b[1])
    } else if (grown > .1) r(hx, H - 2 - top, 2, 2, b[0])
  }
  for (const f of s.mine ?? []) { // the ones you planted
    const top = f.h * (still.matches ? 1 : Math.min(1, (t - f.t) / 14)), sway = Math.sin(t * .05 + f.x) * 1.6
    for (let y = 0; y < top; y++) { r(f.x + sway * y / f.h, H - 1 - y, 2, 1, '#2f8f5b'); if (y % 10 === 6) r(f.x + (y % 20 === 6 ? 2 : -4), H - 2 - y, 4, 2, '#4fb36f') }
    if (top > f.h * .8) { const x = f.x + sway, y = H - 1 - top; for (let k = 0; k < 6; k++) disc(r, x + Math.cos(k / 6 * TAU) * 4, y + Math.sin(k / 6 * TAU) * 4, 2, f.c[0]); disc(r, x, y, 2, f.c[1]) }
  }
  for (let k = 0; k < 4; k++) {
    const x = W * (k + .5) / 4 + Math.sin(t * .021 + k * 2) * W * .11, y = H - 52 + Math.sin(t * .05 + k) * 9, w = t >> 1 & 1 ? 4 : 2, c = BLOOM[k][0]
    r(x - w, y - 2, w, 3, c); r(x + 1, y - 2, w, 3, c); r(x - w, y + 1, Math.max(1, w - 1), 2, c); r(x + 1, y + 1, Math.max(1, w - 1), 2, c); r(x, y - 2, 1, 5, '#1f2a52')
  }
}

/* ── ten websites: clouds ── */
function clouds(s) {
  const { r, W, H, t } = s, q = seeded(77)
  for (let k = 0; k < 9; k++) {
    const y = (k < 3 ? .03 + q() * .08 : .86 + q() * .12) * H, v = .06 + q() * .14, x = (q() * (W + 80) + t * v) % (W + 80) - 45, n = 5 + q() * 6 | 0
    for (const [dx, dy, m] of [[0, 0, n], [n, 2, n * .8], [-n, 2, n * .7], [n * 1.9, 4, n * .5], [-n * 1.7, 4, n * .45]]) disc(r, x + dx, y + dy + 2, m | 0, '#f59db4')
    for (const [dx, dy, m] of [[0, 0, n], [n, 2, n * .8], [-n, 2, n * .7], [n * 1.9, 4, n * .5], [-n * 1.7, 4, n * .45]]) disc(r, x + dx, y + dy, m | 0, '#fff4f2')
  }
}

function burstShip(s) { // coup de burst
  if (s.launch === undefined) return
  const { r, W, H, t } = s, n = t - s.launch, x = n * 3.4 - 130, y = H - 4 - Math.sin(Math.min(1, Math.max(0, (x + 130) / (W + 130))) * Math.PI) * 14
  if (x > W + 60) { s.launch = undefined; return }
  for (let k = 0; k < 12; k++) disc(r, x - 4 - k * 7, y - 8 + Math.sin(k * 1.7 + t * .6) * 5, 8 - k * .5 | 0, k % 3 ? '#ffffff' : '#fff4f2')
  const p = ship(r, x, y, t); luffy(r, p.x, p.y, null, [p.x + 20, p.y + 5])
  if (n > 14) bubble(s.g, r, W, 'coup de burst!', p.x - 40, p.y - 17)
}

/* ── me: the grand line. he punches wherever you click ── */
const SHOUTS = ['gomu gomu no... pistol!', 'pistol!', 'gatling!', 'gomu gomu no!']
function grandline(s) {
  const { r, W, H, t } = s, sea = H - 26, wide = W > 220
  const swell = (x, k) => Math.sin(x * .06 + t * .08 * (k % 2 ? 1 : -1) + k * 2) * 2.2 + Math.sin(x * .021 + k) * 1.8
  const q = seeded(19)
  for (let k = 0; k < (wide ? 6 : 3); k++) { // clouds, low so they stay off the words
    const y = H - 96 + q() * 26, n = 5 + q() * 6 | 0, x = (q() * (W + 90) + t * (.05 + q() * .1)) % (W + 90) - 45
    for (const [dx, dy, m] of [[0, 0, n], [n, 3, n * .75], [-n, 3, n * .7], [n * 1.9, 5, n * .45], [-n * 1.7, 5, n * .45]]) disc(r, x + dx, y + dy, m | 0, '#ffffff')
    r(x - n * 2, y + n * .8, n * 4.2, 3, '#d4f0ff')
  }
  if (wide) { // an island with a tree far too big for it
    const ix = W * .1 | 0
    for (let i = 0; i < 64; i++) { const h = Math.sin(i / 63 * Math.PI) * 13; r(ix - 32 + i, sea - h, 1, h + 4, '#6cc070'); r(ix - 32 + i, sea - 2, 1, 5, '#f3dca0') }
    r(ix - 3, sea - 38, 7, 28, '#8a5a34'); disc(r, ix, sea - 44, 13, '#3f9b57'); disc(r, ix - 11, sea - 38, 8, '#3f9b57'); disc(r, ix + 12, sea - 38, 8, '#3f9b57'); disc(r, ix - 4, sea - 48, 6, '#5cb86c')
  }
  for (let k = 0; k < 4; k++) { // gulls
    const x = (k * 67 + t * (.5 + k * .1)) % (W + 20) - 10, y = H - 100 + k * 9 + Math.sin(t * .08 + k) * 3, f = (t + k * 3 >> 2) & 1
    r(x - 4, y - f * 2, 4, 1, '#fff'); r(x + 1, y - f * 2, 4, 1, '#fff'); r(x - 1, y, 3, 2, '#fff'); r(x + 2, y, 1, 1, '#f08a2c')
  }
  const water = (k) => { const [h, c] = [[26, '#2f9fd0'], [18, '#2384b8'], [9, '#1a6a9c']][k]; for (let i = 0; i < W; i += 2) { const y = H - h + swell(i, k); r(i, y, 2, H - y, c); if (Math.sin(i * .06 + t * .08 * (k % 2 ? 1 : -1) + k * 2) < -.7) r(i, y, 2, 1, '#ffffff') } }
  water(0)
  // a sea king comes up for a look now and then
  s.kingAt ??= wide ? .3 : -1
  const rise = still.matches ? 0 : Math.max(0, Math.sin(t * .035)) * 40 * (s.dive > t ? 0 : 1)
  const kx = W * s.kingAt
  if (wide && rise > 2) {
    const y = sea + 14 - rise
    for (let j = 0; j < rise; j += 1) r(kx - 6 + Math.sin((j + t) * .12) * 2, y + j, 13, 1, j % 6 < 2 ? '#3c8f72' : '#4fb08d')
    r(kx - 9, y - 9, 20, 12, '#4fb08d'); r(kx + 9, y - 5, 7, 7, '#4fb08d'); r(kx + 1, y + 1, 15, 1, '#17131c'); for (const e of [4, 8, 12]) r(kx + e, y + 2, 2, 2, '#fff')
    r(kx + 2, y - 7, 4, 4, '#fff'); r(kx + 4, y - 6, 2, 2, '#17131c'); r(kx - 7, y - 14, 3, 6, '#f7d352'); r(kx + 1, y - 13, 3, 5, '#f7d352')
  }
  const sx = wide ? W * .5 - 20 : (W - 128) / 2, bob = Math.sin(t * .07) * 1.6
  const spot = ship(r, sx, H - 20 + bob, t)
  s.luffy = { x: spot.x + 14, y: spot.y + 15 }
  s.loot ??= [{ x: wide ? .86 : .12, k: 'meat' }, { x: wide ? .95 : .3, k: 'barrel' }, { x: wide ? .22 : .55, k: 'meat' }]
  for (const o of s.loot) { o.sx = o.x * W; o.sy = (o.fly ? o.sy - 3 : H - 13 + swell(o.x * W, 1)); if (o.gone > t) continue; o.fly = false; (o.k === 'meat' ? meat : barrel)(r, o.sx, o.sy) }
  water(1); water(2)
  const p = s.punch
  let hand = null
  if (p) {
    const n = p.n, reach = n < 4 ? n / 4 : n < 6 ? 1 : Math.max(0, 1 - (n - 6) / 5)
    hand = [s.luffy.x + (p.x - s.luffy.x) * reach, s.luffy.y + (p.y - s.luffy.y) * reach]
    p.n += s.dt
    if (n >= 4 && !p.landed) {
      p.landed = true
      for (const o of s.loot) if (Math.hypot(o.sx - p.x, o.sy - p.y) < 13) { o.gone = t + 50; p.got = o.k }
      if (wide && rise > 12 && Math.hypot(kx - p.x, sea + 8 - rise - p.y) < 22) { s.dive = t + 110; p.got = 'king' }
      if (p.got) { s.hits = (s.hits ?? 0) + 1; if (s.hits % 3 === 0) { found('grandline'); s.chest = t } s.say = s.hits % 3 === 0 ? { t: 'the one piece is real!', until: t + 50 } : { t: p.got === 'meat' ? 'MEAT!!' : p.got === 'king' ? 'dinner!' : 'shishishi', until: t + 26 } }
    }
    if (n >= 4 && n < 8) for (let k = 0; k < 10; k++) { const a = k / 10 * TAU, d = 5 + (n - 4) * 3; r(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 3, 2, k % 2 ? '#ffffff' : '#f7d352') }
    if (n > 11) s.punch = null
  }
  if (s.chest !== undefined && t - s.chest < 62) { // up it comes
    const n = t - s.chest, cx = sx + 58, cy = H - 34 - Math.min(1, n / 14) * 26
    for (let k = 0; k < 12; k++) { const a = k / 12 * TAU + t * .05; for (let d = 16; d < 30; d += 3) r(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2, 2, k % 2 ? '#fff6c2' : '#ffd23f') }
    r(cx - 13, cy - 2, 26, 13, '#7a4320'); r(cx - 13, cy - 13, 26, 7, '#96572b'); r(cx - 11, cy - 6, 22, 5, '#ffd23f')
    for (let k = 0; k < 7; k++) r(cx - 9 + k * 3, cy - 8 + (k * 5 + (t >> 1)) % 3, 2, 2, k % 2 ? '#fff6c2' : '#ffb52e')
    for (const q of [-13, 10]) { r(cx + q, cy - 13, 3, 7, '#f4c550'); r(cx + q, cy - 2, 3, 13, '#f4c550') } r(cx - 2, cy - 1, 5, 5, '#f4c550'); r(cx, cy + 1, 1, 2, '#17131c')
  }
  const wave = !hand && t % 90 < 24 ? [spot.x + 20 + (t >> 1 & 1) * 2, spot.y + 5] : null
  luffy(r, spot.x, spot.y, null, hand ?? wave)
  if (hand && s.punch) fist(r, hand[0] + 1, hand[1])
  if (s.say && s.say.until > t) bubble(s.g, r, W, s.say.t, spot.x - 20, spot.y - 17)
}

/* ── what happens when you click a world ── */
const TAP = {
  hollow: fire,
  ninenine: shout,
  pond: (s, x, y) => { s.fed = (s.fed ?? 0) + 1; if (s.fed % 8 === 0) { found('pond'); if (!still.matches) s.rise ??= s.t } for (let k = 0; k < 5; k++) (s.food ??= []).push({ x: x + (Math.random() - .5) * 14, y: y + (Math.random() - .5) * 10 }); s.rings?.push({ x, y, n: 0 }) },
  mine: (s, x, y) => { if (s.mole && Math.abs(x - s.mole.x) < 15 && Math.abs(y - s.mole.y) < 15) { found('mine'); s.cross = s.t + 30; for (let k = 0; k < 4; k++) burst(s, s.mole.x, s.mole.y - 4, GEM) } else burst(s, x, y, GEM) },
  road: (s, x, y) => { if (Math.abs(x - s.car) < 17 && y > s.H - 36) { found('road'); if (!still.matches && !(s.hop > s.t)) s.hop = s.t + 24 } else s.gust = 60 },
  sound: (s, x, y) => {
    if (y > s.H - 60) { // low on the left, high on the right, and no wrong notes
      const n = Math.max(0, Math.min(14, x / s.W * 15 | 0)); note(261.63 * 2 ** ([0, 2, 4, 7, 9][n % 5] / 12 + (n / 5 | 0)), .14, 1.1)
      s.keys = [{ x, t: s.t }, ...(s.keys ?? [])].slice(0, 6); if ((s.played = (s.played ?? 0) + 1) === 8) found('sound')
      return
    }
    s.ox = x; s.oy = y; s.rings.push({ n: 0, c: '#ffffff', loud: true }); s.kick = 12 },
  garden: (s, x, y) => { s.mine = [...(s.mine ?? []), { x, h: Math.max(14, Math.min(66, s.H - y)), t: s.t, c: BLOOM[(s.mine?.length ?? 0) % 5] }].slice(-40); s.sown = (s.sown ?? 0) + 1; if (s.sown === 5) found('garden') },
  clouds: (s, x, y) => { s.popped = (s.popped ?? 0) + 1; if (s.popped % 3 === 0) { found('clouds'); if (!still.matches) s.launch ??= s.t } burst(s, x, y, ['#ffffff', '#fff4f2', '#f59db4']) },
  grandline: (s, x, y) => {
    if (still.matches) { // nothing moves, so the punch just lands
      const o = s.loot.find((o) => !(o.gone > s.t) && Math.hypot(o.sx - x, o.sy - y) < 13)
      if (o) { o.gone = s.t + 50; if ((s.hits = (s.hits ?? 0) + 1) === 3) found('grandline') }
      return
    }
    if (s.punch) return; s.punch = { x, y, n: 0 }; s.say = { t: SHOUTS[(s.shout = (s.shout ?? -1) + 1) % SHOUTS.length], until: s.t + 14 }
  },
}
function burst(s, x, y, colours) { for (let k = 0; k < 22; k++) { const a = Math.random() * TAU, v = .6 + Math.random() * 2.2; (s.bits ??= []).push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, n: 0, c: colours[k % colours.length] }) } }
function extras(s) {
  s.bits = s.bits?.filter((b) => { b.x += b.vx * s.dt; b.y += b.vy * s.dt; b.vy += .14 * s.dt; s.r(b.x, b.y, 2, 2, b.c); return (b.n += s.dt) < 26 })
}

// for the parts of a scene that never move: painted once, then stamped
function once(s, paint) {
  if (s.kept?.width !== s.W || s.kept.height !== s.H) {
    const c = s.kept = document.createElement('canvas'); c.width = s.W; c.height = s.H
    const g = c.getContext('2d'); paint((x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x | 0, y | 0, Math.ceil(w), Math.ceil(h)) })
  }
  return s.kept
}

const DRAW = { pond, mine, road, sound, garden, clouds, ninenine, hollow, grandline }
const all = []

export function worlds() {
  const sections = [...document.querySelectorAll('[data-world]')]
  for (const el of sections) {
    const c = document.createElement('canvas'); c.className = 'world'; c.setAttribute('aria-hidden', 'true'); el.prepend(c)
    const g = c.getContext('2d'), name = el.dataset.world
    const before = el.previousElementSibling ?? document.querySelector('.top')
    let ink = ''
    const s = { el, g, t: 0, dt: 0, p: 0, once: (paint) => once(s, paint), every: (n) => Math.floor(s.t / n) !== Math.floor((s.t - s.dt) / n), r: (x, y, w, h, col) => { if (col !== ink) g.fillStyle = ink = col; g.fillRect(x | 0, y | 0, Math.ceil(w), Math.ceil(h)) } }
    const fit = () => {
      const px = innerWidth < 700 ? 3 : 4, W = Math.ceil(el.clientWidth / px), H = Math.ceil(el.clientHeight / px)
      if (W === s.W && H === s.H) return
      if (W !== s.W) { s.fish = null }
      s.W = c.width = W; s.H = c.height = H; s.px = px; ink = ''
      const above = getComputedStyle(before); s.from = above.getPropertyValue('--edge').trim() || above.backgroundColor
      // melt the last colour into this one, in pixels
      const seam = s.seam = document.createElement('canvas'); seam.width = W; seam.height = 10
      const m = seam.getContext('2d'); m.fillStyle = s.from
      for (let y = 0; y < 10; y++) for (let x = 0; x < W; x++) if (BAYER[(y & 3) * 4 + (x & 3)] / 16 > y / 10) m.fillRect(x, y, 1, 1)
    }
    s.draw = (dt = 0) => {
      s.dt = dt; s.t += dt
      g.clearRect(0, 0, s.W, s.H); DRAW[name](s); if (name === 'clouds') c.style.cssText = s.launch === undefined ? '' : 'z-index: 2; pointer-events: none' // the ship goes over the top
      if (name === 'pond') dragon(s); if (name === 'clouds') burstShip(s); extras(s)
      g.drawImage(s.seam, 0, 0)
    }
    const job = clock((ms) => s.draw(ms / 80), innerWidth < 700 ? 33 : 0)
    const run = () => { s.live = s.seen && !still.matches; play(job, s.live) }
    fit(); s.draw()
    new ResizeObserver(() => { fit(); s.draw() }).observe(el)
    new IntersectionObserver(([e]) => { s.seen = e.isIntersecting; run() }, { rootMargin: '-1px' }).observe(el)
    still.addEventListener('change', run)
    s.name = name; all.push(s)
    el.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('a, button, video, blockquote, img, .poster')) return
      if (getSelection && String(getSelection())) return
      const b = c.getBoundingClientRect()
      TAP[name](s, (e.clientX - b.left) / s.px, (e.clientY - b.top) / s.px)
      if (still.matches) s.draw()
    })
  }
}

export function progress() {
  for (const s of all) if (s.name === 'road' || s.name === 'garden') {
    const b = s.el.getBoundingClientRect().bottom / innerHeight, p = Math.max(0, Math.min(1, (1.45 - b) / .85))
    s.moving = p !== s.p; if (p === s.p) continue
    s.p = p; if (!s.live) s.draw()
    if (s.name === 'road') document.querySelector('#km').textContent = `${Math.round(p * 561)} km`
  }
}

export function ring(from) {
  const s = all.find((s) => s.name === 'sound'), a = s.el.getBoundingClientRect(), b = from.getBoundingClientRect()
  s.ox = (b.left + b.width / 2 - a.left) / s.px; s.oy = (b.top + b.height / 2 - a.top) / s.px
  s.rings.push({ n: 0, c: '#ffffff', loud: true }); s.kick = 16
}
