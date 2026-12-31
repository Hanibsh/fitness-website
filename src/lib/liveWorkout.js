// What's happening in the workout right now: the rest clock, and what the
// bubble on every other page says (components/WorkoutBubble.jsx).
//
// The rest clock lived inside WorkoutTracker while the log was the only page
// that showed it. Two pages working it out separately would sooner or later
// show two different times, so both ask here.

import { exerciseIdForName } from './exerciseLibrary'
import { cardioBeforeIds } from './program'
import { setHasWork, isStampedSet, REST_STALE_SEC } from './workoutStats'
import { draftIsLive, isLeftoverDraft } from './draftState'
import { timerElapsedMs, timerRunning } from './cardioTimer'
import { PHASES, phaseRestStop } from './sessionPhases'
import { firstSetAt } from './workoutStore'

// What the rest clock counts from: the most recent set holding real work,
// warm-ups included. `isStampedSet` rather than `isLoggedSet` — the two part
// company exactly here. You rest after a warm-up like you rest after anything
// else, and a clock that ignored them sat there counting from the previous
// exercise while you worked up to your first heavy set. The recorded "avg
// rest" still uses `isLoggedSet` and still ignores warm-ups; what's on screen
// and what's in your history are answering different questions.
//
// The winning set's exercise comes back too — that's where the rest target
// shown in the widget comes from — and whether it was a warm-up, because the
// target doesn't apply to one.
function lastLoggedLift(exercises) {
  let at = 0
  let name = ''
  let exerciseId = null
  let setId = null
  let warmup = false
  for (const ex of exercises) {
    // Cardio is never something you rest after — it used to restart the
    // clock with no target, counting through the walk you'd just logged.
    if (ex.kind === 'cardio') continue
    for (const s of ex.sets) {
      if (!isStampedSet(s, ex.kind) || s.completedAt <= at) continue
      at = s.completedAt
      name = ex.name
      exerciseId = ex.exerciseId || exerciseIdForName(ex.name)
      setId = s.id
      warmup = s.type === 'warmup'
    }
  }
  return at ? { at, name, exerciseId, setId, warmup } : null
}

// The entry logged last, cardio included, by id.
function lastLoggedId(exercises) {
  let last = null
  for (const ex of exercises) {
    for (const s of ex.sets) if (isStampedSet(s, ex.kind) && s.completedAt > (last?.completedAt || 0)) last = s
  }
  return last?.id
}

// A manual tap wins over the derived anchor when it's more recent; the next
// logged set takes it back. `dismissedAt` hides the number the same way,
// until a newer set revives it — the widget itself stays put, showing its
// idle face, so there's always something to tap to start a rest.
//
// The clock stops after your last lift. Two signals, either is enough:
// every lifting row holds work (nothing left to rest for), or a cardio entry
// was logged after it (you've moved on, even past a set you skipped). Cardio
// AHEAD of the first lift doesn't count — backfilling the warm-up walk
// mid-session isn't moving on. Cardio between lifts pauses the clock until
// the next set. A tap on the bubble still starts a rest. Starting a cardio
// timer counts as moving on too — the clock stops the moment you press
// Start, not when you finally log the minutes. So does the warm-up stopwatch
// or a cool-down (lib/sessionPhases.js).
export function restClock(draft, restTimer) {
  const exercises = draft?.exercises || []
  const lastLogged = lastLoggedLift(exercises)

  let movedOnAt = phaseRestStop(draft)
  const warmup = cardioBeforeIds(exercises)
  for (const ex of exercises) {
    if (ex.kind !== 'cardio' || warmup.has(ex.id)) continue
    for (const s of ex.sets) {
      if (isStampedSet(s, ex.kind) && s.completedAt > movedOnAt) movedOnAt = s.completedAt
      if (s.timer?.from > movedOnAt) movedOnAt = s.timer.from
    }
  }

  const lifts = exercises.filter((e) => e.kind !== 'cardio')
  const liftsFinished =
    !!lastLogged && lifts.every((e) => e.sets.length > 0 && e.sets.every((s) => setHasWork(s, e.kind)))
  // "Done lifting" said outright — for the day you skip a lift and every row
  // never fills. Holds until a lift set is logged after it.
  const liftsDoneAt = draft?.liftsDoneAt && draft.liftsDoneAt >= (lastLogged?.at || 0) ? draft.liftsDoneAt : 0

  const derivedAnchor = liftsFinished || liftsDoneAt ? 0 : lastLogged?.at || 0
  // A manual tap only counts if it came after your latest set: an old tap
  // must not come back to life once the derived anchor stops.
  const manualAnchor = (restTimer.anchor || 0) > (lastLogged?.at || 0) ? restTimer.anchor : 0
  const anchor = Math.max(manualAnchor, derivedAnchor)
  const counts = anchor > (restTimer.dismissedAt || 0) && anchor >= movedOnAt && anchor >= liftsDoneAt

  return { lastLogged, liftsFinished, liftsDoneAt, anchorTs: counts ? anchor : null }
}

// The bubble: null when nothing is going on, else { kind, label, ms, landAt }.
// `landAt` is where a tap on it opens the log (lib/useLandAt.js): the id of the
// set you logged last, or the stopwatch it shows (a cardio entry's id, 'warmup'
// or 'cooldown'). Missing when nothing is logged yet: the top.
//
// Only a workout happening NOW — not a past one open for editing or being
// filled in, not a leftover, and not one untouched for four hours
// (draftIsLive). The rest time shows for as long as the log would show it.
export function workoutBubble(draft, { restTimer, program = null, now = Date.now() }) {
  if (!draft?.exercises?.length || draft.editingId || !draftIsLive(draft, now)) return null
  if (draft.backdated && new Date(draft.date).toDateString() !== new Date(now).toDateString()) return null
  // The split saved on this device can be an older one than the workout came
  // from; that alone doesn't make the workout a leftover.
  const own = program?.id === draft.programId ? program : null
  if (isLeftoverDraft(draft, { program: own, now })) return null

  const { lastLogged, anchorTs } = restClock(draft, restTimer)

  // The latest stopwatch: cardio, warm-up or cool-down. One runs at a time; a
  // paused one counts until you lift again.
  let timer = null
  let watch = null
  const consider = (t, kind, label, landAt) => {
    if (!t || (timer && !timerRunning(t) && (timerRunning(timer) || t.from <= timer.from))) return
    timer = t
    watch = { kind, label, ms: timerElapsedMs(t, now), landAt }
  }
  // Cardio paused by a warm-up or cool-down isn't what you're doing, even once
  // that one is done.
  const phaseFrom = Math.max(0, ...PHASES.map(({ id }) => draft[id]?.timer?.from || draft[id]?.from || 0))
  for (const ex of draft.exercises) {
    if (ex.kind !== 'cardio') continue
    for (const s of ex.sets) if (timerRunning(s.timer) || s.timer?.from > phaseFrom) consider(s.timer, 'cardio', 'Cardio', s.id)
  }
  for (const { id, label } of PHASES) consider(draft[id]?.timer, id, label, id)
  if (timerRunning(timer)) return watch

  const rested = anchorTs ? now - anchorTs : -1
  if (restTimer.enabled && rested >= 0 && rested <= REST_STALE_SEC * 1000) {
    return { kind: 'rest', label: 'Rest', ms: rested, landAt: lastLogged?.setId }
  }

  if (timer?.from > (lastLogged?.at || 0)) return watch

  const start = draft.sessionStartedAt || firstSetAt(draft.exercises)
  const ms = start ? Math.max(0, now - start) : null
  const landAt = lastLoggedId(draft.exercises)
  return draft.exercises.every((e) => e.kind === 'cardio')
    ? { kind: 'cardio', label: 'Cardio', ms, landAt }
    : { kind: 'workout', label: 'Workout', ms, landAt }
}
