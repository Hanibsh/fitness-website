// Dashboard analytics — pure functions that turn logged sessions into the
// numbers behind the home dashboard. No storage, no UI. Everything normalises
// weights to a single display unit so totals are consistent even if you logged
// some sessions in kg and others in lbs.

import { convertWeight, estimatedOneRepMax, LATERALITIES, setLaterality } from './workoutStats'
import { MOVEMENTS } from './movements'
import exercisesDb from '../data/exercises.json'
import { withAliases } from '../data/exerciseAliases'
import { currentExerciseName } from './exerciseLibrary'

const DAY = 86400000

// ---- Muscle mapping --------------------------------------------------------
// Infer the primary muscle of an exercise from the movement library's keywords
// (falling back to its category). Custom exercises we don't recognise return
// null and are simply left out of muscle breakdowns.
export const MUSCLE_GROUPS = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Abs']

// Order matters: specific muscles are checked before broad ones so e.g. a
// Romanian deadlift (hamstrings, glutes) resolves to Hamstrings, and a squat
// (quads, glutes) to Quads.
const MUSCLE_MATCHERS = [
  ['Triceps', ['triceps', 'tricep']],
  ['Forearms', ['forearm', 'brachioradialis', 'wrist flexor', 'wrist extensor', 'grip']],
  ['Biceps', ['biceps', 'bicep', 'brachialis']],
  ['Hamstrings', ['hamstrings', 'hamstring']],
  ['Calves', ['calves', 'calf', 'soleus']],
  ['Quads', ['quads', 'quad']],
  ['Glutes', ['glutes', 'glute']],
  ['Abs', ['abs', 'obliques', 'core']],
  ['Chest', ['chest', 'pecs', 'pec']],
  ['Shoulders', ['delts', 'delt', 'shoulder']],
  ['Back', ['lats', 'lat', 'traps', 'trap', 'back']],
]

const CATEGORY_MUSCLE = { Chest: 'Chest', Back: 'Back', Shoulders: 'Shoulders', Arms: 'Biceps', Forearms: 'Forearms', Legs: 'Quads', Core: 'Abs' }

// For custom exercises we don't have in the library, guess the muscle from
// common exercise-name patterns. Ordered so more specific movements win — e.g.
// "leg curl" is Hamstrings before the generic "curl" → Biceps rule.
const NAME_PATTERNS = [
  ['Hamstrings', ['leg curl', 'lying curl', 'seated curl', 'ham curl', 'nordic', 'hamstring', 'rdl', 'romanian', 'good morning']],
  ['Glutes', ['hip thrust', 'glute', 'bridge', 'kickback', 'pull-through', 'pull through', 'hip abduction']],
  ['Calves', ['calf raise', 'calf', 'soleus']],
  ['Quads', ['squat', 'lunge', 'leg extension', 'leg press', 'step up', 'step-up', 'hack']],
  ['Triceps', ['pushdown', 'pressdown', 'tricep', 'skull', 'overhead extension', 'kickback', 'close-grip', 'close grip']],
  ['Forearms', ['wrist curl', 'forearm curl', 'forearm', 'reverse curl', 'grip', 'farmer']],
  ['Biceps', ['curl']],
  ['Back', ['row', 'pulldown', 'pull-up', 'pullup', 'pull up', 'chin', 'deadlift', 'shrug', 'pullover', 'lat ']],
  ['Chest', ['bench', 'chest', 'fly', 'flye', 'push-up', 'pushup', 'press up', 'pec', 'dip']],
  ['Shoulders', ['lateral raise', 'front raise', 'overhead press', 'shoulder press', 'ohp', 'delt', 'arnold', 'upright row', 'face pull', 'reverse fly']],
  ['Abs', ['crunch', 'plank', 'sit-up', 'situp', 'leg raise', 'rollout', 'woodchop', 'russian twist', 'ab ']],
]

const MOVEMENT_BY_NAME = new Map(MOVEMENTS.map((m) => [m.name.toLowerCase(), m]))

// The ID'd exercise DB carries per-muscle contributions. Map its anatomical
// muscle names onto the dashboard's broader groups and take each exercise's
// dominant (highest-contribution) muscle, so a DB movement resolves from real
// data rather than name guessing. (Muscles with no dashboard group — e.g.
// abductors — are skipped; those exercises fall through below.)
const DB_MUSCLE_TO_GROUP = {
  Triceps: 'Triceps',
  Biceps: 'Biceps', Brachialis: 'Biceps',
  Brachioradialis: 'Forearms', 'Wrist Flexors': 'Forearms', 'Wrist Extensors': 'Forearms', 'Deep Finger Flexors': 'Forearms',
  Quadriceps: 'Quads',
  Hamstrings: 'Hamstrings',
  'Glute Max': 'Glutes',
  Gastrocnemius: 'Calves', Soleus: 'Calves',
  'Front Delts': 'Shoulders', 'Side Delts': 'Shoulders', 'Rear Delts': 'Shoulders', 'Rotator Cuff': 'Shoulders',
  'Upper Chest': 'Chest', 'Middle Chest': 'Chest', 'Lower Chest': 'Chest',
  Lats: 'Back', 'Mid Back': 'Back', Rhomboids: 'Back', 'Upper Traps': 'Back', 'Mid Traps': 'Back', 'Lower Traps': 'Back', 'Spinal Erectors': 'Back', 'Teres Major': 'Back',
  'Rectus Abdominis': 'Abs', 'Transverse Abdominis': 'Abs', Obliques: 'Abs', 'Hip Flexors': 'Abs',
}

function dominantGroup(muscles) {
  let best = null
  let bestWeight = -1
  for (const [muscle, weight] of Object.entries(muscles || {})) {
    const group = DB_MUSCLE_TO_GROUP[muscle]
    if (group && weight > bestWeight) {
      best = group
      bestWeight = weight
    }
  }
  return best
}

const DB_MUSCLE_BY_NAME = new Map(
  (exercisesDb.exercises || []).map((e) => [e.name.trim().toLowerCase(), dominantGroup(e.muscles)])
)

export function muscleForExercise(name) {
  const raw = (name || '').trim().toLowerCase()
  if (!raw) return null
  // Prefer the DB's real muscle data when we recognise the exercise by name.
  const fromDb = DB_MUSCLE_BY_NAME.get(raw)
  if (fromDb) return fromDb
  const m = MOVEMENT_BY_NAME.get(raw)
  if (m) {
    if (m.category === 'Cardio' || m.category === 'Full Body' || m.category === 'Olympic') return null
    const hay = [m.name, ...(m.keywords || [])].join(' ').toLowerCase()
    for (const [muscle, words] of MUSCLE_MATCHERS) {
      if (words.some((w) => hay.includes(w))) return muscle
    }
    return CATEGORY_MUSCLE[m.category] || null
  }
  // Not in the library — infer from the custom name. First look for an explicit
  // muscle word, then fall back to exercise-name patterns.
  for (const [muscle, words] of MUSCLE_MATCHERS) {
    if (words.some((w) => raw.includes(w))) return muscle
  }
  for (const [muscle, patterns] of NAME_PATTERNS) {
    if (patterns.some((p) => raw.includes(p))) return muscle
  }
  return null
}

// Logged exercises carry the DB id they were picked with — resolve the group
// from that first (survives renames; aliases cover retired ids), and only fall
// back to the name inference above for custom/legacy entries.
const DB_GROUP_BY_ID = withAliases(new Map((exercisesDb.exercises || []).map((e) => [e.id, dominantGroup(e.muscles)])))

export function muscleForLoggedExercise(ex) {
  if (ex?.exerciseId) {
    const group = DB_GROUP_BY_ID.get(ex.exerciseId)
    if (group) return group
  }
  return muscleForExercise(ex?.name)
}

// ---- Small helpers ---------------------------------------------------------
function startOfDay(ts) {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

function isCardio(ex) {
  return ex.kind === 'cardio'
}

// Unilateral sets store each limb separately ({left, right}) instead of
// top-level reps/weight/rir — every stat below needs to see through that
// shape or it silently drops unilateral exercises entirely (Bulgarian split
// squats, single-arm rows, …). Each limb moved its own real weight/reps, so
// they're aggregated as independent entries; bilateral sets pass through
// unchanged. Mirrors the flattening workoutStats.js already does for graphs.
function sides(s) {
  return s.left ? [s.left, s.right].filter(Boolean) : [s]
}

// Whether this logged row is a performed set at all — a unilateral row is one
// set of the movement (not two), so this checks either limb, not both summed.
function hasReps(s) {
  return sides(s).some((side) => Number(side.reps) > 0)
}

// Working strength sets only (reps logged). Cardio entries are counted where
// relevant via duration instead.
function workingSets(ex) {
  return ex.sets.filter(hasReps)
}

// ---- Per-session numbers ---------------------------------------------------
export function sessionVolume(session, unit = 'kg') {
  const from = session.unit || 'kg'
  let vol = 0
  for (const ex of session.exercises) {
    if (isCardio(ex)) continue
    for (const s of ex.sets) {
      for (const side of sides(s)) {
        const reps = Number(side.reps) || 0
        const w = Number(side.weight) || 0
        if (reps > 0 && w > 0) vol += reps * convertWeight(w, from, unit)
      }
    }
  }
  return Math.round(vol)
}

export function sessionSetCount(session) {
  let n = 0
  for (const ex of session.exercises) {
    if (isCardio(ex)) n += ex.sets.filter((s) => Number(s.duration) > 0).length
    else n += workingSets(ex).length
  }
  return n
}

export function sessionRepCount(session) {
  let n = 0
  for (const ex of session.exercises) {
    if (isCardio(ex)) continue
    for (const s of ex.sets) {
      for (const side of sides(s)) n += Number(side.reps) > 0 ? Number(side.reps) : 0
    }
  }
  return n
}

function sessionRirValues(session) {
  const out = []
  for (const ex of session.exercises) {
    if (isCardio(ex)) continue
    for (const s of ex.sets) {
      for (const side of sides(s)) {
        if (Number(side.reps) > 0 && side.rir !== '' && side.rir != null && Number.isFinite(Number(side.rir))) out.push(Number(side.rir))
      }
    }
  }
  return out
}

// A friendly duration string from stored ms, or null if not tracked.
export function formatDuration(ms) {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return null
  const mins = Math.round(ms / 60000)
  if (mins < 60) return `${mins}m`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m ? `${h}h ${m}m` : `${h}h`
}

// ---- Weekly streak ---------------------------------------------------------
// Number of weeks (Mon–Sun) trained in a row. A weekly measure fits training
// with rest days — off days never break it. The current week counts once it
// has a workout, but an empty current week doesn't break the streak (we start
// counting from the most recent trained week).
function weekStart(ts) {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  const mondayOffset = (d.getDay() + 6) % 7 // Mon=0 … Sun=6
  d.setDate(d.getDate() - mondayOffset)
  return d.getTime()
}

export function weeklyStreak(sessions) {
  if (!sessions.length) return 0
  const WEEK = 7 * DAY
  const active = new Set(sessions.map((s) => weekStart(s.date)))
  let cursor = weekStart(Date.now())
  if (!active.has(cursor)) cursor -= WEEK // this week empty so far — don't break
  let streak = 0
  while (active.has(cursor)) {
    streak += 1
    cursor -= WEEK
  }
  return streak
}

// ---- Split detection / next suggested --------------------------------------
const SPLIT_CYCLES = {
  push: 'Pull day',
  pull: 'Legs day',
  legs: 'Push day',
  upper: 'Lower day',
  lower: 'Upper day',
}

export function nextSuggestedWorkout(sessions) {
  const last = [...sessions].sort((a, b) => b.date - a.date)[0]
  const name = (last?.name || '').toLowerCase()
  for (const key of Object.keys(SPLIT_CYCLES)) {
    if (name.includes(key)) return SPLIT_CYCLES[key]
  }
  return 'Full body'
}

// ---- Aggregate over a filtered set of sessions -----------------------------
function aggregate(sessions, unit) {
  let volume = 0
  let sets = 0
  let reps = 0
  let durationMs = 0
  const rir = []
  const days = new Set()
  const exercises = new Set()
  for (const s of sessions) {
    volume += sessionVolume(s, unit)
    sets += sessionSetCount(s)
    reps += sessionRepCount(s)
    if (s.durationMs) durationMs += s.durationMs
    for (const v of sessionRirValues(s)) rir.push(v)
    days.add(startOfDay(s.date))
    for (const ex of s.exercises) exercises.add(currentExerciseName(ex).toLowerCase())
  }
  return {
    workouts: sessions.length,
    daysTrained: days.size,
    volume,
    sets,
    reps,
    durationMs,
    avgDurationMs: sessions.length ? Math.round(durationMs / sessions.filter((s) => s.durationMs).length || 0) : 0,
    avgRir: rir.length ? Math.round((rir.reduce((a, b) => a + b, 0) / rir.length) * 10) / 10 : null,
    exercises: exercises.size,
  }
}

export function monthStats(sessions, year, month, unit = 'kg') {
  const inMonth = sessions.filter((s) => {
    const d = new Date(s.date)
    return d.getFullYear() === year && d.getMonth() === month
  })
  const base = aggregate(inMonth, unit)
  // Average duration should divide by sessions that actually have a duration.
  const withDur = inMonth.filter((s) => s.durationMs)
  base.avgDurationMs = withDur.length ? Math.round(withDur.reduce((a, s) => a + s.durationMs, 0) / withDur.length) : 0
  base.prs = countPRsInRange(sessions, unit, (d) => d.getFullYear() === year && d.getMonth() === month)
  return base
}

export function lifetimeStats(sessions, unit = 'kg') {
  const base = aggregate(sessions, unit)
  return {
    workouts: base.workouts,
    exercises: base.exercises,
    sets: base.sets,
    reps: base.reps,
    volume: base.volume,
    durationMs: base.durationMs,
  }
}

// ---- Weekly muscle volume (hard sets per muscle) ---------------------------
// Count working sets per muscle group over an inclusive day window.
function muscleSetsInRange(sessions, fromTs, toTs) {
  const from = startOfDay(fromTs)
  const to = startOfDay(toTs)
  const counts = Object.fromEntries(MUSCLE_GROUPS.map((m) => [m, 0]))
  for (const s of sessions) {
    const d = startOfDay(s.date)
    if (d < from || d > to) continue
    for (const ex of s.exercises) {
      if (isCardio(ex)) continue
      const muscle = muscleForLoggedExercise(ex)
      if (!muscle) continue
      counts[muscle] += workingSets(ex).length
    }
  }
  return counts
}

export function weeklyMuscleSets(sessions, days = 7) {
  const counts = muscleSetsInRange(sessions, Date.now() - (days - 1) * DAY, Date.now())
  return MUSCLE_GROUPS.map((m) => ({ muscle: m, sets: counts[m] }))
}

// Hard sets per muscle group for one calendar month — only groups that were
// actually trained, biggest first. Feeds the summary donut.
export function monthMuscleSets(sessions, year, month) {
  const counts = muscleSetsInRange(sessions, new Date(year, month, 1).getTime(), new Date(year, month + 1, 0).getTime())
  return MUSCLE_GROUPS.map((m) => ({ muscle: m, sets: counts[m] }))
    .filter((x) => x.sets > 0)
    .sort((a, b) => b.sets - a.sets)
}

// ---- Specialization-block summary ------------------------------------------
// Per-muscle volume over a block's window, with the focus muscles flagged, plus
// how much of the total volume landed on them. Powers the dashboard's block card.
export function blockSummary(sessions, block, unit = 'kg') {
  if (!block) return null
  const to = block.endDate != null ? Math.min(block.endDate, Date.now()) : Date.now()
  const inBlock = sessions.filter((s) => {
    const d = startOfDay(s.date)
    return d >= startOfDay(block.startDate) && d <= startOfDay(to)
  })
  const counts = muscleSetsInRange(sessions, block.startDate, to)
  const weeks = Math.max(1, (startOfDay(to) - startOfDay(block.startDate)) / (7 * DAY) + 1 / 7)
  const focus = new Set(block.focusMuscles || [])
  const perMuscle = MUSCLE_GROUPS
    .map((m) => ({ muscle: m, sets: counts[m], weeklyAvg: Math.round((counts[m] / weeks) * 10) / 10, focus: focus.has(m) }))
    .sort((a, b) => Number(b.focus) - Number(a.focus) || b.sets - a.sets)
  const focusSets = perMuscle.filter((p) => p.focus).reduce((a, p) => a + p.sets, 0)
  const totalSets = perMuscle.reduce((a, p) => a + p.sets, 0)
  return {
    sessions: inBlock.length,
    volume: aggregate(inBlock, unit).volume,
    focusSets,
    totalSets,
    perMuscle,
  }
}

// ---- Personal records ------------------------------------------------------
// Best-ever numbers per exercise, plus the lifetime bests overall.
export function exerciseBests(sessions, unit = 'kg') {
  const map = new Map()
  for (const s of sessions) {
    const from = s.unit || 'kg'
    for (const ex of s.exercises) {
      if (isCardio(ex)) continue
      const name = currentExerciseName(ex)
      const key = name.toLowerCase()
      const cur = map.get(key) || { name, weight: 0, e1rm: 0, reps: 0, volume: 0 }
      for (const set of ex.sets) {
        for (const side of sides(set)) {
          const reps = Number(side.reps) || 0
          const w = reps > 0 ? convertWeight(Number(side.weight) || 0, from, unit) : 0
          if (reps > 0) {
            // A warm-up is lifetime work but no best: 20 light reps isn't a record.
            if (set.type !== 'warmup') {
              if (w > cur.weight) cur.weight = w
              if (reps > cur.reps) cur.reps = reps
              const e = estimatedOneRepMax(w, reps)
              if (e && e > cur.e1rm) cur.e1rm = e
            }
            cur.volume += w * reps
          }
        }
      }
      map.set(key, cur)
    }
  }
  return [...map.values()]
}

export function personalRecords(sessions, unit = 'kg') {
  const bests = exerciseBests(sessions, unit)
  let bestWeight = { value: 0 }
  let bestE1rm = { value: 0 }
  let bestReps = { value: 0 }
  for (const b of bests) {
    if (b.weight > bestWeight.value) bestWeight = { value: b.weight, name: b.name }
    if (b.e1rm > bestE1rm.value) bestE1rm = { value: b.e1rm, name: b.name }
    if (b.reps > bestReps.value) bestReps = { value: b.reps, name: b.name }
  }
  return {
    bestWeight: { ...bestWeight, value: oneDecimal(bestWeight.value) },
    bestE1rm: { ...bestE1rm, value: Math.round(bestE1rm.value) },
    bestReps,
  }
}

const oneDecimal = (n) => Math.round(n * 10) / 10

// Each lift's own bests, strongest first. A lift logged both ways gets a row per
// type, the way recentPRs keeps them apart; `laterality` is null otherwise.
export function liftRecords(sessions, unit = 'kg') {
  const lifts = new Map() // name -> { type -> bests }
  for (const s of sessions) {
    const from = s.unit || 'kg'
    for (const ex of s.exercises) {
      if (isCardio(ex)) continue
      const name = currentExerciseName(ex)
      const key = name.toLowerCase()
      for (const set of ex.sets) {
        if (set.type === 'warmup') continue
        const laterality = setLaterality(set)
        for (const side of sides(set)) {
          const reps = Number(side.reps) || 0
          if (reps < 1) continue
          if (!lifts.has(key)) lifts.set(key, { name, types: {} })
          const { types } = lifts.get(key)
          const best = (types[laterality] ||= { weight: 0, e1rm: 0, reps: 0 })
          const w = convertWeight(Number(side.weight) || 0, from, unit)
          best.weight = Math.max(best.weight, w)
          best.reps = Math.max(best.reps, reps)
          best.e1rm = Math.max(best.e1rm, estimatedOneRepMax(w, reps) || 0)
        }
      }
    }
  }
  const rows = []
  for (const { name, types } of lifts.values()) {
    const logged = LATERALITIES.filter((l) => types[l])
    for (const l of logged) rows.push({ name, laterality: logged.length === 2 ? l : null, ...types[l] })
  }
  return rows
    .sort((a, b) => b.e1rm - a.e1rm || b.reps - a.reps || a.name.localeCompare(b.name))
    .map((r) => ({ ...r, weight: oneDecimal(r.weight), e1rm: Math.round(r.e1rm) }))
}

// Count exercises that hit a new best estimated-1RM within a date range,
// comparing each session's top e1RM against the best from all earlier sessions.
function countPRsInRange(sessions, unit, inRange) {
  return recentPRs(sessions, unit, Infinity).filter((pr) => inRange(new Date(pr.date))).length
}

// PRs as a timeline: each time an exercise beats its previous best e1RM.
// Bilateral and unilateral sets each chase their own best (see workoutStats); a
// PR names its type (`laterality`) only if the lift has been logged both ways.
export function recentPRs(sessions, unit = 'kg', limit = 6) {
  const sorted = [...sessions].sort((a, b) => a.date - b.date)
  const best = new Map() // 'lift|type' -> best e1RM
  const types = new Map() // lift -> the types logged
  const prs = []
  for (const s of sorted) {
    const from = s.unit || 'kg'
    for (const ex of s.exercises) {
      if (isCardio(ex)) continue
      const name = currentExerciseName(ex)
      const key = name.toLowerCase()
      const top = { bilateral: 0, unilateral: 0 }
      for (const set of ex.sets) {
        if (set.type === 'warmup') continue
        const laterality = setLaterality(set)
        for (const side of sides(set)) {
          const reps = Number(side.reps) || 0
          if (reps < 1) continue
          const w = convertWeight(Number(side.weight) || 0, from, unit)
          const e = estimatedOneRepMax(w, reps)
          if (e && e > top[laterality]) top[laterality] = e
        }
      }
      for (const laterality of LATERALITIES) {
        if (top[laterality] <= 0) continue
        if (!types.has(key)) types.set(key, new Set())
        types.get(key).add(laterality)
        const slot = `${key}|${laterality}`
        const prev = best.get(slot) || 0
        if (top[laterality] > prev + 0.01) {
          if (prev > 0) {
            // A small step keeps its decimal, so it never reads "76 → 76".
            const round = Math.round(prev) === Math.round(top[laterality]) ? oneDecimal : Math.round
            prs.push({ key, name, from: round(prev), to: round(top[laterality]), date: s.date, laterality })
          }
          best.set(slot, top[laterality])
        }
      }
    }
  }
  prs.sort((a, b) => b.date - a.date)
  const shown = prs.map(({ key, laterality, ...pr }) => ({ ...pr, laterality: types.get(key).size === 2 ? laterality : null }))
  return limit === Infinity ? shown : shown.slice(0, limit)
}

// ---- Training distribution -------------------------------------------------
export function splitDistribution(sessions) {
  const buckets = { Push: 0, Pull: 0, Legs: 0, Upper: 0, Lower: 0, Other: 0 }
  for (const s of sessions) {
    const n = (s.name || '').toLowerCase()
    if (n.includes('push')) buckets.Push += 1
    else if (n.includes('pull')) buckets.Pull += 1
    else if (n.includes('leg')) buckets.Legs += 1
    else if (n.includes('upper')) buckets.Upper += 1
    else if (n.includes('lower')) buckets.Lower += 1
    else buckets.Other += 1
  }
  return Object.entries(buckets)
    .filter(([, v]) => v > 0)
    .map(([label, value]) => ({ label, value }))
}


// ---- PR days + friendly dates + this-day-in-history -------------------------
// Every day a record was set, so a workout can be checked with sessionHadPR.
export function prDays(sessions) {
  return new Set(recentPRs(sessions, 'kg', Infinity).map((p) => startOfDay(p.date)))
}

export function sessionHadPR(session, days) {
  return days.has(startOfDay(session.date))
}

// 'Today', 'Yesterday', '3 days ago'. Null from a week back, and for a future
// date, where the caller shows a real date.
export function daysAgoLabel(ts) {
  const diff = Math.round((startOfDay(Date.now()) - startOfDay(ts)) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  if (diff > 1 && diff < 7) return `${diff} days ago`
  return null
}

export function thisDayInHistory(sessions, unit = 'kg') {
  const now = new Date()
  const matches = sessions.filter((s) => {
    const d = new Date(s.date)
    const years = now.getFullYear() - d.getFullYear()
    return years >= 1 && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  })
  if (!matches.length) return null
  const s = matches.sort((a, b) => b.date - a.date)[0]
  const years = now.getFullYear() - new Date(s.date).getFullYear()
  return {
    yearsAgo: years,
    session: s,
    volume: sessionVolume(s, unit),
    sets: sessionSetCount(s),
    date: s.date,
  }
}

// ---- Hero summary ----------------------------------------------------------
// Cardio in the hero counts as sessions (one per logged entry, however many
// intervals it holds), never as sets — sets are lifting's word.
function cardioSummary(session) {
  let count = 0
  let minutes = 0
  for (const ex of session.exercises) {
    if (!isCardio(ex)) continue
    const timed = ex.sets.filter((s) => Number(s.duration) > 0)
    if (!timed.length) continue
    count += 1
    for (const s of timed) minutes += Number(s.duration)
  }
  return { count, minutes: Math.round(minutes) }
}

export function heroSummary(sessions, unit = 'kg') {
  const sorted = [...sessions].sort((a, b) => b.date - a.date)
  const last = sorted[0] || null
  const lastCardio = last ? cardioSummary(last) : null
  return {
    streak: weeklyStreak(sessions),
    last: last
      ? {
          name: last.name || 'Workout',
          date: last.date,
          volume: sessionVolume(last, unit),
          sets: last.exercises.reduce((n, ex) => n + (isCardio(ex) ? 0 : workingSets(ex).length), 0),
          cardio: lastCardio.count,
          cardioMinutes: lastCardio.minutes,
          durationMs: last.durationMs || null,
        }
      : null,
    next: nextSuggestedWorkout(sessions),
  }
}
