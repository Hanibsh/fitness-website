// Warm-up and cool-down: how long each took, nothing more.
//
// They live on the draft as `warmup` and `cooldown`, next to the exercises
// rather than among them, so they never count as sets, volume or cardio:
//   { timer }      going or paused (the cardio stopwatch, lib/cardioTimer.js)
//   { min, from }  done: whole minutes as text, and when it began
// A saved session keeps `warmupMs` and `cooldownMs`. The session's own length
// already covers both, so they never add to it.

import { pauseTimer, startTimer, timerElapsedMs, timerRunning } from './cardioTimer'

export const PHASES = [
  { id: 'warmup', label: 'Warm-up', start: 10 },
  { id: 'cooldown', label: 'Cool-down', start: 5 },
]
export const PHASE_MAX_MIN = 120
const MIN = 60000

const paused = (phase, now) => (timerRunning(phase?.timer) ? { ...phase, timer: pauseTimer(phase.timer, now) } : phase)

// A stopwatch turned into its minutes, at least one.
function banked(phase, now) {
  if (!phase?.timer) return phase
  const min = Math.round(timerElapsedMs(phase.timer, now) / MIN)
  return { min: String(Math.min(PHASE_MAX_MIN, Math.max(1, min))), from: phase.timer.from }
}

const withoutRunningCardio = (exercises, now) =>
  (exercises || []).map((e) =>
    e.kind === 'cardio' && e.sets.some((s) => timerRunning(s.timer))
      ? { ...e, sets: e.sets.map((s) => (timerRunning(s.timer) ? { ...s, timer: pauseTimer(s.timer, now) } : s)) }
      : e
  )

// One stopwatch runs at a time. Cooling down also means the warm-up is over.
export function startPhase(draft, id, now = Date.now()) {
  const next = { ...draft, exercises: withoutRunningCardio(draft.exercises, now) }
  if (id === 'cooldown') next.warmup = banked(draft.warmup, now)
  else next.cooldown = paused(draft.cooldown, now)
  next[id] = { timer: startTimer(draft[id]?.timer, now) }
  return next
}

export const pausePhase = (draft, id, now = Date.now()) => ({ ...draft, [id]: paused(draft[id], now) })
export const finishPhase = (draft, id, now = Date.now()) => ({ ...draft, [id]: banked(draft[id], now) })

// A cardio stopwatch was started.
export const pausePhases = (draft, now = Date.now()) => ({
  ...draft, warmup: paused(draft.warmup, now), cooldown: paused(draft.cooldown, now),
})

// Set by hand; '' takes it off again.
export const setPhaseMinutes = (draft, id, value, now = Date.now()) => ({
  ...draft, [id]: Number(value) > 0 ? { min: String(value), from: draft[id]?.from || now } : undefined,
})

// The first lifting set ticked after the warm-up began ends it, at that moment.
// A set only filled in from last time (`stampAuto`) may not be done yet, so it
// doesn't. Hands back the same draft when there's nothing to end.
export function settleWarmup(draft) {
  const timer = draft?.warmup?.timer
  if (!timer) return draft
  let at = Infinity
  for (const ex of draft.exercises || []) {
    if (ex.kind === 'cardio') continue
    for (const s of ex.sets) if (s.completedAt > timer.from && !s.stampAuto && s.completedAt < at) at = s.completedAt
  }
  return at === Infinity ? draft : finishPhase(draft, 'warmup', at)
}

// What gets saved, in ms, or null. A stopwatch still going when you finish ends
// there, unless it has run so long that it was plainly forgotten.
export function phaseMs(phase, now = Date.now()) {
  if (timerRunning(phase?.timer) && timerElapsedMs(phase.timer, now) > PHASE_MAX_MIN * MIN) return null
  const min = Number(banked(phase, now)?.min)
  return min > 0 ? min * MIN : null
}

// A saved length back in the log, for editing a past session.
export const phaseFromMs = (ms) => (ms > 0 ? { min: String(Math.max(1, Math.round(ms / MIN))) } : undefined)

// When you last moved on from resting: a warm-up on the clock, or a cool-down.
// Warm-up minutes put in by hand say nothing about now.
export const phaseRestStop = (draft) =>
  Math.max(draft?.warmup?.timer?.from || 0, draft?.cooldown?.timer?.from || draft?.cooldown?.from || 0)
