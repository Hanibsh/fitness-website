// The numbers behind Training time & rest: the dashboard card, its page
// (/training-time) and the lines on Progress. Pure functions over the logged
// sessions; scripts/test-time.mjs checks them.
//
// Session length is durationMs (start to finish). Rest is measured between
// ticked-off sets, with the set's own time taken off (workoutStats restBefore).

import { dbIdOf, weekStart } from './dashboardInsights'
import { getExercise, currentExerciseName } from './exerciseLibrary'
import { bucketRange, shiftWeek } from './rangeBuckets'
import { isStampedSet, restBefore, restBetweenSets, restPairs, setHasWork, setWorkSec } from './workoutStats'

const MIN = 60000
const HOUR = 3600000
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const round1 = (v) => Math.round(v * 10) / 10
const lifts = (s) => (s.exercises || []).filter((ex) => ex.kind !== 'cardio')
const restsOf = (s) => lifts(s).flatMap(restBetweenSets)

function summarise(sessions) {
  const timed = sessions.filter((s) => s.durationMs > 0).map((s) => s.durationMs)
  const rest = mean(sessions.flatMap(restsOf))
  return {
    sessions: sessions.length,
    timed: timed.length,
    hours: round1(timed.reduce((a, b) => a + b, 0) / HOUR),
    avgMin: timed.length ? Math.round(mean(timed) / MIN) : null,
    restSec: rest == null ? null : Math.round(rest),
  }
}

// Totals for a window [from, to): { sessions, timed, hours, avgMin, restSec }.
export function timeInWindow(sessions, from, to = Infinity) {
  return summarise(sessions.filter((s) => s.date >= from && s.date < to))
}

export const timeWeek = (sessions, start) => timeInWindow(sessions, start, shiftWeek(start, 1))

// The Over time bars (rangeBuckets.js).
export function timeRange(sessions, rangeId, now = Date.now(), firstDate = now) {
  return bucketRange(rangeId, now, firstDate, (from, to) => timeInWindow(sessions, from, to))
}

// ---- Where the time goes ---------------------------------------------------------
// One session cut into { total, warmup, lifting, rest, cardio, cooldown, other }
// (ms). Rest is
// the gap between two sets in a row of the same exercise or superset; `other`
// is what's left: setting up, changing machines, waiting. Null when the session
// can't say — no length, or sets filled in together instead of ticked off live.
export function sessionSplit(session) {
  if (!(session.durationMs > 0)) return null
  const stamped = []
  let sets = 0
  let lifting = 0
  let cardio = 0
  for (const ex of session.exercises || []) {
    for (const set of ex.sets || []) {
      if (!setHasWork(set, ex.kind)) continue
      if (ex.kind === 'cardio') {
        cardio += Number(set.duration) * MIN
        continue
      }
      sets++
      lifting += setWorkSec(set) * 1000
      if (isStampedSet(set, ex.kind)) stamped.push({ set, group: ex.supersetId || ex })
    }
  }
  if ((!sets && !cardio) || stamped.length < sets * 0.8) return null
  stamped.sort((a, b) => a.set.completedAt - b.set.completedAt)
  let rest = 0
  let gaps = 0
  let measured = 0
  for (let i = 1; i < stamped.length; i++) {
    if (stamped[i].group !== stamped[i - 1].group) continue
    gaps++
    const sec = restBefore(stamped[i - 1].set, stamped[i].set)
    if (sec == null) continue
    measured++
    rest += sec * 1000
  }
  if (measured < gaps / 2) return null
  const warmup = Number(session.warmupMs) || 0
  const cooldown = Number(session.cooldownMs) || 0
  const known = warmup + lifting + rest + cardio + cooldown
  // More work than minutes: the length, cardio or warm-up was put in wrong.
  if (known > session.durationMs * 1.1) return null
  const total = Math.max(session.durationMs, known)
  return { total, warmup, lifting, rest, cardio, cooldown, other: total - known }
}

// The average of those since `from`: the same parts plus { count }, or null.
export function timeSplit(sessions, from = -Infinity) {
  const all = sessions.filter((s) => s.date >= from).map(sessionSplit).filter(Boolean)
  if (!all.length) return null
  const avg = (key) => mean(all.map((x) => x[key]))
  const parts = Object.keys(all[0]).map((key) => [key, avg(key)])
  return { count: all.length, ...Object.fromEntries(parts) }
}

// ---- By workout ---------------------------------------------------------------------
// Timed sessions since `from` by name (Push, Legs…), longest first:
// [{ name, sessions, avgMin, restSec, … }].
export function timeByWorkout(sessions, from = -Infinity) {
  const groups = new Map()
  for (const s of [...sessions].sort((a, b) => b.date - a.date)) {
    if (s.date < from || !(s.durationMs > 0)) continue
    const name = (s.name || '').trim() || 'Workout'
    const key = name.toLowerCase()
    if (!groups.has(key)) groups.set(key, { name, list: [] })
    groups.get(key).list.push(s)
  }
  return [...groups.values()].map((g) => ({ name: g.name, ...summarise(g.list) })).sort((a, b) => b.avgMin - a.avgMin)
}

// ---- Rest by exercise -----------------------------------------------------------------
// Your average rest per movement since `from` against the DB's recommended range
// (restSeconds), most rests first:
// [{ name, type, sec, count, lo, hi, status: 'short'|'ok'|'long'|null, off }]
// `off`: seconds outside the range, 0 inside it.
export function restByExercise(sessions, from = -Infinity) {
  const byName = new Map()
  for (const s of sessions) {
    if (s.date < from) continue
    for (const ex of lifts(s)) {
      const rests = restBetweenSets(ex)
      if (!rests.length) continue
      const name = currentExerciseName(ex)
      const key = name.toLowerCase()
      const db = getExercise(dbIdOf(ex))
      const cur = byName.get(key) || { name, type: db?.type || null, range: db?.restSeconds || [], rests: [] }
      cur.rests.push(...rests)
      byName.set(key, cur)
    }
  }
  return [...byName.values()]
    .map(({ name, type, range, rests }) => {
      const sec = Math.round(mean(rests))
      const [lo = null, hi = null] = range
      const status = lo == null ? null : sec < lo ? 'short' : sec > hi ? 'long' : 'ok'
      const off = status === 'short' ? lo - sec : status === 'long' ? sec - hi : 0
      return { name, type, sec, count: rests.length, lo, hi, status, off }
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

// The average rest on compound and on isolation lifts, from restByExercise's
// rows: { compound, isolation }, each { sec, count } or null.
export function restByType(rows) {
  const of = (type) => {
    const mine = rows.filter((r) => r.type === type)
    const count = mine.reduce((n, r) => n + r.count, 0)
    return count ? { sec: Math.round(mine.reduce((n, r) => n + r.sec * r.count, 0) / count), count } : null
  }
  return { compound: of('compound'), isolation: of('isolation') }
}

// ---- Does rest pay off? -----------------------------------------------------------------
// Per lift: the reps lost from one set to the next at the same weight, after
// your shorter rests against after your longer ones (its rests cut in half, by
// length). Reps in reserve count as reps, so stopping early isn't a loss.
// A lift needs EFFECT_MIN such sets, and halves at least 30 s apart.
export const EFFECT_MIN = 8
const EFFECT_GAP_SEC = 30

const sidesOf = (set) => (set.left ? [set.left, set.right].filter((x) => Number(x?.reps) > 0) : [set])
const has = (v) => v !== '' && v != null

function repsLost(prev, set) {
  const a = sidesOf(prev)
  const b = sidesOf(set)
  if (!!prev.left !== !!set.left || a.length !== b.length) return null
  if (a.some((x, i) => (Number(x.weight) || 0) !== (Number(b[i].weight) || 0))) return null
  const rir = [...a, ...b].every((x) => has(x.rir))
  const reps = (x) => Number(x.reps) + (rir ? Number(x.rir) : 0)
  return mean(a.map((x, i) => reps(x) - reps(b[i])))
}

// [{ name, count, short: { sec, lost }, long: { sec, lost }, saved }], biggest
// difference first. `saved`: reps a set the longer rests keep.
export function restEffect(sessions) {
  const byName = new Map()
  for (const s of sessions) {
    for (const ex of lifts(s)) {
      for (const { prev, set, sec } of restPairs(ex)) {
        const lost = repsLost(prev, set)
        if (lost == null) continue
        const name = currentExerciseName(ex)
        const key = name.toLowerCase()
        if (!byName.has(key)) byName.set(key, { name, pairs: [] })
        byName.get(key).pairs.push({ sec, lost })
      }
    }
  }
  const half = (pairs) => ({ sec: Math.round(mean(pairs.map((p) => p.sec))), lost: round1(mean(pairs.map((p) => p.lost))) })
  const rows = []
  for (const { name, pairs } of byName.values()) {
    if (pairs.length < EFFECT_MIN) continue
    pairs.sort((a, b) => a.sec - b.sec)
    const n = Math.floor(pairs.length / 2)
    const short = half(pairs.slice(0, n))
    const long = half(pairs.slice(-n))
    if (long.sec - short.sec < EFFECT_GAP_SEC) continue
    rows.push({ name, count: pairs.length, short, long, saved: round1(short.lost - long.lost) })
  }
  return rows.sort((a, b) => Math.abs(b.saved) - Math.abs(a.saved) || b.count - a.count)
}

// ---- Progress lines -----------------------------------------------------------------------
// A point a week, on its Monday, like the food lines: { hours, length, rest }.
// This week has no hours point until it's over, and a week whose sessions
// have no length has none either; a week off between two others is 0 hours.
export function timeSeries(sessions, cutoff = 0, now = Date.now()) {
  const weeks = new Map()
  for (const s of sessions) {
    const start = weekStart(s.date)
    if (!weeks.has(start)) weeks.set(start, [])
    weeks.get(start).push(s)
  }
  const out = { hours: [], length: [], rest: [] }
  if (!weeks.size) return out
  const thisWeek = weekStart(now)
  let start = Math.min(...weeks.keys())
  for (; start <= thisWeek; start = shiftWeek(start, 1)) {
    if (shiftWeek(start, 1) <= cutoff) continue
    const t = summarise(weeks.get(start) || [])
    if (start < thisWeek && (t.timed || !t.sessions)) out.hours.push({ date: start, value: t.hours })
    if (t.avgMin != null) out.length.push({ date: start, value: t.avgMin })
    if (t.restSec != null) out.rest.push({ date: start, value: t.restSec })
  }
  // Someone whose log never had lengths has no hours, not weeks of zero.
  if (!out.hours.some((p) => p.value > 0)) out.hours = []
  return out
}

// The same as lines for Compare (lib/useProgressLines.js bodyMetrics).
export function timeMetrics(sessions, cutoff = 0, now = Date.now()) {
  const drawn = timeSeries(sessions, cutoff, now)
  const ever = timeSeries(sessions, 0, now)
  const line = (id, label, unit, key) => ({ id, label, unit, points: drawn[key], ever: ever[key].length > 0 })
  return [
    line('hours', 'Training hours', 'h', 'hours'),
    line('length', 'Session length', 'min', 'length'),
    line('rest', 'Rest', 'sec', 'rest'),
  ]
}
