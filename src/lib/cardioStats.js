// The numbers behind the Cardio page (/cardio): weeks, activities and single
// entries, all from the logged sessions. Pure functions; the page lays them out.
//
// An "entry" is one cardio exercise in one session — its intervals (sets)
// added up. Distance is in the display unit's system (km or mi), calories are
// the net ones stamped at finish (lib/cardio.js), so entries logged before
// calories were stamped add nothing.

import { cardioInWindow, weekStart } from './dashboardInsights'
import { bucketRange, shiftWeek } from './rangeBuckets'
import { loggedActivity, loggedSettingsText } from './cardio'
import { convertDistance, distanceUnit } from './workoutStats'

// One week's totals: { days, minutes, distance, distanceUnit, kcal }.
export function cardioWeek(sessions, unit, start) {
  return cardioInWindow(sessions, unit, start, shiftWeek(start, 1))
}

// The last `n` weeks, oldest first, ending with the week `now` is in.
export function cardioWeeks(sessions, unit, now = Date.now(), n = 12) {
  const thisWeek = weekStart(now)
  const out = []
  for (let i = n - 1; i >= 0; i--) {
    const start = shiftWeek(thisWeek, -i)
    out.push({ start, ...cardioWeek(sessions, unit, start) })
  }
  return out
}

// The Over time bars (rangeBuckets.js), each with its totals: { start, end,
// days, minutes, distance, distanceUnit, kcal }. `firstDate`: the oldest cardio
// entry, for "All".
export function cardioRange(sessions, unit, rangeId, now = Date.now(), firstDate = now) {
  return bucketRange(rangeId, now, firstDate, (from, to) => cardioInWindow(sessions, unit, from, to))
}

// Every cardio entry with minutes, newest first.
//   { key, sessionId, date, name, activity, minutes, distance, kcal, intervals, settings }
// `settings` is the longest interval's ("5 km/h · 10% incline").
export function cardioEntries(sessions, unit = 'kg') {
  const dist = distanceUnit(unit)
  const out = []
  for (const s of sessions || []) {
    const from = distanceUnit(s.unit || 'kg')
    ;(s.exercises || []).forEach((ex, i) => {
      if (ex.kind !== 'cardio') return
      const sets = (ex.sets || []).filter((set) => Number(set.duration) > 0)
      if (!sets.length) return
      const activity = loggedActivity(ex)
      let minutes = 0
      let distance = 0
      let kcal = 0
      let longest = sets[0]
      for (const set of sets) {
        const m = Number(set.duration)
        minutes += m
        const d = Number(set.distance) || 0
        if (d > 0) distance += convertDistance(d, from, dist)
        kcal += Number(set.kcal) || 0
        if (m > Number(longest.duration)) longest = set
      }
      out.push({
        key: `${s.id}-${i}`,
        sessionId: s.id,
        date: s.date,
        name: (ex.name || 'Cardio').trim(),
        activity,
        minutes: Math.round(minutes),
        distance: Math.round(distance * 10) / 10,
        distanceUnit: dist,
        kcal: Math.round(kcal),
        intervals: sets.length,
        settings: loggedSettingsText(longest, activity, s.unit || 'kg'),
      })
    })
  }
  return out.sort((a, b) => b.date - a.date)
}

// Entries (newest first, from cardioEntries) folded into one row per calendar
// day: the day's activities in the order done, its totals, and the entries
// themselves for the expanded view. Newest day first.
export function cardioDays(entries) {
  const days = []
  const byDay = new Map()
  for (const e of entries) {
    const d = new Date(e.date)
    d.setHours(0, 0, 0, 0)
    const key = d.getTime()
    let day = byDay.get(key)
    if (!day) {
      day = { key, date: key, entries: [], minutes: 0, distance: 0, kcal: 0, distanceUnit: e.distanceUnit }
      byDay.set(key, day)
      days.push(day)
    }
    day.entries.push(e)
    day.minutes += e.minutes
    day.distance += e.distance
    day.kcal += e.kcal
  }
  for (const day of days) {
    // Oldest session first, entries in their logged order (the sort is stable).
    day.entries.sort((a, b) => a.date - b.date)
    day.distance = Math.round(day.distance * 10) / 10
    day.names = [...new Set(day.entries.map((e) => e.name))]
  }
  return days
}

// Entries since `from`, grouped by movement name, most minutes first:
//   { name, count, minutes, share (0-100), distance, kcal, longest }
// `longest` is the group's longest entry — its settings say how it was done.
export function cardioByActivity(entries, from = -Infinity) {
  const groups = new Map()
  let total = 0
  for (const e of entries) {
    if (e.date < from) continue
    const key = e.name.toLowerCase()
    const g = groups.get(key) || { name: e.name, count: 0, minutes: 0, distance: 0, kcal: 0, longest: e }
    g.count++
    g.minutes += e.minutes
    g.distance += e.distance
    g.kcal += e.kcal
    if (e.minutes > g.longest.minutes) g.longest = e
    groups.set(key, g)
    total += e.minutes
  }
  return [...groups.values()]
    .map((g) => ({ ...g, distance: Math.round(g.distance * 10) / 10, share: total ? Math.round((100 * g.minutes) / total) : 0 }))
    .sort((a, b) => b.minutes - a.minutes)
}
