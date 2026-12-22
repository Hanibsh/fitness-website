import { useEffect, useLayoutEffect, useRef } from 'react'
import { GLIDE_EASE, GLIDE_MS, reducedMotion } from '../lib/glide'

// A row you slide left to reach its buttons. Touch only: a computer has the
// buttons the row already shows, and those stay for the keyboard too.
//
//   actions   [{ label, icon, onSelect, destructive, leaves }], left to right.
//             `leaves`: the row goes away with it, so it slides off first.
//             None: nothing slides.
//   full      a slide past half the row runs the last action straight away
//   bodyClass what moves: the row's own padding belongs here
//
// The finger moves it by transform, written straight to the page, so nothing
// re-renders on the way. The page only clips the row while it's out of place:
// a set's menu has to hang below its row.
const BUTTON = 72 // px each
const LOCK = 10 // px before a touch counts as a slide
const EDGE = 16 // px at the sides that belong to the browser's own back swipe
const FLICK = 0.4 // px/ms
// `white` turns dark in the dark themes; on red it has to stay white.
const TONE = { plain: 'bg-text-primary text-cream', destructive: 'bg-red-700 text-[#fff]' }

let openRow = null // the one row that's open: its `stay`

export default function SwipeRow({ actions = [], full = false, className = '', bodyClass = '', children }) {
  const outer = useRef(null)
  const body = useRef(null)
  const panel = useRef(null)
  const at = useRef(0) // where it rests or is heading: 0 or less
  const touch = useRef(null) // { id, x, y, from, sliding, last }
  const slidAt = useRef(0) // when a slide ended: its click isn't a tap
  const timer = useRef(null)
  const listening = useRef(null)
  const width = actions.length * BUTTON

  // --- Moving it ---
  function place(x, { glide = false, armed = false, gone = false } = {}) {
    clearTimeout(timer.current)
    at.current = x
    const ms = glide && !reducedMotion() ? GLIDE_MS : 0
    outer.current.style.overflow = 'hidden'
    panel.current.style.display = 'flex'
    for (const el of [body.current, panel.current]) {
      el.style.transition = ms ? `transform ${ms}ms ${GLIDE_EASE}, opacity ${ms}ms` : 'opacity 120ms'
      el.style.transform = `translateX(${x}px)`
    }
    body.current.style.opacity = armed ? 0.4 : ''
    panel.current.style.opacity = gone ? 0 : ''
    return ms
  }

  function tidy() {
    clearTimeout(timer.current)
    at.current = 0
    outer.current?.style.removeProperty('overflow')
    for (const el of [body.current, panel.current]) {
      for (const p of ['transition', 'transform', 'opacity']) el?.style.removeProperty(p)
    }
    if (panel.current) panel.current.style.display = 'none'
  }

  function forget() {
    listening.current?.()
    listening.current = null
    if (openRow === stay) openRow = null
  }

  function close() {
    forget()
    if (!outer.current) return
    const ms = place(0, { glide: true })
    timer.current = setTimeout(tidy, ms)
  }

  function open() {
    place(-width, { glide: true })
    if (listening.current) return
    const outside = (e) => { if (!outer.current?.contains(e.target)) stay.current.close() }
    const y = window.scrollY
    const scrolled = () => { if (Math.abs(window.scrollY - y) > 8) stay.current.close() }
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('scroll', scrolled, { passive: true })
    listening.current = () => {
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('scroll', scrolled)
    }
    openRow = stay
  }

  function run(action) {
    if (!action.leaves) {
      close()
      action.onSelect()
      return
    }
    forget()
    const ms = place(-outer.current.offsetWidth, { glide: true, gone: true })
    timer.current = setTimeout(() => {
      const now = stay.current.actions.find((a) => a.label === action.label)
      if (!now) return close()
      // lib/setMotion.js leaves a row that's already gone out of the fade.
      if (outer.current) outer.current.dataset.swiped = ''
      now.onSelect()
    }, ms)
  }

  // The listeners above outlive the render they were added in.
  const stay = useRef(null)
  useLayoutEffect(() => { stay.current = { close, actions } })

  // Nothing left to offer (it's now the only set): back in place.
  useLayoutEffect(() => {
    if (!width) { forget(); tidy() }
  }, [width]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    clearTimeout(timer.current)
    listening.current?.()
  }, [])

  // --- The finger ---
  function down(e) {
    if (e.pointerType !== 'touch' || !e.isPrimary || !width || touch.current) return
    // A pop-up opened from the row reaches here through React, and the set
    // menu sits in the row itself.
    if (!body.current.contains(e.target) || body.current.querySelector('[role="menu"]')) return
    if (e.target.closest('[aria-roledescription="sortable"], input[type="range"], textarea')) return
    if (e.clientX < EDGE || e.clientX > window.innerWidth - EDGE) return
    touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, sliding: false, last: { x: e.clientX, t: e.timeStamp, v: 0 } }
  }

  function move(e) {
    const t = touch.current
    if (!t || e.pointerId !== t.id) return
    if (!t.sliding) {
      const dx = e.clientX - t.x
      const dy = e.clientY - t.y
      if (Math.max(Math.abs(dx), Math.abs(dy)) < LOCK) return
      if (Math.abs(dx) < Math.abs(dy) * 1.5 || (dx > 0 && at.current === 0)) {
        touch.current = null
        return
      }
      t.sliding = true
      t.x = e.clientX // starts from here, so it doesn't jump
      // Caught on its way back: carry on from where it is.
      const now = getComputedStyle(body.current).transform
      t.from = now && now !== 'none' ? new DOMMatrixReadOnly(now).e : 0
      t.size = outer.current.offsetWidth
      if (openRow !== stay) openRow?.current.close()
    }
    const x = Math.min(0, t.from + e.clientX - t.x)
    const over = -x - width
    t.past = full && -x > longSlide(t.size)
    // Past the buttons there's nothing more to show, unless a long slide counts.
    place(over > 0 && !full ? -width - over * 0.2 : x, { armed: t.past })
    const dt = e.timeStamp - t.last.t
    if (dt > 0) t.last = { x: e.clientX, t: e.timeStamp, v: (e.clientX - t.last.x) / dt }
  }

  const longSlide = (size) => Math.max(width + 40, size / 2)

  function up(e) {
    const t = touch.current
    if (!t || e.pointerId !== t.id) return
    touch.current = null
    if (!t.sliding) return
    slidAt.current = Date.now()
    const cancelled = e.type === 'pointercancel'
    if (t.past && !cancelled) return run(actions[actions.length - 1])
    const v = e.timeStamp - t.last.t < 80 ? t.last.v : 0
    const shows = v < -FLICK || (v <= FLICK && -at.current > width / 2)
    if (shows && !cancelled) open()
    else close()
  }

  // The tap that ends a slide isn't a tap, and one on an open row puts it back.
  function click(e) {
    if (!body.current.contains(e.target)) return
    const slid = Date.now() - slidAt.current < 350
    if (!slid && !listening.current) return
    e.preventDefault()
    e.stopPropagation()
    if (!slid) close()
  }

  const last = actions[actions.length - 1]
  return (
    <div ref={outer} className={`relative ${className}`}>
      <div
        ref={body}
        className={bodyClass}
        style={width ? { touchAction: 'pan-y' } : undefined}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={click}
      >
        {children}
      </div>
      <div
        ref={panel}
        className={`absolute inset-y-0 left-full w-full ${last ? TONE[last.destructive ? 'destructive' : 'plain'] : ''}`}
        style={{ display: 'none' }}
      >
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            onClick={(e) => { e.stopPropagation(); run(a) }}
            style={{ width: BUTTON }}
            className={`shrink-0 flex flex-col items-center justify-center gap-0.5 border-none p-0 cursor-pointer text-[11px] font-medium leading-none ${TONE[a.destructive ? 'destructive' : 'plain']}`}
          >
            <a.icon className="w-4 h-4" aria-hidden="true" />
            {a.label}
          </button>
        ))}
      </div>
    </div>
  )
}
