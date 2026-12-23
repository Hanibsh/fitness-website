// Checks the split generator's cardio planner (src/lib/cardioPlan.js): on
// lifting days is every lifting day, on rest days is every rest day, on every
// kind of schedule.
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
const plan = (lifting, rest) => ({
  lifting: { ...C.DEFAULT_CARDIO_PLAN.lifting, on: lifting },
  rest: { ...C.DEFAULT_CARDIO_PLAN.rest, on: rest },
})
const cardioRows = (d) => d.exercises.filter((e) => e.kind === 'cardio')
const lifts = (d) => d.exercises.filter((e) => e.kind !== 'cardio').map((e) => `${e.name} ${e.sets}`)

const abc = build({ daysPerWeek: 4, shape: 'upper-lower', schedule: 'rotation', versions: 3 })
const SPLITS = {
  'A/B/C rotation': [abc, 3],
  'two-version rotation': [build({ daysPerWeek: 4, shape: 'upper-lower', schedule: 'rotation', versions: 2 }), 1],
  'fixed week': [build({ daysPerWeek: 4, schedule: 'weekly' }), 1],
  "rotation that isn't whole weeks": [build({ daysPerWeek: 3, schedule: 'rotation' }), null],
}

for (const [name, [p, weeks]] of Object.entries(SPLITS)) {
  for (const [lifting, rest] of [[true, false], [false, true], [true, true], [false, false]]) {
    check(`${name}: lifting ${lifting ? 'on' : 'off'}, rest ${rest ? 'on' : 'off'}`, () => {
      const out = C.applyCardioPlan(p, plan(lifting, rest))
      out.days.forEach((d) => {
        const on = d.kind === 'rest' ? rest : lifting
        assert.equal(cardioRows(d).length, on ? 1 : 0, d.name)
        if (on) assert.equal(d.exercises.at(-1).kind, 'cardio')
      })
      assert.deepEqual(out.days.map(lifts), p.days.map(lifts))
      assert.equal(C.cycleWeeks(out), weeks)
    })
  }
}
check('A/B/C with both on is 7 sessions a week', () => {
  const t = C.weeklyCardio(C.applyCardioPlan(abc, plan(true, true)), 80)
  assert.deepEqual([t.total.sessions / 3, t.lifting.sessions / 3, t.rest.sessions / 3, t.total.minutes / 3], [7, 4, 3, 200])
})
check('an old saved day count is ignored and dropped', () => {
  const old = plan(true, true)
  old.lifting.days = 2
  old.rest.days = 1
  const out = C.applyCardioPlan(abc, C.cardioPlanFrom(old))
  assert.ok(out.days.every((d) => cardioRows(d).length === 1))
  assert.ok(!('days' in out.settings.cardio.lifting) && !('days' in out.settings.cardio.rest))
})
check('planning again replaces its own rows and leaves cardio you added', () => {
  const own = P.createPlannedExercise('Running', { kind: 'cardio', sets: 1 })
  const mine = { ...abc, days: abc.days.map((d, i) => (i === 0 ? { ...d, exercises: [...d.exercises, own] } : d)) }
  const twice = C.applyCardioPlan(C.applyCardioPlan(mine, plan(true, true)), plan(true, false))
  assert.deepEqual(cardioRows(twice.days[0]).map((e) => e.name).length, 2)
  assert.ok(twice.days.filter((d) => d.kind === 'rest').every((d) => !cardioRows(d).length))
  assert.deepEqual(cardioRows(C.applyCardioPlan(twice, plan(false, false)).days[0]).map((e) => e.id), [own.id])
})
check('a repeated day is the same on both turns, and stays so when edited', () => {
  const all = C.applyCardioPlan(abc, plan(true, false))
  const a = all.days.find((d) => d.kind !== 'rest' && d.twin)
  const b = all.days.find((d) => d.twin === a.twin && d.id !== a.id)
  assert.deepEqual(a.exercises.at(-1).cardio, b.exercises.at(-1).cardio)
  const next = P.syncTwins(all, { ...all, days: all.days.map((d) => (d.id === a.id ? { ...d, exercises: d.exercises.filter((e) => e.kind !== 'cardio') } : d)) })
  assert.equal(cardioRows(next.days.find((d) => d.id === b.id)).length, 0)
})

await server.close()
console.log(failed ? `\n${failed} failed` : '\nall passed')
process.exit(failed ? 1 : 0)
