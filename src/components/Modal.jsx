import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useSlideCloses } from '../lib/swipeLayers'

// A press outside the card closes it, the same as the X.
export default function Modal({ onClose, children, maxWidth = 'max-w-lg' }) {
  const pressedOutside = useRef(false)
  useSlideCloses(onClose)
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  // Rendered through a portal to document.body so it's never trapped inside a
  // parent's stacking context (e.g. the fixed navbar). Outer scrolls; inner
  // centers when it fits and stays fully reachable when it's taller than the
  // viewport — the top is never clipped.
  return createPortal(
    <div className="fixed inset-0 z-[100] overflow-y-auto" role="dialog" aria-modal="true">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" aria-hidden="true" />
      {/* The top pad clears the iPhone status bar the home-screen app draws
          over the page (zero anywhere else). */}
      <div
        className="relative flex min-h-full items-center justify-center p-4"
        style={{ paddingTop: 'calc(1rem + env(safe-area-inset-top, 0px))' }}
        // It covers the dimmed page, so the press lands here. It has to start
        // here too: marking text in the card can end outside it.
        onPointerDown={(e) => { pressedOutside.current = e.target === e.currentTarget }}
        onClick={(e) => { if (pressedOutside.current && e.target === e.currentTarget) onClose() }}
      >
        <div className={`relative rounded-card bg-white border border-border shadow-xl w-full ${maxWidth} my-8`}>
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute top-1 right-1 p-3 text-text-light hover:text-text-primary bg-transparent border-none cursor-pointer z-10"
          >
            <X className="w-5 h-5" />
          </button>
          {children}
        </div>
      </div>
    </div>,
    document.body
  )
}
