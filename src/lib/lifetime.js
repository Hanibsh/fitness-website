// The numbers on /workouts beyond the dashboard's lifetime totals. Pure functions
// over the logged sessions.
import { recentPRs, sessionVolume } from './dashboard'
import { bucketRange } from './rangeBuckets'

const DAY = 86400000
const startOfDay = (ts) => new Date(ts).setHours(0, 0, 0, 0)

// The rest of /workouts' lifetime numbers: { since, perWeek, avgDurationMs, prs }.
// Under a week of logging counts as one week; workouts without a length are left
// out of the average. PRs are est. 1RM records, as on /records.
export function lifetimePace(sessions, now = Date.now()) {
  if (!sessions.length) return null
  const since = Math.min(...sessions.map((s) => s.date))
  const weeks = Math.max(1, (startOfDay(now) - startOfDay(since) + DAY) / (7 * DAY))
  const timed = sessions.filter((s) => s.durationMs > 0)
  return {
    since,
    perWeek: Math.round((sessions.length / weeks) * 10) / 10,
    avgDurationMs: timed.length ? timed.reduce((a, s) => a + s.durationMs, 0) / timed.length : 0,
    prs: recentPRs(sessions, 'kg', Infinity).length,
  }
}

// The page's bars: { workouts, volume } per day, week, month or year.
export function workoutRange(sessions, unit, rangeId, now = Date.now()) {
  const list = sessions.map((s) => ({ date: s.date, volume: sessionVolume(s, unit) }))
  const first = list.reduce((a, s) => Math.min(a, s.date), now)
  return bucketRange(rangeId, now, first, (from, to) => {
    const inside = list.filter((s) => s.date >= from && s.date < to)
    return { workouts: inside.length, volume: inside.reduce((a, s) => a + s.volume, 0) }
  })
}
