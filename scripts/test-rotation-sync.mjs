// Checks for lib/rotationSync.js — the guards that stop a sync from losing
// where you are in your split (a finish whose server write dropped, a stale
// write landing late).
//
//   node scripts/test-rotation-sync.mjs
//
// Loaded through Vite's SSR loader like the other checks; writes nothing.
// Exits 1 on the first failed check.

import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { withRotationFrom, guardWrite, reconcileRotations } = await server.ssrLoadModule('/src/lib/rotationSync.js')
const { advanceProgram } = await server.ssrLoadModule('/src/lib/program.js')

let failed = 0
function check(name, cond) {
  console.log(`${cond ? 'ok  ' : 'FAIL'}  ${name}`)
  if (!cond) failed++
}

const day = (id, kind = 'train') => ({ id, kind, name: id, exercises: [] })
const days = [day('UA'), day('LA'), day('R1', 'rest'), day('R2', 'rest'), day('UB'), day('LB'), day('R3', 'rest')]
const T = new Date(2026, 11, 3, 18).getTime()

// Hani's 3 Dec: rest marked done (pointer on R2), then Upper B finished.
const beforeFinish = { id: 'p', days, schedule: 'rotating', pointer: 3, lastAdvancedAt: T - 3600e3, advances: [], updatedAt: T - 3600e3 }
const afterFinish = advanceProgram(beforeFinish, 'UB', { sessionDate: T, now: T })
check('finishing Upper B points at Lower B', afterFinish.days[afterFinish.pointer].id === 'LB')

// The finish never reached the server; the next load reads the old copy.
const server1 = { programs: [beforeFinish], activeId: 'p' }
const local1 = { programs: [afterFinish], activeId: 'p' }
const healed = reconcileRotations(server1, local1)
check('load: this device\'s newer rotation wins', healed.programs[0].days[healed.programs[0].pointer].id === 'LB')
check('load: reports a change (so it gets sent up)', healed !== server1)
check('load: server newer → untouched (same object)', reconcileRotations(local1, server1) === local1)
check('load: a split this device never had is left alone', reconcileRotations({ programs: [beforeFinish], activeId: 'p' }, { programs: [] }).programs[0] === beforeFinish)

// Days come from the server copy even when the rotation comes from here.
const editedElsewhere = { ...beforeFinish, days: [...days, day('ARMS')] }
const mixed = reconcileRotations({ programs: [editedElsewhere], activeId: 'p' }, local1).programs[0]
check('load: keeps the server\'s days (a split edit made elsewhere)', mixed.days.length === 8)
check('load: pointer follows the day by id', mixed.days[mixed.pointer].id === 'LB')

// A stale write (retry / slow request) must not roll the rotation back.
const staleWrite = { ...beforeFinish, days: [...days, day('NEW')] }
const guarded = guardWrite(staleWrite, afterFinish)
check('write: stale write keeps the newer rotation', guarded.days[guarded.pointer].id === 'LB')
check('write: …but its own days', guarded.days.length === 8)
check('write: newer write goes through as is', guardWrite(afterFinish, beforeFinish) === afterFinish)
check('write: nothing on the server → as is', guardWrite(afterFinish, undefined) === afterFinish)

// The days have their own stamp (daysUpdatedAt), set by an actual edit.
const { stampSplitEdit, markSplitEdited } = await server.ssrLoadModule('/src/lib/rotationSync.js')
const base = { ...beforeFinish, days: [day('UA'), day('LA')] }
check('edit stamp: unchanged days → same object', stampSplitEdit(base, { ...base, pointer: 1 }).daysUpdatedAt === undefined)
check('edit stamp: changed days → stamped', stampSplitEdit(base, { ...base, days: [day('UA')] }, 5).daysUpdatedAt === 5)
check('edit stamp: renamed → stamped', stampSplitEdit(base, { ...base, name: 'New' }, 6).daysUpdatedAt === 6)

// The calendar bug: a day edited here (saved locally, still on its way up),
// then the calendar reads the server's OLD days. This device's edit must win
// and be what gets sent back — not the old days with a newer stamp.
const serverOld = { ...base, updatedAt: T }
const editedHere = markSplitEdited({ ...base, days: [day('UA'), { ...day('LA'), note: 'edited' }], updatedAt: T + 1000 }, T + 1000)
const read = reconcileRotations({ programs: [serverOld], activeId: 'p' }, { programs: [editedHere], activeId: 'p' })
check('load: this device\'s newer EDIT wins its days', read.programs[0].days[1].note === 'edited')
check('load: …and reports a change (so it gets sent up)', read.programs[0] !== serverOld)

// An edit made elsewhere (newer days on the server) survives this device's
// newer rotation.
const serverEdited = markSplitEdited({ ...base, days: [...base.days, day('ARMS')], updatedAt: T }, T + 500)
const trainedHere = { ...base, pointer: 1, updatedAt: T + 2000 }
const both = reconcileRotations({ programs: [serverEdited], activeId: 'p' }, { programs: [trainedHere], activeId: 'p' }).programs[0]
check('load: server\'s newer days kept', both.days.length === 3)
check('load: …with this device\'s rotation', both.days[both.pointer].id === 'LA')

// Write side: an old-days write landing after the edit can't undo it.
const lateOld = { ...base, updatedAt: T + 3000 }
const kept = guardWrite(lateOld, editedHere)
check('write: older days never overwrite a newer edit', kept.days[1].note === 'edited')
check('write: …but the newer rotation still goes through', kept.updatedAt === T + 3000)
check('write: newer edit goes through as is', guardWrite(editedHere, serverOld) === editedHere)

// Pointer whose day was deleted falls back into range.
const shrunk = withRotationFrom({ ...beforeFinish, days: days.slice(0, 3) }, { ...afterFinish, pointer: 5 })
check('pointer stays in range when its day is gone', shrunk.pointer >= 0 && shrunk.pointer < 3)

await server.close()
if (failed) {
  console.log(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log('\nall rotation-sync checks passed')
