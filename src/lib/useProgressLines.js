// The lines a progress view draws over one range — the Progress page, the
// coach's Progress tab, the chat profile panel (all ProgressView) and the
// Compare chart on the coach's client page read the same ones.
import { useCallback, useMemo } from 'react'
import { bodyweightSeries, liftE1rmSeries } from './workoutStats'
import { liftsByUse, liftsSince } from './progress'
import { weeklySeries, leanMassSeries } from './weeklyLog'
import { timeMetrics } from './timeStats'

const DAY = 86400000

// One range for the whole view. Each id is one the lift and bodyweight series
// both know (workoutStats RANGES / BODYWEIGHT_RANGES).
export const PROGRESS_RANGES = [
  { id: '1m', label: '1M', days: 30 },
  { id: '3m', label: '3M', days: 91 },
  { id: '6m', label: '6M', days: 182 },
  { id: '1y', label: '1Y', days: 365 },
  { id: 'all', label: 'All', days: Infinity },
]
export const PROGRESS_RANGE_IDS = PROGRESS_RANGES.map((r) => r.id)

const until = (points, to) => (to === Infinity ? points : points.filter((p) => p.date <= to))

// Every body and food line for Compare: [{ id, label, unit, points, ever }];
// `ever`: this person has logged it at all, in or out of the dates. Drawn from
// `from` to `to` (a week's numbers sit on its Monday, so the first can come a
// few days before `from`).
export function bodyMetrics({ bodyweight = [], weekly = [], unit = 'kg', from = 0, to = Infinity }) {
  const food = (id, label, u, key) => ({ id, label, unit: u, points: until(weeklySeries(weekly, key, from), to), ever: weeklySeries(weekly, key).length > 0 })
  return [
    { id: 'bw', label: 'Bodyweight', unit, points: until(bodyweightSeries(bodyweight, 'all', unit), to).filter((p) => p.date >= from), ever: bodyweight.length > 0 },
    food('fat', 'Body fat', '%', 'bodyFat'),
    { id: 'lean', label: 'Lean mass', unit, points: until(leanMassSeries(weekly, bodyweight, unit, from), to), ever: leanMassSeries(weekly, bodyweight, unit).length > 0 },
    food('cal', 'Calories', 'cal', 'calories'),
    food('protein', 'Protein', 'g', 'protein'),
    food('carbs', 'Carbs', 'g', 'carbs'),
    // 'fat' is body fat in the picks people have saved.
    food('fatIntake', 'Fat intake', 'g', 'fat'),
  ]
}

// `lifts`: logged lift names, the ones done in this range first, most-trained
// first in each half; `idle`: the ones that weren't; `liftSeries(name)`: that
// lift's est. 1RM points. `metrics`: what Compare can draw besides lifts
// (bodyMetrics, then the training time and rest lines, also given as `time`).
export function useProgressLines({ sessions = [], bodyweight = [], weekly = [], unit = 'kg', rangeId = '3m' }) {
  const range = PROGRESS_RANGES.find((r) => r.id === rangeId) || PROGRESS_RANGES[1]
  const now = useMemo(() => Date.now(), [])
  const cutoff = range.days === Infinity ? 0 : now - range.days * DAY

  const { lifts, idle } = useMemo(() => {
    const all = liftsByUse(sessions)
    const since = liftsSince(sessions, cutoff)
    const active = (name) => since.has(name.toLowerCase())
    const rest = all.filter((name) => !active(name))
    return { lifts: [...all.filter(active), ...rest], idle: rest }
  }, [sessions, cutoff])
  const weightPoints = useMemo(() => bodyweightSeries(bodyweight, range.id, unit), [bodyweight, range.id, unit])
  const food = useMemo(
    () => ({
      fat: weeklySeries(weekly, 'bodyFat', cutoff),
      lean: leanMassSeries(weekly, bodyweight, unit, cutoff),
      calories: weeklySeries(weekly, 'calories', cutoff),
      protein: weeklySeries(weekly, 'protein', cutoff),
      carbs: weeklySeries(weekly, 'carbs', cutoff),
      fatIntake: weeklySeries(weekly, 'fat', cutoff),
    }),
    [weekly, bodyweight, unit, cutoff]
  )
  const liftSeries = useCallback((name) => liftE1rmSeries(sessions, name, range.id, unit), [sessions, range.id, unit])
  const time = useMemo(() => timeMetrics(sessions, cutoff, now), [sessions, cutoff, now])
  const metrics = useMemo(() => [...bodyMetrics({ bodyweight, weekly, unit, from: cutoff }), ...time], [bodyweight, weekly, unit, cutoff, time])

  return { range, now, cutoff, lifts, idle, weightPoints, food, liftSeries, metrics, time }
}
