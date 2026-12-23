// Checks how a three-version Upper/Lower rotation is listed and edited
// (src/lib/program.js shownDays, syncTwins): each workout once, with the second
// turns underneath kept in step or dropped.
//
//   node scripts/test-repeated-days.mjs
//
// Nothing leaves this machine. Exits 1 if a check failed.

import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' })
const P = await server.ssrLoadModule('/src/lib/program.js')
const G = await server.ssrLoadModule('/src/lib/generator.js')
const C = await server.ssrLoadModule('/src/lib/cardioPlan.js')
const S = await server.ssrLoadModule('/src/lib/splitStats.js')
const { splitShape } = await server.ssrLoadModule('/src/lib/chatCards.js')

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

const built = G.generateProgram({ answers: { equipment: 'gym', experience: 'intermediate', daysPerWeek: 4, shape: 'upper-lower', schedule: 'rotation', versions: 3 } })
const on = (k) => ({ ...C.DEFAULT_CARDIO_PLAN[k], on: true })
const abc = C.applyCardioPlan(built.program, { lifting: on('lifting'), rest: on('rest') })
const short = (days) => days.map((d) => (d.kind === 'rest' ? 'r' : d.name.match(/^(\w)\w+ ([ABC])/).slice(1).join(''))).join(' ')
const edit = (p, fn) => P.syncTwins(p, fn(p))
const cardioIn = (d) => d.exercises.filter((e) => e.kind === 'cardio')
const uniqueRows = (p) => {
  const ids = p.days.flatMap((d) => d.exercises.map((e) => e.id))
  assert.equal(new Set(ids).size, ids.length, 'two rows share an id')
}

const FULL = 'UA LA r UB LB r r UC LC r UA LA r r UB LB r UC LC r r'
check('each workout is listed once, over the same three weeks', () => {
  assert.equal(short(abc.days), FULL)
  assert.equal(short(P.shownDays(abc)), 'UA LA r UB LB r r UC LC r')
  assert.equal(P.splitShapeLabel(abc), '6 workouts · 4 days a week')
  assert.deepEqual(splitShape(abc), { train: 6, total: 21 })
  assert.equal(built.summary.shapeLabel, '6 workouts · 4 days a week')
})
check('every other split is listed and labelled as before', () => {
  const day = (kind, n) => ({ ...P.createDay(kind, n), exercises: [] })
  const plain = { days: [day('train', 'A'), day('rest'), day('train', 'A'), day('rest'), day('train', 'B')], schedule: 'rotating', pointer: 0 }
  assert.equal(P.shownDays(plain), plain.days)
  assert.equal(P.splitShapeLabel(plain), '5-day rotation · 3 training days')
  const week = G.generateProgram({ answers: { equipment: 'gym', daysPerWeek: 4, schedule: 'weekly' } }).program
  assert.equal(P.shownDays(week), week.days)
  assert.equal(P.splitShapeLabel(week), 'Fixed week · 4 training days')
  assert.equal(P.splitShapeLabel({ days: [] }), 'Empty — add days')
  assert.deepEqual(P.shownDays(null), [])
})
check('every day has a listed one standing for it', () => {
  const shown = new Set(P.shownDays(abc).map((d) => d.id))
  for (const d of abc.days) {
    const s = P.shownDay(abc, d)
    assert.ok(shown.has(s.id))
    assert.equal(s.kind, d.kind)
    if (d.kind !== 'rest') assert.equal(s.name, d.name)
  }
})
check('a lift edited on the list changes its second turn', () => {
  const id = abc.days[0].exercises[0].id
  const next = edit(abc, (p) => P.setExerciseSets(p, p.days[0].id, id, 7))
  assert.equal(next.days[10].exercises[0].sets, 7)
  assert.equal(short(next.days), FULL)
})
check("a rest day's cardio removed on the list goes from the rests it stands for", () => {
  const rest = abc.days[2]
  const next = edit(abc, (p) => P.removeExercise(p, rest.id, rest.exercises[0].id))
  for (const d of next.days) if (d.kind === 'rest') assert.equal(cardioIn(d).length, P.shownDay(next, d).id === rest.id ? 0 : 1)
  assert.ok(next.days.filter((d) => d.kind === 'rest' && !cardioIn(d).length).length > 1)
  uniqueRows(next)
})
check("cardio added on a later rest shows on the list, each row its own", () => {
  const later = abc.days[12]
  const next = edit(abc, (p) => P.addExercise(p, later.id, { name: 'Running', category: 'Cardio' }))
  assert.equal(P.shownDay(next, later).id, next.days[2].id)
  assert.equal(next.days[2].exercises.length, 2)
  uniqueRows(next)
})
check('two workouts swapped: the second turns follow, the rests hold', () => {
  const next = edit(abc, (p) => P.moveDayTo(p, 0, 1))
  assert.equal(short(next.days), 'LA UA r UB LB r r UC LC r LA UA r r UB LB r UC LC r r')
  uniqueRows(next)
})
for (const [name, fn, want] of [
  ['a rest moved', (p) => P.moveDayTo(p, 2, 1), 'UA r LA UB LB r r UC LC r'],
  ['a rest removed', (p) => P.removeDay(p, p.days[9].id), 'UA LA r UB LB r r UC LC'],
  ['a workout removed', (p) => P.removeDay(p, p.days[7].id), 'UA LA r UB LB r r LC r'],
  ['a day added', (p) => P.appendDay(p, P.createDay('rest')), 'UA LA r UB LB r r UC LC r r'],
]) {
  check(`${name}: the rotation is exactly the list`, () => {
    const next = edit(abc, fn)
    assert.equal(short(next.days), want)
    assert.ok(!next.days.some((d) => d.twin || d.exercises.some((e) => e.twin)))
    assert.equal(P.shownDays(next), next.days)
    uniqueRows(next)
  })
}
check('your place in the rotation and its history survive that', () => {
  const now = new Date(2026, 11, 23, 12).getTime()
  const at = { ...P.setPointerToDay(abc, abc.days[14].id, { now }), advances: [{ date: now - 3 * 864e5, dayId: abc.days[11].id }] }
  const next = edit(at, (p) => P.removeDay(p, p.days[9].id))
  assert.equal(next.days[next.pointer].name, abc.days[14].name)
  assert.equal(next.advances[0].dayId, abc.days[1].id)
  const gone = edit(at, (p) => P.removeDay(p, p.days[3].id)) // the very workout that's up
  assert.match(gone.days[gone.pointer].name, /^Lower B/) // what took its place
})
check('picking a listed day carries on through the list', () => {
  let p = P.setPointerToDay(abc, P.shownDays(abc)[7].id)
  p = P.advanceProgram(p, p.days[p.pointer].id)
  assert.match(p.days[p.pointer].name, /^Lower C/)
})
check('a fixed week takes the six workouts', () => {
  const { program } = P.toFixedWeek(abc, [0, 1, 2, 3, 4, 5])
  const week = P.syncTwins(abc, program)
  assert.equal(short(week.days), 'UA LA UB LB UC LC r')
  assert.equal(P.scheduleMode(week), 'weekly')
  assert.ok(!week.days.some((d) => d.twin))
})
check('the wizard counts a shortened rotation at its own length', () => {
  const next = edit(built.program, (p) => P.removeDay(p, p.days[9].id)) // 9 days, still all 6 workouts
  const sets = (s, m) => s.volume.find((v) => v.muscle === m)?.sets || 0
  const before = built.summary
  const after = G.summarizeProposal(built, next)
  for (const m of ['Chest', 'Quads']) assert.ok(Math.abs(sets(after, m) - (sets(before, m) * 10.5) / 9) < 0.3, `${m}: ${sets(before, m)} → ${sets(after, m)}`)
  assert.equal(after.shapeLabel, '9-day rotation · 6 training days')
})
check('stats count both turns as the one day', () => {
  const start = new Date(2026, 8, 1, 12).getTime()
  const session = (day, i) => ({
    id: `s${i}`, date: start + i * 2 * 864e5, unit: 'kg',
    exercises: day.exercises.filter((e) => e.kind !== 'cardio').map((e) => ({ name: e.name, exerciseId: e.exerciseId, plannedExerciseId: e.id, kind: 'strength', sets: [{ weight: 50, reps: 8 }] })),
  })
  const train = abc.days.filter((d) => d.kind !== 'rest')
  const log = Array.from({ length: 24 }, (_, i) => session(train[i % train.length], i))
  assert.deepEqual(S.splitLifts(abc, log).days.map((d) => d.name), P.shownDays(abc).filter((d) => d.kind !== 'rest').map((d) => d.name))
  assert.equal(S.sessionDayId(abc, log[6]), abc.days[0].id)
  assert.equal(S.splitStats(abc, log).mostSkipped ?? null, null)
})

await server.close()
console.log(failed ? `\n${failed} failed` : '\nall passed')
process.exit(failed ? 1 : 0)
