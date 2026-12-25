import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

// "Set removed · Undo". Every removal in the logger used to be one tap with no
// way back, Discard included — a whole session gone. Undo instead of a confirm
// dialog: removing is usually meant, so it stays one tap, and the slip costs
// one more.
//
// Sits above the rest-timer, calculator and progress-ring bubbles (the ring is
// 80px up on the right) and clear of the iPhone home indicator. No animation,
// on purpose.
export default function UndoBar({ label, onUndo, onClose }) {
  return createPortal(
    <div
      role="status"
      className="fixed left-4 right-4 z-[90] mx-auto max-w-sm flex items-center rounded-full bg-text-primary text-cream shadow-xl pl-5 pr-1"
      style={{ bottom: 'calc(8.5rem + env(safe-area-inset-bottom, 0px))' }}
    >
      <span className="flex-1 min-w-0 truncate text-[14px] py-3">{label}</span>
      <button
        type="button"
        onClick={onUndo}
        className="min-h-[44px] px-3 text-[14px] font-semibold text-cream bg-transparent border-none cursor-pointer"
      >
        Undo
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss"
        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-cream-70 hover:text-cream bg-transparent border-none cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>,
    document.body
  )
}
