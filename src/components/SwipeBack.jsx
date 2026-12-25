import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { isHome, useGoBack } from '../lib/back'
import { CHAT_BACK_EDGE, slideBlocked, topLayer } from '../lib/swipeLayers'
import { rowIsOpen } from './SwipeRow'

// Slide left to right, anywhere on the screen, to go back — the same Back as the
// button (lib/back.js). With a pop-up open it closes that instead. Touch only;
// mounted once, in App.
//
// A round arrow follows the finger in from the left and fills in once letting go
// will go back. The page itself stays put. The arrow is moved straight on the
// element, so nothing re-renders on the way.
//
// It leaves alone: a row slid open (SwipeRow closes it), sliders, drag grips,
// hold buttons, a text box in use, anything already scrolled sideways, and the
// strip at the edge that belongs to the phone's own back gesture. On a chat's
// messages (`data-edge-back`) it starts at the left edge only: further in, the
// slide is a reply.
const LOCK = 10 // px before a touch counts as a slide
const SLANT = 1.5 // times further across than down
const EDGE = 16 // px
const FAR = 80 // px that goes back
const FLICK = 0.5 // px/ms that goes back sooner...
const FLICK_MIN = 35 // ...past this many px
const LAG = 120 // ms after which a flick has stopped being one
const TEXT_BOX = 'textarea, [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"])'
const KEEP_OUT = '[aria-roledescription="sortable"], input[type="range"], textarea, video, [data-no-slide]'

function canStartFrom(el) {
  if (!(el instanceof Element) || el.closest(KEEP_OUT) || rowIsOpen()) return false
  if (document.activeElement?.matches?.(TEXT_BOX)) return false
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollLeft > 0 && n.scrollWidth > n.clientWidth) return false
  }
  return true
}

export default function SwipeBack() {
  const { pathname } = useLocation()
  const goBack = useGoBack()
  const arrow = useRef(null)
  const now = useRef({})
  now.current = { pathname, goBack }

  useEffect(() => {
    let touch = null // { x, y, layer, sliding, last }
    let slidAt = 0

    function show(dx, y) {
      const el = arrow.current
      if (!el) return
      el.style.transition = 'none'
      if (y != null) el.style.top = `${Math.max(80, Math.min(y, window.innerHeight - 60)) - 20}px`
      const in_ = Math.max(0, Math.min(1, dx / FAR))
      el.style.transform = `translateX(${in_ * 60}px)`
      el.style.opacity = in_
      el.toggleAttribute('data-ready', dx >= FAR)
    }
    function hide() {
      const el = arrow.current
      if (!el) return
      el.style.transition = 'transform 160ms ease-out, opacity 160ms ease-out'
      el.style.transform = 'translateX(0)'
      el.style.opacity = 0
      el.removeAttribute('data-ready')
    }
    function drop() {
      if (touch?.sliding) hide()
      touch = null
    }

    function onStart(e) {
      if (e.touches.length !== 1) return drop()
      const { clientX: x, clientY: y } = e.touches[0]
      const layer = topLayer()
      if (x < EDGE || x > window.innerWidth - EDGE || !canStartFrom(e.target)) return
      if (x >= CHAT_BACK_EDGE && e.target.closest('[data-edge-back]')) return
      if (!layer && (isHome(now.current.pathname) || slideBlocked())) return
      touch = { x, y, layer, sliding: false, last: { x, t: e.timeStamp, v: 0 } }
    }
    function onMove(e) {
      if (!touch) return
      if (e.touches.length !== 1) return drop()
      const { clientX: x, clientY: y } = e.touches[0]
      const dx = x - touch.x
      const dy = Math.abs(y - touch.y)
      if (!touch.sliding) {
        if (Math.max(Math.abs(dx), dy) < LOCK) return
        // Up, down, to the left, or something opened under the finger (a hold).
        if (dx < dy * SLANT || topLayer() !== touch.layer) return drop()
        touch.sliding = true
      }
      const dt = e.timeStamp - touch.last.t
      if (dt > 0) touch.last = { x, t: e.timeStamp, v: (x - touch.last.x) / dt }
      show(dx, touch.y)
    }
    function onEnd(e) {
      const t = touch
      if (!t) return
      drop()
      if (!t.sliding) return
      slidAt = Date.now()
      if (e.type === 'touchcancel') return
      const dx = t.last.x - t.x
      const v = e.timeStamp - t.last.t < LAG ? t.last.v : 0
      if (dx < FAR && !(v > FLICK && dx > FLICK_MIN)) return
      if (v < -FLICK) return // flicked back the other way: changed your mind
      if (t.layer) t.layer.current()
      else now.current.goBack()
    }
    // The lift that ends a slide isn't a tap on what's under it.
    function onClick(e) {
      if (Date.now() - slidAt > 350) return
      e.preventDefault()
      e.stopPropagation()
    }

    const quiet = { passive: true }
    window.addEventListener('touchstart', onStart, quiet)
    window.addEventListener('touchmove', onMove, quiet)
    window.addEventListener('touchend', onEnd, quiet)
    window.addEventListener('touchcancel', onEnd, quiet)
    window.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
      window.removeEventListener('touchcancel', onEnd)
      window.removeEventListener('click', onClick, true)
    }
  }, [])

  return (
    <span
      ref={arrow}
      aria-hidden="true"
      style={{ opacity: 0 }}
      className="fixed -left-11 top-1/2 z-[120] w-10 h-10 rounded-full flex items-center justify-center pointer-events-none shadow-sm border border-border bg-white text-text-light data-[ready]:bg-text-primary data-[ready]:text-cream data-[ready]:border-text-primary"
    >
      <ArrowLeft className="w-4 h-4" />
    </span>
  )
}
