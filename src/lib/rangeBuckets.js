// A page's chart range cut into bars: days, weeks, months or years. Shared by
// the Cardio, Training time & rest and Workouts pages.
import { weekStart } from './dashboardInsights'

// Monday 00:00, `n` weeks after (or before, negative) the week starting `ts`.
// Calendar maths, so a clock change doesn't shift it by an hour.
export function shiftWeek(ts, n) {
  const d = new Date(ts)
  d.setDate(d.getDate() + 7 * n)
  return d.getTime()
}

// The chart's ranges, and the bar each one is drawn in: days while a day is
// still a readable bar, weeks up to six months, months for a year. "All" runs
// from the first entry, in months — years once that's more than three of them.
export const BAR_RANGES = [
  { id: '1w', label: '1W', words: 'Last 7 days' },
  { id: '1m', label: '1M', words: 'Last 30 days' },
  { id: '3m', label: '3M', words: 'Last 3 months' },
  { id: '6m', label: '6M', words: 'Last 6 months' },
  { id: '1y', label: '1Y', words: 'Last 12 months' },
  { id: 'all', label: 'All', words: 'All time' },
]

// Calendar steps, so a clock change never shifts a bucket by an hour.
function step(ts, kind, n) {
  const d = new Date(ts)
  if (kind === 'day') d.setDate(d.getDate() + n)
  else if (kind === 'week') d.setDate(d.getDate() + 7 * n)
  else if (kind === 'month') d.setMonth(d.getMonth() + n)
  else d.setFullYear(d.getFullYear() + n)
  return d.getTime()
}
function startOf(ts, kind) {
  if (kind === 'week') return weekStart(ts)
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  if (kind === 'month') d.setDate(1)
  if (kind === 'year') d.setMonth(0, 1)
  return d.getTime()
}

// { kind: 'day'|'week'|'month'|'year', from, buckets } — buckets oldest first,
// each { start, end, ...totals(start, end) }, the last one holding `now`.
// `firstDate`: the oldest entry, for "All".
export function bucketRange(rangeId, now, firstDate, totals) {
  const shapes = { '1w': ['day', 7], '1m': ['day', 30], '3m': ['week', 13], '6m': ['week', 26], '1y': ['month', 12] }
  let [kind, count] = shapes[rangeId] || []
  if (!kind) {
    const months = (y, m) => y * 12 + m
    const a = new Date(Math.min(firstDate, now))
    const b = new Date(now)
    count = months(b.getFullYear(), b.getMonth()) - months(a.getFullYear(), a.getMonth()) + 1
    kind = 'month'
    if (count > 36) {
      kind = 'year'
      count = b.getFullYear() - a.getFullYear() + 1
    }
  }
  const last = startOf(now, kind)
  const buckets = []
  for (let i = count - 1; i >= 0; i--) {
    const start = step(last, kind, -i)
    const end = step(start, kind, 1)
    buckets.push({ start, end, ...totals(start, end) })
  }
  return { kind, from: buckets[0].start, buckets }
}
