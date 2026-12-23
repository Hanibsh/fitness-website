import { useEffect, useLayoutEffect, useRef } from 'react'
import { GLIDE_EASE, GLIDE_MS, reducedMotion } from '../lib/glide'

// The tint behind the navbar item you're on, gliding to the next one when you
// tap it. Sits inside the bar and finds its item by `data-nav`; no such item
// on this page (or it's in the closed menu) and it fades out.
//
// Smoothness is the whole point (the 2026-10-03 animations were reverted for
// lacking it), so it only ever moves `transform`: that runs off the main
// thread, and the glide keeps going while the next page renders. A pill can't
// just be stretched with scaleX, which would squash its round ends, so it's
// two circles and a bar between them that move together. They overlap, which
// is why the tint has to be an opaque color.

const HEIGHT = 32
const SIDE = 12 // room either side of a word; half the row's gap
const BASE = 100 // the middle bar's unscaled width
const GLIDE = `transform ${GLIDE_MS}ms ${GLIDE_EASE}`

export default function NavPill({ active }) {
  const pill = useRef(null)
  const at = useRef(null) // where it is now: { key, x, w }, or null while hidden

  const place = useRef((key) => {
    const el = pill.current
    const bar = el?.parentElement
    if (!bar) return
    const item = key ? bar.querySelector(`[data-nav="${key}"]`) : null
    const r = item?.getBoundingClientRect()
    if (!r?.width) {
      at.current = null
      el.style.opacity = 0
      return
    }
    // A word gets its side room; a lone icon gets a circle.
    const icon = r.width < HEIGHT && item.querySelector('svg')
    const w = icon ? HEIGHT : Math.max(HEIGHT, r.width + SIDE * 2)
    const x = r.left - bar.getBoundingClientRect().left + (r.width - w) / 2
    const was = at.current
    // Only another item is a move. The same one shifting (the font loading,
    // Home turning into Dashboard, the window resized) isn't: keep up.
    const moved = was && was.key !== key
    if (was && !moved && Math.abs(was.x - x) < 0.5 && Math.abs(was.w - w) < 0.5) return
    at.current = { key, x, w }
    const [left, middle, right] = el.children
    for (const part of el.children) part.style.transition = moved && !reducedMotion() ? GLIDE : 'none'
    left.style.transform = `translateX(${x}px)`
    middle.style.transform = `translateX(${x + HEIGHT / 2}px) scaleX(${(w - HEIGHT) / BASE})`
    right.style.transform = `translateX(${x + w - HEIGHT}px)`
    el.style.opacity = 1
  })

  useLayoutEffect(() => {
    place.current(active)
  }, [active])

  useEffect(() => {
    const bar = pill.current?.parentElement
    if (!bar || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => place.current(active))
    // The bar fills the page, so its two sides are watched as well: a longer
    // word in one moves its items without the bar changing size.
    for (const el of [bar, ...bar.children]) if (el !== pill.current) ro.observe(el)
    return () => ro.disconnect()
  }, [active])

  return (
    <div
      ref={pill}
      aria-hidden="true"
      className="absolute left-0 -z-10 pointer-events-none transition-opacity duration-150"
      style={{ top: `calc(50% - ${HEIGHT / 2}px)`, height: HEIGHT, opacity: 0 }}
    >
      <span className="absolute left-0 top-0 rounded-full bg-border-hover dark:bg-border" style={{ width: HEIGHT, height: HEIGHT }} />
      <span className="absolute left-0 top-0 bg-border-hover dark:bg-border origin-left" style={{ width: BASE, height: HEIGHT }} />
      <span className="absolute left-0 top-0 rounded-full bg-border-hover dark:bg-border" style={{ width: HEIGHT, height: HEIGHT }} />
    </div>
  )
}
