// Checks for what gets shared into the coach ↔ client chat (lib/chatCards.js)
// and the progress numbers beside it (lib/progress.js):
// the snapshots stay snapshots, PRs travel with a workout, a kept split is a
// new split of the reader's own.
//
//   node scripts/test-chat.mjs
//
// Loaded through Vite's SSR loader like the audits; reads only, writes nothing.
// Exits 1 on the first failed check.

import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const cards = await server.ssrLoadModule('/src/lib/chatCards.js')
const progress = await server.ssrLoadModule('/src/lib/progress.js')
const axis = await server.ssrLoadModule('/src/lib/chartAxis.js')

let passed = 0
function check(name, ok, detail = '') {
  if (!ok) {
    console.error(`FAIL  ${name}${detail ? `\n      ${detail}` : ''}`)
    server.close()
    process.exit(1)
  }
  passed++
}

const DAY = 86400000
const now = Date.now()

// ---- Exercise -------------------------------------------------------------------
const ex = cards.exerciseCard({ id: 'incline-dumbbell-press', name: 'Incline Dumbbell Press', category: 'Chest' })
check('exercise card shape', ex.type === 'exercise' && ex.id === 'incline-dumbbell-press' && ex.name === 'Incline Dumbbell Press')
check('exercise label', cards.cardLabel(ex) === 'Exercise: Incline Dumbbell Press')
check('exercise name capped', cards.exerciseCard({ name: 'x'.repeat(200) }).name.length === 80)

// ---- Split ------------------------------------------------------------------------
const program = {
  id: 'p1', name: 'Upper / Lower', pointer: 2, createdAt: now, updatedAt: now, coach: { id: 'c' },
  days: [
    { id: 'd1', kind: 'train', name: 'Upper', exercises: [{ id: 'e1', name: 'Bench Press', sets: 3 }] },
    { id: 'd2', kind: 'rest', name: 'Rest', exercises: [] },
  ],
}
const split = cards.splitCard(program, { sent: true })
check('split keeps its days', split.program.days.length === 2 && split.sent === true)
check('split drops the pointer and the coach stamp', !('pointer' in split.program) && !('coach' in split.program))
program.days[0].name = 'Changed later'
check('split is a snapshot', split.program.days[0].name === 'Upper')
check('split shape', JSON.stringify(cards.splitShape(split.program)) === JSON.stringify({ train: 1, total: 2 }))

const copy = cards.copyOfSharedSplit(split.program)
check('a kept split is a new split', copy.id !== 'p1' && copy.name === 'Upper / Lower' && copy.days.length === 2)
copy.days[0].name = 'Mine now'
check('a kept split doesn’t touch the card', split.program.days[0].name === 'Upper')

// ---- Workout ----------------------------------------------------------------------
const session = (id, date, weight) => ({
  id, date, name: 'Upper', unit: 'kg',
  exercises: [{ id: `x${id}`, exerciseId: 'barbell-bench-press', name: 'Bench Press', kind: 'strength', sets: [{ id: `s${id}`, reps: 8, weight, type: 'working' }] }],
})
const older = session('a', now - 7 * DAY, 80)
const latest = session('b', now - DAY, 85)
const workout = cards.workoutCard(latest, [latest, older])
check('workout PRs worked out against the log', workout.prs.some((p) => p.kind === 'weight' && p.value === 85 && p.previous === 80), JSON.stringify(workout.prs))
check('first time is no PR', cards.workoutCard(older, [older]).prs.length === 0)
check('workout label', cards.cardLabel(workout) === 'Workout: Upper')

// ---- Check-in ----------------------------------------------------------------------
const ci = cards.checkinCard({ week_start: '2026-10-05', answers: { sleep: 4 } }, { updated: true })
check('check-in card', ci.type === 'checkin' && ci.answers.sleep === 4 && cards.cardLabel(ci) === 'Check-in updated')
check('check-in card without food', ci.food === null)
const ciFood = cards.checkinCard({ week_start: '2026-10-05', answers: {} }, { food: { calories: 2200, protein: null, bodyFat: 18 } })
check('check-in card carries the week’s food', JSON.stringify(ciFood.food) === JSON.stringify({ calories: 2200, protein: null, carbs: null, fat: null, bodyFat: 18 }))
check('an empty food entry rides as null', cards.checkinCard({ week_start: '2026-10-05' }, { food: { calories: null, protein: null, bodyFat: null } }).food === null)

// ---- Lifts by use ------------------------------------------------------------------
const withRow = (id, date, names) => ({ id, date, exercises: names.map((n) => ({ name: n, kind: n === 'Incline Walk' ? 'cardio' : 'strength', sets: [] })) })
const lifts = progress.liftsByUse([
  withRow('1', now - 3 * DAY, ['Squat', 'Bench Press']),
  withRow('2', now - 2 * DAY, ['bench press', 'Incline Walk']),
  withRow('3', now - DAY, ['Row', 'Row']),
])
check('most-trained lift first, cardio out, a repeat counts once', JSON.stringify(lifts) === JSON.stringify(['Bench Press - Flat', 'Row', 'Squat']), JSON.stringify(lifts))

check('the main lift is a compound, not whatever is in every workout', progress.mainLift(['Seated One Arm Forearm Cable Curls', 'Cable Wrist Curl', 'Flat Bench Press', 'Romanian Deadlift (RDL)']) === 'Flat Bench Press')
check('no compound logged: the most-trained lift', progress.mainLift(['Cable Wrist Curl', 'My Own Thing']) === 'Cable Wrist Curl' && progress.mainLift([]) === null)

// ---- Top lift change ------------------------------------------------------------------
const benchDay = (id, date, weight) => ({ id, date, unit: 'kg', exercises: [{ id: `b${id}`, exerciseId: 'barbell-bench-press', name: 'Bench Press', kind: 'strength', sets: [{ id: `s${id}`, reps: 5, weight, type: 'working' }] }] })
const top = progress.topLiftChange([benchDay('1', now - 60 * DAY, 100), benchDay('2', now - 30 * DAY, 105), benchDay('3', now - DAY, 110)])
check('top lift change', top.name === 'Bench Press - Flat' && top.pct === 10, JSON.stringify(top))
check('one session is no change', progress.topLiftChange([benchDay('1', now - DAY, 100)]).pct === null)
check('nothing logged', progress.topLiftChange([]) === null)

// ---- Compare lines -----------------------------------------------------------------
const pts = (...vals) => vals.map((value, i) => ({ date: now - (vals.length - i) * DAY, value }))
const sameUnit = progress.compareLines([
  { id: 'lift', unit: 'kg', points: pts(100, 105, 110) },
  { id: 'bw', unit: 'kg', points: pts(80, 81) },
])
check('same unit keeps real values', sameUnit.mode === 'value' && sameUnit.unit === 'kg' && sameUnit.lines[0].plot[2].value === 110)
check('same unit is one strip', sameUnit.strips.length === 1 && sameUnit.strips[0].lines.length === 2)
check('same unit change in the unit', sameUnit.lines[0].change === 10 && sameUnit.lines[1].change === 1)
const mixed = progress.compareLines([
  { id: 'bw', unit: 'kg', points: pts(80, 84) },
  { id: 'cal', unit: 'cal', points: pts(2500, 2000) },
  { id: 'fat', unit: '%', points: [] },
])
check('mixed units go to strips', mixed.mode === 'strips' && mixed.unit === null && mixed.strips.map((s) => s.unit).join() === 'kg,cal')
check('strips keep real values and changes', mixed.lines[0].plot[1].value === 84 && mixed.lines[0].change === 4 && mixed.lines[1].change === -500, JSON.stringify(mixed.lines.map((l) => l.change)))
check('a line with no points is left out', mixed.lines.length === 2)
const grouped = progress.compareLines([
  { id: 'lift', unit: 'kg', points: pts(100, 110) },
  { id: 'fat', unit: '%', points: pts(19, 16) },
  { id: 'bw', unit: 'kg', points: pts(84, 82) },
])
check('a unit shares one strip, first-picked first', grouped.strips.map((s) => `${s.unit}:${s.lines.map((l) => l.id)}`).join(' ') === 'kg:lift,bw %:fat')
const single = progress.compareLines([
  { id: 'cal', unit: 'cal', points: pts(0, 2000, 2200) },
  { id: 'bw', unit: 'kg', points: pts(80) },
])
check('zeros are real values', single.lines[0].plot.length === 3 && single.lines[0].change === 2200)
check('a single point has no change', single.lines[1].change === null)
check('nothing to compare', progress.compareLines([]).lines.length === 0 && progress.compareLines([]).strips.length === 0)

// One graph: each line on its own scale.
const over = progress.compareLines([
  { id: 'cal', unit: 'cal', points: pts(2000, 2600) },
  { id: 'bw', unit: 'kg', points: pts(80, 80.3) },
  { id: 'fat', unit: '%', points: pts(18) },
], { overlay: true })
check('overlay: a line fills its own range', over.mode === 'overlay' && over.lines[0].lo === 2000 && over.lines[0].hi === 2600)
check('overlay: a wobble stays small', Math.abs(over.lines[1].hi - over.lines[1].lo - 80.15 * 0.05) < 1e-6 && over.lines[1].lo < 80, JSON.stringify(over.lines[1]))
check('overlay: one point still has a range', over.lines[2].hi > 18 && over.lines[2].lo < 18)
check('overlay: one unit keeps one shared scale', progress.compareLines([{ id: 'a', unit: 'kg', points: pts(1, 2) }, { id: 'b', unit: 'kg', points: pts(3) }], { overlay: true }).mode === 'value')

// A split's lifts: same unit, but each on its own scale or strip.
const lifts8 = [{ id: 'squat', unit: 'kg', points: pts(150, 160) }, { id: 'raise', unit: 'kg', points: pts(10, 12) }]
const ownGraph = progress.compareLines(lifts8, { overlay: true, perLine: true })
check('per line, one graph: each lift on its own scale', ownGraph.mode === 'overlay' && ownGraph.lines[1].lo === 10 && ownGraph.lines[1].hi === 12)
check('per line, stacked: a strip each', progress.compareLines(lifts8, { perLine: true }).strips.map((s) => s.lines.length).join() === '1,1')
check('per line, one lift: a normal axis', progress.compareLines(lifts8.slice(0, 1), { overlay: true, perLine: true }).mode === 'value')

const drawn = [
  { id: 'flat', coords: [{ x: 0, y: 10 }, { x: 100, y: 10 }] },
  { id: 'steep', coords: [{ x: 0, y: 100 }, { x: 100, y: 0 }] },
  { id: 'dot', coords: [{ x: 50, y: 90 }] },
]
check('nearest line: between its points', progress.nearestLine(drawn, 40, 14, 20) === 'flat' && progress.nearestLine(drawn, 45, 50, 20) === 'steep')
check('nearest line: a lone point', progress.nearestLine(drawn, 52, 92, 20) === 'dot')
check('nearest line: out of reach', progress.nearestLine(drawn, 0, 55, 20) === null && progress.nearestLine([], 0, 0, 20) === null)
check('nearest date', progress.nearestDate([10, 20, 40], 29) === 20 && progress.nearestDate([10, 20, 40], 99) === 40)

const series = pts(1, 2, 3)
check('valueAt: before the first point', progress.valueAt(series, series[0].date - 1) === null)
check('valueAt: on a point', progress.valueAt(series, series[1].date).value === 2)
check('valueAt: between points holds the last', progress.valueAt(series, series[1].date + 1000).value === 2)
check('valueAt: after the last', progress.valueAt(series, now + DAY).value === 3)

// ---- Chart scales and dates ----------------------------------------------------------
const scale = (lo, hi, opt) => axis.niceScale(lo, hi, 4, opt).labels.join(' ')
check('a lift snaps to round fives', scale(89, 102) === '85 90 95 100 105', scale(89, 102))
check('body fat steps by one', scale(16, 19) === '15 16 17 18 19 20', scale(16, 19))
check('calories get thousands commas', scale(2050, 2440) === '2,000 2,200 2,400 2,600', scale(2050, 2440))
check('a scale from zero never goes below it', axis.niceScale(0, 5).min === 0)
check('a tiny range keeps its decimal', scale(81.4, 81.6) === '81.3 81.4 81.5 81.6 81.7', scale(81.4, 81.6))
check('a fixed 0–10 keeps its ends', scale(0, 10, { pad: false }) === '0 2.5 5 7.5 10', scale(0, 10, { pad: false }))
const ticks = (from, to, most) => (axis.timeTicks(new Date(from).getTime(), new Date(to).getTime(), most) || []).map((t) => t.label).join(' ')
check('6 months reads as months', ticks('2026-04-10T12:00', '2026-10-06T12:00', 6) === 'May Jun Jul Aug Sept Oct', ticks('2026-04-10T12:00', '2026-10-06T12:00', 6))
check('January reads its year', ticks('2025-10-20T12:00', '2026-03-10T12:00', 6).includes('2026'), ticks('2025-10-20T12:00', '2026-03-10T12:00', 6))
check('a month reads as weeks', ticks('2026-09-06T12:00', '2026-10-06T12:00', 6) === '7 Sept 14 Sept 21 Sept 28 Sept 5 Oct', ticks('2026-09-06T12:00', '2026-10-06T12:00', 6))
check('a narrow chart takes fewer, wider steps', ticks('2026-07-07T12:00', '2026-10-06T12:00', 3) === 'Aug Sept Oct', ticks('2026-07-07T12:00', '2026-10-06T12:00', 3))
check('a few days fall back to the ends', axis.timeTicks(new Date('2026-10-01').getTime(), new Date('2026-10-04').getTime(), 6) === null)

// ---- Unknown -----------------------------------------------------------------------
// A card someone made up: refused before it's drawn or kept.
const broken = [
  { type: 'workout' }, { type: 'workout', session: {} }, { type: 'workout', session: { exercises: [null] } },
  { type: 'workout', session: { exercises: [{ name: 'Row' }] } }, { type: 'workout', session: { exercises: [{ name: 'Row', sets: [null] }] } },
  { type: 'workout', session: { exercises: [{ name: 'Row', sets: [{ reps: { a: 1 } }] }] } }, { type: 'workout', session: { exercises: [], name: {} } },
  { type: 'workout', session: { exercises: [] }, prs: 5 }, { type: 'exercise', name: { a: 1 } }, { type: 'exercise', id: ['x'], name: 'x' },
  { type: 'split' }, { type: 'split', program: { days: 5 } }, { type: 'split', program: { days: [null] } }, { type: 'split', program: { name: {}, days: [] } },
  { type: 'split', program: { days: [{ exercises: [{ name: 'Row', sets: 1e9 }] }] } }, { type: 'split', program: { days: [{ exercises: [{ sets: 3 }] }] } },
  { type: 'split', program: { days: [{ exercises: [{ name: 'Row', sets: 3, repRange: { low: {} } }] }] } }, { type: 'checkin', answers: { note: {} } }, [], 'x', 5,
]
check('made-up cards are not cards', broken.every((c) => !cards.isCard(c)), JSON.stringify(broken.filter((c) => cards.isCard(c))))
check('…and still label', broken.every((c) => cards.cardLabel(c) === 'Shared item'))
check('real cards are', [ex, split, workout, ci, cards.communityCard(workout), cards.splitCard({ id: 'e', name: '', days: [] })].every(cards.isCard))
check('unknown card is not a card', !cards.isCard({ type: 'poll' }) && !cards.isCard(null))
check('unknown card still labels', cards.cardLabel({ type: 'poll' }) === 'Shared item')

console.log(`${passed} checks passed`)
server.close()
