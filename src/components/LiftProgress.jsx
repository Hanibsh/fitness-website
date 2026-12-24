import { useMemo, useState } from 'react'
import { Plus, X } from 'lucide-react'
import ExerciseProgress from './ExerciseProgress'
import ExerciseSelect from './ExerciseSelect'
import GlideSwitch from './GlideSwitch'
import { MAX_TRACKED, trackedLifts } from '../lib/progress'
import { loggedExerciseNames } from '../lib/workoutStats'
import { useStoredState } from '../lib/useStoredState'

const NONE = []

// The Exercise progress card's inside: up to three lifts, one on show, and a
// switch to glide between them. The measure and the range are the same for all
// of them (ExerciseProgress). `clientId`: a coach looking at a client, whose
// lifts are remembered apart.
export default function LiftProgress({ sessions, unit, clientId = null, empty }) {
  const names = useMemo(() => loggedExerciseNames(sessions), [sessions])
  const suffix = clientId ? `:${clientId}` : ''
  const [saved, setSaved] = useStoredState(`leon_exercise_lifts${suffix}`, NONE)
  const [picked, setPicked] = useStoredState(`leon_exercise_lift${suffix}`, '')
  const [adding, setAdding] = useState(false)
  const { lifts, current } = useMemo(() => trackedLifts(saved, picked, names), [saved, picked, names])
  const kind = useMemo(() => {
    const is = (e) => e.name.trim().toLowerCase() === current.trim().toLowerCase()
    const last = [...sessions].sort((a, b) => b.date - a.date).find((s) => s.exercises.some(is))
    return last?.exercises.find(is).kind === 'cardio' ? 'cardio' : 'strength'
  }, [sessions, current])

  if (!current) return <p className="text-[13px] text-text-muted">{empty}</p>

  const untracked = names.filter((n) => !lifts.includes(n))
  function change(name) {
    // Already on the switch: go there rather than have it twice.
    if (!lifts.includes(name)) setSaved(lifts.map((n) => (n === current ? name : n)))
    setPicked(name)
  }
  function add(name) {
    setSaved([...lifts, name])
    setPicked(name)
    setAdding(false)
  }
  function remove() {
    const at = lifts.indexOf(current)
    const rest = lifts.filter((n) => n !== current)
    setSaved(rest)
    setPicked(rest[Math.min(at, rest.length - 1)])
  }

  return (
    <>
      {lifts.length > 1 && (
        <GlideSwitch
          options={lifts.map((n) => ({ value: n, words: n, label: <span className="line-clamp-3 break-words hyphens-auto">{n}</span> }))}
          value={current}
          onChange={setPicked}
          label="Lift"
          itemClass="flex-1 basis-0 min-w-0 px-1.5 sm:px-3 py-1.5 text-[11px] sm:text-[12px] leading-tight"
          className="mb-3"
        />
      )}
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <div className="flex w-full sm:w-80">
          <ExerciseSelect value={current} options={names} onChange={change} className="flex-1 min-w-0" />
          {lifts.length > 1 && (
            <button
              type="button"
              onClick={remove}
              aria-label={`Remove ${current}`}
              className="shrink-0 inline-flex items-center justify-center w-10 -ml-px bg-cream border border-border text-text-muted hover:text-text-primary cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        {lifts.length < MAX_TRACKED && untracked.length > 0 && (
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            aria-expanded={adding}
            className="inline-flex items-center gap-1 px-2.5 py-2 text-[12px] bg-cream border border-dashed border-border text-text-muted hover:text-text-primary cursor-pointer transition-colors"
          >
            <Plus className="w-3 h-3" /> Add lift
          </button>
        )}
      </div>
      {adding && lifts.length < MAX_TRACKED && (
        <ExerciseSelect startOpen value="" options={untracked} onChange={add} placeholder="Pick a lift" ariaLabel="Lift to add" className="w-full sm:w-80 mb-2" />
      )}
      <div className="-mx-1">
        <ExerciseProgress exerciseName={current} kind={kind} sessions={sessions} unit={unit} />
      </div>
    </>
  )
}
