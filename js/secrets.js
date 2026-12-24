// One secret in every section. Each one you find puts another million on the poster.
import { gear, meat } from './luffy.js'

const still = matchMedia('(prefers-reduced-motion: reduce)')
const BASE = 2141000
export const SECRETS = {
  roof: ["gear five. the drums of liberation, on a roof in mumbai.", "wake up the guy on the roof. it takes five pokes."],
  pond: ["feed a koi enough and it turns into a dragon.", "keep feeding the koi. there's an old story about what they turn into."],
  mine: ["you found orry's stash. he's not happy.", "the mole is very fond of his stash. poke him."],
  road: ["561 km and it still had enough charge for that.", "poke the car, not the wind."],
  sound: ["that was nearly a song.", "the bars under ting are a keyboard. eight notes will do."],
  garden: ["five flowers. it's your garden now.", "plant five flowers."],
  hollow: ["domain expansion. you touched his face.", "go for gojo's face."],
  clouds: ["coup de burst. the sunny can fly.", "poke the clouds three times, then wait."],
  ninenine: ["you met the whole squad, so cheddar came too.", "say hi to all seven of them, one at a time."],
  grandline: ["the one piece is real.", "get luffy to punch three things out of the sea."],
  dawn: ["forza ferrari.", "give leclerc a push."],
}
const ids = Object.keys(SECRETS), KEY = 'secrets'
let got = []
try { got = JSON.parse(localStorage.getItem(KEY) ?? '[]').filter((k) => ids.includes(k)) } catch { got = [] }

const $ = (q) => document.querySelector(q)
function board() {
  $('#bounty').textContent = `฿ ${(BASE + got.length * 1e6).toLocaleString('en-US')}`
  $('#count').textContent = `${got.length} of ${ids.length} secrets`
  $('#riddles').replaceChildren(...ids.map((k) => {
    const li = document.createElement('li'), has = got.includes(k)
    li.textContent = SECRETS[k][has ? 0 : 1]
    if (has) { li.className = 'got'; const s = document.createElement('span'); s.className = 'skip'; s.textContent = ' found'; li.append(s) }
    return li
  }))
}

let hide = 0
function tell(title, text) {
  const n = $('#news'); n.replaceChildren()
  const b = document.createElement('b'), p = document.createElement('span')
  b.textContent = title; p.textContent = text; n.append(b, p); n.classList.add('up')
  clearTimeout(hide); hide = setTimeout(() => n.classList.remove('up'), 5200)
}

export function found(id) {
  if (got.includes(id)) return
  got.push(id)
  try { localStorage.setItem(KEY, JSON.stringify(got)) } catch { /* private window, fine */ }
  board()
  if (got.length < ids.length) return tell(`secret ${got.length} of ${ids.length}`, SECRETS[id][0])
  tell(`all ${ids.length}. king of the pirates`, SECRETS[id][0]); gear.set(true); feast()
}

/* ── ting's notes ── */
let audio
export function note(f, loud = .16, long = 1.6) {
  audio ??= new AudioContext()
  const now = audio.currentTime
  for (const [k, v, d] of [[1, 1, 1], [2.002, .44, .56], [3.015, .19, .31]]) {
    const o = audio.createOscillator(), a = audio.createGain()
    o.frequency.value = f * k
    a.gain.setValueAtTime(loud * v, now); a.gain.exponentialRampToValueAtTime(.0001, now + long * d)
    o.connect(a).connect(audio.destination); o.start(now); o.stop(now + long * d)
  }
}

/* ── a feast ── */
function feast() {
  if (still.matches || $('#feast')) return
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.id = 'feast'; c.setAttribute('aria-hidden', 'true')
  c.width = Math.ceil(innerWidth / 3); c.height = Math.ceil(innerHeight / 3); document.body.append(c)
  const r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x | 0, y | 0, w, h) }
  const bits = Array.from({ length: Math.min(70, c.width / 5 | 0) }, () => ({ x: Math.random() * c.width, y: -10 - Math.random() * c.height * 1.4, v: 2 + Math.random() * 2 }))
  let last = performance.now()
  const fall = (now) => {
    const dt = Math.min(3, (now - last) / 33); last = now
    g.clearRect(0, 0, c.width, c.height); let left = 0
    for (const b of bits) { b.y += b.v * dt; if (b.y < c.height + 8) { left++; meat(r, b.x, b.y) } }
    if (left) requestAnimationFrame(fall); else c.remove()
  }
  requestAnimationFrame(fall)
}

export function secrets() {
  board()
  const b = $('#hints')
  b.addEventListener('click', () => {
    const open = $('.poster').classList.toggle('open')
    $('#riddles').hidden = !open; b.textContent = open ? 'back to the poster' : 'hints'; b.setAttribute('aria-expanded', open)
  })
  let typed = ''
  addEventListener('keydown', (e) => { if (e.key.length === 1) { typed = (typed + e.key.toLowerCase()).slice(-4); if (typed === 'meat') feast() } })
  console.log('%cyou opened the console. type "meat" on the page.', 'font: 20px monospace; color: #d42a2a')
}
