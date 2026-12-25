// Warm-up and cool-down: how long each took, nothing more.
//
// They live on the draft as `warmup` and `cooldown`, next to the exercises
// rather than among them, so they never count as sets, volume or cardio:
//   { timer }      going or paused (the cardio stopwatch, lib/cardioTimer.js)
//   { min, from }  done: whole minutes as text, and when it began
// A saved session keeps `warmupMs` and `cooldownMs`. The session's own length
// already covers both, so they never add to it.
//
// Where they sit among the exercises only matters on screen (logItems below).

import { exerciseBlocks } from './workoutStats'
import { moveItem } from './program'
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

// ---- Where they sit --------------------------------------------------------
//
// Dragged in the log like an exercise. Two things say where one goes:
//   draft.phaseAt  { warmup, cooldown }: the exercise the warm-up comes after
//                  and the one the cool-down comes before; null = top / bottom.
//                  Written once anything in this workout has been dragged.
//   the last place you gave it (lib/choices.js): how many cardio and lifting
//                  blocks come above the warm-up, or below the cool-down. Used
//                  until then, and when the exercise it hung on is gone.
export const WARMUP_PLACE = 'leon_log_warmup_place'
export const COOLDOWN_PLACE = 'leon_log_cooldown_place'
export const PLACE_AT_EDGE = { cardio: 0, lifts: 0 }

const isCardio = (block) => block[0].kind === 'cardio'

// How many blocks from the edge a remembered place is on this day. Stops at the
// first block it has no room for, so "after one cardio" is the top of a day
// that opens with a lift.
function fromEdge(blocks, place) {
  const left = { cardio: Number(place?.cardio) || 0, lifts: Number(place?.lifts) || 0 }
  let n = 0
  for (const b of blocks) if (left[isCardio(b) ? 'cardio' : 'lifts']-- > 0) n++; else break
  return n
}

// The log top to bottom: { id, block } per exercise or superset, and { id,
// phase } for the warm-up and cool-down. In the same gap the warm-up is first.
export function logItems(draft, places = {}) {
  const blocks = exerciseBlocks(draft?.exercises || [])
  if (!blocks.length) return []
  const holding = (id) => blocks.findIndex((b) => b.some((e) => e.id === id))
  const at = draft.phaseAt || {}

  let warm = at.warmup === null ? 0 : holding(at.warmup) + 1
  if (!warm && at.warmup !== null) warm = fromEdge(blocks, places.warmup)
  let cool = at.cooldown === null ? blocks.length : holding(at.cooldown)
  if (cool === -1) cool = blocks.length - fromEdge([...blocks].reverse(), places.cooldown)

  const items = []
  for (let i = 0; i <= blocks.length; i++) {
    if (i === warm) items.push({ id: 'warmup', phase: 'warmup' })
    if (i === cool) items.push({ id: 'cooldown', phase: 'cooldown' })
    if (i < blocks.length) items.push({ id: blocks[i][0].id, block: blocks[i] })
  }
  return items
}

// Item `from` dropped at `to`. `place` is what to remember, when it was the
// warm-up or the cool-down that moved.
export function moveLogItem(draft, places, from, to) {
  const items = logItems(draft, places)
  const moved = moveItem(items, from, to)
  if (moved === items) return { draft, phase: null, place: null }
  const above = moved.slice(0, moved.findIndex((i) => i.phase === 'warmup')).filter((i) => i.block).map((i) => i.block)
  const below = moved.slice(moved.findIndex((i) => i.phase === 'cooldown')).filter((i) => i.block).map((i) => i.block)
  const count = (blocks) => {
    const cardio = blocks.filter(isCardio).length
    return { cardio, lifts: blocks.length - cardio }
  }
  const phase = items[from].phase || null
  return {
    draft: {
      ...draft,
      exercises: moved.flatMap((i) => i.block || []),
      phaseAt: { warmup: above.at(-1)?.[0].id ?? null, cooldown: below[0]?.[0].id ?? null },
    },
    phase,
    place: phase && count(phase === 'warmup' ? above : below),
  }
}
