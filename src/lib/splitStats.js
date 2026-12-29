// How a split went: how long you ran it, how often you trained, what got
// stronger, how much volume each muscle got, and what the scale did meanwhile.
//
// Everything comes from the log — no new table. A session belongs to a split
// through facts it already carries:
//   1. `programId` on its exercises — stamped by makeSession since 2026-12-20
//      for sessions started from a split;
//   2. otherwise its exercises' `plannedExerciseId`, the split row each one was
//      started from (draftFromDay). A duplicated split copies those row ids,
//      so when two splits share them the one that existed at the time, and
//      was made most recently, wins.
// A session logged without starting it from a split has neither, and counts
// for no split.

import { dayForPlannedExercise, scheduleMode, shownDays, shownDay, timesAWeek, turnWeekdays } from './program'
import { sessionStats, sessionSources, withSources, mainMuscleGroup } from './planStats'
import {
  buildSeries, metricById, sessionPRs, sessionAvgRest, convertWeight,
  canonicalExerciseId, LATERALITIES,
} from './workoutStats'
import { exerciseIdForName } from './exerciseLibrary'

const DAY = 864e5

function startOfDay(ts) {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

// ---- Which split a session came from ---------------------------------------

// plan-row id -> the splits holding it (more than one after a duplicate).
function rowIndex(programs) {
  const index = new Map()
  for (const p of programs) {
    for (const d of p.days || []) {
      for (const pe of d.exercises || []) {
        if (!index.has(pe.id)) index.set(pe.id, [])
        index.get(pe.id).push(p)
      }
    }
  }
  return index
}

function attribute(session, programs, index) {
  const ids = new Set(programs.map((p) => p.id))
  const votes = new Map()
  for (const ex of session.exercises || []) {
    if (ex.programId && ids.has(ex.programId)) return ex.programId
    for (const p of index.get(ex.plannedExerciseId) || []) votes.set(p, (votes.get(p) || 0) + 1)
  }
  if (!votes.size) return null
  const sessionDay = startOfDay(session.date) + DAY
  const ranked = [...votes.entries()].sort((a, b) => {
    // A split made after the session can't have produced it.
    const aOk = !(a[0].createdAt > sessionDay)
    const bOk = !(b[0].createdAt > sessionDay)
    if (aOk !== bOk) return aOk ? -1 : 1
    if (b[1] !== a[1]) return b[1] - a[1]
    return (b[0].createdAt || 0) - (a[0].createdAt || 0)
  })
  return ranked[0][0].id
}

// split id -> its sessions, oldest first.
export function sessionsBySplit(sessions = [], programs = []) {
  const index = rowIndex(programs)
  const out = new Map()
  for (const s of sessions) {
    const id = attribute(s, programs, index)
    if (!id) continue
    if (!out.has(id)) out.set(id, [])
    out.get(id).push(s)
  }
  for (const list of out.values()) list.sort((a, b) => a.date - b.date)
  return out
}

// The split day a session was started from: the day most of its rows point at.
export function sessionDayId(program, session) {
  const votes = new Map()
  for (const ex of session.exercises || []) {
    const day = dayForPlannedExercise(program, ex.plannedExerciseId)
    if (day) votes.set(day.id, (votes.get(day.id) || 0) + 1)
  }
  let best = null
  for (const [id, n] of votes) if (!best || n > best[1]) best = [id, n]
  // Both turns of a workout that comes round twice are the one day.
  return best ? shownDay(program, program.days.find((d) => d.id === best[0])).id : null
}

// How often each training day of a split has been done since it was made, in the
// split's own order, never-done days included. The active split is all the
// dashboard has loaded, so sessions that name another split, or are older than
// this one, are left out here rather than matched to a copy of it.
export function splitDayCounts(program, sessions = []) {
  const from = Number.isFinite(program?.createdAt) ? startOfDay(program.createdAt) : -Infinity
  const own = sessions.filter((s) => s.date >= from && !(s.exercises || []).some((ex) => ex.programId && ex.programId !== program.id))
  const done = new Map()
  for (const s of sessionsBySplit(own, [program]).get(program.id) || []) {
    const id = sessionDayId(program, s)
    if (id) done.set(id, (done.get(id) || 0) + 1)
  }
  return shownDays(program)
    .filter((d) => d.kind !== 'rest')
    .map((d) => ({ id: d.id, label: d.name || 'Workout', value: done.get(d.id) || 0 }))
}

// ---- Its lifts, for Compare ---------------------------------------------------

// The order the muscle choices come in (planStats mainMuscleGroup's values).
const MUSCLE_ORDER = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Core', 'Neck and Traps']

const loaded = (s) => Number(s?.weight) > 0 && Number(s?.reps) > 0
const hasLoadedSet = (ex) =>
  ex.kind !== 'cardio' && !!ex.name?.trim() &&
  (ex.sets || []).some((s) => s.type !== 'warmup' && (loaded(s) || loaded(s.left) || loaded(s.right)))

// The lifts done on a split, most-trained first, narrowed to one of its days
// and/or one muscle group: `lifts` [{ key, id, name, muscle, count, last }],
// from the `sessions` that count (a day's lifts come from that day's sessions
// only). Bodyweight-only sets have no load to draw, so they don't count.
// `days` and `muscles` are the choices with something behind them; the muscles
// are the picked day's. A day or muscle that isn't one of them reads as all.
export function splitLifts(program, sessions = [], { dayId = null, muscle = null } = {}) {
  const dayOf = new Map()
  const lifting = sessions.filter((s) => (s.exercises || []).some(hasLoadedSet))
  for (const s of lifting) dayOf.set(s, sessionDayId(program, s))
  const trained = new Set(dayOf.values())
  const days = shownDays(program).filter((d) => trained.has(d.id)).map((d) => ({ id: d.id, name: d.name || 'Day' }))
  const day = days.some((d) => d.id === dayId) ? dayId : null
  const used = day ? lifting.filter((s) => dayOf.get(s) === day) : lifting

  const byKey = new Map()
  for (const s of used) {
    const inSession = new Set()
    for (const ex of s.exercises) {
      if (!hasLoadedSet(ex)) continue
      const id = canonicalExerciseId(ex.exerciseId || exerciseIdForName(ex.name))
      const key = id || ex.name.trim().toLowerCase()
      if (inSession.has(key)) continue
      inSession.add(key)
      const lift = byKey.get(key) || { key, id, name: ex.name.trim(), muscle: mainMuscleGroup(ex), count: 0, last: 0 }
      lift.count++
      if (s.date >= lift.last) {
        lift.last = s.date
        lift.name = ex.name.trim()
      }
      byKey.set(key, lift)
    }
  }
  const all = [...byKey.values()].sort((a, b) => b.count - a.count || b.last - a.last)
  const found = new Set(all.map((l) => l.muscle))
  const muscles = MUSCLE_ORDER.filter((m) => found.has(m))
  const group = muscles.includes(muscle) ? muscle : null
  return { days, muscles, dayId: day, muscle: group, lifts: group ? all.filter((l) => l.muscle === group) : all, sessions: used }
}

// The splits Compare can open — the ones with a lift logged on them — the
// active one first, then the last trained: [{ program, sessions, ongoing,
// first, last }]. `first`/`last` are the first and last session.
export function comparableSplits(sessions = [], programs = [], activeId = null) {
  if (!programs.length) return []
  const bySplit = sessionsBySplit(sessions, programs)
  return programs
    .filter((p) => bySplit.get(p.id)?.some((s) => (s.exercises || []).some(hasLoadedSet)))
    .map((program) => {
      const list = bySplit.get(program.id)
      return { program, sessions: list, ongoing: program.id === activeId, first: list[0].date, last: list[list.length - 1].date }
    })
    .sort((a, b) => b.ongoing - a.ongoing || b.last - a.last)
}

// ---- The numbers ------------------------------------------------------------

const MAX_SESSION_MS = 5 * 3600e3 // longer than this was left running

function median(xs) {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// Each lift's est. 1RM from the start of the split to the end, one entry per
// movement and type of set (bilateral and unilateral are never mixed). The
// best of the first two sessions against the best of the last two, so one off
// day at either end doesn't decide it. Needs 3+ sessions over 2+ weeks.
function strengthChanges(sessions, unit) {
  const lifts = new Map()
  for (const s of sessions) {
    for (const ex of s.exercises || []) {
      if (ex.kind === 'cardio' || !ex.name) continue
      const key = canonicalExerciseId(ex.exerciseId) || ex.name.trim().toLowerCase()
      if (!lifts.has(key)) lifts.set(key, { id: ex.exerciseId || null, name: ex.name })
    }
  }
  const metric = metricById('e1rm')
  const out = []
  for (const target of lifts.values()) {
    for (const laterality of LATERALITIES) {
      const pts = buildSeries(sessions, target, metric, 'all', unit, false, laterality)
      if (pts.length < 3 || pts[pts.length - 1].date - pts[0].date < 13 * DAY) continue
      const start = Math.max(pts[0].value, pts[1].value)
      const end = Math.max(pts[pts.length - 1].value, pts[pts.length - 2].value)
      if (!(start > 0)) continue
      out.push({
        name: target.name,
        laterality,
        start: Math.round(start),
        end: Math.round(end),
        pct: Math.round(((end - start) / start) * 100),
        sessions: pts.length,
      })
    }
  }
  // A movement done both ways says which line is which.
  const names = new Map()
  for (const l of out) names.set(l.name, (names.get(l.name) || 0) + 1)
  for (const l of out) if (names.get(l.name) < 2) delete l.laterality
  return out.sort((a, b) => b.pct - a.pct)
}

// Training days in an average week: a fixed week's as written, a rotation's
// cycle scaled to 7 days.
export function plannedPerWeek(program) {
  const days = program?.days || []
  const train = days.filter((d) => d.kind !== 'rest').length
  if (!days.length) return 0
  if (turnWeekdays(program)) return turnWeekdays(program).length
  return scheduleMode(program) === 'weekly' ? train : (train * 7) / days.length
}

// Everything the split pages say about how a split went. `sessions` are this
// split's (sessionsBySplit); `allSessions` the whole log, for PRs. `ongoing`
// runs the span to today (the active split). Null when nothing was logged.
export function splitStats(program, sessions = [], { allSessions = sessions, weighIns = [], unit = 'kg', ongoing = false, now = Date.now() } = {}) {
  if (!program || !sessions.length) return null
  const first = sessions[0].date
  const last = sessions[sessions.length - 1].date
  const end = ongoing ? Math.max(now, last) : last
  const spanDays = Math.round((startOfDay(end) - startOfDay(first)) / DAY) + 1
  const weeksExact = Math.max(1, spanDays / 7)
  const weeks = Math.max(1, Math.round(spanDays / 7))

  // Consistency against the plan.
  const perWeekPlanned = plannedPerWeek(program)
  const planned = Math.round(perWeekPlanned * weeksExact)
  const adherence = planned > 0 ? Math.min(100, Math.round((sessions.length / planned) * 100)) : null

  // The day that got skipped most — named only when it's clearly behind.
  const doneByDay = new Map()
  for (const s of sessions) {
    const id = sessionDayId(program, s)
    if (id) doneByDay.set(id, (doneByDay.get(id) || 0) + 1)
  }
  const listed = shownDays(program).filter((d) => d.kind !== 'rest')
  // How often each one comes round in a cycle: twice for a workout with a second turn.
  const turns = listed.length ? program.days.filter((d) => d.kind !== 'rest').length / listed.length : 1
  const expectedEach = listed.length ? weeksExact * turns * timesAWeek(program, listed[0]) : 0
  let mostSkipped = null
  // Needs 2+ training days to have one that lags the rest.
  if (expectedEach >= 2 && listed.length >= 2) {
    for (const d of listed) {
      const done = doneByDay.get(d.id) || 0
      const expected = Math.round(expectedEach)
      const ratio = done / expectedEach
      if (ratio < 0.75 && (!mostSkipped || ratio < mostSkipped.ratio)) mostSkipped = { name: d.name, done, expected, ratio }
    }
  }

  // Strength.
  const lifts = strengthChanges(sessions, unit)
  const strength = lifts.length ? Math.round(median(lifts.map((l) => l.pct))) : null

  // Records set while on it: one per lift per session, however many kinds.
  let prs = 0
  for (const s of sessions) {
    const names = new Set(sessionPRs(s, allSessions, unit).map((p) => p.name))
    prs += names.size
  }

  // Volume: working sets per muscle in an average week.
  const muscleTotals = {}
  let totalSets = 0
  for (const s of sessions) {
    const st = sessionStats(s)
    totalSets += st.sets
    for (const m of st.muscles) muscleTotals[m.muscle] = (muscleTotals[m.muscle] || 0) + m.sets
  }
  const muscles = withSources(
    Object.entries(muscleTotals)
      .map(([muscle, sets]) => ({ muscle, perWeek: Math.round((sets / weeksExact) * 10) / 10 }))
      .filter((m) => m.perWeek > 0)
      .sort((a, b) => b.perWeek - a.perWeek),
    sessionSources(sessions, 1 / weeksExact)
  )

  // Sessions.
  const durations = sessions.map((s) => s.durationMs).filter((ms) => ms > 0 && ms < MAX_SESSION_MS)
  const avgMinutes = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length / 60000) : null
  const rests = sessions.map(sessionAvgRest).filter((r) => r != null)
  const avgRestSec = rests.length ? Math.round(rests.reduce((a, b) => a + b, 0) / rests.length) : null

  // Bodyweight over the same days.
  const lo = startOfDay(first)
  const hi = startOfDay(end) + DAY
  const inSpan = weighIns.filter((w) => w.date >= lo && w.date < hi && Number(w.weight) > 0).sort((a, b) => a.date - b.date)
  let bodyweight = null
  if (inSpan.length >= 2) {
    const a = convertWeight(Number(inSpan[0].weight), inSpan[0].unit || 'kg', unit)
    const b = convertWeight(Number(inSpan[inSpan.length - 1].weight), inSpan[inSpan.length - 1].unit || 'kg', unit)
    bodyweight = { start: Math.round(a * 10) / 10, end: Math.round(b * 10) / 10, change: Math.round((b - a) * 10) / 10 }
  }

  return {
    first, last, ongoing, spanDays, weeks,
    sessions: sessions.length,
    perWeek: Math.round((sessions.length / weeksExact) * 10) / 10,
    planned, adherence, mostSkipped,
    lifts, strength, prs,
    muscles,
    // Whole sets once there are plenty; a tenth matters below 10.
    weeklySets: totalSets / weeksExact >= 10 ? Math.round(totalSets / weeksExact) : Math.round((totalSets / weeksExact) * 10) / 10,
    avgMinutes, avgRestSec,
    bodyweight,
  }
}

// The split you ran before this one: the latest whose last session came before
// this one's first. Null when there isn't one.
export function previousSplit(program, bySplit, programs) {
  const mine = bySplit.get(program.id)
  if (!mine?.length) return null
  const start = mine[0].date
  let best = null
  for (const p of programs) {
    if (p.id === program.id) continue
    const list = bySplit.get(p.id)
    if (!list?.length) continue
    const lastDate = list[list.length - 1].date
    if (lastDate <= start && (!best || lastDate > best.lastDate)) best = { program: p, lastDate }
  }
  return best?.program || null
}

// "Sep 3 – Nov 5" (the year only when it isn't this one).
export function spanLabel(stats, now = Date.now()) {
  const year = new Date(now).getFullYear()
  const fmt = (ts) => {
    const d = new Date(ts)
    return d.toLocaleDateString(undefined, d.getFullYear() === year ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' })
  }
  return stats.ongoing ? `Since ${fmt(stats.first)}` : `${fmt(stats.first)} – ${fmt(stats.last)}`
}

// The one line under a split's name in the list: "Ran 9 weeks · 31 sessions".
// Cheap on purpose (no PRs or volume): the list draws one per split.
export function splitSummaryLine(sessions, { ongoing = false, now = Date.now() } = {}) {
  if (!sessions?.length) return null
  const first = sessions[0].date
  const end = ongoing ? Math.max(now, sessions[sessions.length - 1].date) : sessions[sessions.length - 1].date
  const weeks = Math.max(1, Math.round((Math.round((startOfDay(end) - startOfDay(first)) / DAY) + 1) / 7))
  const n = sessions.length
  return `${ongoing ? 'Running' : 'Ran'} ${weeks} week${weeks === 1 ? '' : 's'} · ${n} session${n === 1 ? '' : 's'}`
}

// ---- Your verdict -------------------------------------------------------------
// A 1–5 rating and a short note, kept on the split (it rides the saved list,
// like `archived`).
export const REVIEW_NOTE_MAX = 300
export function setSplitReview(program, { rating, note = '' }) {
  const r = Math.max(1, Math.min(5, Math.round(Number(rating) || 0)))
  return { ...program, review: { rating: r, note: String(note).slice(0, REVIEW_NOTE_MAX), at: Date.now() } }
}

// Ask about the split you're leaving? Only if you trained on it (3+ sessions)
// and haven't rated it.
export function shouldAskReview(program, bySplit) {
  return !!program && !program.review && (bySplit.get(program.id)?.length || 0) >= 3
}
