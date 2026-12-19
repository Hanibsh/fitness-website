import { useEffect, useState } from 'react'
import { Play, Pause, Check } from 'lucide-react'
import { timerElapsedMs, timerRunning, formatTimer } from '../lib/cardioTimer'

// Start / Pause / Done for one cardio entry. Owns its own one-second tick, like
// RestTimer, so a running stopwatch doesn't re-render the whole log.
const BASE = 'min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 text-[12px] font-medium border cursor-pointer'
const BTN = `${BASE} bg-white text-text-primary border-border hover:border-border-hover`
const BTN_DONE = `${BASE} bg-text-primary text-cream border-text-primary hover:bg-accent-hover`

export default function CardioTimer({ timer, entryNo, onStart, onPause, onDone }) {
  const running = timerRunning(timer)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    setNow(Date.now())
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [running])

  if (!timer) {
    return (
      <button type="button" onClick={onStart} aria-label={`Start timer for entry ${entryNo}`} className={BTN}>
        <Play className="w-3.5 h-3.5" /> Start
      </button>
    )
  }

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <span
        className={`text-[16px] font-medium tabular-nums min-w-[44px] ${running ? 'text-text-primary' : 'text-text-muted'}`}
        aria-live="off"
        aria-label={`Entry ${entryNo} timer`}
      >
        {formatTimer(timerElapsedMs(timer, now))}
      </span>
      {running ? (
        <button type="button" onClick={onPause} aria-label={`Pause entry ${entryNo}`} className={BTN}>
          <Pause className="w-3.5 h-3.5" /> Pause
        </button>
      ) : (
        <button type="button" onClick={onStart} aria-label={`Resume entry ${entryNo}`} className={BTN}>
          <Play className="w-3.5 h-3.5" /> Resume
        </button>
      )}
      <button
        type="button"
        onClick={onDone}
        aria-label={`Done — log entry ${entryNo}`}
        className={BTN_DONE}
      >
        <Check className="w-3.5 h-3.5" /> Done
      </button>
    </div>
  )
}
