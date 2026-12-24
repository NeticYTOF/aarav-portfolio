// The local train between the projects.
import { clock, play } from './clock.js'
const still = matchMedia('(prefers-reduced-motion: reduce)')
const get = (id) => document.querySelector(id)
const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647

function pen(canvas, px) {
  const g = canvas.getContext('2d')
  const fit = () => { const w = Math.ceil(canvas.clientWidth / px), h = Math.ceil(canvas.clientHeight / px); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h } else g.clearRect(0, 0, w, h) }
  fit()
  return { g, fit, r: (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x | 0, y | 0, w, h) } }
}

function whileSeen(canvas, draw, ms) {
  let t = 0, seen = false
  const job = clock((gone) => draw(t += gone / ms)), run = () => play(job, seen && !still.matches)
  draw(0)
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; run() }, { rootMargin: '-1px' }).observe(canvas)
  still.addEventListener('change', run)
  addEventListener('resize', () => draw(t))
}

export function train() {
  const c = get('#train'), p = pen(c, 4)
  const coach = (x, first, r) => {
    const y = 14
    p.r(x, y, 74, 21, '#ece6f7'); p.r(x, y, 74, 2, '#b9b0d8'); p.r(x, y + 13, 74, 5, '#7b3fa0'); p.r(x, y + 18, 74, 1, '#ffc53a')
    p.r(x + 2, y + 21, 70, 2, '#26233f')
    for (const w of [8, 16, 54, 62]) p.r(x + w, y + 23, 4, 3, '#0c0b18')
    for (let k = 0; k < 2; k++) { // doors stay open, someone's always hanging out
      const d = x + 18 + k * 29
      p.r(d, y + 4, 9, 17, '#ffdc8f'); p.r(d + 4, y + 4, 1, 17, '#b98d3f')
      for (let q = 0; q < 3; q++) if (r() < .8) { const h = d + q * 3; p.r(h, y + 10, 3, 11, ['#241b52', '#e8505b', '#2c6f79', '#46294f'][r() * 4 | 0]); p.r(h, y + 7, 2, 3, '#4a2d22') }
    }
    for (const w of [4, 10, 30, 36, 42, 60, 66]) { p.r(x + w, y + 5, 4, 6, '#ffe6a8'); if (r() < .5) p.r(x + w + 1, y + 7, 2, 4, '#4a2d22') }
    if (first) { p.r(x + 72, y + 3, 5, 18, '#7b3fa0'); p.r(x + 73, y + 5, 4, 6, '#9fd8e8'); p.r(x + 76, y + 15, 2, 2, '#fff2b0') }
    else { p.r(x + 34, y - 3, 8, 1, '#8d86c4'); p.r(x + 36, y - 5, 1, 5, '#8d86c4'); p.r(x + 32, y - 6, 9, 1, '#8d86c4') }
  }
  whileSeen(c, (t) => {
    p.fit()
    const w = c.width, h = c.height, long = 78 * 5
    p.r(0, 7, w, 1, '#4b4a86')
    for (let x = 20; x < w; x += 70) { p.r(x, 3, 1, h - 8, '#33346a'); p.r(x, 5, 9, 1, '#33346a') }
    p.r(0, h - 3, w, 1, '#8d86c4'); p.r(0, h - 2, w, 2, '#26275a')
    for (let x = 0; x < w; x += 5) p.r(x, h - 2, 2, 1, '#4b4a86')
    const x = still.matches ? w - long - 20 : (t * 3.2) % (w + long + 160) - long + w * .35
    const at = x > w + 20 ? x - (w + long + 160) : x
    for (let k = 0; k < 5; k++) coach(at + k * 78 + (k % 2 ? 0 : 0), k === 4, seeded(k * 991 + 5))
  }, 50)
}
