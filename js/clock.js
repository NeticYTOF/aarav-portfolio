// One loop for every canvas. Each scene draws as often as the device can comfortably manage,
// and time is measured, so slower just means fewer frames, never slower motion.
const jobs = new Set()
let raf = 0, before = 0, beat = 16, floor = 0

export function clock(draw, least = 0) {
  return { draw, least, gap: 0, at: 0, cost: 0 }
}
export function play(job, on) {
  if (!on) return void jobs.delete(job)
  if (jobs.has(job)) return
  job.at = performance.now(); jobs.add(job)
  if (!raf) { before = 0; raf = requestAnimationFrame(loop) }
}
function loop(now) {
  if (!jobs.size) { raf = 0; return }
  raf = requestAnimationFrame(loop)
  if (before && now - before < 200) { beat += (now - before - beat) * .04; if (beat > 26) floor = 33 } // it's struggling, so ease off
  before = now
  for (const job of jobs) {
    const ms = now - job.at
    if (ms < Math.max(14, job.least, job.gap, floor) - 3) continue
    job.at = now
    const start = performance.now()
    job.draw(Math.min(80, ms))
    job.cost += (performance.now() - start - job.cost) * .1
    job.gap = job.cost > (job.gap > 40 ? 8 : 11) ? 66 : job.cost > (job.gap > 20 ? 4 : 5.5) ? 33 : 0
  }
}
