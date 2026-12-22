// Checks that each cardio keeps a note per planned duration (exerciseNoteKey in
// lib/workoutStore.js + the row helpers in lib/program.js).
//
//   node scripts/test-cardio-notes.mjs
//
// Nothing leaves this machine. Exits 1 if a check failed.

import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const W = await server.ssrLoadModule('/src/lib/workoutStore.js')
const P = await server.ssrLoadModule('/src/lib/program.js')

let failed = 0
function check(name, got, want) {
  const ok = got === want
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${ok ? '' : ` — got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`)
  if (!ok) failed++
}

const cardio = (value, { activity = 'walk', by = 'minutes', gradePct = 0 } = {}) => ({ activity, params: { speedKmh: 5, gradePct }, target: { by, value } })
const fresh = (id, name, c) => ({ ...P.createPlannedExercise(name, { kind: 'cardio', sets: 1, repRange: null, cardio: c }), id })
// A row as saved before notes were per duration: no `noteFor`.
const old = (id, name, c, note = '') => { const { noteFor: _n, ...row } = fresh(id, name, c); return { ...row, note } }
const split = (...exercises) => ({ id: 'p', days: [{ id: 'd', name: 'Day', exercises }] })
const row = (p, id) => p.days[0].exercises.find((e) => e.id === id)
const shown = (p, id) => W.noteForRow(row(p, id))
const notes = (map = {}) => W.saveExerciseNotesMap(map)

notes()
let p = split(fresh('a', 'Walking', cardio(5)), fresh('b', 'Walking', cardio(40)), fresh('c', 'Incline Walk', cardio(40, { gradePct: 10 })), fresh('d', 'Cycling', cardio(40, { activity: 'bike' })))
p = P.setExerciseNote(p, 'd', 'b', 'podcast')
check('40 min walk has its note', shown(p, 'b'), 'podcast')
check('5 min walk stays blank', shown(p, 'a'), '')
check('an incline walk of the same length shares it', shown(p, 'c'), 'podcast')
check('a 40 min bike does not', shown(p, 'd'), '')
check('another split sees the 40 min note', shown(split(fresh('x', 'Walking', cardio(40))), 'x'), 'podcast')
check('calories are their own note', shown(split(fresh('x', 'Walking', cardio(300, { by: 'kcal' }))), 'x'), '')

p = P.setExerciseNote(p, 'd', 'a', 'warm up')
let q = P.setExerciseCardio(p, 'd', 'b', cardio(45))
check('40 to 45 min brings the note along', shown(q, 'b'), 'podcast')
check('and other splits see it at 45', shown(split(fresh('x', 'Walking', cardio(45))), 'x'), 'podcast')
q = P.setExerciseCardio(p, 'd', 'b', cardio(5))
check('a length with its own note shows that one', shown(q, 'b'), 'warm up')
q = p
for (const v of [150, '', 3, 30, 300]) q = P.setExerciseCardio(q, 'd', 'b', cardio(v, { by: 'kcal' }))
check('typing a calorie target keeps the note', shown(q, 'b'), 'podcast')
check('and files nothing under 30 cal', Object.keys(W.getExerciseNotesMap()).some((k) => k.endsWith('::30kcal')), false)

q = P.substituteExercise(p, 'd', 'b', { name: 'Rowing', category: 'Cardio', exerciseId: null })
check('swapping to another cardio leaves the note behind', shown(q, 'b'), '')
q = P.substituteExercise(q, 'd', 'b', { name: 'Walking', category: 'Cardio', exerciseId: null })
check('and swapping back finds it', shown(q, 'b'), 'podcast')

// Notes from before: one per movement.
notes({ walking: 'old note' })
p = split(old('a', 'Walking', cardio(5), 'stale'), old('b', 'Walking', cardio(40)), fresh('n', 'Walking', cardio(60)))
check('the old note shows on the 5 min walk', shown(p, 'a'), 'old note')
check('and on the 40', shown(p, 'b'), 'old note')
check('a walk added now starts blank', shown(p, 'n'), '')
p = P.setExerciseNote(p, 'd', 'a', '')
check('cleared on the 5', shown(p, 'a'), '')
check('still there on the 40', shown(p, 'b'), 'old note')
q = P.setExerciseCardio(p, 'd', 'b', cardio(50))
check('and it moves with the 40', shown(q, 'b'), 'old note')

// In a workout.
notes({ 'cardio:walk::5min': 'five', 'cardio:walk::40min': 'forty' })
const [five, forty] = P.draftFromDay(split(fresh('a', 'Walking', cardio(5)), fresh('b', 'Walking', cardio(40))).days[0])
check('logger: the 5 min walk', W.noteForRow(five), 'five')
check('logger: the 40 min walk', W.noteForRow(forty), 'forty')
forty.sets[0].duration = 37
check('logging 37 minutes changes nothing', W.noteForRow(forty), 'forty')
const byHand = W.createExercise('Walking', 'cardio')
check('added by hand: none of the planned ones', W.noteForRow(byHand), '')
W.saveExerciseNote(byHand, 'by hand')
check('and it keeps its own', W.noteForRow(W.createExercise('Walking', 'cardio')), 'by hand')
check('without touching the 40', W.noteForRow(forty), 'forty')

// Lifts as before.
notes()
p = split({ ...P.createPlannedExercise('Lat Pulldown'), id: 'l' }, { ...P.createPlannedExercise('Lat Pulldown', { sets: 5 }), id: 'm' })
p = P.setExerciseNote(p, 'd', 'l', 'elbows')
check('a lift still has one note everywhere', shown(p, 'm'), 'elbows')

await server.close()
console.log(failed ? `\n${failed} failed` : '\nAll passed')
process.exit(failed ? 1 : 0)
