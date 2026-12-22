// The weekly food log (schema.sql weekly_log): one entry per week, keyed by
// its Monday like the check-ins — the week's average calories, protein, carbs
// and fat a day, and body fat when it was measured. Weigh-ins stay daily
// (bodyweight_log). Pure, so scripts/test-weekly.mjs can check it.
//
//   entry: { weekStart: 'YYYY-MM-DD', calories, protein, carbs, fat, bodyFat }
//          — each number or null. `fat` is fat eaten, in grams. Weeks saved
//          before 2026-12-22 have no carbs or fat.
import { CALORIE_FLOOR } from './calorieTargets'
import { weekStart } from './checkins'
import { convertWeight } from './workoutStats'

const DAY = 86400000

export const INTAKE_BOUNDS = {
  calories: { min: 0, max: 20000 },
  protein: { min: 0, max: 1000 },
  carbs: { min: 0, max: 2000 },
  fat: { min: 0, max: 1000 },
  bodyFat: { min: 4, max: 65 },
}

// The Monday before `key`'s week — "last week".
export function previousWeek(key) {
  const [y, m, d] = key.split('-').map(Number)
  return weekStart(new Date(y, m - 1, d - 7, 12).getTime())
}

// A week's Monday, noon local, as a timestamp.
export function weekTime(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d, 12).getTime()
}

const has = (v) => v != null && Number.isFinite(Number(v))

export function hasIntake(entry) {
  return !!entry && Object.keys(INTAKE_BOUNDS).some((key) => has(entry[key]))
}

// A saved week as the fields' text (components/FoodFields.jsx).
export function foodForm(entry) {
  const t = (v) => (v == null ? '' : String(v))
  return Object.fromEntries(Object.keys(INTAKE_BOUNDS).map((key) => [key, t(entry?.[key])]))
}

// What was typed into the fields, made ready to save: blanks are null,
// whole calories and grams, body fat to one decimal. `error` names the first
// field out of bounds.
export function parseIntake(fields = {}) {
  const out = {}
  for (const key of Object.keys(INTAKE_BOUNDS)) {
    const text = String(fields[key] ?? '').trim().replace(',', '.')
    if (!text) {
      out[key] = null
      continue
    }
    const n = Number(text)
    const { min, max } = INTAKE_BOUNDS[key]
    if (!Number.isFinite(n) || n < min || n > max) return { entry: null, error: key }
    out[key] = key === 'bodyFat' ? Math.round(n * 10) / 10 : Math.round(n)
  }
  return { entry: out, error: null }
}

// Weeks that reach into the range: any part of the week on or after `cutoff`.
const inRange = (entries, cutoff) => entries.filter((e) => weekTime(e.weekStart) + 6 * DAY >= cutoff)

// The average a day across the weeks that have a number — a blank week
// isn't a week of zero.
export function intakeAverages(entries = [], cutoff = 0) {
  const weeks = inRange(entries, cutoff)
  const avg = (key) => {
    const vals = weeks.map((e) => e[key]).filter(has).map(Number)
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null
  }
  return { calories: avg('calories'), protein: avg('protein') }
}

// The newest body fat in range and how far it moved since the first.
export function bodyFatTrend(entries = [], cutoff = 0) {
  const points = inRange(entries, cutoff)
    .filter((e) => has(e.bodyFat))
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
  if (!points.length) return { latest: null, change: null }
  const latest = Number(points[points.length - 1].bodyFat)
  const change = points.length > 1 ? Math.round((latest - Number(points[0].bodyFat)) * 10) / 10 : null
  return { latest, change }
}

// Eating under the calorie floor — the line where moving more beats eating
// less. Without a sex on file, the lower of the two floors.
export function underFloor(entry, sex) {
  if (!entry || !has(entry.calories) || Number(entry.calories) <= 0) return false
  const floor = CALORIE_FLOOR[sex] ?? Math.min(CALORIE_FLOOR.male, CALORIE_FLOOR.female)
  return Number(entry.calories) < floor
}

// "2,200 cal · 150 g protein a day · 18% bf" — whatever the week has.
export function intakeLine(entry) {
  if (!entry) return ''
  const food = [
    has(entry.calories) && `${Number(entry.calories).toLocaleString('en-US')} cal`,
    has(entry.protein) && `${entry.protein} g protein`,
    has(entry.carbs) && `${entry.carbs} g carbs`,
    has(entry.fat) && `${entry.fat} g fat`,
  ].filter(Boolean)
  const parts = food.length ? [`${food.join(' · ')} a day`] : []
  if (has(entry.bodyFat)) parts.push(`${entry.bodyFat}% bf`)
  return parts.join(' · ')
}

// One point per logged week for a chart: [{ date, value }], oldest first.
// `key`: 'calories', 'protein', 'carbs', 'fat' or 'bodyFat'.
export function weeklySeries(entries = [], key, cutoff = 0) {
  return inRange(entries, cutoff)
    .filter((e) => has(e[key]))
    .map((e) => ({ date: weekTime(e.weekStart), value: Number(e[key]) }))
    .sort((a, b) => a.date - b.date)
}

// Lean mass — weight minus fat — on the weeks body fat was logged AND there
// was a weigh-in that week (Monday to Sunday): the week's average weight ×
// (1 − body fat). Nothing in between: filling the gaps with the last body fat
// would only redraw the weight line and call it muscle.
export function leanMassSeries(entries = [], bodyweight = [], unit = 'kg', cutoff = 0) {
  const points = []
  for (const e of inRange(entries, cutoff)) {
    if (!has(e.bodyFat)) continue
    const [y, m, d] = e.weekStart.split('-').map(Number)
    const from = new Date(y, m - 1, d).getTime()
    const to = new Date(y, m - 1, d + 7).getTime()
    const weights = bodyweight
      .filter((b) => b.date >= from && b.date < to && Number(b.weight) > 0)
      .map((b) => convertWeight(Number(b.weight), b.unit || 'kg', unit))
    if (!weights.length) continue
    const avg = weights.reduce((a, b) => a + b, 0) / weights.length
    points.push({ date: weekTime(e.weekStart), value: Math.round(avg * (1 - Number(e.bodyFat) / 100) * 10) / 10 })
  }
  return points.sort((a, b) => a.date - b.date)
}
