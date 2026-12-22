// Checks "logged before" and favourites: what counts as logged, renamed
// exercises, the order lists come in, and search.
//
//   node scripts/test-logged-exercises.mjs
//
// Loaded through Vite's SSR loader like the audits; reads only, writes nothing.
// Exits 1 on the first failed check.

import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const mine = await server.ssrLoadModule('/src/lib/loggedExercises.js')
const lib = await server.ssrLoadModule('/src/lib/exerciseLibrary.js')
const stats = await server.ssrLoadModule('/src/lib/workoutStats.js')
const progress = await server.ssrLoadModule('/src/lib/progress.js')

let passed = 0
function check(name, ok, detail = '') {
  if (!ok) {
    console.error(`FAIL  ${name}${detail ? `\n      ${detail}` : ''}`)
    server.close()
    process.exit(1)
  }
  passed++
}
const same = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)

const DAY = 86400000
const NOW = new Date(2026, 11, 22, 12).getTime()
const ago = (n) => NOW - n * DAY
const set = (weight, reps) => ({ weight, reps })
const ex = (name, sets, more = {}) => ({ name, sets, kind: 'strength', ...more })

const sessions = [
  { date: ago(2), exercises: [ex('Flat Bench Press', [set('80', '8'), set('80', '7')]), ex('Leg Press', [set('', '')])] },
  { date: ago(5), exercises: [ex('Flat Bench Press', [set('80', '8')]), ex('Flat Bench Press', [set('60', '12')])] },
  // the id it had before a rename, under the name it had then
  { date: ago(9), exercises: [ex('Bench Press', [set('75', '8')], { exerciseId: 'bench-press' })] },
  { date: ago(3), exercises: [ex('Leg Extension', [{ left: set('30', '10'), right: set('30', '10') }])] },
  { date: ago(200), exercises: [ex('Deadlift', [set('140', '5')]), ex('Stairs at work', [{ duration: '20' }], { kind: 'cardio' })] },
  { date: ago(4), exercises: [ex('Pull-Up (Overhand Grip)', [set('', '10')], { exerciseId: 'pull-up-overhand-grip' })] },
]
const logged = mine.loggedExercises(sessions)

const bench = logged.get('flat-bench-press')
same('a renamed exercise adds to its current one, twice in a session counts once', bench?.count, 3)
same('its sets add up, twice in a session included', bench?.sets, 5)
same('left and right are one set', logged.get('leg-extension')?.sets, 1)
const warm = mine.loggedExercises([{ date: 1, exercises: [ex('Leg Press', [{ ...set('60', '10'), type: 'warmup' }, set('150', '10'), set('', '')])] }]).get('leg-press')
same('warm-ups and empty sets are not counted', warm?.sets, 1)
same('last is the newest session', bench?.last, ago(2))
check('an exercise added but left empty is not logged', !logged.has('leg-press'))
same('one side at a time counts', logged.get('leg-extension')?.count, 1)
same('reps without a weight count', logged.get('pull-up-overhand-grip')?.count, 1)
same('something outside the library is kept by name', logged.get('name:stairs at work')?.count, 1)
same('no sessions, nothing logged', mine.loggedExercises([]).size, 0)
same('a session missing its lists is no problem', mine.loggedExercises([{ date: 1 }, { date: 2, exercises: [{ name: 'Leg Press' }] }]).size, 0)

const rows = ['leg-press', 'deadlift', 'leg-extension', 'flat-bench-press', 'barbell-squat'].map((id) => ({ id }))
const ids = (list) => list.map((r) => r.id)
same('favourites, then most logged, then most recent, then as it was',
  ids(mine.sortMine(rows, new Set(['barbell-squat']), logged)),
  ['barbell-squat', 'flat-bench-press', 'leg-extension', 'deadlift', 'leg-press'])
same('nothing known: the order stays', ids(mine.sortMine(rows, new Set(), new Map())), ids(rows))
same('most logged leads the names', mine.loggedNames(logged)[0], 'Flat Bench Press')

same('the line: this year', mine.loggedLine({ count: 12, last: new Date(2026, 11, 3).getTime() }, NOW), 'Logged 12 times · last 3 Dec')
same('the line: once, another year', mine.loggedLine({ count: 1, last: new Date(2025, 4, 9).getTime() }, NOW), 'Logged once · last 9 May 2025')
same('the line: never', mine.loggedLine(undefined, NOW), null)

const names = mine.loggedNames(logged)
const fav = new Set(['leg-press'])
const open = lib.searchExercises('', names, fav)
same('an empty search opens on favourites, then logged', [open[0].id, open[1].id], ['leg-press', 'flat-bench-press'])
same('nobody appears twice', new Set(open.map((m) => m.name)).size, open.length)
const at = (list, id) => list.findIndex((m) => m.id === id)
const press = lib.searchExercises('press', names, fav)
check('a favourite beats a logged one on an equal match', at(press, 'leg-press') < at(press, 'flat-bench-press'))
same('the exact name still wins', lib.searchExercises('deadlift', ['Romanian Deadlift (RDL)'], new Set(['sumo-deadlift']))[0].id, 'deadlift')
same('without favourites, search is as it was', ids(lib.searchExercises('row', names)), ids(lib.searchExercises('row', names, new Set())))

const byName = stats.loggedExerciseNames(sessions)
same('pickers: an exercise left empty goes last', byName[byName.length - 1], 'Leg Press')
same('pickers: otherwise most recent first', byName[0], 'Flat Bench Press')

const since = progress.liftsSince(sessions, ago(30))
check('in range with numbers', since.has('flat-bench-press'.replaceAll('-', ' ')) && since.has('leg extension'))
check('out of range, or nothing to chart', !since.has('deadlift') && !since.has('leg press') && !since.has('pull-up (overhand grip)'))
check('no range: everything with numbers', progress.liftsSince(sessions, 0).has('deadlift'))

console.log(`${passed} checks passed`)
server.close()
process.exit(0)
