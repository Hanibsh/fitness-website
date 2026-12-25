// What the left-to-right slide (components/SwipeBack.jsx) acts on, and when it
// mustn't. A pop-up or menu adds its close here while it's open, so the slide
// closes the top one instead of leaving the page. A page with work that isn't
// saved blocks the slide, so a stray one can't lose it.
import { useEffect, useLayoutEffect, useRef } from 'react'

const layers = [] // each a ref to its close, the top one last
let blocks = 0

// In a chat, sliding a message to the right replies to it (useMessageTouch.js),
// so there the slide back only starts this close to the left edge, in px.
export const CHAT_BACK_EDGE = 36

export const topLayer = () => layers[layers.length - 1] || null
export const slideBlocked = () => blocks > 0

export function useSlideCloses(close, open = true) {
  const latest = useRef(close)
  useLayoutEffect(() => { latest.current = close })
  useEffect(() => {
    if (!open) return
    layers.push(latest)
    return () => { layers.splice(layers.indexOf(latest), 1) }
  }, [open])
}

export function useBlockSlide(on) {
  useEffect(() => {
    if (!on) return
    blocks++
    return () => { blocks-- }
  }, [on])
}
