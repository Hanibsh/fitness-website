import { Link } from 'react-router-dom'
import { Activity, ArrowLeftRight, Plus } from 'lucide-react'

// The dashboard's session row as a square, beside small photos on a phone: what
// today is, one main button, and the others in short words under it. Same props
// and same actions as SessionActions (pages/Dashboard.jsx), so the two must
// offer the same things.
const BTN = 'flex items-center justify-center gap-1 min-w-0 h-[34px] px-1 text-[13px] font-medium no-underline cursor-pointer whitespace-nowrap transition-colors'
const MAIN = `rounded-full ${BTN} w-full bg-text-primary text-cream border-none hover:bg-accent-hover`
const OTHER = `rounded-full ${BTN} flex-1 text-[11px] min-[360px]:text-[12px] text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover`

export default function SmallSession({ live, plannedDay, idle = null, onStartNew, onNewWorkout = null, onChangeDay = null, restCardio = null }) {
  const exercises = (n) => `${n} exercise${n !== 1 ? 's' : ''}`
  if (live) {
    return (
      <Square title={live.isEdit ? 'Editing' : 'In progress'} sub={[live.name, live.stale ? 'from an earlier day' : exercises(live.exerciseCount)].filter(Boolean).join(' · ')}>
        <Link to="/log" state={{ resumeDraft: true }} className={MAIN}>Continue</Link>
        {!live.isEdit && <button type="button" onClick={onStartNew} className={`${OTHER} w-full flex-none`}>Start new</button>}
      </Square>
    )
  }

  // Something other than the plan: the chooser, or the blank log.
  const newWorkout = (className, children) =>
    onNewWorkout ? (
      <button type="button" onClick={onNewWorkout} aria-label="New workout" className={className}>{children}</button>
    ) : (
      <Link to="/log" aria-label="New workout" className={className}>{children}</Link>
    )
  const leads = plannedDay || restCardio // else a new workout is the main button

  return (
    <Square
      title={plannedDay ? plannedDay.name : idle ? idle.title : 'No session yet'}
      sub={plannedDay ? exercises(plannedDay.exercises.length) : idle?.next}
    >
      {plannedDay ? (
        <Link to="/log" state={{ startPlannedDay: plannedDay.id }} aria-label={`Start ${plannedDay.name}`} className={MAIN}>Start</Link>
      ) : restCardio ? (
        <Link to="/log" state={restCardio.plannedDayId ? { startPlannedDay: restCardio.plannedDayId } : { logCardio: true }} className={MAIN}>
          <Activity className="w-3.5 h-3.5 shrink-0" /> {restCardio.plannedDayId ? 'Start cardio' : 'Log cardio'}
        </Link>
      ) : (
        newWorkout(MAIN, 'Start a workout')
      )}
      {(leads || onChangeDay) && (
        <div className="flex gap-1 min-[360px]:gap-1.5">
          {leads && newWorkout(OTHER, <><Plus className="w-2.5 h-2.5 min-[360px]:w-3 min-[360px]:h-3 shrink-0" /> {onChangeDay ? 'New' : 'New workout'}</>)}
          {onChangeDay && (
            <button type="button" onClick={onChangeDay} aria-label="Change day" className={OTHER}>
              <ArrowLeftRight className="w-2.5 h-2.5 min-[360px]:w-3 min-[360px]:h-3 shrink-0" /> {leads ? 'Swap' : 'Change day'}
            </button>
          )}
        </div>
      )}
    </Square>
  )
}

function Square({ title, sub, children }) {
  return (
    <div role="group" aria-label="Today’s session" className="absolute inset-0 overflow-hidden flex flex-col rounded-card bg-white border border-border p-2.5 min-[360px]:p-3.5">
      <p className="text-[13px] leading-snug font-medium text-text-primary break-words line-clamp-1 min-[360px]:line-clamp-2">{title}</p>
      {sub && <p className="text-[11px] leading-snug text-text-light break-words line-clamp-1">{sub}</p>}
      <div className="mt-auto flex flex-col gap-1.5">{children}</div>
    </div>
  )
}
