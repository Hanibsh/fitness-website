import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { reducedMotion } from '../lib/glide'
import { useSlideCloses } from '../lib/swipeLayers'

const GAP = 14 // px between the finger and the bubble's tip
const MARGIN = 12 // px it keeps from the sides of the screen
const NAVBAR = 72 // px at the top it stays clear of

// The bubble that pops up where you hold something (components/SwipeRow.jsx):
// its options side by side, with a tip pointing at the finger. Above it, or
// below when there's no room.
//
//   at        { x, y } on screen; `focus` puts the keyboard on the first option
//   actions   [{ label, icon, onSelect, destructive }]
export default function HoldBubble({ at, label, actions, onClose }) {
  const box = useRef(null)
  const tip = useRef(null)
  const pressed = useRef(false)
  const shut = useRef(onClose)
  useSlideCloses(onClose)
  useLayoutEffect(() => { shut.current = onClose })

  useLayoutEffect(() => {
    const el = box.current
    const { offsetWidth: w, offsetHeight: h } = el
    const left = Math.max(MARGIN, Math.min(at.x - w / 2, document.documentElement.clientWidth - MARGIN - w))
    const above = at.y - GAP - h > NAVBAR
    const x = Math.max(18, Math.min(at.x - left, w - 18)) // the tip, clear of the round corners
    el.style.left = `${left}px`
    el.style.top = `${above ? at.y - GAP - h : at.y + GAP}px`
    tip.current.style.left = `${x - 6}px`
    tip.current.style[above ? 'bottom' : 'top'] = '-6px'
    tip.current.style.transform = `rotate(${above ? 45 : 225}deg)`
    if (at.focus) el.querySelector('button').focus({ preventScroll: true })
    if (reducedMotion()) return
    el.style.transformOrigin = `${x}px ${above ? h + 6 : -6}px`
    el.animate(
      [{ transform: 'scale(0.5)', opacity: 0 }, { transform: 'scale(1.05)', opacity: 1, offset: 0.65 }, { transform: 'none', opacity: 1 }],
      { duration: 220, easing: 'ease-out' }
    )
  }, [at])

  useEffect(() => {
    const y = window.scrollY
    const key = (e) => { if (e.key === 'Escape') shut.current() }
    const scrolled = () => { if (Math.abs(window.scrollY - y) > 8) shut.current() }
    document.addEventListener('keydown', key)
    window.addEventListener('scroll', scrolled, { passive: true })
    window.addEventListener('resize', scrolled)
    return () => {
      document.removeEventListener('keydown', key)
      window.removeEventListener('scroll', scrolled)
      window.removeEventListener('resize', scrolled)
    }
  }, [])

  // React passes a click in here on to whatever it was opened from, which is a
  // link: it stops at the root.
  return createPortal(
    <div className="fixed inset-0 z-[95]" onClick={(e) => e.stopPropagation()} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation() }}>
      {/* Letting go of the hold can land here as a click; only a new press closes it. */}
      <div
        className="absolute inset-0"
        style={{ touchAction: 'none' }}
        aria-hidden="true"
        onPointerDown={() => { pressed.current = true }}
        onClick={() => { if (pressed.current) onClose() }}
      />
      <div ref={box} role="menu" aria-label={label} className="absolute flex bg-white border border-border-hover rounded-2xl shadow-xl">
        <span ref={tip} aria-hidden="true" className="absolute w-3 h-3 bg-white border-r border-b border-border-hover" />
        {actions.map((a, i) => (
          <button
            key={a.label}
            type="button"
            role="menuitem"
            onClick={() => { onClose(); a.onSelect() }}
            className={`relative min-h-[48px] inline-flex items-center gap-2 px-5 bg-transparent border-none cursor-pointer text-[14px] font-medium whitespace-nowrap select-none ${
              a.destructive ? 'text-red-700 dark:text-red-400' : 'text-text-primary'
            }`}
          >
            {i > 0 && <span aria-hidden="true" className="absolute left-0 inset-y-3 w-px bg-border" />}
            <a.icon className="w-4 h-4" aria-hidden="true" />
            {a.label}
          </button>
        ))}
      </div>
    </div>,
    document.body
  )
}
