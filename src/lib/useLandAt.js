import { useEffect, useRef } from 'react'

// Opens the log with one row in the middle of the screen: the set you logged
// last, or the running stopwatch (`landAt`, from lib/liveWorkout.js). No id, or
// a row that isn't there, leaves the page at the top.
//
// The cards above the workout come in with your history, which would push the
// row away again, so it is held in place until that has loaded (`loaded`). It
// lets go the moment you touch the page.
const SETTLE = 500 // ms after the load
const GIVE_UP = 10000 // ms, on a very slow connection
const TOUCHED = ['touchstart', 'pointerdown', 'wheel', 'keydown']

function rowOf(id) {
  const q = CSS.escape(id)
  // A left / right set is three rows; the middle one stands for it.
  return document.querySelector(`[data-set-row="${q}"], [data-set-row="${q}:left"], [data-phase="${q}"]`)
}

function centre(el) {
  const { top, height } = el.getBoundingClientRect()
  const by = top + height / 2 - window.innerHeight / 2
  if (Math.abs(by) > 1) window.scrollBy({ top: by, behavior: 'instant' })
}

export function useLandAt(landAt, loaded) {
  const done = useRef(!landAt)
  useEffect(() => {
    if (done.current) return undefined
    const until = performance.now() + (loaded ? SETTLE : GIVE_UP)
    let frame = 0
    const letGo = () => {
      done.current = true
      cancelAnimationFrame(frame)
    }
    const hold = () => {
      const row = rowOf(landAt)
      if (row) centre(row)
      if (performance.now() > until) letGo()
      else frame = requestAnimationFrame(hold)
    }
    frame = requestAnimationFrame(hold)
    TOUCHED.forEach((t) => window.addEventListener(t, letGo, { passive: true }))
    return () => {
      cancelAnimationFrame(frame)
      TOUCHED.forEach((t) => window.removeEventListener(t, letGo))
    }
  }, [landAt, loaded])
}
