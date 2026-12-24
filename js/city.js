// Mumbai, drawn by hand-ish in fat pixels. Used twice: sunset at the top, sunrise at the bottom.
import { luffy, bubble, gear } from './luffy.js'
import { found } from './secrets.js'
import { clock, play } from './clock.js'
import { vehicle, pick, roadster, ferrari, WIDE, TALL } from './cars.js'

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const SKY = {
  dusk: ['#17153f', '#241b52', '#3b2263', '#5f2b6d', '#8f376b', '#c44b5c', '#ec7147', '#ffa14e', '#ffd07a'],
  dawn: ['#12173a', '#1c2452', '#33356f', '#5b4a86', '#92608f', '#cf7f8e', '#f3a88c', '#ffd2a0', '#fff0c9'],
}
const LOOK = {
  dusk: { walls: ['#35214f', '#46294f', '#2a1f47', '#54304a', '#2d2856'], rim: '#e0704a', far: '#7a3560', dark: '#1d1638', sea: '#4a2a5c', shine: '#ffb866', sun: '#ffe3a0', off: '#22193c', lit: .42 },
  dawn: { walls: ['#3d3a63', '#4b4169', '#34345c', '#574767', '#393f6b'], rim: '#ffc09a', far: '#a06d8d', dark: '#24264a', sea: '#66598a', shine: '#ffe0b0', sun: '#fff8dc', off: '#292a4e', lit: .04 },
}
const GLOW = ['#ffd27a', '#ffb056', '#d9f1ff', '#ffe6a8']
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const seeded = (s) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296

export function city(canvas, mode) {
  const look = LOOK[mode], g = canvas.getContext('2d')
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const base = document.createElement('canvas'), b = base.getContext('2d')
  let roof, pokes = 0, hey = 0, W, H, px, horizon, wall, road, windows, mine, small, lamps, cars, birds, folk, traffic, V, cam = 0, say, tick = 0, beat = 0, fly = null, puffs = [], f1 = null
  let seen = false, lag = 0, pan = 0, slide = 0, late = 0 // lag: how far we are into the next beat, 0 to 1

  let ink = ''
  const dot = (c, x, y, w, h, col) => { if (c !== g) c.fillStyle = col; else if (col !== ink) g.fillStyle = ink = col; c.fillRect(x | 0, y | 0, w, h) }
  const line = (c, x0, y0, x1, y1, col) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0
    for (let i = 0; i <= n; i++) dot(c, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, 1, 1, col)
  }

  function sky() {
    const cols = SKY[mode].map(rgb), im = b.createImageData(W, H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = Math.min(1, y / horizon) ** 1.25 * (cols.length - 1)
      const k = Math.min(cols.length - 1, Math.floor(v + (BAYER[(y & 3) * 4 + (x & 3)] + .5) / 16))
      const p = (y * W + x) * 4
      im.data.set(cols[k], p); im.data[p + 3] = 255
    }
    b.putImageData(im, 0, 0)
  }

  function sun() {
    const cx = W * .76 | 0, cy = horizon - (mode === 'dusk' ? 5 : 9), r = Math.min(19, W * .09) | 0
    for (let y = -r; y <= r; y++) if (cy + y < horizon) {
      const w = Math.sqrt(r * r - y * y) | 0
      dot(b, cx - w, cy + y, w * 2 + 1, 1, look.sun)
    }
    return cx
  }

  function bridge() {
    const deck = horizon - 11, from = W * (small ? .37 : .43) | 0
    const spans = mode === 'dawn' ? [.5, .62, .76, .9] : W > 220 ? [.6, .87] : [.72]
    for (let x = from; x < W; x += small ? 26 : 13) dot(b, x, deck, 2, horizon - deck + 3, look.dark)
    for (const s of spans) {
      const x = W * s | 0, top = deck - Math.min(56, H * .27 | 0)
      const reach = W > 220 ? Math.min(46, W * .16) : W * .26, step = small ? 3 : 1
      for (let k = 1; k <= 9; k += step) {
        const y = top + 3 + k * 1.6, d = reach * (10 - k) / 9
        line(b, x, y, x - d, deck, look.dark); line(b, x, y, x + d, deck, look.dark)
      }
      const fork = top + (deck - top) * .42
      dot(b, x - 1, top, 3, fork - top, look.dark)
      line(b, x - 1, fork, x - 6, horizon + 3, look.dark); line(b, x, fork, x - 5, horizon + 3, look.dark)
      line(b, x + 1, fork, x + 6, horizon + 3, look.dark); line(b, x, fork, x + 5, horizon + 3, look.dark)
      dot(b, x, top - 2, 1, 2, '#ff5a4a')
    }
    dot(b, from, deck, W - from, 2, look.dark)
    return { y: deck - 1, from }
  }

  function tower(x, w, h, r, i) {
    const y = wall - h, col = look.walls[i % look.walls.length]
    dot(b, x, y, w, h, col); dot(b, x + w - 1, y, 1, h, look.rim); dot(b, x, y, w, 1, look.rim)
    const balcony = r() < .45 && !small, dx = small ? 7 : 5, dy = small ? 10 : 6 // phones get bigger gaps and bare roofs
    const special = !mine && x > W * .06 && h > 34 && w > 17
    if (special) mine = { x: x + (w - 11 >> 1), y: y + 6, w: 11, h: 9, on: true, me: true }
    for (let wy = y + 5; wy < wall - 6; wy += dy) {
      if (balcony) dot(b, x + 1, wy + 4, w - 2, 1, look.dark)
      for (let wx = x + 3; wx < x + w - 4; wx += dx) {
        if (special && wy < mine.y + 11) continue
        dot(b, wx, wy, 2, 3, look.off) // dark ones are part of the wall
        windows.push({ x: wx, y: wy, w: 2, h: 3, on: r() < look.lit, col: GLOW[r() * 4 | 0] })
        if (r() < .13 && !small) dot(b, wx - 1, wy + 3, 3, 2, '#8b86a5')
      }
    }
    if (small) return
    const top = r()
    if (top < .5) { // the black water tank every roof here has
      const tx = x + 2 + r() * (w - 11) | 0
      dot(b, tx, y - 6, 6, 4, '#0f0d1e'); dot(b, tx + 1, y - 7, 4, 1, '#0f0d1e'); dot(b, tx, y - 2, 1, 2, '#0f0d1e'); dot(b, tx + 5, y - 2, 1, 2, '#0f0d1e')
    } else if (top < .78) { // washing
      dot(b, x + 2, y - 5, 1, 5, look.dark); dot(b, x + w - 4, y - 5, 1, 5, look.dark); dot(b, x + 2, y - 5, w - 5, 1, look.dark)
      const cl = ['#ffc53a', '#e8505b', '#6fc7c0', '#f4ead2']
      for (let c = x + 4, k = 0; c < x + w - 6; c += 4, k++) dot(b, c, y - 4, 2, 2 + (k & 1), cl[k & 3])
    } else { dot(b, x + (w >> 1), y - 9, 1, 9, look.dark); dot(b, x + (w >> 1) - 2, y - 8, 5, 1, look.dark); dot(b, x + (w >> 1) - 1, y - 6, 3, 1, look.dark) }
  }

  function palm(x, h) {
    for (let i = 0; i < h; i++) dot(b, x + Math.sin(i / h * 1.4) * 4, wall - i, 2, 1, '#120f22')
    const cx = x + 4, cy = wall - h
    for (const [dx, dy] of [[-10, 3], [-8, -3], [-3, -7], [4, -7], [9, -3], [11, 3], [-6, 6], [7, 6]])
      for (let t = 0; t <= 1; t += .07) dot(b, cx + dx * t, cy + dy * t + t * t * 4, t < .7 ? 2 : 1, 1, '#120f22')
  }

  function build() {
    const box = canvas.getBoundingClientRect()
    px = innerWidth < 700 ? 3 : 4
    V = canvas.width = Math.ceil(box.width / px)
    small = V <= 220
    // at sunrise the city is a long loop and the camera drives round it
    W = base.width = mode === 'dawn' ? Math.max(960, Math.round(V * .75) * 4) : V
    H = canvas.height = base.height = Math.ceil(box.height / px)
    road = H - 27; wall = H - 33; horizon = H - 58
    windows = []; mine = null; say = null; ink = ''; lag = 0
    const r = seeded(mode === 'dusk' ? 77 : 77)
    sky(); const cx = sun()
    for (let x = W * (small ? .3 : .4) | 0; x < W;) { const w = (3 + r() * 9) * (small ? 2 : 1) | 0, h = (2 + r() * 10) * (small ? .6 : 1) | 0; dot(b, x, horizon - h, w, h, look.far); x += w }
    dot(b, 0, horizon, W, wall - horizon, look.sea)
    const deck = bridge()
    cars = Array.from({ length: 5 }, (_, i) => ({ x: deck.from + r() * (W - deck.from), y: deck.y, v: i % 2 ? .5 : -.4, from: deck.from }))
    const tall = Math.min(100, H * .46)
    let x = -4, i = 0
    const end = W * (W > 220 ? .4 : .5)
    if (small && mode === 'dusk') { // a short one, and the one luffy's on
      const w = W * .2 | 0, at = W * .15 | 0
      const text = Math.max(0, ...[...canvas.parentElement.querySelectorAll('a')].map((e) => e.getBoundingClientRect().bottom - box.top)) / px
      const h = Math.max(35, Math.min(tall * .8, wall - text - 32)) | 0 // his hat stays under the links
      tower(-4, at + 2, Math.min(tall * .48, h * .7) | 0, r, 0); tower(at, w, h, r, 2); roof = { x: at + (w - 16 >> 1), y: wall - h - 26, w, h }
    } else while (x < end) {
      const w = (small ? 24 : 14) + r() * 13 | 0, near = 1 - Math.max(0, x / end) * .55
      const th = tall * near * (.62 + r() * .38) | 0
      tower(x, w, th, r, i++); if (x + w < end + 14 && x > 0) roof = { x: x + (w - 16 >> 1), y: wall - th - 26, w, h: th }
      x += w + (small ? 8 + r() * 18 | 0 : r() < .3 ? 2 : 0)
    }
    if (V > 220) palm(end + 7 | 0, 27); if (W > 220) { palm(end + 25 | 0, 20); palm(W * .95 | 0, 24) }
    dot(b, 0, wall, W, 2, '#8d7a96'); dot(b, 0, wall + 2, W, 4, '#3a3155')
    dot(b, 0, road, W, H - road, '#191a38')
    for (let k = 4; k < W; k += 14) dot(b, k, H - 14, 6, 1, '#8d8ab0')
    if (mode === 'dawn') for (let k = 0; k < W; k += 8) { dot(b, k, road - 1, 4, 2, '#e8303a'); dot(b, k + 4, road - 1, 4, 2, '#fff4ec') }
    lamps = []; for (let k = small ? V * .4 | 0 : 12; k < W; k += small ? 70 : 27) { lamps.push(k); dot(b, k, wall - 14, 1, 14, '#120f22') }
    folk = []; for (let k = W * .47 | 0; k < W - 6; k += (small ? 60 : 9) + r() * 26 | 0) folk.push([k, r() < .55, ['#120f22', '#e8505b', '#2c6f79', '#120f22'][r() * 4 | 0]])
    birds = Array.from({ length: small ? 3 : 7 }, () => ({ x: r() * W, y: H * .24 + r() * H * .2, v: .25 + r() * .3, f: r() * 6 | 0 }))
    fleet()
    canvas.sunx = cx
  }

  const LANE = () => [H - 16, H - 3]
  function fleet() {
    traffic = []; puffs = []
    if (mode === 'dawn') { // two lanes of early morning, with gaps just big enough
      const packs = Math.round(W / 215 / 2) * 2, each = W / packs // knots of traffic, left lane then right, so there's always a way past
      for (let p = 0, n = 0; p < packs; p++) for (let x = p * each, end = x + each - (V > 220 ? 78 : 135); ; n++) { const v = { ...pick(n), lane: p % 2, x, v: .8 }; if (x > p * each && x + WIDE[v.k] > end) break; traffic.push(v); x += WIDE[v.k] + 5 }
      const p0 = Math.round(packs * .7); f1 = { x: p0 * each, v: 6, lane: 1 - p0 % 2 }; f1.y = LANE()[f1.lane]; cam = f1.x - V * .36
    } else { // one very stuck jam
      const from = W > 220 ? W * .2 : W * .33, to = W > 220 ? W * .83 : W * .84
      for (const lane of W > 220 ? [0, 1] : [1]) for (let x = from + lane * 5, n = lane * 4 + 1; ; n++) { const v = { ...pick(n), lane, x, v: 0 }; if (x + WIDE[v.k] > to) break; traffic.push(v); x += WIDE[v.k] + 3 }
      const last = traffic.filter((v) => v.lane), end = last.at(-1)
      fly = { n: 62, from: Math.max(-8, from - 40), to: end.x + WIDE[end.k] + 9 }
    }
  }

  // the roadster: drive up, see the jam, leave the ground
  const RUN = 26, AIR = 78, OUT = 40, WAIT = 70
  function roadsterAt(more = 0) {
    const n = fly.n + more, ground = H - 3
    if (n < RUN) { const u = n / RUN; return { x: fly.from - 90 * (1 - u) ** 1.6, y: ground, lean: 0 } }
    if (n < RUN + AIR) {
      const u = (n - RUN) / AIR, e = u * u * (3 - 2 * u) * .4 + u * .6, high = Math.min(74, H * .36)
      return { x: fly.from + (fly.to - fly.from) * e, y: ground - Math.sin(u * Math.PI) ** .8 * high, lean: Math.cos(u * Math.PI) * .3, air: true, u }
    }
    const m = n - RUN - AIR
    return { x: fly.to + m * 2 + m * m * .22, y: ground - (m < 7 ? Math.sin(m / 7 * Math.PI) * 3 : 0), lean: m < 6 ? -.06 : 0, m }
  }
  const puff = (x, y, vx, vy, life, cols) => puffs.push({ x, y, vx, vy, n: 0, life, cols })
  const ICE = ['#ffffff', '#bff1ff', '#7fc9ee', '#8d7fb8'], DUST = ['#e8dcf2', '#a99abf', '#6d6a8c'], SPARK = ['#fff6c2', '#ffc53a', '#ff7a2f']
  function drive() {
    puffs = puffs.filter((p) => { p.x += p.vx; p.y += p.vy; return ++p.n < p.life })
    if (fly) {
      if (++fly.n > RUN + AIR + OUT + WAIT) fly.n = 0
      const c = roadsterAt(), R = Math.random
      if (fly.n > RUN - 7 && fly.n < RUN) for (let k = 0; k < 5; k++) puff(c.x + 4 + R() * 24, c.y - 1, (R() - .5) * 3, -R() * .5, 12, DUST)
      if (c.air && c.u < .93) { // cold gas thrusters: back and belly
        const hard = c.u < .5 ? 5 : 3
        for (let k = 0; k < hard; k++) { puff(c.x - 1, c.y - 4 + 15 * c.lean + R() * 2, -3 - R() * 2.5, 1 + R(), 11, ICE); for (const at of [5, 24]) puff(c.x + at + R() * 2, c.y - (at - 15) * c.lean, (R() - .5) * 1.2 - .5, 2.2 + R() * 1.8, 10, ICE) }
      }
      if (c.m === 0) for (let k = 0; k < 26; k++) puff(c.x + R() * 30, c.y - 1, (R() - .5) * 5, -R() * 1.2, 14, DUST)
      if (fly.n === RUN + 30) { const v = traffic.filter((v) => v.lane && v.k === 'taxi').at(-1) ?? traffic[0]; honk(v, 'arre bhai!', 34) }
    }
    if (f1) {
      for (const v of traffic) v.x = (v.x + v.v) % W
      const ahead = (v) => (v.x - f1.x + W * 1.5) % W - W / 2 // how far in front, round the loop
      const clear = (lane, near, far) => !traffic.some((v) => v.lane === lane && ahead(v) > near - WIDE[v.k] && ahead(v) < far)
      const other = 1 - f1.lane
      let want = f1.push > beat ? 9 : 6.4
      if (!clear(f1.lane, 40, 104) && clear(other, -3, 62)) { f1.lane = other; for (let k = 0; k < 7; k++) puff(f1.x + 4 + Math.random() * 6, f1.y - 1, 1 + Math.random() * 2, -Math.random() * .6, 12, DUST) }
      else if (!clear(f1.lane, 40, 62)) want = .8
      f1.v += (want - f1.v) * (want < f1.v ? .3 : .12)
      const to = LANE()[f1.lane]; f1.y += slide = Math.sign(to - f1.y) * Math.min(1.7, Math.abs(to - f1.y))
      f1.x += f1.v
      if (f1.x > W) { f1.x -= W; cam -= W; for (const p of puffs) p.x -= W }
      const lead = V * (.3 + f1.v * .018); cam += pan = f1.v + (f1.x - lead - cam - f1.v) * .09
      if (f1.v > 4) for (let k = 0; k < 2; k++) puff(f1.x + 8, f1.y - 1, f1.v - 4 - Math.random() * 3, -Math.random() * 1.3, 9, SPARK)
      if (V > 220) for (const v of traffic) { const d = ahead(v); if (d < -30 && d > -38 && v.passed !== (beat / 90 | 0) && beat - (f1.said ?? -200) > 130) { f1.said = beat; v.passed = beat / 90 | 0; honk(v, ['arre!', 'oi!!', 'was that leclerc?'][(f1.k = (f1.k ?? -1) + 1) % 3], 22) } }
    }
  }
  const honk = (v, t, long) => { v.hop = tick + 8; say = { t, x: () => v.x, y: LANE()[v.lane] - TALL[v.k] - 17, until: tick + long } }

  function street() {
    const r = (x, y, w, h, col) => dot(g, x, y, w, h, col), rows = LANE()
    const smoke = () => { for (const p of puffs) { const z = 1 + p.n / p.life * 3; dot(g, p.x + p.vx * lag - z / 2, p.y + p.vy * lag - z / 2, Math.ceil(z), Math.ceil(z), p.cols[p.n / p.life * p.cols.length | 0]) } }
    const eye = cam + pan * lag, fx = f1 ? Math.round(eye) + Math.round(f1.x + f1.v * lag - eye) : 0, fy = f1 ? f1.y + (Math.abs(LANE()[f1.lane] - f1.y) > .1 ? slide * lag : 0) : 0
    const racer = () => {
      for (let k = 0; k < 7 && f1.v > 3; k++) { const w = 10 + (k * 13 + beat * 5) % 26; dot(g, fx - w - 3 - k * 3, fy - 11 + k * 1.6, w, 1, k & 1 ? '#ff6a5c' : '#ffd9cf') } // speed
      smoke(); ferrari(r, fx | 0, fy | 0, beat)
    }
    for (const lane of [0, 1]) {
      if (f1 && lane === 1 && f1.y < rows[1] - 6) racer()
      for (const v of traffic) if (v.lane === lane) for (const x of f1 ? [v.x + v.v * lag, v.x + v.v * lag - W] : [v.x]) if (x > -40) vehicle(r, v, x | 0, rows[lane] - (v.hop > tick ? tick & 1 : 0), !f1)
    }
    if (f1 && f1.y >= rows[1] - 6) racer()
    if (fly) {
      const c = roadsterAt(lag); if (c.air) { const n = 30 - (H - 3 - c.y) * .25; g.globalAlpha = .4; dot(g, c.x + 15 - n / 2, H - 2, n, 1, '#0c0b18'); g.globalAlpha = 1 }
      smoke(); if (c.x < W + 5) roadster(r, c.x | 0, c.y | 0, c.lean)
    }
  }

  // a dolphin, bent along the curve of its own jump
  const LEAP = 38, REST = 150
  let fin = { n: 17 }
  const THICK = [.5, .8, 1.2, 2.2, 2.8, 3.1, 3.3, 3.3, 3.2, 3, 2.7, 2.4, 2, 1.6, 1.3, 1, .8, .6]
  function dolphin() {
    if (mode !== 'dusk' || fin.n > LEAP) return
    const big = W > 220, long = big ? 58 : 40, high = big ? 27 : 23, from = fin.x ?? W * (big ? .68 : .56), sea = wall - 9
    const at = (u) => [from + u * long, sea + 7 - high * 4 * u * (1 - u)]
    const head = (fin.n + lag) / LEAP * 1.6 - .1, gap = 1.35 / long
    const pt = (x, y, w, h, c) => { for (let j = 0; j < h; j++) if ((y | 0) + j < sea) dot(g, x, (y | 0) + j, w, 1, c) } // hidden once it's under
    const blob = (x, y, n, c) => { for (let j = -Math.ceil(n); j <= n; j++) { const w = Math.sqrt(Math.max(0, n * n - j * j)); pt(x - w, y + j, Math.max(1, Math.round(w * 2)), 1, c) } }
    const body = THICK.map((n, i) => { const u = head - i * gap, [x, y] = at(u), [x2, y2] = at(u + .01), d = Math.hypot(x2 - x, y2 - y); return { n, x, y, tx: (x2 - x) / d, ty: (y2 - y) / d } })
    const off = (b, along, up) => [b.x + b.tx * along + b.ty * up, b.y + b.ty * along - b.tx * up]
    const tail = body.at(-1)
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) blob(...off(tail, -k * .8, s * k * .8), .9, '#4d7fc4') // flukes
    for (let k = 0; k < 5; k++) blob(...off(body[8], -k * .9, 3 + k * .8), 1.5 - k * .22, '#4d7fc4') // back fin
    for (const b of body) blob(b.x, b.y, b.n, '#6fa8ea')
    for (const b of body.slice(1, 14)) blob(...off(b, 0, -b.n * .5), b.n * .55, '#eef7ff')
    for (let k = 0; k < 4; k++) blob(...off(body[6], -k * .9, -2.4 - k * .8), 1, '#4d7fc4') // flipper
    pt(...off(body[4], 0, .9), 1, 1, '#0c0b18')
    if (tick & 1) pt(...off(tail, -3, 1), 1, 2, '#d9f1ff')
  }
  function swim() {
    if (mode !== 'dusk') return
    if (++fin.n > LEAP + REST) fin = { n: 0 }
    const big = W > 220, long = big ? 58 : 40, x = fin.x ?? W * (big ? .68 : .56)
    const splash = (at, many) => { for (let k = 0; k < many; k++) drops.push({ x: at + (Math.random() - .5) * 8, y: wall - 10, vx: (Math.random() - .5) * 1.6, vy: -.6 - Math.random() * 1.5 }) }
    if (fin.n === 4 || fin.n === 7) splash(x + long * .08, 9)
    if (fin.n === 25 || fin.n === 28 || fin.n === 31) splash(x + long * .93, 9)
    drops = drops.filter((d) => { d.x += d.vx; d.y += d.vy; d.vy += .13; return d.y < wall - 9 })
  }
  let drops = []

  function rooftop() { // guess who climbed up
    if (!roof) return
    dot(g, roof.x + 1, roof.y + 26, 14, 1, look.dark)
    const up = hey > tick || tick % 70 < 18
    luffy((x, y, w, h, col) => dot(g, x, y, w, h, col), roof.x, roof.y, null, up ? [roof.x + 18 + (tick >> 1 & 1) * 2, roof.y + 5] : null)
    if (hey > tick) bubble(g, (x, y, w, h, col) => dot(g, x, y, w, h, col), W, gear.on ? 'ahahahaha!' : pokes > 1 ? ['oi!', 'five more minutes', 'my heart...'][Math.min(2, pokes - 2)] : "i'm gonna be king of the pirates!", roof.x - 40, roof.y - 17)
  }

  function drawMine() {
    const m = mine; if (!m) return
    dot(g, m.x - 1, m.y - 1, m.w + 2, m.h + 2, '#0f0d1e')
    dot(g, m.x, m.y, m.w, m.h, m.on ? (tick % 23 < 2 ? '#7fe0c8' : '#8ff0d6') : look.off)
    if (!m.on) return
    dot(g, m.x + 2, m.y + 3, 7, 1, '#e2b04a'); dot(g, m.x + 4, m.y + 1, 3, 2, '#e2b04a'); dot(g, m.x + 4, m.y + 2, 3, 1, '#d23c3c') // the hat
    dot(g, m.x + 4, m.y + 4, 3, 2, '#8a5a3c'); dot(g, m.x + 4, m.y + 4, 3, 1, '#0f0d1e')
    dot(g, m.x + 3, m.y + 6, 5, 3, '#241b52'); dot(g, m.x + 7 + (tick >> 1 & 1), m.y + 7, 2, 1, '#8a5a3c')
  }

  function frame() {
    if (mode !== 'dawn') return scene()
    const at = Math.round(cam + pan * lag)
    for (const off of [-W, 0, W]) if (off - at < V && off - at + W > 0) { g.setTransform(1, 0, 0, 1, off - at, 0); left = at - off; scene() }
    g.setTransform(1, 0, 0, 1, 0, 0)
  }
  let left = 0
  function scene() {
    const inView = (x) => mode !== 'dawn' || (x > left - 60 && x < left + V + 20)
    g.drawImage(base, 0, 0)
    for (const c of cars) dot(g, c.x + c.v * (tick * 2 === beat ? lag : 1 + lag) / 2, c.y, 2, 1, c.v > 0 ? '#ffe9b0' : '#ff6a55')
    for (let y = horizon + 1; y < wall - 1; y += 2) { // the sun on the water
      const d = (y - horizon) / (wall - horizon), w = 5 + d * 24
      for (let k = 0; k < 4; k++) {
        const s = Math.sin(y * 12.9 + k * 78.2 + (tick >> 2) * 1.7)
        dot(g, canvas.sunx + s * w, y, 2 + (1 - d) * 6, 1, look.shine)
      }
      const q = (y * 37 + (tick >> 3) * 5) % W; if (q > W * .42) dot(g, q, y, 6, 1, look.far)
    }
    dolphin(); for (const d of drops) dot(g, d.x + d.vx * lag, d.y + d.vy * lag, 1, 1, '#d9f1ff')
    for (const w of windows) if (w.on && inView(w.x)) dot(g, w.x, w.y, w.w, w.h, w.col)
    drawMine(); rooftop()
    for (const [x, pair, col] of folk) if (inView(x)) {
      dot(g, x, wall - 4, 2, 4, col); dot(g, x, wall - 6, 2, 2, '#120f22')
      if (pair) { dot(g, x + 3, wall - 4, 2, 4, '#120f22'); dot(g, x + 3, wall - 6, 2, 2, '#120f22') }
    }
    if (mode === 'dusk') for (const k of lamps) {
      g.globalAlpha = .28; dot(g, k - 2, wall - 17, 5, 5, '#ffd27a'); g.globalAlpha = 1
      dot(g, k - 1, wall - 16, 3, 2, '#ffe6a8'); g.globalAlpha = .2; dot(g, k - 4, road, 9, 3, '#ffd27a'); g.globalAlpha = 1
    }
    for (const q of birds) { const u = (q.f + (tick >> 1)) % 6 < 3; dot(g, q.x, q.y, 1, 1, '#120f22'); dot(g, q.x - 1, q.y + (u ? -1 : 0), 1, 1, '#120f22'); dot(g, q.x + 1, q.y + (u ? -1 : 0), 1, 1, '#120f22') }
    street()
    if (say) {
      bubble(g, (x, y, w, h, col) => dot(g, x, y, w, h, col), W, say.t, say.x() | 0, say.y | 0)
    }
  }

  function step() { // wheels move every beat, everything else every other
    beat++; drive(); swim()
    if (beat & 1) return
    tick++; if (say && tick > say.until) say = null
    for (const c of cars) { c.x += c.v; if (c.x > W) c.x = c.from; if (c.x < c.from) c.x = W }
    for (const q of birds) { q.x += q.v; if (q.x > W + 4) q.x = -4 }
    if (mode === 'dusk' && tick % 14 === 0) { const w = windows[Math.random() * windows.length | 0]; if (w && !w.held) w.on = Math.random() < .6 }
  }
  const job = clock((ms) => {
    late += ms; while (late >= 40) { late -= 40; step() }
    lag = late / 40; frame()
  })
  const run = () => { const on = seen && !still.matches; play(job, on); if (!on) { lag = 0; frame() } }

  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect(), x = ((e.clientX - r.left) / px + (mode === 'dawn' ? Math.round(cam) : 0) + W) % W, y = (e.clientY - r.top) / px
    const hit = traffic.findLast((v) => x > v.x - 2 && x < v.x + WIDE[v.k] + 2 && y < LANE()[v.lane] + 2 && y > LANE()[v.lane] - TALL[v.k] - 2)
    if (f1 && Math.abs(x - f1.x - 20) < 26 && y > H - 32) { f1.push = beat + 60; found('dawn'); say = { t: 'forza!!', x: () => f1.x + 6, y: H - 45, until: tick + 22 } }
    else if (mode === 'dusk' && y > horizon - 4 && y < wall && x > W * .44) { if (fin.n > LEAP) { const long = W > 220 ? 58 : 40; fin = { n: 0, x: Math.max(W * .43, Math.min(W - long - 4, x - long / 2)) } } }
    else if (hit) honk(hit, 'horn ok please', 26)
    else if (fly && y > road && fly.n > RUN + AIR + 20) fly.n = 0
    else if (roof && x > roof.x - 2 && x < roof.x + 20 && y > roof.y - 2 && y < roof.y + 27) { hey = tick + 34; if (++pokes === 5) { pokes = 0; gear.set(!gear.on); found('roof') } }
    else if (mine && x > mine.x - 2 && x < mine.x + 13 && y > mine.y - 2 && y < mine.y + 11) {
      mine.on = !mine.on; say = { t: mine.on ? 'ok one more commit' : 'fine, goodnight', x: () => mine.x - 4, y: mine.y - 17, until: tick + 30 }
    } else {
      const w = windows.find((w) => Math.abs(w.x + 1 - x) < 3 && Math.abs(w.y + 1 - y) < 3.5)
      if (w) { w.on = !w.on; w.held = true }
    }
    frame()
  })
  build(); frame()
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; run() }, { rootMargin: '-1px' }).observe(canvas)
  still.addEventListener('change', run)
  let width = innerWidth
  addEventListener('resize', () => { if (Math.abs(innerWidth - width) < 2) return; width = innerWidth; build(); frame() })
  document.fonts?.load('10px "Jersey 10"')
}
