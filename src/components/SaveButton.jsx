import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { popTick } from '../lib/setMotion'

const RING_MS = 400 // the least the ring shows, so a quick save doesn't flicker

// Save → a ring turning → a tick that pops in with "Saved". The three sit on
// top of each other, so the button is always as wide as the widest. A failed
// save is simply Save again; the page says what went wrong.
export default function SaveButton({ saving, saved, disabled, onClick }) {
  const [holding, setHolding] = useState(false)
  const timer = useRef(null)
  const tick = useRef(null)

  useEffect(() => {
    if (!saving) return
    clearTimeout(timer.current)
    setHolding(true)
    const since = Date.now()
    return () => { timer.current = setTimeout(() => setHolding(false), Math.max(0, RING_MS - (Date.now() - since))) }
  }, [saving])

  const state = saving || (saved && holding) ? 'saving' : saved ? 'saved' : 'idle'
  useLayoutEffect(() => { if (state === 'saved') popTick(tick.current) }, [state])

  const face = (name) => ({
    'aria-hidden': state !== name,
    className: `col-start-1 row-start-1 inline-flex items-center justify-center gap-2 transition-opacity duration-150 motion-reduce:transition-none ${state === name ? 'opacity-100' : 'opacity-0'}`,
  })

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || state === 'saving'}
      className={`rounded-full inline-grid bg-text-primary text-cream font-medium px-7 py-3 border-none cursor-pointer text-[14px] hover:bg-accent-hover transition-colors disabled:cursor-not-allowed ${disabled ? 'opacity-50' : ''}`}
    >
      <span {...face('idle')}>Save</span>
      <span {...face('saving')}>
        <span aria-hidden="true" className={`w-4 h-4 rounded-full border-2 border-cream border-t-transparent ${state === 'saving' ? 'animate-spin motion-reduce:animate-none' : ''}`} />
        Saving…
      </span>
      <span {...face('saved')}>
        <span ref={tick} aria-hidden="true" className="inline-flex"><Check className="w-4 h-4" /></span>
        Saved
      </span>
    </button>
  )
}
