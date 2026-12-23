import { city } from './city.js'
import { train } from './night.js'
import { dangle } from './luffy.js'
import { worlds, progress, ring } from './worlds.js'

const screen = document.querySelector('#screen')
const pause = document.querySelector('#pause')
const caption = document.querySelector('#caption')
const buttons = [...document.querySelectorAll('#looks button')]
const still = matchMedia('(prefers-reduced-motion: reduce)')

let clip = 'tour'
let loaded = ''
let paused = still.matches
let visible = false

// The recording loads and plays only while it is on screen.
function sync() {
  pause.textContent = paused ? 'play' : 'pause'
  if (paused || !visible) return screen.pause()
  if (loaded !== clip) { screen.src = `./img/janem/${clip}.mp4`; loaded = clip }
  screen.play().catch(() => {})
}

function show(name) {
  clip = name
  screen.poster = `./img/janem/${name}.webp`
  if (loaded) { screen.removeAttribute('src'); screen.load(); loaded = '' }
  screen.setAttribute('aria-label', name === 'tour' ? 'a recording of janem' : `a recording of janem in the ${name} theme`)
  caption.textContent = name === 'tour' ? 'a quick look around, on made-up messages' : `the ${name} theme`
  for (const b of buttons) b.setAttribute('aria-pressed', b.dataset.look === name)
  sync()
}

new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync() }, { threshold: .1 }).observe(screen)
pause.addEventListener('click', () => { paused = !paused; sync() })
still.addEventListener('change', () => { paused = still.matches; sync() })
// clicking the theme that is already on goes back to the tour
for (const b of buttons) b.addEventListener('click', () => show(clip === b.dataset.look ? 'tour' : b.dataset.look))

/* ── the city ── */
city(document.querySelector('#dusk'), 'dusk')
city(document.querySelector('#dawn'), 'dawn')
train()
worlds()
dangle(document.querySelector('#dangle'))

/* ── the clock ── */
const clock = document.querySelector('#clock')

let queued = false
function scrolled() {
  queued = false
  const t = Math.min(1, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight))
  const m = Math.round((18 * 60 + 45 + t * 695) / 5) * 5, hr = Math.floor(m / 60) % 24
  clock.textContent = `${hr % 12 || 12}:${String(m % 60).padStart(2, '0')} ${hr < 12 ? 'am' : 'pm'}`
  progress()
}
const ask = () => { if (!queued) { queued = true; requestAnimationFrame(scrolled) } }
addEventListener('scroll', ask, { passive: true })
addEventListener('resize', ask)
scrolled()

/* ── ting ── */
let audio
document.querySelector('#ting').addEventListener('click', (e) => {
  ring(e.currentTarget)
  audio ??= new AudioContext()
  const now = audio.currentTime
  for (const [f, v, d] of [[2093, .16, 1.6], [4190, .07, .9], [6310, .03, .5]]) {
    const o = audio.createOscillator(), a = audio.createGain()
    o.frequency.value = f
    a.gain.setValueAtTime(v, now)
    a.gain.exponentialRampToValueAtTime(.0001, now + d)
    o.connect(a).connect(audio.destination)
    o.start(now); o.stop(now + d)
  }
})
