import { useMemo, useState } from 'react'
import { Plus, TrendingUp, X } from 'lucide-react'
import ExerciseProgress from './ExerciseProgress'
import ExerciseSelect from './ExerciseSelect'
import GlideSwitch from './GlideSwitch'
import LiftsTogether from './LiftsTogether'
import SectionHeading from './SectionHeading'
import SeeAllLink from './SeeAllLink'
import { ALL_LIFTS, MAX_TRACKED, trackedLifts } from '../lib/progress'
import { loggedExerciseNames } from '../lib/workoutStats'
import { useStoredState } from '../lib/useStoredState'

const NONE = []

// The Lift progress card's inside: up to three lifts and a switch to glide
// between them, All (one graph, LiftsTogether) first. The measure and the range
// are the same for all of them (ExerciseProgress). See all opens the Progress page on the lift on
// show; cardio isn't there, so it opens the Cardio page. `clientId`: a coach
// looking at a client, whose lifts are remembered apart (their Progress is a
// tab, so no See all).
export default function LiftProgress({ sessions, unit, clientId = null, empty }) {
  const names = useMemo(() => loggedExerciseNames(sessions), [sessions])
  const suffix = clientId ? `:${clientId}` : ''
  const [saved, setSaved] = useStoredState(`leon_exercise_lifts${suffix}`, NONE)
  const [picked, setPicked] = useStoredState(`leon_exercise_lift${suffix}`, '')
  const [adding, setAdding] = useState(false)
  const { lifts, current } = useMemo(() => trackedLifts(saved, picked, names), [saved, picked, names])
  const all = current === ALL_LIFTS
  const tracked = useMemo(() => {
    const newest = [...sessions].sort((a, b) => b.date - a.date)
    return lifts.map((name) => {
      const is = (e) => e.name.trim().toLowerCase() === name.trim().toLowerCase()
      const last = newest.find((s) => s.exercises.some(is))
      return { name, kind: last?.exercises.find(is).kind === 'cardio' ? 'cardio' : 'strength' }
    })
  }, [sessions, lifts])
  const kind = tracked.find((l) => l.name === current)?.kind || 'strength'
  const onlyCardio = all ? tracked.every((l) => l.kind === 'cardio') : kind === 'cardio'

  const seeAll = !clientId && current && (
    <SeeAllLink to={onlyCardio ? '/cardio' : all ? '/progress' : `/progress?lift=${encodeURIComponent(current)}`} />
  )
  const heading = <SectionHeading icon={TrendingUp} right={seeAll || null}>Lift progress</SectionHeading>

  if (!current) return <>{heading}<p className="text-[13px] text-text-muted">{empty}</p></>

  const untracked = names.filter((n) => !lifts.includes(n))
  const canAdd = lifts.length < MAX_TRACKED && untracked.length > 0
  function change(name) {
    // Already on the switch: go there rather than have it twice.
    if (!lifts.includes(name)) setSaved(lifts.map((n) => (n === current ? name : n)))
    setPicked(name)
  }
  function add(name) {
    setSaved([...lifts, name])
    if (!all) setPicked(name) // on All, it joins the graph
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
      {heading}
      {lifts.length > 1 && (
        <GlideSwitch
          options={[
            { value: ALL_LIFTS, label: 'All', words: 'All lifts on one graph', itemClass: 'shrink-0 px-2.5 sm:px-4 py-1.5 text-[11px] sm:text-[12px]' },
            ...lifts.map((n) => ({ value: n, words: n, label: <span className="line-clamp-3 break-words hyphens-auto">{n}</span> })),
          ]}
          value={current}
          onChange={setPicked}
          label="Lift"
          itemClass="flex-1 basis-0 min-w-0 px-1.5 sm:px-3 py-1.5 text-[11px] sm:text-[12px] leading-tight"
          className="mb-3"
        />
      )}
      {(!all || canAdd) && <div className="flex flex-wrap items-center gap-2 mb-2">
        {!all && (
          <div className="flex items-center gap-2 w-full sm:w-80">
            <ExerciseSelect value={current} options={names} onChange={change} className="flex-1 min-w-0" />
            {lifts.length > 1 && (
              <button
                type="button"
                onClick={remove}
                aria-label={`Remove ${current}`}
                className="rounded-full shrink-0 inline-flex items-center justify-center w-10 h-10 bg-cream border border-border text-text-muted hover:text-text-primary cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
        {canAdd && (
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            aria-expanded={adding}
            className="rounded-full inline-flex items-center gap-1 px-2.5 py-2 text-[12px] bg-cream border border-dashed border-border text-text-muted hover:text-text-primary cursor-pointer transition-colors"
          >
            <Plus className="w-3 h-3" /> Add lift
          </button>
        )}
      </div>}
      {adding && canAdd && (
        <ExerciseSelect startOpen value="" options={untracked} onChange={add} placeholder="Pick a lift" ariaLabel="Lift to add" className="w-full sm:w-80 mb-2" />
      )}
      <div className="-mx-1">
        {all ? (
          <LiftsTogether lifts={tracked} sessions={sessions} unit={unit} />
        ) : (
          <ExerciseProgress exerciseName={current} kind={kind} sessions={sessions} unit={unit} />
        )}
      </div>
    </>
  )
}
