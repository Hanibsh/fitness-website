import { ChevronDown } from 'lucide-react'

// The top line of the coach card (FromCoachCard, CoachingBanner). Pressing it
// anywhere opens the card to medium or closes it back to small; `children` sit
// before the arrow and keep their own press.
export default function CoachCardHead({ title, note = '', open, onToggle, children }) {
  return (
    <div className="relative flex items-center gap-2 pl-4 sm:pl-5 pr-3 py-2 min-h-[56px]">
      <h2 className="flex-1 min-w-0 m-0 font-normal">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="block w-full text-left bg-transparent border-none p-0 cursor-pointer touch-manipulation after:absolute after:inset-0 after:content-['']"
        >
          <span className="block font-heading text-[15px] font-medium text-text-primary break-words">{title}</span>
          {note && <span className="block text-[11px] text-text-muted break-words">{note}</span>}
        </button>
      </h2>
      {children && <div className="relative z-10 shrink-0">{children}</div>}
      {/* Turned, it lies on top of the button: presses go through it. */}
      <ChevronDown aria-hidden="true" className={`pointer-events-none w-8 h-8 p-1.5 shrink-0 text-text-light transition-transform ${open ? 'rotate-180' : ''}`} />
    </div>
  )
}
