// Checks Training time & rest (lib/timeStats.js): rest with the set's own time
// taken off, the week and range totals, where a session's time goes, rest per
// exercise and type, whether rest pays off, and the Progress lines.
//
//   node scripts/test-time.mjs
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const T = await server.ssrLoadModule('/src/lib/timeStats.js')
const S = await server.ssrLoadModule('/src/lib/workoutStats.js')

let failed = 0
const check = (name, fn) => {
  try {
    fn()
    console.log(`ok  ${name}`)
  } catch (e) {
    failed++
    console.error(`FAIL  ${name}\n      ${e.message}`)
  }
}

const DAY = 864e5
const NOW = new Date(2026, 11, 24, 18).getTime() // a Thursday
const MON = new Date(2026, 11, 21).getTime()
const BENCH = 'Flat Bench Press'

// Sets of one lift, each ending `gap` seconds after the one before.
let id = 0
const sets = (start, gaps, reps = 10, extra = {}) => {
  let at = start
  return [0, ...gaps].map((g, i) => {
    at += g * 1000
    return { id: `s${++id}`, weight: 80, reps: Array.isArray(reps) ? reps[i] : reps, rir: '', completedAt: at, ...extra }
  })
}
const session = (date, exercises, min = 60, name = 'Push') => ({ id: `w${++id}`, date, name, unit: 'kg', durationMs: min ? min * 60000 : null, exercises })
const lift = (list, name = BENCH, extra = {}) => ({ id: `e${++id}`, name, kind: 'strength', sets: list, ...extra })

check('rest leaves out the time the set itself took', () => {
  assert.deepEqual(S.restBetweenSets(lift(sets(NOW, [150, 210]))), [120, 180])
  const oneArm = sets(NOW, [150]).map((s) => ({ ...s, reps: '', left: { weight: 10, reps: 10 }, right: { weight: 10, reps: 10 } }))
  assert.deepEqual(S.restBetweenSets(lift(oneArm)), [90])
})
check('sets filled in together, long breaks and warm-ups are not rests', () => {
  assert.deepEqual(S.restBetweenSets(lift(sets(NOW, [0, 20, 25 * 60]))), [])
  const warm = sets(NOW, [150, 150])
  warm[0].type = 'warmup'
  assert.deepEqual(S.restBetweenSets(lift(warm)), [120])
})
check('a week: hours, sessions, average session and rest; untimed sessions count but add no time', () => {
  const list = [session(MON + DAY, [lift(sets(NOW, [150]))], 60), session(MON + 2 * DAY, [lift(sets(NOW, [210]))], 90), session(MON + 3 * DAY, [], 0), session(MON - 1, [], 60)]
  assert.deepEqual(T.timeWeek(list, MON), { sessions: 3, timed: 2, hours: 2.5, avgMin: 75, restSec: 150 })
  assert.deepEqual(T.timeWeek(list, MON - 21 * DAY), { sessions: 0, timed: 0, hours: 0, avgMin: null, restSec: null })
})
check('the bars add up to the range, and the last one holds today', () => {
  const list = [0, 8, 40, 80].map((d) => session(NOW - d * DAY, [], 60))
  for (const [r, n, h] of [['1w', 7, 1], ['1m', 30, 2], ['3m', 13, 4], ['6m', 26, 4], ['1y', 12, 4], ['all', 3, 4]]) {
    const { buckets } = T.timeRange(list, r, NOW, NOW - 80 * DAY)
    assert.equal(buckets.length, n, r)
    assert.equal(buckets.reduce((a, b) => a + b.hours, 0), h, r)
    assert(buckets.at(-1).start <= NOW && buckets.at(-1).end > NOW, r)
  }
})
check('where the time goes adds up to the session', () => {
  const run = { id: 'c', name: 'Running', kind: 'cardio', sets: [{ duration: 20 }] }
  const x = T.sessionSplit(session(NOW, [lift(sets(NOW, [150, 150])), run], 60))
  assert.equal(x.lifting, 90000)
  assert.equal(x.rest, 240000)
  assert.equal(x.cardio, 20 * 60000)
  assert.equal(x.lifting + x.rest + x.cardio + x.other, x.total)
  assert.equal(x.total, 60 * 60000)
})
check('warm-up and cool-down are their own parts, taken out of everything else', () => {
  const plain = session(NOW, [lift(sets(NOW, [150, 150]))], 60)
  const x = T.sessionSplit({ ...plain, warmupMs: 20 * 60000, cooldownMs: 5 * 60000 })
  assert.deepEqual([x.warmup, x.cooldown, x.total], [20 * 60000, 5 * 60000, 60 * 60000])
  assert.equal(x.other, T.sessionSplit(plain).other - 25 * 60000)
  assert.equal(T.timeSplit([plain, { ...plain, warmupMs: 20 * 60000 }]).warmup, 10 * 60000)
})
check('a superset rests between its two lifts; two separate lifts do not', () => {
  const a = sets(NOW, [300])
  const b = sets(NOW + 60000, [300])
  const both = (extra) => T.sessionSplit(session(NOW, [lift(a, BENCH, extra), lift(b, 'Row', extra)], 60))
  assert.equal(both({ supersetId: 'x' }).rest, (30 + 210 + 30) * 1000)
  assert.equal(both({}).rest, 0)
})
check('no split without a length, live ticks, or room for the cardio', () => {
  assert.equal(T.sessionSplit(session(NOW, [lift(sets(NOW, [150]))], 0)), null)
  assert.equal(T.sessionSplit(session(NOW, [lift(sets(NOW, [0, 0]))], 60)), null)
  assert.equal(T.sessionSplit(session(NOW, [lift(sets(NOW, [150]).map((s) => ({ ...s, completedAt: undefined })))], 60)), null)
  assert.equal(T.sessionSplit(session(NOW, [{ kind: 'cardio', name: 'Run', sets: [{ duration: 60 }] }], 30)), null)
  assert.equal(T.timeSplit([session(NOW, [], 60)]), null)
})
check('by workout: one row a name, longest first, whatever the capitals', () => {
  const rows = T.timeByWorkout([session(NOW, [], 60), session(NOW - DAY, [], 80, 'push '), session(NOW, [], 95, 'Legs'), session(NOW, [], 0, 'Pull')])
  assert.deepEqual(rows.map((r) => [r.name, r.sessions, r.avgMin]), [['Legs', 1, 95], ['Push', 2, 70]])
})
check('rest by exercise: status against the recommended range, and how far off', () => {
  const at = (sec) => T.restByExercise([session(NOW, [lift(sets(NOW, [sec + 30]))])])[0]
  const { lo, hi, type } = at(100)
  assert.equal(type, 'compound')
  assert(lo > 0 && hi >= lo)
  assert.deepEqual([at(lo - 40).status, at(lo - 40).off], ['short', 40])
  assert.deepEqual([at(lo).status, at(hi).status, at(hi).off], ['ok', 'ok', 0])
  assert.deepEqual([at(hi + 25).status, at(hi + 25).off], ['long', 25])
  const own = T.restByExercise([session(NOW, [lift(sets(NOW, [150]), 'My own thing')])])[0]
  assert.deepEqual([own.status, own.off, own.type], [null, 0, null])
})
check('compound and isolation: weighted by rests, custom lifts left out', () => {
  const rows = [{ type: 'compound', sec: 100, count: 1 }, { type: 'compound', sec: 200, count: 3 }, { type: null, sec: 999, count: 9 }]
  assert.deepEqual(T.restByType(rows), { compound: { sec: 175, count: 4 }, isolation: null })
})
check('does rest pay off: more reps kept after longer rests', () => {
  // Short rests lose 3 reps, long ones 1.
  const list = [0, 1, 2, 3].flatMap((d) => [session(NOW - d * DAY, [lift(sets(NOW, [100], [10, 7]))]), session(NOW - d * DAY, [lift(sets(NOW, [250], [10, 9]))])])
  const [r] = T.restEffect(list)
  assert.deepEqual([r.count, r.short.lost, r.long.lost, r.saved], [8, 3, 1, 2])
  assert(r.long.sec > r.short.sec)
  assert.deepEqual(T.restEffect(list.slice(1)), [])
})
check('does rest pay off: weight changes and like-for-like rests say nothing, RIR counts as reps', () => {
  const many = (make) => Array.from({ length: 8 }, (_, i) => session(NOW - i * DAY, [lift(make(i))]))
  assert.deepEqual(T.restEffect(many((i) => sets(NOW, [i % 2 ? 100 : 250]).map((s, k) => ({ ...s, weight: 80 - k * 10 })))), [])
  assert.deepEqual(T.restEffect(many(() => sets(NOW, [150]))), [])
  const rir = T.restEffect(many((i) => sets(NOW, [i % 2 ? 100 : 250], [10, 8]).map((s, k) => ({ ...s, rir: k ? 3 : 1 }))))
  assert.deepEqual([rir[0].short.lost, rir[0].long.lost], [0, 0])
})
check('Progress lines: weekly, no hours yet for this week, a week off is 0', () => {
  const list = [session(MON - 20 * DAY, [lift(sets(NOW, [150]))], 60), session(MON - 6 * DAY, [], 90), session(MON + DAY, [], 45)]
  const s = T.timeSeries(list, 0, NOW)
  assert.deepEqual(s.hours.map((p) => p.value), [1, 0, 1.5])
  assert.deepEqual(s.length.map((p) => p.value), [60, 90, 45])
  assert.deepEqual(s.rest.map((p) => p.value), [120])
  assert.deepEqual(T.timeSeries(list, MON - 3 * DAY, NOW).hours.map((p) => p.value), [1.5])
  assert.deepEqual(T.timeMetrics([session(NOW - 20 * DAY, [], 0)], 0, NOW).map((m) => m.ever), [false, false, false])
  assert.deepEqual(T.timeMetrics([], 0, NOW).map((m) => m.points.length), [0, 0, 0])
})

await server.close()
process.exit(failed ? 1 : 0)
