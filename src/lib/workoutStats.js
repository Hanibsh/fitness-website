// Progress analytics for the workout log.
//
// Pure functions only — they take sessions and hand back numbers/series.
// No storage, no UI. This is the layer that turns your logged sets into the
// data behind the graphs, and it'll move to the app untouched.

import { EXERCISE_ID_ALIASES } from '../data/exerciseAliases'
import { exerciseIdForName, currentExerciseName, getExercise } from './exerciseLibrary'
import { filledIn } from './loggedExercises'
import { loggedSettingsText } from './cardio'

const LB_PER_KG = 2.2046226218
const KM_PER_MI = 1.609344

// Convert a weight between kg and lbs. Sessions store the unit they were
// logged in; graphs normalise everything to one display unit so a line stays
// continuous even if you switched units partway through.
export function convertWeight(value, from, to) {
  if (from === to || value === '' || value == null) return value
  return from === 'kg' ? value * LB_PER_KG : value / LB_PER_KG
}

// Cardio distance uses km with the metric (kg) unit and miles with imperial
// (lbs), mirroring the weight toggle so there's a single unit switch.
export function distanceUnit(weightUnit) {
  return weightUnit === 'lbs' ? 'mi' : 'km'
}

export function convertDistance(value, from, to) {
  if (from === to || value === '' || value == null) return value
  return from === 'mi' ? value * KM_PER_MI : value / KM_PER_MI
}

// Supersets: exercises sharing a `supersetId` are performed together as one
// group, regardless of their position in the list. (Legacy data used a
// `linkedToPrev` flag that only chained adjacent exercises — still understood
// here so old sessions render.) Resolve each exercise to a group key.
function supersetGroupKeys(exercises) {
  const keys = new Array(exercises.length).fill(null)
  for (let i = 0; i < exercises.length; i++) {
    const ex = exercises[i]
    if (ex.supersetId) { keys[i] = `id:${ex.supersetId}`; continue }
    // Legacy fallback: linkedToPrev joins the exercise directly above.
    if (i > 0 && ex.linkedToPrev && !exercises[i - 1].supersetId) {
      if (!keys[i - 1]) keys[i - 1] = `run:${i - 1}`
      keys[i] = keys[i - 1]
    }
  }
  return keys
}

// Given an ordered list of exercises (a single section — supersets don't span
// resistance and cardio), return a Map of exercise id -> { label, size,
// position, letter } for members of a multi-exercise superset. `label` is like
// 'A1'; the letter advances per superset (A, B, C…) in first-appearance order;
// members keep list order. Standalone exercises are absent from the map.
export function supersetLabels(exercises = []) {
  const keys = supersetGroupKeys(exercises)
  const order = []
  const members = new Map()
  keys.forEach((k, i) => {
    if (!k) return
    if (!members.has(k)) { members.set(k, []); order.push(k) }
    members.get(k).push(i)
  })
  const map = new Map()
  let letterIdx = 0
  for (const k of order) {
    const idxs = members.get(k)
    if (idxs.length < 2) continue // a lone member isn't a superset
    const letter = String.fromCharCode(65 + (letterIdx % 26))
    letterIdx++
    idxs.forEach((exIndex, pos) => {
      map.set(exercises[exIndex].id, { label: `${letter}${pos + 1}`, size: idxs.length, position: pos, letter })
    })
  }
  return map
}

export function newSupersetId() {
  return `ss-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

// Any supersetId shared by fewer than two exercises is meaningless — clear it
// so a leftover partner falls back to standalone.
export function pruneSupersets(exercises) {
  const counts = {}
  for (const e of exercises) if (e.supersetId) counts[e.supersetId] = (counts[e.supersetId] || 0) + 1
  return exercises.map((e) => (e.supersetId && counts[e.supersetId] < 2 ? { ...e, supersetId: null } : e))
}

// Enforce "once paired, supersets stay adjacent": pull every member of each
// group together at the position of that group's first-encountered member,
// preserving relative order otherwise. Idempotent — safe to call any time a
// supersetId changes.
export function regroupSupersets(exercises) {
  const emitted = new Set()
  const out = []
  for (const e of exercises) {
    if (!e.supersetId) {
      out.push(e)
    } else if (!emitted.has(e.supersetId)) {
      emitted.add(e.supersetId)
      out.push(...exercises.filter((x) => x.supersetId === e.supersetId))
    }
  }
  return out
}

// Group a list into contiguous runs: a run of same-`supersetId` exercises is
// one block (moved/reordered as a unit), everything else is its own 1-item
// block. Assumes the contiguous-group invariant already holds (see
// regroupSupersets) — this just describes the blocks, it doesn't enforce it.
export function exerciseBlocks(exercises) {
  const blocks = []
  let i = 0
  while (i < exercises.length) {
    const id = exercises[i].supersetId
    let j = i + 1
    if (id) while (j < exercises.length && exercises[j].supersetId === id) j++
    blocks.push(exercises.slice(i, j))
    i = j
  }
  return blocks
}

// Each exercise's number in its day's list, by row id. A superset is one number,
// on its first movement, as in the exported text. A rest day's cardio is no
// list, so it gets none.
export function exerciseNumbers(exercises) {
  const list = exercises || []
  if (!list.some((e) => e.kind !== 'cardio')) return new Map()
  return new Map(exerciseBlocks(list).map((block, i) => [block[0].id, i + 1]))
}

// A React key per block that survives losing any one member, so what's left of a
// superset isn't drawn from scratch.
export function blockKeys(blocks) {
  const used = new Set()
  return blocks.map((b) => {
    const key = b[0].supersetId && !used.has(b[0].supersetId) ? b[0].supersetId : b[0].id
    used.add(key)
    return key
  })
}

// ---- Rest tracking ---------------------------------------------------------
// Sets are timestamped (`completedAt`) as they're logged; rest between two sets
// is the gap between stamps. Only plausible gaps count — logging everything at
// the end, backfilled sessions, or long interruptions resolve to "not measured".
const REST_MIN_SEC = 5
const REST_MAX_SEC = 20 * 60
// Past this the live timer stops counting and hides itself — you're no longer
// resting, you've wandered off. Deliberately looser than REST_MAX_SEC above:
// that one decides what's plausible enough to average into your history, this
// one only decides how long a number stays on screen.
export const REST_STALE_SEC = 30 * 60

// Does this set have actual work recorded — reps on either limb, or, for
// cardio, a duration? Says nothing about WHEN it was logged or what type it
// is; callers layer those on (see the two predicates below, splitSync's set
// counting).
export function setHasWork(set, kind) {
  if (kind === 'cardio') return Number(set.duration) > 0
  if (set.left) return Number(set.left?.reps) > 0 || Number(set.right?.reps) > 0
  return Number(set.reps) > 0
}

// The same question asked of ONE limb. `setHasWork` is asked of the whole set,
// which is the right question for "is this row real work" and the wrong one for
// "did something just get done": a unilateral set is two efforts with a rest
// between them, and it counts as having work from the moment the first arm is
// written down. The rest clock needs the finer grain — see restStamp.
export function sideHasWork(set, side) {
  return Number(set?.[side]?.reps) > 0
}

// Two questions that used to be one, and the difference is warm-ups.
//
// A set is STAMPED once it holds real work and carries the moment that work
// landed. That's what the clock on screen counts from: a warm-up is a set you
// just finished and then rested after, so the bubble should restart on it like
// any other. (The rest TARGET drawn beside the number is a working-set figure
// and doesn't apply — the log suppresses it rather than offering three minutes
// after a warm-up.)
//
// A set is LOGGED if it's stamped AND it's work you're accounting for, which
// excludes warm-ups. That's the recorded side — `restBetweenSets` and the
// `avg rest` written into history — where a warm-up's short rest would drag
// the average down while saying nothing about how you trained.
//
// Note neither is the right rule for session LENGTH: warm-ups are time spent
// training, so the session clock counts them (see sessionWindow in
// workoutStore.js).
export function isStampedSet(set, kind) {
  return !!set.completedAt && setHasWork(set, kind)
}

export function isLoggedSet(set, kind) {
  return isStampedSet(set, kind) && set.type !== 'warmup'
}

// About how long a set takes to do (seconds): 3 a rep, each limb of a
// unilateral set on its own.
const SEC_PER_REP = 3
export function setWorkSec(set) {
  const reps = set.left ? (Number(set.left.reps) || 0) + (Number(set.right?.reps) || 0) : Number(set.reps) || 0
  return reps * SEC_PER_REP
}

// The rest (seconds) before `set`, done after `prev`, or null when the gap
// isn't a plausible one. Stamps mark the END of a set, so the gap between two
// holds the second set as well: its own time comes off.
export function restBefore(prev, set) {
  const gap = (set.completedAt - prev.completedAt) / 1000
  if (gap > REST_MAX_SEC) return null
  const rest = gap - setWorkSec(set)
  return rest >= REST_MIN_SEC ? rest : null
}

// Consecutive logged working sets of one exercise with a measured rest between
// them: [{ prev, set, sec }].
export function restPairs(ex) {
  const logged = ex.sets.filter((s) => isLoggedSet(s, ex.kind)).sort((a, b) => a.completedAt - b.completedAt)
  const pairs = []
  for (let i = 1; i < logged.length; i++) {
    const sec = restBefore(logged[i - 1], logged[i])
    if (sec != null) pairs.push({ prev: logged[i - 1], set: logged[i], sec })
  }
  return pairs
}

// Rests (seconds) between consecutive logged working sets of one exercise.
export function restBetweenSets(ex) {
  return restPairs(ex).map((p) => p.sec)
}

export function avgRestForExercise(ex) {
  const r = restBetweenSets(ex)
  return r.length ? Math.round(r.reduce((a, b) => a + b, 0) / r.length) : null
}

// Session-wide average rest across all exercises (seconds), or null.
export function sessionAvgRest(session) {
  const all = []
  for (const ex of session.exercises) all.push(...restBetweenSets(ex))
  return all.length ? Math.round(all.reduce((a, b) => a + b, 0) / all.length) : null
}

// One logged set as a line of text — "60kg × 10 · 2 RIR", or L/R for a
// unilateral one. Lives here rather than in the logger because the summary card
// and the hint bar both read from it too, and a set has to describe itself the
// same way wherever it's shown.
function sideSummary(s, unit) {
  const base = s.weight ? `${s.weight}${unit} × ${s.reps}` : `${s.reps}`
  const hasRir = s.rir !== '' && s.rir != null
  return hasRir ? `${base} @${s.rir}` : base
}

// One limb of a unilateral set. The hint bar offers a limb at a time now, so it
// needs to be able to name just the side you're standing in rather than the
// whole row.
export function sideSetSummary(set, side, unit) {
  const tag = set.type === 'warmup' ? 'W · ' : set.type === 'backoff' ? 'B · ' : ''
  return `${tag}${side === 'left' ? 'L' : 'R'} ${sideSummary(set[side] || {}, unit)}`
}

export function setSummary(set, unit, kind, distUnit, activity = null) {
  if (kind === 'cardio') {
    const parts = []
    if (set.duration) parts.push(`${set.duration} min`)
    if (set.distance) parts.push(`${set.distance} ${distUnit}`)
    const settings = loggedSettingsText(set, activity, unit)
    if (settings) parts.push(settings)
    if (Number(set.kcal) > 0) parts.push(`${Math.round(set.kcal)} cal`)
    return parts.join(' · ') || '—'
  }
  const tag = set.type === 'warmup' ? 'W · ' : set.type === 'backoff' ? 'B · ' : ''
  if (set.left) {
    return `${tag}L ${sideSummary(set.left, unit)} · R ${sideSummary(set.right || {}, unit)}`
  }
  const hasRir = set.rir !== '' && set.rir != null
  // A shared bodyweight set comes with only what was added (chatCards.js).
  const added = Number(set.added) || 0
  const load = set.weight ? `${set.weight}${unit}` : added ? `${added > 0 ? '+' : ''}${added}${unit}` : ''
  const base = load ? `${load} × ${set.reps}` : `${set.reps} reps`
  return tag + (hasRir ? `${base} · ${set.rir} RIR` : base)
}

// mm:ss for a rest duration in seconds (null-safe).
export function formatRest(sec) {
  if (sec == null) return null
  const m = Math.floor(sec / 60)
  const s = Math.round(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

// Brzycki 1RM estimate — the same formula the site's 1RM calculator uses,
// so the graph agrees with that tool. Accurate at low reps, rough past ~12.
export function estimatedOneRepMax(weight, reps) {
  if (!(weight > 0) || !(reps >= 1)) return null
  if (reps === 1) return weight
  const r = Math.min(reps, 36) // guard the 37-rep divide-by-zero
  return (weight * 36) / (37 - r)
}

// ---- Exercise identity ------------------------------------------------------
// A logged entry can point at the DB three ways: a current exercise id, a
// pre-v4 id (renamed/merged — resolved forward through EXERCISE_ID_ALIASES),
// or just a name (older logs and custom/typed exercises). Matching accepts a
// bare name (legacy callers pass strings) or `{ id, name }`, and prefers id
// identity whenever both sides resolve to one — so a renamed exercise keeps
// its whole history attached. Unresolvable entries fall back to name compare.
export const canonicalExerciseId = (id) => (id ? EXERCISE_ID_ALIASES[id] || id : null)

function normalizeExerciseTarget(target) {
  if (typeof target === 'string') return { id: canonicalExerciseId(exerciseIdForName(target)), key: target.trim().toLowerCase() }
  return { id: canonicalExerciseId(target?.id), key: (target?.name || '').trim().toLowerCase() }
}

function exerciseEntryMatches(ex, target) {
  if (target.id) {
    const entryId = canonicalExerciseId(ex.exerciseId || exerciseIdForName(ex.name))
    if (entryId === target.id) return true
    // An id the library no longer knows says nothing; the name still might.
    if (entryId && getExercise(entryId)) return false
    if (entryId) return exerciseIdForName(ex.name) === target.id
  }
  return ex.name.trim().toLowerCase() === target.key
}

// Gather every set of one exercise within a single session (an exercise can
// appear more than once — combine them). Unilateral sets are flattened to one
// entry per limb so the metrics below treat each limb as its own working set.
// Checked per set (not the exercise-wide flag) so a "both" exercise with a mix
// of bilateral and unilateral sets is gathered correctly. `exercise` is a name
// string or `{ id, name }` (see exercise identity above). `laterality` keeps only
// sets of that type (see below); left out, it gathers both.
function setsForExercise(session, exercise, laterality = null) {
  const target = normalizeExerciseTarget(exercise)
  const sets = []
  for (const ex of session.exercises) {
    if (!exerciseEntryMatches(ex, target)) continue
    for (const s of ex.sets) {
      if (s.type === 'warmup') continue
      if (laterality && ex.kind !== 'cardio' && setLaterality(s) !== laterality) continue
      if (ex.kind !== 'cardio' && s.left) { sets.push(s.left); if (s.right) sets.push(s.right) }
      else sets.push(s)
    }
  }
  return sets
}

// ---- Bilateral vs unilateral ----------------------------------------------------
// The same movement done one side at a time is different strength: 90 kg on one
// leg is far stronger than 100 kg on two. So anything that judges strength (a
// record, a trend, est. 1RM, top set) compares a set only with its own type.
//
// There's deliberately no conversion between them. "Halve the bilateral number"
// works on a leg extension and is wrong on a dumbbell curl, where a bilateral set
// is already logged as the weight in each hand. Volume and total reps still add
// the two together: it's all work done.
export const LATERALITIES = ['bilateral', 'unilateral']
export const LATERALITY_LABELS = { bilateral: 'Bilateral', unilateral: 'Unilateral' }
export const setLaterality = (set) => (set.left ? 'unilateral' : 'bilateral')

// Which types of this lift have working sets logged, and which was done last:
// { logged: ['bilateral', 'unilateral'], latest: 'unilateral' }. `logged` keeps
// LATERALITIES order; `latest` is null if the lift has no working sets at all.
export function lateralityHistory(sessions, exercise) {
  const target = normalizeExerciseTarget(exercise)
  const seen = new Set()
  let latest = null
  let latestDate = -Infinity
  for (const session of sessions) {
    for (const ex of session.exercises) {
      if (ex.kind === 'cardio' || !exerciseEntryMatches(ex, target)) continue
      for (const s of ex.sets) {
        if (s.type === 'warmup' || !setHasWork(s, ex.kind)) continue
        seen.add(setLaterality(s))
        // >= so that within a session the last set logged decides.
        if (session.date >= latestDate) {
          latest = setLaterality(s)
          latestDate = session.date
        }
      }
    }
  }
  return { logged: LATERALITIES.filter((l) => seen.has(l)), latest }
}

// Double-progression status for an in-progress exercise: with a fixed weight,
// once every working set reaches the top of the rep range it's time to add
// weight. For a unilateral set the weaker limb gates progress (uses min L/R);
// checked per set so a "both" exercise can mix bilateral and unilateral sets.
//
// ONLY STRAIGHT WORKING SETS COUNT. Double progression asks one question — has
// the weight I'm working at earned a bump? — so only the sets actually AT that
// weight can answer it. A warm-up and a back-off are both deliberately lighter,
// and either one distorts it in both directions: a 5-rep warm-up before three
// sets of 10 said "not yet" when the weight was ready, and a light high-rep set
// vouched for sets that hadn't earned it. Volume still counts back-offs (see
// setsForExercise) — they're real work, just not evidence about this load.
//
// The 'go' label deliberately names NO number. It sat next to the words "add
// weight", where a bare rep count reads as the kilos to add — and the right
// increment depends on the lift, the equipment's smallest plate and how the
// last set actually felt, none of which this knows. So it says to go up a
// little and leaves the amount to you.
export function repRangeStatus(ex) {
  if (!ex || ex.kind === 'cardio' || !ex.repRange) return null
  const { low, high } = ex.repRange
  if (!(low > 0) || !(high >= low)) return null
  const repsOf = (s) =>
    s.left
      ? Math.min(Number(s.left?.reps) || 0, Number(s.right?.reps) || 0)
      : Number(s.reps) || 0
  const working = ex.sets.filter((s) => !s.type).map(repsOf).filter((r) => r > 0)
  if (!working.length) return null
  if (working.every((r) => r >= high)) return { tone: 'go', label: 'Time to increase the weight a little' }
  if (working.every((r) => r >= low)) return { tone: 'in', label: `In target ${low}–${high} reps — push for more` }
  return { tone: 'below', label: `Building toward ${low}–${high} reps` }
}

// Each metric turns one session's sets into a single number (or null if the
// session has no usable data for it). `perLaterality`: it measures strength, so
// a line of it should show one type of set, not both (see above).
export const METRICS = [
  {
    id: 'e1rm',
    label: 'Est. 1RM',
    unit: 'kg',
    perLaterality: true,
    compute(sets) {
      let best = null
      for (const s of sets) {
        const v = estimatedOneRepMax(Number(s.weight), Number(s.reps))
        if (v !== null && (best === null || v > best)) best = v
      }
      return best === null ? null : Math.round(best)
    },
  },
  {
    id: 'top',
    label: 'Top set',
    unit: 'kg',
    perLaterality: true,
    compute(sets) {
      let best = null
      for (const s of sets) {
        const w = Number(s.weight)
        if (w > 0 && Number(s.reps) >= 1 && (best === null || w > best)) best = w
      }
      return best
    },
  },
  {
    id: 'volume',
    label: 'Volume',
    unit: 'kg',
    compute(sets) {
      let total = 0
      for (const s of sets) {
        const w = Number(s.weight) || 0
        const r = Number(s.reps) || 0
        if (r >= 1) total += w * r
      }
      return total > 0 ? Math.round(total) : null
    },
  },
  {
    id: 'reps',
    label: 'Total reps',
    unit: 'reps',
    compute(sets) {
      let total = 0
      for (const s of sets) {
        const r = Number(s.reps) || 0
        if (r >= 1) total += r
      }
      return total > 0 ? total : null
    },
  },
]

// Cardio equivalents of METRICS — summed across a session's entries. Distance
// is normalised to the display unit in buildSeries before compute() runs, so
// these just add up. Both are "higher is better", matching the trend logic.
export const CARDIO_METRICS = [
  {
    id: 'duration',
    label: 'Duration',
    unit: 'min',
    compute(sets) {
      let total = 0
      for (const s of sets) {
        const d = Number(s.duration) || 0
        if (d > 0) total += d
      }
      return total > 0 ? Math.round(total) : null
    },
  },
  {
    id: 'distance',
    label: 'Distance',
    unit: 'dist', // resolved to km/mi by the UI
    compute(sets) {
      let total = 0
      for (const s of sets) {
        const d = Number(s.distance) || 0
        if (d > 0) total += d
      }
      return total > 0 ? Math.round(total * 100) / 100 : null
    },
  },
  {
    id: 'kcal',
    label: 'Calories',
    unit: 'cal',
    compute(sets) {
      let total = 0
      for (const s of sets) {
        const k = Number(s.kcal) || 0
        if (k > 0) total += k
      }
      return total > 0 ? Math.round(total) : null
    },
  },
]

export const RANGES = [
  { id: '1m', label: '1M', days: 30 },
  { id: '3m', label: '3M', days: 91 },
  { id: '6m', label: '6M', days: 182 },
  { id: '1y', label: '1Y', days: 365 },
  { id: '2y', label: '2Y', days: 730 },
  { id: '3y', label: '3Y', days: 1095 },
  { id: '5y', label: '5Y', days: 1825 },
  { id: 'all', label: 'All', days: Infinity },
]

// Time ranges for the bodyweight chart. Starts at one week (bodyweight moves
// day to day, unlike a lift you might train weekly) and runs out to 5 years.
export const BODYWEIGHT_RANGES = [
  { id: '1w', label: '1W', days: 7 },
  { id: '1m', label: '1M', days: 30 },
  { id: '3m', label: '3M', days: 91 },
  { id: '6m', label: '6M', days: 182 },
  { id: '1y', label: '1Y', days: 365 },
  { id: '2y', label: '2Y', days: 730 },
  { id: '3y', label: '3Y', days: 1095 },
  { id: '5y', label: '5Y', days: 1825 },
  { id: 'all', label: 'All', days: Infinity },
]

// When a weigh-in was added, or null when that isn't known. Until 2026-12-27
// every one was saved at noon exactly; for those, the account's own "first saved"
// stamp (`addedAt`) says when, as long as it's from the same day.
export function weighInTime(entry) {
  // Noon is a whole quarter hour in every time zone, to the millisecond.
  if (entry.date % 900000 !== 0) return entry.date
  const { addedAt } = entry
  return addedAt && new Date(addedAt).toDateString() === new Date(entry.date).toDateString() ? addedAt : null
}

// Turn stored bodyweight entries into a plotted series for the chosen range,
// normalised to the display unit (entries keep the unit they were logged in),
// oldest → newest. Weight keeps one decimal so half-kilo changes still show.
export function bodyweightSeries(entries, rangeId, displayUnit = 'kg') {
  const range = BODYWEIGHT_RANGES.find((r) => r.id === rangeId) || BODYWEIGHT_RANGES[BODYWEIGHT_RANGES.length - 1]
  const cutoff = range.days === Infinity ? 0 : Date.now() - range.days * 86400000
  const points = []
  for (const e of entries) {
    if (e.date < cutoff) continue
    const w = Number(e.weight)
    if (!(w > 0)) continue
    const value = Math.round(convertWeight(w, e.unit || 'kg', displayUnit) * 10) / 10
    points.push({ date: e.date, value, time: weighInTime(e) })
  }
  points.sort((a, b) => a.date - b.date)
  return points
}

export function metricById(id, cardio = false) {
  const list = cardio ? CARDIO_METRICS : METRICS
  return list.find((m) => m.id === id) || list[0]
}

// Build the plotted series: one point per session that has data, filtered to
// the chosen time range, sorted oldest → newest. `exercise` is a name string
// or `{ id, name }`; `metric` is a metric object (strength or cardio).
// Weights are normalised to the display unit for strength; distances for
// cardio — so a line stays continuous across a unit switch. `laterality` limits
// the line to one type of set; left out, it uses both.
export function buildSeries(sessions, exercise, metric, rangeId, displayUnit = 'kg', cardio = false, laterality = null) {
  const range = RANGES.find((r) => r.id === rangeId) || RANGES[RANGES.length - 1]
  const cutoff = range.days === Infinity ? 0 : Date.now() - range.days * 86400000
  const dispDist = distanceUnit(displayUnit)

  const points = []
  for (const session of sessions) {
    if (session.date < cutoff) continue
    const sessionUnit = session.unit || 'kg'
    const sets = setsForExercise(session, exercise, laterality).map((s) => {
      if (cardio) {
        return {
          ...s,
          distance:
            s.distance === '' || s.distance == null
              ? s.distance
              : convertDistance(Number(s.distance), distanceUnit(sessionUnit), dispDist),
        }
      }
      return {
        ...s,
        weight: s.weight === '' || s.weight == null ? s.weight : convertWeight(Number(s.weight), sessionUnit, displayUnit),
      }
    })
    if (sets.length === 0) continue
    const value = metric.compute(sets)
    if (value === null) continue
    points.push({ date: session.date, value, provisional: !!session.provisional })
  }
  points.sort((a, b) => a.date - b.date)
  return points
}

// A lift's est. 1RM line for a chart with no Bilateral | Unilateral switch: it
// follows whichever type was done last.
export function liftE1rmSeries(sessions, exercise, rangeId, displayUnit = 'kg') {
  const { latest } = lateralityHistory(sessions, exercise)
  return buildSeries(sessions, exercise, metricById('e1rm'), rangeId, displayUnit, false, latest)
}

// Lifetime stats for one exercise across every session, normalised to the
// display unit. Warm-ups are excluded and unilateral limbs count as their own
// sets (both via setsForExercise). `laterality` limits it to one type of set.
// Returns null if it was never logged.
export function exerciseSummary(sessions, exercise, displayUnit = 'kg', laterality = null) {
  let timesPerformed = 0
  let firstDate = null
  let lastDate = null
  let bestWeight = null
  let bestReps = null
  let noWeight = false // any set done without weight on it
  let bestE1rm = null
  let lifetimeVolume = 0
  // Rest is gathered from the RAW entries, not from `sets` — `setsForExercise`
  // flattens a unilateral set into one entry per limb, and two limbs share a
  // single `completedAt`, so restBetweenSets would read the pair as a zero gap
  // and throw the whole set away. Pooled across every recorded gap rather than
  // averaged per session, matching sessionAvgRest: four measured gaps in one
  // session say more than a single gap in another, and should weigh more.
  const target = normalizeExerciseTarget(exercise)
  const restGaps = []
  for (const session of sessions) {
    const sets = setsForExercise(session, exercise, laterality)
    if (!sets.length) continue
    const sessionUnit = session.unit || 'kg'
    for (const ex of session.exercises) {
      if (exerciseEntryMatches(ex, target)) restGaps.push(...restBetweenSets(ex))
    }
    timesPerformed++
    if (firstDate === null || session.date < firstDate) firstDate = session.date
    if (lastDate === null || session.date > lastDate) lastDate = session.date
    for (const s of sets) {
      const reps = Number(s.reps)
      const weight = convertWeight(Number(s.weight), sessionUnit, displayUnit)
      if (weight > 0 && (bestWeight === null || weight > bestWeight)) bestWeight = weight
      if (reps > 0 && (bestReps === null || reps > bestReps)) bestReps = reps
      if (reps > 0 && !(weight > 0)) noWeight = true
      const e1 = estimatedOneRepMax(weight, reps)
      if (e1 !== null && (bestE1rm === null || e1 > bestE1rm)) bestE1rm = e1
      if (weight > 0 && reps > 0) lifetimeVolume += weight * reps
    }
  }
  if (!timesPerformed) return null
  const avgRest = restGaps.length ? Math.round(restGaps.reduce((a, b) => a + b, 0) / restGaps.length) : null
  return { timesPerformed, firstDate, lastDate, bestWeight, bestReps, bestE1rm, noWeight, lifetimeVolume, avgRest }
}

// Which lifts in this session beat everything that came before it.
//
// "Before" means strictly earlier by date, not merely earlier in the array —
// a session can be backdated into the middle of your history, and a lift only
// counts as a record against what genuinely preceded it.
//
// Three kinds, because they answer different questions and a session can hit
// one without the others: the heaviest you've handled, the most reps you've
// managed, and the best estimated 1RM (which is what catches "same weight, two
// more reps"). Reps only count on a set that beat your best estimated 1RM too:
// more reps with less weight is an easier set, not a record. A set without weight
// has no 1RM, so its reps count by themselves, if you've done it that way before.
// An exercise with no prior history at all is NOT a record —
// everything would be a PR on day one, which tells you nothing.
//
// Bilateral and unilateral each keep their own records, so the first time you do
// a lift the other way is a first too. A record names its type (`laterality`)
// only when the lift has been logged both ways — otherwise it's just noise.
export const PR_KINDS = { weight: 'Heaviest', reps: 'Most reps', e1rm: 'Best est. 1RM' }

export function sessionPRs(session, allSessions, displayUnit = 'kg') {
  if (!session?.exercises?.length) return []
  const prior = (allSessions || []).filter((s) => s.id !== session.id && s.date < session.date)
  if (!prior.length) return []

  const out = []
  const seen = new Set()
  for (const ex of session.exercises) {
    if (ex.kind === 'cardio') continue
    const key = (canonicalExerciseId(ex.exerciseId) || ex.name.trim().toLowerCase())
    if (seen.has(key)) continue // a movement logged twice in one session
    seen.add(key)

    const target = { id: ex.exerciseId, name: ex.name }
    const mixed = lateralityHistory([...prior, session], target).logged.length === 2
    for (const laterality of LATERALITIES) {
      const before = exerciseSummary(prior, target, displayUnit, laterality)
      if (!before) continue // never done it this way before — not a record, just a first

      const sessionUnit = session.unit || 'kg'
      let weight = null
      let reps = null
      let e1rm = null
      for (const s of setsForExercise(session, target, laterality)) {
        const r = Number(s.reps)
        const w = convertWeight(Number(s.weight), sessionUnit, displayUnit)
        if (w > 0 && (weight === null || w > weight)) weight = w
        const e = estimatedOneRepMax(w, r)
        const repsCount = e === null ? before.noWeight : before.bestE1rm === null || e > before.bestE1rm
        if (r > 0 && repsCount && (reps === null || r > reps)) reps = r
        if (e !== null && (e1rm === null || e > e1rm)) e1rm = e
      }

      const beat = (now, prev) => now !== null && prev !== null && now > prev
      const pr = (kind, value, previous) => out.push({ kind, name: ex.name, value, previous, ...(mixed ? { laterality } : {}) })
      if (beat(weight, before.bestWeight)) pr('weight', weight, before.bestWeight)
      if (beat(reps, before.bestReps)) pr('reps', reps, before.bestReps)
      if (beat(e1rm, before.bestE1rm)) pr('e1rm', Math.round(e1rm), Math.round(before.bestE1rm))
    }
  }
  return out
}

// The last few sessions containing this exercise, newest-first (the order
// sessions are stored in), each with only that exercise's entries — powers the
// "recent sessions" list on the exercise detail page.
export function recentExerciseSessions(sessions, exercise, limit = 5) {
  const target = normalizeExerciseTarget(exercise)
  const out = []
  for (const session of sessions) {
    const entries = session.exercises.filter((ex) => exerciseEntryMatches(ex, target))
    if (!entries.length) continue
    out.push({ id: session.id, date: session.date, name: session.name, unit: session.unit || 'kg', entries })
    if (out.length >= limit) break
  }
  return out
}

// Turn a session into anonymized rows for the shared strength dataset,
// normalising every weight to kg so the dataset is consistent. Bodyweight and
// sex come from the user's profile; no identity is included.
export function buildSharedLifts(session, profile) {
  const rows = []
  const sessionUnit = session.unit || 'kg'
  const bwKg = profile.bodyweight ? convertWeight(Number(profile.bodyweight), profile.unit || 'kg', 'kg') : null
  const addRow = (exName, s) => {
    // The database turns away a whole workout for one set outside its limits
    // (schema.sql shared_lifts_sane), so a mistyped one is left out here.
    const reps = Number(s.reps)
    if (!Number.isInteger(reps) || reps < 1 || reps > 100) return
    const weight = Number(s.weight)
    const kg = weight > 0 ? Math.round(convertWeight(weight, sessionUnit, 'kg') * 100) / 100 : null
    if (kg > 1000) return
    const rir = s.rir === '' || s.rir == null ? null : Number(s.rir)
    const exercise = String(exName || '').trim().slice(0, 60)
    if (!exercise) return
    rows.push({
      exercise,
      weight: kg,
      reps,
      rir: Number.isInteger(rir) && rir >= 0 && rir <= 10 ? rir : null,
      unit: 'kg',
      bodyweight: bwKg >= 20 && bwKg <= 400 ? Math.round(bwKg * 100) / 100 : null,
      sex: profile.sex || null,
      logged_at: new Date(session.date).toISOString(),
    })
  }
  for (const ex of session.exercises) {
    for (const s of ex.sets) {
      if (s.type === 'warmup') continue // don't contribute warm-ups to the dataset
      if (ex.kind !== 'cardio' && s.left) {
        addRow(ex.name, s.left)
        if (s.right) addRow(ex.name, s.right)
      } else {
        addRow(ex.name, s)
      }
    }
  }
  return rows
}

// The most recently logged entry for this exercise — matched by exerciseId
// when both sides have one, else case-insensitive name — with the unit it was
// logged in. `sessions` must be newest-first (as getHistory()/
// fetchRemoteHistory both return). Powers "prefill from last time you did this".
//
// Two passes. With `slotIds` (the plan rows of ONE slot — see slotRowIds), the
// last time you did this movement in that exact spot of the split wins: the
// same lift 5th in a session is weaker than it is 1st. Failing that, the last
// time you did it anywhere (`fromSlot: false`) — a starting point for a new
// split. Entries you never logged (a skipped exercise saves with empty sets)
// are passed over, and renamed exercises still match through the alias map.
export function lastLoggedExercise(sessions, { exerciseId, name, slotIds = null }) {
  const target = normalizeExerciseTarget({ id: exerciseId, name })
  const find = (inSlot) => {
    for (const session of sessions) {
      for (const ex of session.exercises) {
        if (ex.kind === 'cardio') continue
        if (inSlot && !slotIds.has(ex.plannedExerciseId)) continue
        if (!exerciseEntryMatches(ex, target)) continue
        if (!(ex.sets || []).some((s) => setHasWork(s, ex.kind))) continue
        return { ex, unit: session.unit || 'kg', fromSlot: inSlot }
      }
    }
    return null
  }
  return (slotIds?.size ? find(true) : null) || find(false)
}

// Every unique exercise name ever logged, most-recent first — the ones with a
// set filled in ahead of those only ever added and left empty.
export function loggedExerciseNames(sessions) {
  const seen = new Map()
  const done = new Set()
  for (const session of sessions) {
    for (const ex of session.exercises) {
      const name = currentExerciseName(ex)
      const key = name.toLowerCase()
      if (!seen.has(key)) seen.set(key, name)
      if ((ex.sets || []).some(filledIn)) done.add(key)
    }
  }
  const keys = [...seen.keys()]
  return [...keys.filter((k) => done.has(k)), ...keys.filter((k) => !done.has(k))].map((k) => seen.get(k))
}

// How far through today's workout you are: sets with something typed in, over
// every set on the page — warm-ups included, since they're part of getting
// through the session. A set counts on input, not on the tick, so the ring
// moves with every entry.
export function sessionProgress(exercises) {
  let done = 0
  let total = 0
  for (const ex of exercises || []) {
    for (const s of ex.sets || []) {
      total += 1
      if (setHasWork(s, ex.kind)) done += 1
    }
  }
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 }
}
