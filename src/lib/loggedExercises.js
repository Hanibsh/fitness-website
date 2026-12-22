// Which exercises someone has done before, and lists put in the order they
// know them: favourites, then what they've logged most, then the rest.
// Pure, so scripts/test-logged-exercises.mjs can check it.
import { exerciseIdForName, getExercise } from './exerciseLibrary'

// One key per movement: the library's current id (an old id or name leads
// there too), or the name for what has no id, like cardio.
export function exerciseKey({ id, name }) {
  const known = getExercise(id) || getExercise(exerciseIdForName(name))
  return known?.id || `name:${(name || '').trim().toLowerCase()}`
}

const done = (s) => Number(s?.reps) > 0 || Number(s?.duration) > 0
export const filledIn = (s) => done(s) || done(s.left) || done(s.right)

// Map of exerciseKey → { count, sets, last, name }: the sessions it was really
// done in (a set filled in, not just added), its working sets across them all
// (no warm-ups; left and right of one set are one), the newest session's date,
// and the name it goes by now.
export function loggedExercises(sessions = []) {
  const map = new Map()
  for (const s of sessions) {
    const inSession = new Set()
    for (const ex of s.exercises || []) {
      const filled = (ex.sets || []).filter(filledIn)
      if (!filled.length) continue
      const key = exerciseKey({ id: ex.exerciseId, name: ex.name })
      if (key === 'name:') continue
      const cur = map.get(key) || { count: 0, sets: 0, last: 0, name: getExercise(key)?.name || ex.name.trim() }
      cur.sets += filled.filter((x) => x.type !== 'warmup').length
      if (!inSession.has(key)) cur.count++
      inSession.add(key)
      cur.last = Math.max(cur.last, s.date)
      map.set(key, cur)
    }
  }
  return map
}

// Most sessions first, then most recent.
const byUse = (a, b) => b.count - a.count || b.last - a.last

export function loggedNames(logged) {
  return [...logged.values()].sort(byUse).map((l) => l.name)
}

// `rows`: anything with an exercise id. Rows that tie keep their order.
export function sortMine(rows, favourites, logged) {
  const none = { count: 0, last: 0 }
  return rows
    .map((row, i) => ({ row, i, fav: favourites.has(row.id) ? 1 : 0, use: logged.get(row.id) || none }))
    .sort((a, b) => b.fav - a.fav || byUse(a.use, b.use) || a.i - b.i)
    .map((x) => x.row)
}

// "Logged 12 times · last 3 Dec", with the year once it isn't this one.
export function loggedLine(entry, now = Date.now()) {
  if (!entry) return null
  const sameYear = new Date(entry.last).getFullYear() === new Date(now).getFullYear()
  const last = new Date(entry.last).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
  return `Logged ${entry.count === 1 ? 'once' : `${entry.count} times`} · last ${last}`
}
