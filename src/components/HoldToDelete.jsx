import { useEffect, useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'

// A button that only fires after being held down for `ms` (3 s by default):
// a red bar fills it left to right while held, and letting go early empties
// it again. For actions that can't be undone, like deleting the account —
// no typing, but no slip of the finger either. Works with a mouse, a finger,
// or a held Space/Enter key.
export default function HoldToDelete({ label = 'Hold to delete', busyLabel = 'Deleting…', ms = 3000, onConfirm }) {
  const [holding, setHolding] = useState(false)
  const [busy, setBusy] = useState(false)
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  function start() {
    if (busy || holding) return
    setHolding(true)
    timer.current = setTimeout(async () => {
      setBusy(true)
      try {
        await onConfirm()
      } finally {
        setBusy(false)
        setHolding(false)
      }
    }, ms)
  }

  function stop() {
    if (busy) return
    clearTimeout(timer.current)
    setHolding(false)
  }

  const full = holding || busy
  const text = busy ? busyLabel : holding ? 'Keep holding…' : label
  const content = (
    <span className="inline-flex items-center justify-center gap-2">
      <Trash2 className="w-4 h-4" /> {text}
    </span>
  )

  return (
    <button
      type="button"
      disabled={busy}
      onPointerDown={(e) => { if (e.button === 0) start() }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start() } }}
      onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') stop() }}
      onBlur={stop}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={`${label} (hold for ${ms / 1000} seconds)`}
      className="rounded-full relative w-full sm:w-auto min-h-11 px-6 py-3 bg-white border border-red-300 text-red-600 font-medium text-[14px] cursor-pointer select-none overflow-hidden disabled:cursor-wait"
      data-no-slide=""
      style={{ WebkitTouchCallout: 'none', touchAction: 'manipulation' }}
    >
      {content}
      {/* The bar: the same label in white on red, uncovered left to right. */}
      <span
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center bg-red-600"
        style={{
          color: '#FFFFFF', // not text-white: --color-white turns dark in the dark themes
          clipPath: full ? 'inset(0 0 0 0)' : 'inset(0 100% 0 0)',
          transition: `clip-path ${holding && !busy ? ms : 200}ms linear`,
        }}
      >
        {content}
      </span>
    </button>
  )
}
