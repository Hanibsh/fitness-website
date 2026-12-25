import { Check, X } from 'lucide-react'

// "Push A updated — 2 changes · Undo". Shown after a finish wrote what you
// logged back to the split: on the dashboard after a new session, on the log
// after saving an edit. A write you can't see or take back isn't a feature.
export default function SplitUpdatedNote({ dayName, count, onUndo, onDismiss, className = '' }) {
  return (
    <div className={`rounded-box w-full flex items-center gap-2 bg-cream border border-border py-2 px-3 ${className}`}>
      <Check className="w-3.5 h-3.5 text-text-light shrink-0" />
      <span className="text-[12px] text-text-secondary min-w-0">
        <span className="text-text-primary">{dayName}</span> updated —{' '}
        {count} {count === 1 ? 'change' : 'changes'}
      </span>
      <button
        type="button"
        onClick={onUndo}
        className="ml-auto h-11 -my-2.5 px-2 text-[11px] font-medium uppercase tracking-wider text-text-primary bg-transparent border-none cursor-pointer shrink-0"
      >
        Undo
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        className="w-11 h-11 -my-2.5 -mr-3 inline-flex items-center justify-center text-text-light hover:text-text-primary bg-transparent border-none cursor-pointer p-0 shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}
