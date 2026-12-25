import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { reducedMotion } from '../lib/glide'
import { REACTIONS } from '../lib/messages'
import { useSlideCloses } from '../lib/swipeLayers'

// A held message's menu: the message lifts off the chat, everything behind it
// dims, the reactions sit above it and its options below.
//
// What lifts is a copy, laid exactly over the message, which hides meanwhile:
// the chat itself never moves. It only leaves its place when there's no room
// around it. A message taller than the screen shows its first part.
//
//   bubble    the message's element
//   mine      which side it's on
//   current   your reaction to it, if any
//   onReact   (emoji); without it there are no reactions to pick
//   items     [{ label, icon, run, destructive, atOnce, moves }]. `atOnce`: runs
//             inside the tap (the keyboard, the clipboard), not once the menu
//             has gone. `moves`: the chat moves with it
//   focus     opened from the keyboard: start on the first reaction
const GAP = 8
const MARGIN = 12 // px it keeps from the edges of the screen
const IN = 260
const OUT = 170
const SPRING = 'cubic-bezier(0.3, 1.3, 0.5, 1)'
const EASE = 'cubic-bezier(0.3, 0.7, 0.2, 1)'

const hide = (el, on) => { el.style.visibility = on ? 'hidden' : '' }

// A copied video is empty: a still of what it was showing takes its place.
function copyOf(bubble) {
  const copy = bubble.cloneNode(true)
  const videos = bubble.querySelectorAll('video')
  copy.querySelectorAll('video').forEach((v, i) => {
    const from = videos[i]
    const still = document.createElement('canvas')
    still.className = v.className
    still.width = from.clientWidth * 2
    still.height = from.clientHeight * 2
    still.style.width = `${from.clientWidth}px`
    still.style.height = `${from.clientHeight}px`
    try { still.getContext('2d').drawImage(from, 0, 0, still.width, still.height) } catch { /* stays black */ }
    v.replaceWith(still)
  })
  copy.style.margin = 0
  copy.inert = true
  return copy
}

export default function MessageMenu({ bubble, mine, current, items, focus = false, onReact, onClose }) {
  const root = useRef(null)
  const dim = useRef(null)
  const lifted = useRef(null)
  const bar = useRef(null)
  const menu = useRef(null)
  const shift = useRef(0) // px from where it's lifted to, back to its place
  const pressed = useRef(false)
  const leaving = useRef(false)
  const leaveNow = useRef(null)

  // `settle`: the message goes back to its place first. Without it (the chat is
  // about to move) everything just fades.
  function leave(then, settle = true) {
    if (leaving.current) return
    leaving.current = true
    const done = () => {
      onClose()
      then?.()
    }
    if (!settle) hide(bubble, false)
    if (reducedMotion()) return done()
    const how = { duration: OUT, easing: EASE, fill: 'forwards' }
    dim.current.animate([{ opacity: 1 }, { opacity: 0 }], how)
    for (const el of [bar.current, menu.current].filter(Boolean)) el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.8)' }], how)
    lifted.current.animate(settle ? [{ transform: 'none' }, { transform: `translateY(${shift.current}px)` }] : [{ opacity: 1 }, { opacity: 0 }], how)
    setTimeout(done, OUT)
  }
  useLayoutEffect(() => { leaveNow.current = leave })
  useSlideCloses(() => leave())

  useLayoutEffect(() => {
    const box = lifted.current
    box.append(copyOf(bubble))

    function place() {
      const at = bubble.getBoundingClientRect()
      const below = parseFloat(getComputedStyle(bubble).marginBottom) || 0 // its reactions hang there
      const vv = window.visualViewport
      const safe = getComputedStyle(root.current)
      const top = Math.max(vv?.offsetTop || 0, parseFloat(safe.paddingTop)) + MARGIN
      const bottom = Math.min((vv?.offsetTop || 0) + (vv?.height || window.innerHeight), window.innerHeight - parseFloat(safe.paddingBottom)) - MARGIN
      const barH = bar.current ? bar.current.offsetHeight + GAP : 0
      const menuH = menu.current.offsetHeight + GAP + below
      const h = Math.min(at.height, Math.max(80, bottom - top - barH - menuH))
      const cut = h < at.height - 1
      const y = Math.max(top + barH, Math.min(at.top, bottom - menuH - h))
      shift.current = cut ? 0 : at.top - y

      Object.assign(box.style, { left: `${at.left}px`, top: `${y}px`, width: `${at.width}px`, height: `${h}px`, overflow: cut ? 'hidden' : '', borderRadius: cut ? '18px' : '' })
      const wide = document.documentElement.clientWidth
      const side = (w) => Math.max(MARGIN, Math.min(mine ? at.right - w : at.left, wide - MARGIN - w))
      if (bar.current) Object.assign(bar.current.style, { left: `${side(bar.current.offsetWidth)}px`, top: `${y - barH}px` })
      Object.assign(menu.current.style, { left: `${side(menu.current.offsetWidth)}px`, top: `${y + h + GAP + below}px` })
    }
    place()
    hide(bubble, true)

    if (!reducedMotion()) {
      dim.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: IN, easing: 'ease-out' })
      box.animate([{ transform: `translateY(${shift.current}px) scale(0.97)` }, { transform: 'none' }], { duration: IN + 60, easing: SPRING })
      for (const el of [bar.current, menu.current].filter(Boolean)) {
        el.animate([{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'none' }], { duration: IN, easing: SPRING })
      }
    }
    // The screen turned, or the keyboard went.
    window.addEventListener('resize', place)
    window.visualViewport?.addEventListener('resize', place)
    return () => {
      window.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('resize', place)
      hide(bubble, false)
      box.replaceChildren()
    }
  }, [bubble, mine])

  useEffect(() => {
    if (focus) (bar.current || menu.current).querySelector('button').focus({ preventScroll: true })
    const key = (e) => { if (e.key === 'Escape') leaveNow.current() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [focus])

  const side = mine ? 'right' : 'left'
  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label="Message options"
      className="fixed inset-0 z-[95] touch-none select-none pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]"
      // A press here never takes the keyboard away from the message box. React
      // passes presses and clicks on to the chat it was opened from: they stop here.
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={() => { pressed.current = true }}
      onClick={(e) => {
        e.stopPropagation()
        // Letting go of the hold can land here as a click; only a new press closes it.
        if (pressed.current && !e.target.closest('button')) leave()
      }}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation() }}
      onWheel={() => leave()}
    >
      <div ref={dim} className="absolute inset-0 bg-black/45" aria-hidden="true" />
      <div ref={lifted} className="absolute" aria-hidden="true" />
      {onReact && <div ref={bar} style={{ transformOrigin: `${side} bottom` }} className="absolute flex p-1 rounded-full bg-white border border-border shadow-lg">
        {REACTIONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => leave(() => onReact(emoji))}
            aria-label={current === emoji ? `Remove your ${emoji}` : `React ${emoji}`}
            aria-pressed={current === emoji}
            className={`w-11 h-11 rounded-full inline-flex items-center justify-center text-[26px] leading-none border-none p-0 cursor-pointer transition-transform active:scale-125 ${
              current === emoji ? 'bg-cream' : 'bg-transparent hover:bg-cream'
            }`}
          >
            {emoji}
          </button>
        ))}
      </div>}
      <div ref={menu} style={{ transformOrigin: `${side} top` }} className="absolute w-48 rounded-2xl overflow-hidden bg-white border border-border shadow-lg">
        {items.map((it, i) => (
          <button
            key={it.label}
            type="button"
            onClick={() => {
              if (!it.atOnce) return leave(it.run)
              it.run()
              leave(null, !it.moves)
            }}
            className={`w-full h-11 px-4 flex items-center justify-between text-[15px] bg-transparent hover:bg-cream active:bg-cream border-0 border-solid border-border cursor-pointer ${i ? 'border-t' : ''} ${
              it.destructive ? 'text-red-700 dark:text-red-400' : 'text-text-primary'
            }`}
          >
            {it.label}
            <it.icon className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>,
    document.body
  )
}
