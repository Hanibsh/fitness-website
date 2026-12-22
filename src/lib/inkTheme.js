import { flushSync } from 'react-dom'
import { reducedMotion } from './glide'
import { effectiveTheme, setBarColor, setTheme, themeById } from './theme'
import { barFollowsInk, holdTopBar, soakTopBar } from './topBar'

// Picking a theme: the new one spreads from the tap across the screen like ink
// on paper. Only the picker uses this; anything that sets a theme without a tap
// (opening the site, the account's theme arriving) calls setTheme and is
// instant.
//
// Two versions:
//   View transitions (Chrome, Safari 18+): the browser holds a picture of the
//     old page and the new page is uncovered inside a growing ink shape, so both
//     themes are on screen at once. On iPhone the navbar sits this out and
//     fades along with the clock area once the page is filled (topBar.js).
//   Everything older (the iPhone 6s Plus stops at iOS 15): a blot in the new
//     page colour spreads over the page, the theme flips under it, and the blot
//     fades. Transform + opacity only, so it stays on the GPU.

// The feel knobs.
// The last third or so happens past the screen's edge, so it looks shorter.
const SPREAD_MS = 1000
const BLOT_MS = 650
const BLOT_FADE_MS = 280
// How far the edge strays from a circle, as a share of the radius: a ragged
// drop at first, calmer as it grows.
const RAGGED_START = 0.2
const RAGGED_END = 0.08
// Above 1: quick at first, then slowing as the paper drinks it.
const SLOWING = 1.6

const POINTS = 90
const FRAMES = 24
const BLOT_SIZE = 300

let stopCurrent = null

// The ink's outline, -1 to 1 around the circle. A few waves of different sizes
// added up; each drifts its own way as `t` goes 0 to 1, so the edge creeps
// rather than just scaling up.
function makeEdge() {
  const waves = [
    [2, 0.3],
    [3, 0.25],
    [5, 0.2],
    [9, 0.15],
    [14, 0.1],
  ].map(([count, size]) => ({
    count,
    size,
    phase: Math.random() * Math.PI * 2,
    drift: (Math.random() - 0.5) * 2.4,
  }))
  return (angle, t) => waves.reduce((sum, w) => sum + w.size * Math.sin(w.count * angle + w.phase + w.drift * t), 0)
}

function inkShape({ x, y, radius, ragged, edge, t }) {
  const points = []
  for (let i = 0; i < POINTS; i++) {
    const angle = (i / POINTS) * Math.PI * 2
    const r = radius * (1 + ragged * edge(angle, t))
    points.push(`${(x + r * Math.cos(angle)).toFixed(1)}px ${(y + r * Math.sin(angle)).toFixed(1)}px`)
  }
  return `polygon(${points.join(',')})`
}

// How far the ink has to reach to clear the farthest corner, with room for the
// strip behind a phone browser's own bars.
const BROWSER_BARS = 80
function reachFrom({ x, y }) {
  const w = window.innerWidth
  const h = window.innerHeight
  return Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + BROWSER_BARS
}

// When the home-screen app's whole screen is under ink, 0 to 1. It has no
// browser bars, so the rest of the spread is out of sight and only makes the
// navbar wait.
function filledAt(origin) {
  if (!window.navigator.standalone) return 1
  const reach = reachFrom(origin)
  return 1 - (1 - (reach - BROWSER_BARS) / reach) ** (1 / SLOWING)
}

// Every colour at once, in one go. Buttons and cards normally fade between
// colours, which would leave them lagging behind the ink.
function flip(id) {
  const root = document.documentElement
  root.classList.add('theme-flip')
  try {
    flushSync(() => setTheme(id))
    void root.offsetHeight
  } finally {
    root.classList.remove('theme-flip')
  }
}

function spreadPage(id, origin) {
  let stopped = false
  let ink = null
  let filled = 0
  const bar = barFollowsInk()
  const oldBar = themeById(effectiveTheme()).bar
  if (bar) holdTopBar()
  const transition = document.startViewTransition(() => {
    // A newer pick took over before the browser got to this one.
    if (stopped) return
    flip(id)
    if (bar) setBarColor(oldBar)
  })
  const stop = () => {
    stopped = true
    clearTimeout(filled)
    transition.skipTransition()
  }
  stopCurrent = stop

  transition.ready
    .then(() => {
      const edge = makeEdge()
      const reach = reachFrom(origin) / (1 - RAGGED_END)
      const clipPath = []
      for (let i = 0; i <= FRAMES; i++) {
        const t = i / FRAMES
        const spread = 1 - (1 - t) ** SLOWING
        clipPath.push(
          inkShape({
            ...origin,
            radius: reach * spread,
            ragged: RAGGED_START + (RAGGED_END - RAGGED_START) * spread,
            edge,
            t,
          }),
        )
      }
      ink = document.documentElement.animate(
        { clipPath },
        { duration: SPREAD_MS, fill: 'both', pseudoElement: '::view-transition-new(root)' },
      )
      // A couple of frames late rather than early: early would snap the edge.
      if (bar && !stopped) filled = setTimeout(() => transition.skipTransition(), SPREAD_MS * filledAt(origin) + 40)
    })
    // Skipped (a newer pick, or the page is hidden): the theme still flips.
    .catch(() => {})

  transition.finished
    .catch(() => {})
    .then(() => {
      // It holds its last frame, which the next spread would start from.
      ink?.cancel()
      clearTimeout(filled)
      if (stopCurrent !== stop) return
      stopCurrent = null
      if (bar) soakTopBar(id)
    })
}

function spreadBlot(id, origin) {
  const half = BLOT_SIZE / 2
  // The outline strays both ways, so the drop is drawn small enough to fit.
  const radius = half / (1 + RAGGED_START)
  const blot = document.createElement('div')
  blot.className = 'ink-blot'
  blot.setAttribute('aria-hidden', 'true')
  Object.assign(blot.style, {
    left: `${origin.x - half}px`,
    top: `${origin.y - half}px`,
    width: `${BLOT_SIZE}px`,
    height: `${BLOT_SIZE}px`,
    background: themeById(id).bg,
    clipPath: inkShape({ x: half, y: half, radius, ragged: RAGGED_START, edge: makeEdge(), t: 0 }),
  })
  document.body.appendChild(blot)

  // Timers, not the animation's own events: those never come if the phone is
  // locked halfway, and the blot must not be left covering the page.
  let timer
  const stop = () => {
    clearTimeout(timer)
    blot.remove()
    if (stopCurrent === stop) stopCurrent = null
  }
  stopCurrent = stop

  const full = reachFrom(origin) / (radius * (1 - RAGGED_START))
  blot.animate(
    { transform: ['scale(0) rotate(-14deg)', `scale(${full}) rotate(0deg)`] },
    { duration: BLOT_MS, easing: 'cubic-bezier(0.3, 0.4, 0.6, 1)', fill: 'forwards' },
  )
  timer = setTimeout(() => {
    try {
      flip(id)
      blot.animate({ opacity: [1, 0] }, { duration: BLOT_FADE_MS, easing: 'ease-out', fill: 'forwards' })
      timer = setTimeout(stop, BLOT_FADE_MS)
    } catch (e) {
      stop()
      throw e
    }
  }, BLOT_MS)
}

// `origin` is where the ink lands, in screen px: { x, y }.
export function inkTheme(id, origin) {
  // A pick while the last one is still spreading: drop that one, start here.
  const interrupted = !!stopCurrent
  stopCurrent?.()
  if (reducedMotion() || !document.documentElement.animate || (id === effectiveTheme() && !interrupted)) {
    setTheme(id)
    return
  }
  if (document.startViewTransition) spreadPage(id, origin)
  else spreadBlot(id, origin)
}
