// Everything with wheels. x is the back bumper, y is the tarmac, and they all face right.
const K = '#0c0b18'
const wheel = (r, x, y, n = 3) => { r(x, y - n, n + 1, n, K); r(x + 1, y - n + 1, n - 1, 1, '#8a8ca6') }

const PAINT = ['#e9e4f2', '#3f7fbf', '#7b8794', '#2f8f6b', '#c9a227', '#8e4fa8']
const DRAW = {
  taxi(r, x, y) { r(x + 4, y - 7, 8, 1, '#ffc53a'); r(x + 3, y - 6, 10, 2, '#ffc53a'); r(x + 4, y - 6, 3, 2, '#9fd8e8'); r(x + 8, y - 6, 4, 2, '#9fd8e8'); r(x, y - 4, 16, 3, K); r(x + 1, y - 4, 13, 1, '#2a2940'); r(x + 15, y - 3, 1, 1, '#fff2b0'); wheel(r, x + 2, y); wheel(r, x + 10, y) },
  auto(r, x, y) { r(x + 1, y - 9, 9, 2, '#ffc53a'); r(x, y - 7, 3, 3, '#ffc53a'); r(x + 3, y - 7, 6, 3, '#4d5a74'); r(x + 9, y - 7, 1, 3, K); r(x, y - 4, 11, 3, '#1f8a4c'); r(x + 10, y - 3, 1, 1, '#fff2b0'); wheel(r, x + 1, y, 2); wheel(r, x + 8, y, 2) },
  car(r, x, y, c) { r(x + 4, y - 7, 8, 3, c); r(x + 5, y - 6, 3, 2, '#22304d'); r(x + 9, y - 6, 3, 2, '#22304d'); r(x, y - 4, 17, 3, c); r(x + 16, y - 3, 1, 1, '#fff2b0'); wheel(r, x + 2, y); wheel(r, x + 11, y) },
  bus(r, x, y) {
    r(x, y - 17, 34, 15, '#cf2f35'); r(x, y - 17, 34, 1, '#f06a5a'); r(x, y - 10, 34, 1, '#f4ead2')
    for (let k = 0; k < 6; k++) { r(x + 2 + k * 5, y - 15, 4, 4, '#ffe6a8'); if (k < 5) r(x + 2 + k * 5, y - 8, 4, 3, '#ffe6a8') }
    r(x + 28, y - 8, 4, 6, '#3a1420'); wheel(r, x + 5, y, 4); wheel(r, x + 23, y, 4)
  },
  lorry(r, x, y) {
    r(x, y - 13, 20, 11, '#e0762b'); r(x, y - 13, 20, 2, '#ffc53a'); for (let k = 0; k < 5; k++) r(x + 1 + k * 4, y - 9, 2, 3, k & 1 ? '#2f8f6b' : '#f4ead2')
    r(x + 21, y - 11, 7, 9, '#2c62b0'); r(x + 24, y - 10, 4, 3, '#bfe9ff'); r(x + 27, y - 4, 1, 1, '#fff2b0'); wheel(r, x + 3, y, 4); wheel(r, x + 12, y, 4); wheel(r, x + 22, y, 4)
  },
}
export const WIDE = { taxi: 16, auto: 11, car: 17, bus: 34, lorry: 28 }
export const TALL = { taxi: 7, auto: 9, car: 7, bus: 17, lorry: 13 }
const MIX = ['taxi', 'car', 'auto', 'taxi', 'bus', 'car', 'auto', 'taxi', 'lorry', 'car']
export const pick = (n) => ({ k: MIX[n % MIX.length], c: PAINT[n * 7 % PAINT.length] })
export function vehicle(r, v, x, y, braking) {
  DRAW[v.k](r, x, y, v.c)
  r(x - (braking ? 1 : 0), y - 4, braking ? 2 : 1, 2, braking ? '#ff3b30' : '#a3242b')
}

// a red roadster. lean tips the nose up (+) or down (-)
const ROADSTER = ['...........KKKKKK..............', '........KKKwwwwwwKK............', '....RRRRKwwwwwwwwwwKRR.........', '.RRRRRRRRRRRRRRRRRRRRRRRRRR....', 'rhhhhhhhhhhhhhhhhhhhhhhhhhhhRL.', 'rRRoooRRRRRRRRRRRRRRRRoooRRRRRR', '.RoOOOoRRRRRRRRRRRRRRoOOOoRRRd.', '..oOOOo..............oOOOo.....', '...ooo................ooo......']
const RED = { K: '#17131c', w: '#8fd6f2', R: '#e0182d', h: '#ff5a5f', r: '#ff9a8a', L: '#ffffff', o: K, O: '#aab0c8', d: '#8c0f1e' }
export function roadster(r, x, y, lean = 0) {
  ROADSTER.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] !== '.') r(x + i, Math.round(y - 9 + j - (i - 15) * lean), 1, 1, RED[row[i]]) })
}

// leclerc's ferrari, number 16
export function ferrari(r, x, y, t) {
  const F = '#e8121d', D = '#9c0a14', W = '#ffffff'
  r(x, y - 12, 7, 2, F); r(x, y - 12, 7, 1, '#ff5b52'); r(x, y - 10, 2, 5, D); r(x + 4, y - 10, 1, 4, K) // rear wing
  r(x + 14, y - 11, 5, 2, F); r(x + 18, y - 11, 1, 2, K) // airbox
  r(x + 9, y - 9, 12, 1, F); r(x + 7, y - 8, 15, 1, F); r(x + 5, y - 7, 19, 1, F); r(x + 4, y - 6, 28, 1, F); r(x + 4, y - 5, 34, 1, F); r(x + 5, y - 4, 35, 1, F); r(x + 24, y - 6, 8, 1, '#ff5b52')
  r(x + 8, y - 3, 26, 1, D); r(x + 8, y - 2, 27, 1, K)
  r(x + 20, y - 10, 4, 3, W); r(x + 20, y - 10, 4, 1, F); r(x + 22, y - 9, 2, 1, K) // his helmet
  r(x + 19, y - 11, 6, 1, K); r(x + 25, y - 10, 1, 3, K) // halo
  r(x + 10, y - 8, 1, 5, W); r(x + 12, y - 8, 3, 1, W); r(x + 12, y - 8, 1, 5, W); r(x + 12, y - 6, 3, 1, W); r(x + 14, y - 6, 1, 3, W); r(x + 12, y - 4, 3, 1, W) // 16
  r(x + 17, y - 6, 2, 2, '#ffd400')
  r(x + 36, y - 2, 8, 1, F); r(x + 42, y - 4, 2, 3, D); r(x + 36, y - 3, 3, 1, W)
  for (const w of [2, 29]) { // soft tyres
    r(x + w + 1, y - 7, 5, 7, K); r(x + w, y - 6, 7, 5, K); r(x + w + 2, y - 6, 3, 1, '#ff2b2b'); r(x + w + 2, y - 2, 3, 1, '#ff2b2b'); r(x + w + 1, y - 5, 1, 3, '#ff2b2b'); r(x + w + 5, y - 5, 1, 3, '#ff2b2b')
    r(x + w + 2 + (t & 1), y - 5 + (t >> 1 & 1), 2, 2, '#c8ccdc')
  }
  if (t & 2) r(x, y - 5, 1, 2, '#ff2b2b')
}
