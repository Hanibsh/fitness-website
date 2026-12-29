// Where a muscle's number comes from: the exercises behind "Biceps · 0.3 sets".
//
// The same credits the totals are added up from, kept per exercise instead of
// summed. Whoever counts the sets calls addSource beside its own total, so a
// list can't tell a different story than the number it opens under.

import { currentExerciseName } from './exerciseLibrary'

const round = (n, dp) => Math.round(n * 10 ** dp) / 10 ** dp

// `into` is a plain object: muscle -> Map(exercise -> { name, sets, credit }).
// `credit` is what the sets were worth to this muscle. Leave `sets` null where a
// set always counts as one: the credit already says it.
export function addSource(into, muscle, ex, sets, credit) {
  if (!(credit > 0)) return
  const name = currentExerciseName(ex) || 'Exercise'
  const key = name.toLowerCase()
  const map = (into[muscle] = into[muscle] || new Map())
  const row = map.get(key) || { name, sets: sets == null ? null : 0, credit: 0 }
  if (sets != null) row.sets += sets
  row.credit += credit
  map.set(key, row)
}

// One muscle's exercises, biggest first. Two decimals: a tenth would turn a
// 0.125 into 0.1 under a total that reads 0.3.
export function sourceList(map) {
  return [...(map?.values() || [])]
    .sort((a, b) => b.credit - a.credit)
    .map((r) => ({
      ...r,
      sets: r.sets == null ? null : round(r.sets, 1),
      credit: round(r.credit, 2),
      ...(r.parts ? { parts: r.parts.map((p) => ({ ...p, credit: round(p.credit, 2) })) } : {}),
    }))
    .filter((r) => r.credit > 0)
}

// The same, rolled up to a chart's broader groups (Lats + Lower Back = Back).
// `groupOf` maps a muscle to its group. A lift that hits two of a group's
// muscles is one line whose `parts` say how much went to each; its sets are
// counted once, because they're the same sets.
export function groupSources(sources, groupOf) {
  const out = {}
  for (const [muscle, map] of Object.entries(sources)) {
    const group = groupOf[muscle]
    if (!group) continue
    const into = (out[group] = out[group] || new Map())
    for (const [key, r] of map) {
      const row = into.get(key) || { name: r.name, sets: r.sets, credit: 0, parts: [] }
      row.credit += r.credit
      row.parts.push({ muscle, credit: r.credit })
      into.set(key, row)
    }
  }
  for (const map of Object.values(out)) for (const r of map.values()) r.parts.sort((a, b) => b.credit - a.credit)
  return out
}
