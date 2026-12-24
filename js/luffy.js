// One Piece fan art, pixel by pixel. Everything here takes r(x, y, w, h, colour).
const INK = { H: '#f4c550', h: '#d6972c', R: '#d42a2a', K: '#17131c', S: '#f6c493', s: '#d99a68', W: '#ffffff', V: '#d42a2a', v: '#a31d22', Y: '#f7d352', B: '#3d6db3', b: '#2c5190', O: '#7a4a28', x: '#c0705a' }
const FRONT = [
  '....HHHHHHHH....', '...HHHHHHHHHh...', '...HHHHHHHHhh...', '...RRRRRRRRRR...', '.HHHHHHHHHHHHhh.', 'HHHHHHHHHHHHHhhh',
  '..KKKKKKKKKKKK..', '..KKSKSSSSKSKK..', '..KSWWSSSSWWSK..', '..KSWKSSSSKWSK..', '...SxSSSSSSSS...', '...SKWWWWWWKS...', '....SKWWWWKS....', '.....SSSSSS.....',
  '...VVSSSSSSVV...', '...VVSxSSxSVV...', '...VVSSxxSSVv...', '...VVSxSSxSVv...', '...YYYYYYYYYY...', '....BBBBBBBB....', '....BBBBBBBb....', '....BBb..BBb....', '....WWW..WWW....', '.....S....S.....', '.....S....S.....', '....OOO..OOO....',
]
export const LUFFY = { w: 16, h: 26 }
// gear five: white hair, white clothes, a scarf made of cloud. every luffy on the page changes together
const WHITE = { ...INK, F: '#ffffff', V: '#ffffff', v: '#d9d2ee', B: '#ffffff', b: '#d9d2ee', Y: '#8a4fd0' }
const JOY = FRONT.map((row, j) => j < 6 || j > 9 ? row : j === 6 ? row.replaceAll('K', 'F') : row.replace(/^\.*K+/, (m) => m.replaceAll('K', 'F')).replace(/K+\.*$/, (m) => m.replaceAll('K', 'F')))
export const gear = { on: false, set(v) { gear.on = v; dispatchEvent(new Event('gear')) } }
const stamp = (r, art, x, y, ink = INK) => art.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] !== '.') r(x + i, y + j, 1, 1, ink[row[i]]) })

export function limb(r, x0, y0, x1, y1, w = 2) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)))
  for (let i = 0; i <= n; i++) r(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, w, w, i % 9 === 8 ? INK.s : INK.S)
}
export function fist(r, x, y) { r(x - 3, y - 3, 7, 6, INK.S); r(x - 3, y + 2, 7, 1, INK.s); for (let k = -1; k < 3; k += 2) r(x + k, y - 2, 1, 3, INK.s) }

// arms: each is null (at his side), or [x, y] to reach for
export function luffy(r, x, y, left = null, right = null) {
  x |= 0; y |= 0
  if (left) limb(r, x + 2, y + 15, left[0], left[1]); else { r(x + 1, y + 15, 2, 7, INK.S); r(x + 1, y + 21, 2, 1, INK.s) }
  if (gear.on) {
    stamp(r, JOY, x, y, WHITE)
    for (const [a, b, w, h] of [[-3, 9, 3, 5], [16, 9, 3, 5], [-2, 13, 20, 2], [-4, 6, 2, 4], [18, 6, 2, 4]]) { r(x + a, y + b, w, h, '#ffffff'); r(x + a, y + b + h - 1, w, 1, '#cfc4ea') }
  } else stamp(r, FRONT, x, y)
  if (right) limb(r, x + 12, y + 15, right[0], right[1]); else { r(x + 13, y + 15, 2, 7, INK.S); r(x + 13, y + 21, 2, 1, INK.s) }
}

const SKULL = ['.....HHHHHHH.....', '....HHHHHHHHH....', '....RRRRRRRRR....', '.HHHHHHHHHHHHHHH.', '....WWWWWWWWW....', '...WWWWWWWWWWW...', '...WKKKWWWKKKW...', '...WKKKWWWKKKW...', '...WWWWWKWWWWW...', '....WKWKWKWKW....', '.WW..WWWWWWW..WW.', '..WWW.......WWW..', '....WWW...WWW....', '..WWW.......WWW..', '.WW...........WW.']
export function jolly(r, x, y) {
  const dark = Object.fromEntries('HRWK'.split('').map((k) => [k, '#1a1a22']))
  for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) stamp(r, SKULL, (x | 0) + a, (y | 0) + b, dark)
  stamp(r, SKULL, x | 0, y | 0, { ...INK, W: '#ffffff', K: '#1a1a22' })
}

const CREW = [ // hair, skin, clothes, trousers, height
  ['#3f9b57', '#e0aa78', '#2f7a47', '#26262e', 10], ['#f08a2c', '#f6c493', '#4fb3d9', '#3d6db3', 9], ['#2a1c18', '#b87a4c', '#c98a3a', '#6b4a2a', 9],
  ['#f2d24a', '#f6c493', '#1d1d26', '#1d1d26', 10], ['#ef7fa6', '#9a6236', '#9a6236', '#a33b4e', 6], ['#1d1a2c', '#e6b48a', '#7b4aa0', '#7b4aa0', 10],
  ['#4bb5e8', '#e6b48a', '#d9483b', '#e6b48a', 12], ['#141218', '#f7f3e6', '#241f30', '#241f30', 12], ['#20202c', '#5c88b8', '#c9682f', '#2b3f66', 12],
]
function crewmate(r, x, y, [hair, skin, shirt, legs, h], hop) {
  const w = h > 11 ? 5 : 4; y -= hop
  const afro = hair === '#141218' ? 2 : 0
  r(x - afro, y - h - (afro ? 2 : 0), w + afro * 2, afro ? 4 : 2, hair)
  r(x, y - h + 2, w, 3, skin); r(x + 1, y - h + 3, 1, 1, '#17131c'); r(x + w - 1, y - h + 3, 1, 1, '#17131c')
  r(x, y - h + 5, w, Math.max(1, h - 8), shirt); r(x, y - 3, w, 3, legs)
}

// the ship. x, y is the waterline at the stern; it's about 118 wide and 92 tall
export function ship(r, x, y, t) {
  x |= 0; y |= 0
  const mast = (mx, h) => { r(mx, y - 22 - h, 3, h, '#7d4a27'); r(mx, y - 22 - h, 1, h, '#a0673a') }
  const sail = (sx, sy, w, h, stripe) => {
    r(sx - 3, sy - 2, w + 6, 2, '#5f361c')
    for (let j = 0; j < h; j++) {
      const puff = Math.sin(j / h * Math.PI) * 4 + Math.sin(t * .09 + j * .25) * .8
      for (let i = 0; i < w; i += 4) r(sx + i + puff, sy + j, 4, 1, stripe && (i / 4 | 0) % 2 ? '#e2504a' : i > w - 7 ? '#e6dcc2' : '#fffaf0')
    }
    r(sx - 1, sy + h, w + 4, 1, '#5f361c')
  }
  mast(x + 30, 48); mast(x + 71, 58)
  sail(x + 14, y - 64, 30, 27, true); sail(x + 48, y - 74, 46, 38, false)
  jolly(r, x + 65 + Math.sin(t * .09 + 3) * .8, y - 63)
  r(x + 67, y - 82, 11, 5, '#a0673a'); r(x + 67, y - 82, 11, 1, '#c98b4e')
  for (let i = 0; i < 15; i++) r(x + 73 - i, y - 93 + Math.sin(t * .3 + i * .5) * 1.2, 1, 8, '#1a1a22') // flag, trailing behind
  r(x + 63, y - 91, 5, 2, '#f4c550'); r(x + 64, y - 89, 4, 2, '#fbf7ea'); r(x + 73, y - 94, 1, 13, '#5f361c')
  // cabin
  r(x + 2, y - 36, 24, 15, '#fbeecb'); r(x, y - 39, 28, 4, '#d9483b'); r(x, y - 36, 28, 1, '#a33327')
  for (const k of [5, 12, 19]) { r(x + k, y - 32, 4, 5, '#6b4a2a'); r(x + k + 1, y - 31, 2, 3, '#a6e3ff') }
  CREW.forEach((c, i) => crewmate(r, x + 30 + i * 7, y - 21, c, (t + i * 5) % 34 < 3 ? 1 : 0))
  // hull
  for (let j = 0; j < 24; j++) {
    const a = j * j * .028, b = j * .55 + j * j * .012, w = 108 - a - b
    r(x + a, y - 21 + j, w, 1, j < 2 ? '#fffaf0' : j < 4 ? '#5fae4b' : j === 9 || j === 15 ? '#8a5128' : j > 17 ? '#a33327' : '#c67f3f')
    if (j > 3 && j < 18) r(x + a, y - 21 + j, 2, 1, '#e0a05c')
  }
  for (let k = 0; k < 6; k++) { r(x + 16 + k * 14, y - 11, 5, 4, '#5f361c'); r(x + 17 + k * 14, y - 10, 3, 2, '#1a1a22') }
  // the lion, mane and all
  const lx = x + 112, ly = y - 22
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; r(lx - 2 + Math.cos(a) * 9, ly - 2 + Math.sin(a) * 9, 5, 5, k % 2 ? '#f08a2c' : '#f7a93b') }
  for (let j = -8; j <= 8; j++) { const w = Math.sqrt(70 - j * j) | 0; r(lx - w, ly + j, w * 2 + 1, 1, '#ffd84f') }
  r(lx - 4, ly - 3, 2, 3, '#17131c'); r(lx + 3, ly - 3, 2, 3, '#17131c'); r(lx - 1, ly, 3, 2, '#a35a20'); r(lx - 5, ly + 2, 1, 2, '#a35a20'); r(lx + 5, ly + 2, 1, 2, '#a35a20'); r(lx - 4, ly + 3, 9, 1, '#fffaf0'); r(lx - 4, ly + 4, 9, 1, '#a35a20'); r(lx - 2, ly + 5, 5, 1, '#a35a20')
  return { x: lx - 8, y: ly - 11 - LUFFY.h } // where Luffy stands, on the lion's head
}

export function meat(r, x, y) { r(x - 7, y - 1, 15, 2, '#fffaf0'); r(x - 8, y - 2, 3, 4, '#fffaf0'); r(x + 6, y - 2, 3, 4, '#fffaf0'); r(x - 4, y - 5, 9, 10, '#a8512c'); r(x - 5, y - 3, 11, 6, '#a8512c'); r(x - 3, y - 4, 4, 3, '#d98350') }
export function barrel(r, x, y) { r(x - 5, y - 5, 10, 11, '#a0673a'); r(x - 6, y - 3, 12, 7, '#a0673a'); r(x - 6, y - 3, 12, 1, '#4a4a55'); r(x - 6, y + 3, 12, 1, '#4a4a55'); r(x - 3, y - 5, 1, 11, '#c98b4e') }

// a tiny alphabet for the speech bubbles, five pixels tall, rows split by /
const ABC = Object.fromEntries(`a .#./#.#/###/#.#/#.#
b ##./#.#/##./#.#/##.
c .##/#../#../#../.##
d ##./#.#/#.#/#.#/##.
e ###/#../##./#../###
f ###/#../##./#../#..
g .###/#.../#.##/#..#/.###
h #.#/#.#/###/#.#/#.#
i #/#/#/#/#
j ..#/..#/..#/#.#/.#.
k #..#/#.#./##../#.#./#..#
l #../#../#../#../###
m #...#/##.##/#.#.#/#...#/#...#
n #..#/##.#/#.##/#..#/#..#
o .##./#..#/#..#/#..#/.##.
p ##./#.#/##./#../#..
q .##./#..#/#..#/#.#./.#.#
r ##./#.#/##./#.#/#.#
s .##/#../.#./..#/##.
t ###/.#./.#./.#./.#.
u #..#/#..#/#..#/#..#/.##.
v #.#/#.#/#.#/#.#/.#.
w #...#/#...#/#.#.#/##.##/#...#
x #.#/#.#/.#./#.#/#.#
y #.#/#.#/.#./.#./.#.
z ###/..#/.#./#../###
! #/#/#/./#
- .../.../###/.../...
9 ###/#.#/###/..#/###
? ##./..#/.#./.../.#.
. ./././././#
, ../../../.#/#.
' #/#/././.`.split('\n').map((s) => [s[0], s.slice(2).split('/').slice(-5)]))
export const wide = (t) => [...t].reduce((n, c) => n + (ABC[c]?.[0].length ?? 2) + 1, -1)
export function write(r, line, x, y, c) {
  for (const l of line) {
    ABC[l]?.forEach((row, j) => [...row].forEach((p, i) => p === '#' && r(x + i, y + j, 1, 1, c)))
    x += (ABC[l]?.[0].length ?? 2) + 1
  }
}
export function bubble(g, r, W, text, x, y) {
  let lines = [text.toLowerCase()]
  if (wide(lines[0]) > W - 16) { // too long for a phone, so break it near the middle
    const t = lines[0], gaps = [...t].flatMap((c, i) => (c === ' ' ? [i] : [])).sort((a, b) => Math.abs(a - t.length / 2) - Math.abs(b - t.length / 2))
    if (gaps.length) lines = [t.slice(0, gaps[0]), t.slice(gaps[0] + 1)]
  }
  const w = Math.max(...lines.map(wide)) + 8, h = lines.length * 7 + 6
  const at = Math.max(2, Math.min(W - w - 2, x | 0)), top = Math.max(1, (y | 0) + 14 - h)
  r(at, top, w, h, '#17131c'); r(at + 1, top + 1, w - 2, h - 2, '#fffaf0'); r(at + 7, top + h - 1, 4, 2, '#fffaf0')
  lines.forEach((line, n) => write(r, line, at + 4, top + 4 + n * 7, '#17131c'))
}

// he hangs off the clock by one arm, and the arm stretches as you scroll
export function dangle(button) {
  const c = button.querySelector('canvas'), arm = button.querySelector('span'), g = c.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)')
  c.width = 22; c.height = 30
  const r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x | 0, y | 0, w, h) }
  const me = () => { g.clearRect(0, 0, 22, 30); luffy(r, 1, 4, null, [16, 0]); r(16, 0, 2, 5, INK.S) }
  me(); addEventListener('gear', me)
  let last = scrollY, tilt = 0, speed = 0, on = false
  const place = () => {
    const p = Math.min(1, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight))
    arm.style.height = `${24 + p * (innerHeight - 220)}px`
  }
  const swing = () => {
    speed += -tilt * .06; speed *= .9; tilt += speed
    button.style.rotate = `${tilt.toFixed(2)}deg`
    if (Math.abs(speed) + Math.abs(tilt) > .05) requestAnimationFrame(swing); else { on = false; button.style.rotate = '' }
  }
  addEventListener('scroll', () => {
    place(); const d = scrollY - last; last = scrollY
    if (still.matches) return
    speed += Math.max(-1.6, Math.min(1.6, d * .012))
    if (!on) { on = true; requestAnimationFrame(swing) }
  }, { passive: true })
  addEventListener('resize', place)
  button.addEventListener('click', () => scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' }))
  place()
}
