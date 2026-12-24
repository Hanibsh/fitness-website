// Progress over time — the numbers the Progress page, its dashboard card and
// the chat profile panel share. Pure, so scripts/test-chat.mjs can check it.
import { liftE1rmSeries } from './workoutStats'
import { exerciseIdForName, getExercise, currentExerciseName } from './exerciseLibrary'

// Logged lift names (cardio left out), most-trained first: how many sessions
// each appears in, then the most recent.
export function liftsByUse(sessions = []) {
  const seen = new Map() // key -> { name, count, last }
  for (const s of sessions) {
    const inSession = new Set()
    for (const ex of s.exercises || []) {
      if (ex.kind === 'cardio') continue
      const name = currentExerciseName(ex)
      const key = name.toLowerCase()
      if (!key || inSession.has(key)) continue
      inSession.add(key)
      const cur = seen.get(key) || { name, count: 0, last: 0 }
      cur.count++
      if (s.date > cur.last) {
        cur.last = s.date
        cur.name = name
      }
      seen.set(key, cur)
    }
  }
  return [...seen.values()].sort((a, b) => b.count - a.count || b.last - a.last).map((l) => l.name)
}

// The lifts with something to draw since `cutoff` — a set with both a weight and
// reps, warm-ups aside. Lower-case names.
export function liftsSince(sessions = [], cutoff = 0) {
  const loaded = (s) => Number(s?.weight) > 0 && Number(s?.reps) > 0
  const out = new Set()
  for (const s of sessions) {
    if (s.date < cutoff) continue
    for (const ex of s.exercises || []) {
      if (ex.kind === 'cardio') continue
      if ((ex.sets || []).some((x) => x.type !== 'warmup' && (loaded(x) || loaded(x.left) || loaded(x.right)))) out.add(currentExerciseName(ex).toLowerCase())
    }
  }
  return out
}

// The lift to show before anyone picks one: the most-trained compound. Counting
// sessions alone crowns whatever small movement gets tacked onto every day
// (forearm curls). `lifts`: names, most-trained first (liftsByUse).
export function mainLift(lifts = []) {
  return lifts.find((name) => getExercise(exerciseIdForName(name))?.type === 'compound') || lifts[0] || null
}

// The lifts on the Lift progress card: { lifts, current }. `saved`: the ones
// picked, in order; `picked`: the one on show. Any that isn't in the log
// (`names`, which can load late) steps aside. Nothing picked yet = one lift.
// `picked` can also be ALL_LIFTS: every lift on one graph, from two up.
export const MAX_TRACKED = 3
export const ALL_LIFTS = '*all'
export function trackedLifts(saved, picked, names = []) {
  const known = (Array.isArray(saved) ? [...new Set(saved)] : []).filter((n) => names.includes(n)).slice(0, MAX_TRACKED)
  const lifts = known.length ? known : [names.includes(picked) ? picked : names[0]].filter(Boolean)
  const valid = lifts.includes(picked) || (picked === ALL_LIFTS && lifts.length > 1)
  return { lifts, current: valid ? picked : lifts[0] || '' }
}

// How the main lift's est. 1RM moved across a range: { name, pct }
// (first session in range vs the last), or null without two sessions of it.
export function topLiftChange(sessions = [], unit = 'kg', rangeId = '3m') {
  const name = mainLift(liftsByUse(sessions))
  if (!name) return null
  const series = liftE1rmSeries(sessions, name, rangeId, unit)
  if (series.length < 2 || !series[0].value) return { name, pct: null }
  return { name, pct: Math.round(((series[series.length - 1].value - series[0].value) / series[0].value) * 100) }
}

// ---- Compare: several lines on one chart -------------------------------------------
// Where Compare remembers its picks on this device: your own, or — given a
// client card's id — that client's, so each client keeps their own lines.
export const compareStoreKey = (cardId) => (cardId ? `leon_progress_compare:${cardId}` : 'leon_progress_compare')

// `lines`: [{ id, label, unit, points: [{ date, value }] }], points oldest first.
// Every line keeps its real values, never % change. Lines with nothing to draw
// are left out (they're still picked). When every line shares a unit they share
// one scale. Mixed units go one of two ways:
//   strips   a strip per unit, all on one timeline
//   overlay  (`overlay: true`) all on one plot, each line on its own scale
//            (`lo`, `hi`). Only shape and timing compare: how high a line sits,
//            and where two cross, is an accident of the scales. So the chart
//            shows no axis numbers until one line is selected.
//
// `perLine: true`: every line gets its own scale (or its own strip), even when
// they share a unit — a split's lifts, where a lateral raise would be a flat
// line under a squat.
//
// Returns { mode: 'value' | 'strips' | 'overlay', unit, strips: [{ unit, lines }],
// lines }: one strip per unit (or line), in the order the lines came in; `unit` only when
// there's one. Each line gains `plot` ([{ date, value }]) and `change` (the last
// point against the first, in its unit).
export function compareLines(lines = [], { overlay = false, perLine = false } = {}) {
  const round1 = (v) => Math.round(v * 10) / 10
  const out = lines
    .filter((l) => l.points?.length)
    .map((line) => {
      const plot = line.points.map((p) => ({ date: p.date, value: p.value }))
      return { ...line, ...ownScale(plot), plot, change: plot.length >= 2 ? round1(plot[plot.length - 1].value - plot[0].value) : null }
    })
  const strips = []
  for (const line of out) {
    const strip = !perLine && strips.find((s) => s.unit === line.unit)
    if (strip) strip.lines.push(line)
    else strips.push({ unit: line.unit, lines: [line] })
  }
  return { mode: strips.length > 1 ? (overlay ? 'overlay' : 'strips') : 'value', unit: strips.length === 1 ? strips[0].unit : null, strips, lines: out }
}

// Would one shared scale flatten a line? A lateral raise under a squat would be;
// a bench beside a squat wouldn't, and there the real heights say more. Lines
// with different units never share a scale, so they don't count.
const FAR_APART = 2.5
export function farApart(lines = []) {
  const tops = lines.filter((l) => l.points?.length).map((l) => Math.max(...l.points.map((p) => p.value)))
  return tops.length > 1 && Math.max(...tops) > FAR_APART * Math.min(...tops)
}

// The range a line is drawn over when it has a plot's height to itself: its own
// low to high, but never less than 5% of its size — or a 0.3 kg wobble would
// climb the whole chart and look like a trend.
const MIN_SPAN = 0.05
function ownScale(plot) {
  const values = plot.map((p) => p.value)
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const short = (Math.abs(lo + hi) / 2) * MIN_SPAN - (hi - lo)
  return short > 0 ? { lo: lo - short / 2, hi: hi + short / 2 } : { lo, hi }
}

// The id of the drawn line nearest to (x, y), or null when none is within
// `range`. `drawn`: [{ id, coords: [{ x, y }] }], oldest point first.
export function nearestLine(drawn = [], x, y, range) {
  let best = null
  let bestD = range
  const consider = (id, px, py) => {
    const d = Math.hypot(px - x, py - y)
    if (d <= bestD) {
      bestD = d
      best = id
    }
  }
  for (const { id, coords } of drawn) {
    if (coords.length === 1) consider(id, coords[0].x, coords[0].y)
    for (let i = 1; i < coords.length; i++) {
      const a = coords[i - 1]
      const b = coords[i]
      const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
      const t = len2 ? Math.min(1, Math.max(0, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / len2)) : 0
      consider(id, a.x + t * (b.x - a.x), a.y + t * (b.y - a.y))
    }
  }
  return best
}

// Whichever of `dates` is closest to `date`.
export function nearestDate(dates, date) {
  let best = dates[0]
  for (const d of dates) if (Math.abs(d - date) < Math.abs(best - date)) best = d
  return best
}

// A line's reading on a date: its latest point on or before it, or null.
export function valueAt(points = [], date) {
  let hit = null
  for (const p of points) {
    if (p.date > date) break
    hit = p
  }
  return hit
}
