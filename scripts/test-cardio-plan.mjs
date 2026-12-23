// Checks the split generator's cardio planner (src/lib/cardioPlan.js): counted
// and placed per week, on every kind of schedule, and kept per turn on a day
// that comes round twice (program.js syncTwins).
//
//   node scripts/test-cardio-plan.mjs
//
// Nothing leaves this machine. Exits 1 if a check failed.

import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const C = await server.ssrLoadModule('/src/lib/cardioPlan.js')
const P = await server.ssrLoadModule('/src/lib/program.js')
const { generateProgram } = await server.ssrLoadModule('/src/lib/generator.js')
const { buildExportModel, exportText } = await server.ssrLoadModule('/src/lib/programExport.js')

let failed = 0
function check(name, fn) {
  try {
    fn()
    console.log(`ok   ${name}`)
  } catch (e) {
    failed++
    console.log(`FAIL ${name}\n     ${e.message}`)
  }
}

const build = (answers) => generateProgram({ answers: { equipment: 'gym', experience: 'intermediate', ...answers } }).program
const plan = (lifting, rest) => {
  const half = (k, days) => ({ ...C.DEFAULT_CARDIO_PLAN[k], on: days !== 0, days: days === 'all' ? null : days })
  return { lifting: half('lifting', lifting), rest: half('rest', rest) }
}
const hasCardio = (d) => d.exercises.some((e) => e.kind === 'cardio')
const perWeek = (p, kind) =>
  Array.from({ length: p.days.length / 7 }, (_, w) =>
    p.days.slice(w * 7, w * 7 + 7).filter((d) => (d.kind === 'rest') === (kind === 'rest') && hasCardio(d)).length)
const lifts = (d) => d.exercises.filter((e) => e.kind !== 'cardio').map((e) => `${e.name} ${e.sets}`)

const abc = build({ daysPerWeek: 4, shape: 'upper-lower', schedule: 'rotation', versions: 3 })

check('A/B/C is 21 days, asked as 4 lifting and 3 rest days a week', () => {
  assert.equal(abc.days.length, 21)
  assert.equal(C.cycleWeeks(abc), 3)
  assert.deepEqual(C.cardioDayCounts(abc), { lifting: 4, rest: 3 })
})
for (const n of [1, 2, 3, 4]) {
  check(`A/B/C: ${n} lifting days a week is ${n} every week`, () => {
    assert.deepEqual(perWeek(C.applyCardioPlan(abc, plan(n, 0)), 'lifting'), [n, n, n])
  })
}
for (const n of [1, 2, 3]) {
  check(`A/B/C: ${n} rest days a week is ${n} every week`, () => {
    assert.deepEqual(perWeek(C.applyCardioPlan(abc, plan(0, n)), 'rest'), [n, n, n])
  })
}
check('two lifting days a week are the two upper days', () => {
  for (const d of C.applyCardioPlan(abc, plan(2, 0)).days) if (d.kind !== 'rest') assert.equal(hasCardio(d), /upper/i.test(d.name), d.name)
})
check('all lifting days and one rest day: 15 sessions over the 3 weeks', () => {
  const t = C.weeklyCardio(C.applyCardioPlan(abc, plan('all', 1)), 80)
  assert.deepEqual([t.total.sessions, t.lifting.sessions, t.rest.sessions, t.total.minutes], [15, 12, 3, 360])
})
check('planning again replaces its own rows, and off removes them', () => {
  const once = C.applyCardioPlan(abc, plan(3, 2))
  assert.deepEqual(C.applyCardioPlan(C.applyCardioPlan(abc, plan('all', 'all')), plan(3, 2)).days.map(hasCardio), once.days.map(hasCardio))
  assert.ok(!C.applyCardioPlan(once, plan(0, 0)).days.some(hasCardio))
})
check('the lifting is untouched', () => {
  assert.deepEqual(C.applyCardioPlan(abc, plan(1, 1)).days.map(lifts), abc.days.map(lifts))
})

check('two versions and a fixed week count per week', () => {
  for (const p of [build({ daysPerWeek: 4, shape: 'upper-lower', schedule: 'rotation', versions: 2 }), build({ daysPerWeek: 4, schedule: 'weekly' })]) {
    assert.equal(C.cycleWeeks(p), 1)
    assert.deepEqual(C.cardioDayCounts(p), { lifting: 4, rest: 3 })
    assert.deepEqual(perWeek(C.applyCardioPlan(p, plan(3, 1)), 'lifting'), [3])
  }
})
check("a rotation that isn't whole weeks counts per rotation", () => {
  const p = build({ daysPerWeek: 3, schedule: 'rotation' })
  assert.notEqual(p.days.length % 7, 0)
  assert.equal(C.cycleWeeks(p), null)
  assert.equal(C.cardioDayCounts(p).lifting, p.days.filter((d) => d.kind !== 'rest').length)
  assert.equal(C.applyCardioPlan(p, plan(2, 0)).days.filter(hasCardio).length, 2)
})

// ---- Editing a day that comes round twice ----
const edit = (p, id, fn) => P.syncTwins(p, { ...p, days: p.days.map((d) => (d.id === id ? { ...d, exercises: fn(d.exercises) } : d)) })
const twinPair = (p, differ) => {
  for (const d of p.days) {
    const [t] = P.otherTwins(p, d)
    if (t && d.kind !== 'rest' && hasCardio(d) && hasCardio(t) !== differ) return [d, t]
  }
  throw new Error('no such pair')
}
const day = (p, id) => p.days.find((d) => d.id === id)

const one = C.applyCardioPlan(abc, plan(1, 0))
check('a lift edited on either turn changes both, and cardio stays where it was', () => {
  const [withC, without] = twinPair(one, true)
  for (const [from, to] of [[withC, without], [without, withC]]) {
    const next = edit(one, from.id, (xs) => xs.map((e, i) => (i === 0 ? { ...e, sets: 9 } : e)))
    assert.equal(day(next, to.id).exercises[0].sets, 9)
    assert.ok(hasCardio(day(next, withC.id)) && !hasCardio(day(next, without.id)))
    assert.deepEqual(day(next, to.id).exercises.map((e) => e.id), to.exercises.map((e) => e.id))
  }
})
check('a lift added on the turn without cardio goes before the cardio on the other', () => {
  const [withC, without] = twinPair(one, true)
  const next = edit(one, without.id, (xs) => [...xs, P.createPlannedExercise('Test lift', { sets: 2 })])
  const rows = day(next, withC.id).exercises
  assert.equal(rows.at(-2).name, 'Test lift')
  assert.equal(rows.at(-1).kind, 'cardio')
})
check('removing the only cardio leaves the other turn alone', () => {
  const [withC, without] = twinPair(one, true)
  const next = edit(one, withC.id, (xs) => xs.filter((e) => e.kind !== 'cardio'))
  assert.deepEqual(day(next, without.id), without)
})
check('cardio on both turns still changes on both', () => {
  const all = C.applyCardioPlan(abc, plan('all', 0))
  const [a, b] = twinPair(all, false)
  const longer = edit(all, a.id, (xs) => xs.map((e) => (e.kind === 'cardio' ? { ...e, cardio: { ...e.cardio, target: { by: 'minutes', value: 35 } } } : e)))
  assert.equal(day(longer, b.id).exercises.at(-1).cardio.target.value, 35)
  assert.ok(!hasCardio(day(edit(all, a.id, (xs) => xs.filter((e) => e.kind !== 'cardio')), b.id)))
})
check('the text export marks cardio that is on one turn only', () => {
  const count = (p) => exportText(buildExportModel({ program: p })).split('every other time').length - 1
  assert.equal(count(one), 3)
  assert.equal(count(C.applyCardioPlan(abc, plan('all', 1))), 0)
})

await server.close()
console.log(failed ? `\n${failed} failed` : '\nall passed')
process.exit(failed ? 1 : 0)
