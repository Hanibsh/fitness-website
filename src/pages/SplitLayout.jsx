import { useState, useEffect, useRef } from 'react'
import { Outlet, useNavigate, useParams } from 'react-router-dom'
import { useProgramsState } from '../lib/useProgramsState'
import { emptyProgram, scheduleMode, upNextDay, syncTwins, settleToday, trainedDay, nextTrainingDate, turnWeekdays } from '../lib/program'
import { getDayAnnotations } from '../lib/workoutStore'
import { isLockedProgram } from '../lib/coachSync'
import { useSplitHistory } from '../lib/useSplitHistory'
import RateSplitModal from '../components/RateSplitModal'
import { shouldAskReview } from '../lib/splitStats'
import BackButton from '../components/BackButton'

// Shell for ONE training split. Owns the split's data and hands it to whichever
// level is showing: the overview (a card per day) at /split/:id, or one day's
// exercises at /split/:id/day/:dayId.
//
// The data lives HERE rather than in each page because useProgramsState refetches
// from the account on every mount — two independent pages would flash "Loading…"
// on every tap into a day and every tap back. Mounted once, the transitions are
// instant.
//
// (Internals still say "program"/"routine" — only the user-facing wording was
// renamed to "split".)
export default function SplitLayout() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, programsState, loading, saveProgram, addRoutine, duplicateRoutine, setActiveRoutine, deleteRoutine } = useProgramsState()
  const isNew = id === 'new'
  const creatingRef = useRef(false)

  // Landing on /split/new creates a blank split, then swaps the URL to its id.
  // Creation happens HERE (not on the list page) on purpose: /split/new and
  // /split/:id are the same route element, so the component stays mounted across
  // the swap and the just-created split is already in this hook's in-memory
  // state — no reload, no race. Doing it on the list page navigated to a fresh
  // editor that reloaded storage before the write landed and 404'd.
  useEffect(() => {
    if (isNew && !loading && !creatingRef.current) {
      creatingRef.current = true
      const program = emptyProgram()
      addRoutine(program)
      navigate(`/split/${program.id}`, { replace: true })
    }
  }, [isNew, loading, addRoutine, navigate])

  const program = programsState.programs.find((p) => p.id === id) || null
  const isActive = !!program && program.id === programsState.activeId

  // The log, for "How it went" (lib/splitStats.js).
  const history = useSplitHistory(user, programsState.programs)
  const splitHistory = { ...history, programs: programsState.programs }

  // Switching splits asks how the one you're leaving went — once, and only
  // if you trained on it.
  const [askReview, setAskReview] = useState(null)
  function setActive(nextId) {
    const leaving = programsState.programs.find((p) => p.id === programsState.activeId)
    setActiveRoutine(nextId)
    if (leaving && leaving.id !== nextId && shouldAskReview(leaving, history.bySplit)) setAskReview(leaving)
  }

  // The one write path for every mutator in lib/program.js. A day that comes
  // round twice (3-version rotation) changes on both turns (syncTwins).
  function update(mutator) {
    if (!program) return
    saveProgram({ ...syncTwins(program, mutator(program)), updatedAt: Date.now() })
  }

  // Weekly (exactly 7 days): the date decides the day, so the pointer and its
  // affordances (Up next badge, Set as today) disappear — instead the card for
  // today's weekday is highlighted.
  const isWeekly = !!program && scheduleMode(program) === 'weekly'
  const todayWeekdayIndex = (new Date().getDay() + 6) % 7 // Mon=0 … Sun=6
  // Effective (rest-days-auto-passed) position, not the raw stored pointer, so
  // the badge matches what the logger and calendar say is up. A one-time local
  // annotations snapshot is fine for a display-only badge.
  const [dayAnnotations] = useState(() => getDayAnnotations())
  const upNext = program && program.days.length ? upNextDay(program, { annotations: dayAnnotations }) : null
  const pointerIndex = upNext ? program.days.indexOf(upNext.day) : -1
  // A workout logged today stays done, whatever was tapped since; the log loads
  // after the split, so it's put right here once both are in.
  const trainedToday = !!program && !!trainedDay(program, history.sessions)
  useEffect(() => {
    if (loading || history.loading || !program) return
    const settled = settleToday(program, history.sessions, { annotations: dayAnnotations })
    if (settled !== program) saveProgram(settled)
  })
  // The next workout and when, for when a rest day is up first.
  const nextWorkout = program && turnWeekdays(program) ? nextTrainingDate(program, { annotations: dayAnnotations }) : null
  const highlightIndex = isWeekly ? todayWeekdayIndex : pointerIndex

  const backLink = <BackButton />

  // Still loading, or on /split/new mid-create (the effect above is swapping the
  // URL to the real split) — show a spinner rather than a false "not found".
  if (loading || isNew) {
    return (
      <div className="pt-28 pb-24 px-6">
        <div className="max-w-2xl mx-auto">
          {backLink}
          <p className="text-[13px] text-text-muted">Loading…</p>
        </div>
      </div>
    )
  }

  if (!program) {
    return (
      <div className="pt-28 pb-24 px-6">
        <div className="max-w-2xl mx-auto">
          {backLink}
          <p className="text-[13px] text-text-muted">That split couldn’t be found — it may have been deleted.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="pt-28 pb-24 px-6">
      <div data-slide-page className="max-w-2xl mx-auto">
        <Outlet
          context={{
            user,
            program,
            update,
            isActive,
            setActiveRoutine: setActive,
            deleteRoutine,
            splitHistory,
            isWeekly,
            todayWeekdayIndex,
            pointerIndex,
            upNextToday: !!upNext?.today,
            highlightIndex,
            trainedToday,
            nextWorkout,
            dayAnnotations,
            // Sent by your coach: read-only here, with a way to a copy of your own.
            locked: isLockedProgram(program),
            duplicateRoutine,
          }}
        />
      </div>
      {askReview && <RateSplitModal program={askReview} onSave={saveProgram} onClose={() => setAskReview(null)} />}
    </div>
  )
}
