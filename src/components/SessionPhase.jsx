import CardioTimer from './CardioTimer'
import NumberWheel from './NumberWheel'
import { DragHandle } from './Sortable'
import { PHASE_MAX_MIN } from '../lib/sessionPhases'

// One line in the log for the warm-up or the cool-down: a stopwatch, or minutes
// put in by hand (all a past session offers). Sits in a SortableItem: the grip
// moves it among the exercises. `planned`: the split day's minutes, in grey.
// A split day uses the same line for the minutes it plans.
export default function SessionPhase({ label, start, phase, live = false, planned = null, onStart, onPause, onDone, onMinutes }) {
  const timer = live ? phase?.timer : null
  const min = phase?.min ?? ''
  return (
    <div className="rounded-box flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border border-border bg-white px-3 py-2">
      <div className="flex items-center gap-1.5">
        <DragHandle label={`Reorder ${label.toLowerCase()}`} small className="-ml-1" />
        <p className="text-[13px] font-medium text-text-primary">{label}</p>
      </div>
      <div className="flex items-center gap-1.5">
        {live && !min && (
          <CardioTimer timer={timer} name={label.toLowerCase()} onStart={onStart} onPause={onPause} onDone={onDone} />
        )}
        {!timer && (
          <NumberWheel
            min={1} max={PHASE_MAX_MIN} start={planned || start}
            format={(n) => `${n} min`}
            value={min}
            onValueChange={onMinutes}
            placeholder={planned ? `${planned} min` : 'Min'} placeholderClassName="text-text-hint"
            title={`${label} minutes`} aria-label={`${label} minutes`}
            className="rounded-xl w-[72px] min-h-[44px] bg-white border border-border px-2 text-text-primary text-[13px] text-center outline-none focus:border-text-primary transition-colors"
          />
        )}
      </div>
    </div>
  )
}
