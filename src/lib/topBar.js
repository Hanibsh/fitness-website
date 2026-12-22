import { setBarColor, themeById } from './theme'

// iPhone only: the navbar and the clock area above it change theme as one.
//
// iOS paints the clock area itself, in the navbar's colour, and can't repaint
// it while a view transition runs. So with the ink flowing over the navbar, the
// clock stayed on the old colour and jumped afterwards. Instead the navbar
// keeps the old theme's colours while the ink fills the page under it
// (holdTopBar), then both fade to the new ones together (soakTopBar).

const SOAK_MS = 240

// Every colour the navbar draws with. One missing here just changes early.
const TOKENS = [
  '--color-surface-nav',
  '--color-border',
  '--color-border-hover',
  '--color-cream',
  '--color-cream-dark',
  '--color-text-primary',
  '--color-text-muted',
  '--color-text-light',
]

let frame = 0

// -webkit-touch-callout exists in iPhone and iPad browsers only.
export const barFollowsInk = () => !!window.CSS?.supports?.('-webkit-touch-callout', 'none')

const bar = () => document.querySelector('[data-top-bar]')

// Tokens as [r, g, b], whatever way the stylesheet spells them.
function colorsOn(el) {
  const style = getComputedStyle(el)
  const probe = document.createElement('i')
  document.body.appendChild(probe)
  const colors = TOKENS.map((name) => {
    probe.style.color = style.getPropertyValue(name)
    return getComputedStyle(probe).color.match(/[\d.]+/g).slice(0, 3).map(Number)
  })
  probe.remove()
  return colors
}

function paint(el, colors) {
  TOKENS.forEach((name, i) => el.style.setProperty(name, `rgb(${colors[i].map(Math.round).join(',')})`))
}

// iOS looks at the navbar's colour again only when a fixed element comes or
// goes, not when the colour changes. An empty one does.
function nudgeClock() {
  const speck = document.createElement('i')
  speck.style.cssText = 'position:fixed;bottom:0;left:0;width:0;height:0;pointer-events:none'
  document.body.appendChild(speck)
  void speck.offsetWidth
  speck.remove()
}

// Before the theme flips. Halfway through a fade it holds the colours it had
// reached, so a quick second pick carries on from there.
export function holdTopBar() {
  cancelAnimationFrame(frame)
  const el = bar()
  if (el) paint(el, colorsOn(el))
}

// Once the ink has filled the page.
export function soakTopBar(id) {
  cancelAnimationFrame(frame)
  setBarColor(themeById(id).bar)
  const el = bar()
  if (!el) return
  const from = colorsOn(el)
  const to = colorsOn(document.documentElement)
  // Links in the bar ease their own colour on hover, which would lag behind.
  el.classList.add('theme-flip')
  let start = null
  const step = (now) => {
    start ??= now
    const p = Math.min(1, (now - start) / SOAK_MS)
    if (p < 1) {
      paint(el, from.map((c, i) => c.map((v, j) => v + (to[i][j] - v) * p)))
      frame = requestAnimationFrame(step)
    } else {
      TOKENS.forEach((name) => el.style.removeProperty(name))
      void el.offsetHeight
      el.classList.remove('theme-flip')
    }
    nudgeClock()
  }
  frame = requestAnimationFrame(step)
}
