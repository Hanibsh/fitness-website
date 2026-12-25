// Workouts taking turns on fixed weekdays (lib/program.js turnWeekdays): Hani's
// six workouts on Mon Tue Thu Fri. What's up each day, missed workouts, days
// off, the calendar, and switching to and from it.
//
//   node scripts/test-turns.mjs
//
// Loaded through Vite's SSR loader like the audits; reads only, writes nothing.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const server = await createServer({ root: join(dirname(fileURLToPath(import.meta.url)), '..'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const load = (f) => server.ssrLoadModule(`/src/lib/${f}.js`)
const [P, ST, PL, INS, SYNC, COACH, CARD, EX, IM, GEN] = await Promise.all(['program', 'splitStats', 'planStats', 'dashboardInsights', 'rotationSync', 'coachSync', 'chatCards', 'programExport', 'programImport', 'generator'].map(load))

let n = 0
const is = (name, got, want) => { n++; assert.deepEqual(got, want, name) }
// Monday 4 January 2027 is day 0.
const at = (d, h = 9) => new Date(2027, 0, 4 + d, h).getTime()
const midnight = (d) => at(d, 0)
const NAMES = ['Upper A', 'Lower A', 'Upper B', 'Lower B', 'Upper C', 'Lower C']
const row = (id, name = 'Bench Press', extra = {}) => ({ ...P.createPlannedExercise(name, { sets: 3 }), id, ...extra })
const day = (name, id = name) => ({ id, kind: 'train', name, exercises: [row(`${id}-1`)] })
const rest = (id, exercises = []) => ({ id, kind: 'rest', name: 'Rest', exercises })
const walk = (id) => P.createPlannedExercise(id, { kind: 'cardio', sets: 1, repRange: null })
const plainSix = () => ({ ...P.emptyProgram('Six'), createdAt: at(-60), schedule: 'rotating', days: [...NAMES.slice(0, 2).map((x) => day(x)), rest('r1'), ...NAMES.slice(2, 4).map((x) => day(x)), rest('r2'), rest('r3'), ...NAMES.slice(4).map((x) => day(x)), rest('r4')] })
const HIS = [0, 1, 3, 4]
const IN_WEEK = ['Upper A', 'Lower A', 'Rest', 'Upper B', 'Lower B', 'Rest', 'Rest', 'Upper C', 'Lower C']
const six = (extra = {}) => ({ ...P.toTurns(plainSix(), HIS, { now: at(0) }).program, ...extra })
const planned = (p, d, opts = {}) => P.plannedDayForDate(p, at(d), { now: at(0), ...opts })?.name ?? null
const today = (p, d, opts = {}) => { const t = P.todayPlan(p, { now: at(d), ...opts }); return `${t.status} ${t.day?.name}` }
const finish = (p, name, d) => P.advanceProgram(p, p.days.find((x) => x.name === name && x.kind !== 'rest').id, { sessionDate: at(d), now: at(d) })

// ---- His table: three weeks, then the same again -------------------------------
const p = six()
is('three weeks as he was shown', [0, 1, 2, 3].map((w) => HIS.map((d) => planned(p, w * 7 + d))), [
  ['Upper A', 'Lower A', 'Upper B', 'Lower B'], ['Upper C', 'Lower C', 'Upper A', 'Lower A'],
  ['Upper B', 'Lower B', 'Upper C', 'Lower C'], ['Upper A', 'Lower A', 'Upper B', 'Lower B'],
])
is('the other days are rest, any week', [2, 5, 6, 9, 366].map((d) => planned(p, d)), Array(5).fill('Rest'))
is('a year out', planned(p, 52 * 7), NAMES[(52 * 4) % 6])
is('the pop-up shows the same', P.comingWeeks(p, { now: at(0) }).map((w) => w.days.map((d) => d.day.name).join()), ['Upper A,Lower A,Upper B,Lower B', 'Upper C,Lower C,Upper A,Lower A', 'Upper B,Lower B,Upper C,Lower C'])
is('…from today on', P.comingWeeks(p, { now: at(3) }).map((w) => w.days.length), [2, 4, 4])
is('…from next week when this one is over', P.comingWeeks(p, { now: at(5) })[0].start, midnight(7))
is('its name', P.splitShapeLabel(p), '6 workouts · Mon, Tue, Thu, Fri')
is('a rotation with weekdays, not a fixed week', [P.scheduleMode(p), P.brokenFixedWeek(p)], ['rotating', false])

// ---- Trained as planned, day by day --------------------------------------------
let q = six()
const done = []
for (let d = 0; d < 28; d++) {
  const t = P.todayPlan(q, { now: at(d) })
  is(`day ${d} is a training day or a rest day by its weekday`, t.status, HIS.includes(d % 7) ? 'train' : 'rest')
  is(`the calendar agrees on day ${d}`, P.plannedDayForDate(q, at(d), { now: at(d) }).id, t.day.id)
  if (t.status !== 'train') continue
  const next = P.nextTrainingDate(q, { now: at(d) })
  done.push(t.day.name)
  q = finish(q, t.day.name, d)
  is(`day ${d} done`, P.todayPlan(q, { now: at(d, 20) }).status, 'done')
  is('finishing changes nothing about what comes next', P.nextTrainingDate(q, { now: at(d, 20) }).day.id, next.day.id)
}
is('sixteen workouts in order', done, Array.from({ length: 16 }, (_, i) => NAMES[i % 6]))

// ---- A missed workout waits; the weekdays stay ----------------------------------
let m = finish(finish(six(), 'Upper A', 0), 'Lower A', 1)
is('Thursday: Upper B', today(m, 3), 'train Upper B')
is('missed: Friday it’s still Upper B', today(m, 4), 'train Upper B')
is('…and Lower B on Monday', P.plannedDayForDate(m, at(7), { now: at(4) }).name, 'Lower B')
is('Saturday stays a rest day', today(m, 5), 'rest Rest')
is('three weeks away: still waiting', today(m, 21), 'train Upper B')
is('the calendar calls Thursday missed', P.dayStatusForDate(m, at(3), { now: at(4) }).status, 'missed')
is('…and names it', P.dayStatusForDate(m, at(3), { now: at(4) }).day.name, 'Upper B')
is('a past Wednesday is a rest day', P.dayStatusForDate(m, at(2), { now: at(4) }).status, 'rest')
is('days before the weekdays were picked aren’t missed', [-3, -4, -5].map((d) => P.dayStatusForDate(m, at(d), { now: at(4), sessions: [] }).status), ['unlogged', 'unlogged', 'unlogged'])

// ---- Training on a day off counts as the next one --------------------------------
let w = finish(m, 'Upper B', 2)
is('done for that day', today(w, 2), 'done Lower B')
is('Thursday carries on', today(w, 3), 'train Lower B')
is('no rest day is owed for it', P.restsSkippedTo(m, 'Upper B', { now: at(2) }), 0)
const picked = P.setPointerToDay(m, 'Upper C', { now: at(2) })
is('Change day on a day off makes it a training day', today(picked, 2), 'train Upper C')
is('…the calendar too, and Thursday goes on from it', [2, 3, 5].map((d) => P.plannedDayForDate(picked, at(d), { now: at(2) }).name), ['Upper C', 'Lower C', 'Rest'])
is('…only that day', [today(picked, 3), today(picked, 9)], ['train Upper C', 'rest Rest'])
is('Set as today on a training day', today(P.setPointerToDay(m, 'Lower C', { now: at(3) }), 3), 'train Lower C')

// ---- A rest day’s cardio never moves the workouts ------------------------------------
const cardio = { ...plainSix() }
cardio.days = cardio.days.map((d) => (d.id === 'r1' ? rest('r1', [walk('Incline Walk')]) : d))
const c = P.toTurns(cardio, HIS, { now: at(0) })
is('the rest day after Lower A stays after it: Wednesday', [P.plannedDayForDate(c.program, at(2), { now: at(0) }).id, c.droppedCardio], ['r1', 0])
is('which weekday each rest day is', c.program.days.filter((d) => d.kind === 'rest').map((d) => P.restWeekday(c.program, d)), [2, 5, 6])
const walked = P.advanceProgram(finish(finish(c.program, 'Upper A', 0), 'Lower A', 1), 'r1', { sessionDate: at(2), now: at(2) })
is('cardio done on Wednesday: Upper B is still up', [today(walked, 2, { trainedToday: true }), today(walked, 3)], ['done Rest', 'train Upper B'])
is('a workout the same day keeps its record', P.advanceProgram(w, w.days.find((d) => d.kind === 'rest').id, { sessionDate: at(2), now: at(2) }).advances.at(-1).dayId, 'Upper B')
const few = { ...six(), days: six().days.filter((d) => d.kind !== 'rest') }
is('rest days removed: the weekdays still rest', today(few, 2), 'rest Rest')

// ---- Days marked off -------------------------------------------------------------
const mark = (d, reason) => ({ annotations: [{ date: at(d), reason }] })
is('sick on Thursday: it waits', [today(m, 3, mark(3, 'sick')), today(m, 4, mark(3, 'sick'))], ['off Upper B', 'train Upper B'])
is('an injury spends the turn', today(m, 4, mark(3, 'injury')), 'train Lower B')
is('…but not on a day off', today(m, 3, mark(2, 'injury')), 'train Upper B')
is('a sick day ahead moves the workouts, not the weekdays', [3, 4, 7].map((d) => planned(m, d, { now: at(2), ...mark(3, 'sick') })), [null, 'Upper B', 'Lower B'])
is('an injury ahead keeps its workout', [3, 4].map((d) => planned(m, d, { now: at(2), ...mark(3, 'injury') })), ['Upper B', 'Lower B'])
is('skipping one', today(finish(m, 'Upper B', 3), 4), 'train Lower B')
is('a workout logged late doesn’t undo today', today(P.advanceProgram(finish(m, 'Upper B', 3), 'Lower A', { sessionDate: at(1), now: at(3) }), 3), 'done Lower B')

// ---- Switching -----------------------------------------------------------------------
const mid = finish(plainSix(), 'Lower B', -3) // two rest days on: Upper C is up
is('it carries on from where you were', [today(mid, 0), today(P.toTurns(mid, HIS, { now: at(0) }).program, 0)], ['train Upper C', 'train Upper C'])
const hurt = P.toTurns({ ...plainSix(), pointer: 0, lastAdvancedAt: midnight(-3) }, HIS, { now: at(0), ...mark(-1, 'injury') })
is('an injury already counted isn’t counted twice', today(hurt.program, 0, mark(-1, 'injury')), today({ ...plainSix(), pointer: 0, lastAdvancedAt: midnight(-3) }, 0, mark(-1, 'injury')))
is('switched right after training: still done today', today(P.toTurns(finish(plainSix(), 'Upper A', 0), HIS, { now: at(0) }).program, 0), 'done Lower A')
is('no weekday, or none that exists', [P.toTurns(plainSix(), []), P.toTurns(plainSix(), [9])], [null, null])
is('as many days as workouts is a plain fixed week, and drops the weekdays', [P.scheduleMode(P.toFixedWeek(m, [0, 1, 2, 3, 4, 5]).program), 'weekdays' in P.toFixedWeek(m, [0, 1, 2, 3, 4, 5]).program], ['weekly', false])
const moved = P.toTurns(m, [0, 2, 4], { now: at(2) }).program
is('other weekdays: the same workout is up', [today(moved, 2), today(moved, 3), P.plannedDayForDate(moved, at(4), { now: at(2) }).name], ['train Upper B', 'rest Rest', 'Lower B'])
const three = { ...P.emptyProgram('PPL'), schedule: 'rotating', days: [day('Push'), day('Pull'), day('Legs'), rest('r')] }
is('more days than workouts works too', P.comingWeeks(P.toTurns(three, [0, 1, 2, 4, 5], { now: at(0) }).program, { now: at(0) }).map((x) => x.days.map((d) => d.day.name).join(' ')), ['Push Pull Legs Push Pull', 'Legs Push Pull Legs Push', 'Pull Legs Push Pull Legs'])
for (let d = 0; d < 14; d++) {
  const back = P.toRotation(m, { now: at(d) })
  is(`back to a rotation on day ${d}: a fortnight stays as it was`, Array.from({ length: 6 }, (_, k) => P.plannedDayForDate(back, at(d + k), { now: at(d) }).name), Array.from({ length: 6 }, (_, k) => P.plannedDayForDate(m, at(d + k), { now: at(d) }).name))
  is('…with each workout once, and no weekdays left', [back.days.filter((x) => x.kind !== 'rest').map((x) => x.name), new Set(back.days.map((x) => x.id)).size === back.days.length, P.turnWeekdays(back)], [NAMES, true, null])
}

// ---- The wizard’s A, B and C: each workout twice in the list -----------------------------
const built = GEN.generateProgram({ answers: { daysPerWeek: 4, schedule: 'rotation', versions: 3, equipment: 'gym' }, profile: null, sessions: [], injuries: [], now: at(0) })
const abc = P.toTurns(built.program, HIS, { now: at(0) }).program
is('six listed, twelve kept', [P.shownDays(abc).filter((d) => d.kind !== 'rest').length, abc.days.filter((d) => d.kind !== 'rest').length, abc.days.length], [6, 12, 15])
is('the switch isn’t undone by the second turns', P.syncTwins(built.program, abc).days.length, 15)
const names = P.shownDays(abc).filter((d) => d.kind !== 'rest').map((d) => d.name)
is('in turn', Array.from({ length: 4 }, (_, k) => HIS.map((d) => planned(abc, k * 7 + d))).flat(), Array.from({ length: 16 }, (_, i) => names[i % 6]))
const edited = P.syncTwins(abc, P.setDayNote(abc, abc.days[0].id, 'Slow'))
is('an edit reaches the second turn', edited.days.filter((d) => d.note === 'Slow').length, 2)
is('back to the 21-day rotation', [P.toRotation(abc, { now: at(0) }).days.length, P.hasRepeats(P.toRotation(abc, { now: at(0) }))], [21, true])
const vol = (x) => Object.fromEntries(PL.splitWeekMuscles(x, (d) => P.timesAWeek(x, d)).map((r) => [r.muscle, Math.round(r.sets * 100) / 100]))
is('the same weekly sets', vol(abc), vol(built.program))

// ---- Numbers, copies and syncing --------------------------------------------------------
is('four a week', [ST.plannedPerWeek(p), ST.plannedPerWeek(abc)], [4, 4])
const s = (d) => ({ id: `s${d}`, date: at(d), exercises: [] })
const four = INS.planAdherence([-28, -27, -25, -24].map(s), [], { ...p, createdAt: at(-28) }, at(0))
is('27 days over, four a week: 15 planned', four.month.planned, 15)
const copy = P.scheduleOf(p, { now: at(9) })
is('a copy schedules the same way', copy, { schedule: 'rotating', weekdays: HIS, weekdaysFrom: midnight(9) })
is('a shared split too', P.turnWeekdays(CARD.copyOfSharedSplit(CARD.splitCard(p).program)), HIS)
is('the shared card is a valid one', CARD.isCard(CARD.splitCard(p)), true)
const sent = COACH.mergeCoachPrograms({ programs: [{ ...plainSix(), id: 'x', pointer: 3, coach: { updatedAt: 1 } }], activeId: 'x' }, [{ id: 'x', data: p, updated_at: new Date(at(0)).toISOString() }], at(0))
is('a coach’s change of schedule reaches the client', P.turnWeekdays((sent.state || sent).programs[0]), HIS)
is('picking other weekdays counts as an edit', !!SYNC.stampSplitEdit(p, { ...p, weekdays: [0, 2] }, 5).daysUpdatedAt, true)
is('today picked by hand goes with your place', SYNC.withRotationFrom(p, picked).trainToday, midnight(2))

const text = EX.exportText(EX.buildExportModel({ program: c.program }))
assert.match(text, /6 workouts, Mon, Tue, Thu, Fri/); assert.match(text, /Rest day \(Wednesday\)/)
const back = IM.parseExportText(text).program
is('the text brings it back', [P.turnWeekdays(back), P.shownDays(back).map((d) => d.name), P.restWeekday(back, back.days.find((d) => d.kind === 'rest' && d.exercises.length))], [HIS, IN_WEEK, 2])

{
  // ---- The list: rest days between the workouts --------------------------------------
  const names = (p) => P.shownDays(p).map((d) => d.name)
  is('rest days sit where the week has them', names(six()), IN_WEEK)
  const tail = { ...six(), days: [...six().days.filter((d) => d.kind !== 'rest'), ...six().days.filter((d) => d.kind === 'rest')] }
  is('…also in a split saved with them at the end', names(tail), IN_WEEK)
  is('…and it still says the right weekdays', P.shownDays(tail).filter((d) => d.kind === 'rest').map((d) => P.restWeekday(tail, d)), [2, 5, 6])
  is('Monday off comes first', names(P.toTurns(plainSix(), [1, 3], { now: at(0) }).program), ['Rest', 'Upper A', 'Rest', 'Lower A', 'Rest', 'Rest', 'Rest', 'Upper B', 'Lower B', 'Upper C', 'Lower C'])
  for (const p of [six(), tail]) {
    is('dragging Upper B above the Wednesday rest and Lower A', names(P.moveDayTo(p, 3, 1)), ['Upper A', 'Upper B', 'Rest', 'Lower A', 'Lower B', 'Rest', 'Rest', 'Upper C', 'Lower C'])
    is('a rest day dragged past a workout stays on its weekday', names(P.moveDayTo(p, 2, 3)), IN_WEEK)
  }
  const dragged = P.syncTwins(abc, P.moveDayTo(abc, 0, 1))
  is('dragging keeps the second turns', [P.hasRepeats(dragged), P.shownDays(dragged).map((d) => d.id).slice(0, 2)], [true, [P.shownDays(abc)[1].id, P.shownDays(abc)[0].id]])
  
  // ---- Up next stops on rest days ----------------------------------------------------
  const next = (p, d, o = {}) => { const x = P.upNextDay(p, { now: at(d), ...o }).day; return x.kind === 'rest' ? `rest ${P.restWeekday(p, x)}` : x.name }
  is('Upper B is up on Thursday', next(m, 3), 'Upper B')
  // Hani, 2026-12-25: Lower A done on a Friday.
  for (const p of [six(), tail]) {
    const friday = finish(finish(p, 'Upper A', 3), 'Lower A', 4)
    is('Lower A done on Friday: Saturday’s rest is next', [next(friday, 4), next(friday, 5), next(friday, 6), next(friday, 7)], ['rest 5', 'rest 5', 'rest 6', 'Upper B'])
    const sat = P.advanceProgram(friday, P.upNextDay(friday, { now: at(5) }).day.id, { sessionDate: at(5), now: at(5) })
    is('Saturday’s cardio done: Sunday’s rest is next', [next(sat, 5), next(sat, 7)], ['rest 6', 'Upper B'])
  }
  is('sick today: the next day that isn’t', next(m, 3, mark(3, 'sick')), 'Upper B')
  is('a plain rotation is as before', P.upNextDay(plainSix(), { now: at(0) }).day.name, 'Upper A')
  
  // ---- A rest day set as today --------------------------------------------------------
  const badge = (p, d, o) => `${P.upNextDay(p, { now: at(d), ...o }).today ? 'Today' : 'Up next'}: ${next(p, d, o)}`
  const restId = (p, wd) => p.days.find((d) => P.restWeekday(p, d) === wd).id
  is('the badge says Today on the day itself', [badge(m, 3), badge(m, 5), badge(finish(m, 'Upper B', 3), 3)], ['Today: Upper B', 'Today: rest 5', 'Up next: Lower B'])
  const r = P.setPointerToDay(m, restId(m, 2), { now: at(3) })
  is('Thursday set as a rest day', [badge(r, 3), today(r, 3), planned(r, 3, { now: at(3) })], ['Today: rest 2', 'rest Rest', 'Rest'])
  is('…Upper B waits for Friday', [today(r, 4), planned(r, 4, { now: at(3) }), planned(r, 7, { now: at(3) })], ['train Upper B', 'Upper B', 'Lower B'])
  is('…and Thursday isn’t missed later', P.dayStatusForDate(r, at(3), { now: at(4) }).status, 'rest')
  is('…training after all takes it back', today(finish(r, 'Upper B', 3), 3), 'done Lower B')
  is('…so does setting a workout', today(P.setPointerToDay(r, 'Upper C', { now: at(3) }), 3), 'train Upper C')
  is('…its cardio done: Friday is next', badge(P.advanceProgram(r, restId(r, 2), { sessionDate: at(3), now: at(3) }), 3), 'Up next: Upper B')
  is('…kept when the days change', today(P.toTurns(r, [0, 3], { now: at(3) }).program, 3), 'rest Rest')
  is('…gone in a plain rotation, which starts on it', [P.toRotation(r, { now: at(3) }).restedOn, today(P.toRotation(r, { now: at(3) }), 3)], [undefined, 'rest Rest'])
  const did = finish(m, 'Upper B', 3)
  const friday4 = () => finish(finish(six(), 'Upper A', 3), 'Lower A', 4)
  is('already trained today: a rest day can still be picked', [badge(P.setPointerToDay(did, restId(did, 5), { now: at(3) }), 3), today(P.setPointerToDay(did, restId(did, 5), { now: at(3) }), 4)], ['Today: rest 5', 'train Lower B'])
  is('…and a workout set as today says Today', badge(P.setPointerToDay(did, 'Upper C', { now: at(3) }), 3), 'Today: Upper C')
  is('a rest day’s cardio on a training day: the workout is still today’s', badge(P.advanceProgram(m, restId(m, 2), { sessionDate: at(3), now: at(3) }), 3), 'Today: Upper B')
  // ---- A workout logged today stays done ----------------------------------------------
  const log = (p, name, d) => ({ date: at(d, 18), name, exercises: [{ name: 'Bench Press', plannedExerciseId: p.days.find((x) => x.name === name).exercises[0].id, sets: [] }] })
  const heal = (p, d, ...ss) => P.settleToday(p, ss, { now: at(d, 20) })
  const tapped = P.setPointerToDay(friday4(), 'Lower A', { now: at(4) })
  is('Lower A set as today after doing it was up again', today(tapped, 4), 'train Lower A')
  const healed = heal(tapped, 4, log(tapped, 'Lower A', 4))
  is('…now it’s done, and the rest day is next', [today(healed, 4), badge(healed, 4), today(healed, 7)], ['done Upper B', 'Up next: rest 5', 'train Upper B'])
  is('…once: nothing left to put right', heal(healed, 4, log(healed, 'Lower A', 4)) === healed, true)
  is('another workout tapped is the next one', (() => { const x = heal(P.setPointerToDay(friday4(), 'Upper C', { now: at(4) }), 4, log(tapped, 'Lower A', 4)); return [today(x, 4), today(x, 7)] })(), ['done Upper C', 'train Upper C'])
  is('a rest day tapped too', (() => { const x = heal(P.setPointerToDay(friday4(), restId(m, 6), { now: at(4) }), 4, log(tapped, 'Lower A', 4)); return [today(x, 4), badge(x, 4)] })(), ['done Upper B', 'Up next: rest 5'])
  is('nothing logged today: left alone', heal(tapped, 4, log(tapped, 'Lower A', 3)) === tapped, true)
  is('a rest day’s cardio isn’t a workout', heal(c.program, 2, { date: at(2), exercises: [{ name: 'Incline Walk', plannedExerciseId: c.program.days.find((x) => x.id === 'r1').exercises[0].id }] }) === c.program, true)
  is('a plain rotation too', today(heal(P.setPointerToDay(finish(plainSix(), 'Upper A', 0), 'Upper A', { now: at(0) }), 0, log(plainSix(), 'Upper A', 0)), 0), 'done Lower A')
  const asNext = P.setPointerToDay(friday4(), 'Upper C', { now: at(4), trainedToday: true })
  is('Set as next: today stays done', [today(asNext, 4), badge(asNext, 4), today(asNext, 7)], ['done Upper C', 'Up next: rest 5', 'train Upper C'])
  is('…the one just done can be next again', today(P.setPointerToDay(friday4(), 'Lower A', { now: at(4), trainedToday: true }), 7), 'train Lower A')
  is('it travels with the rotation', SYNC.withRotationFrom(m, r).restedOn, r.restedOn)

  // ---- Start with ----------------------------------------------------------------------
  const from = (p, d, start) => P.toTurns(p, HIS, { now: at(d), start }).program
  const weeks = (p, d) => P.comingWeeks(p, { now: at(d) }).map((x) => x.days.map((y) => y.day.name).join())
  const fri = finish(finish(six(), 'Upper A', 3), 'Lower A', 4)
  is('no choice: it carries on', weeks(from(fri, 4), 4)[0], 'Upper B,Lower B,Upper C,Lower C')
  is('Upper A: his order, from Monday', weeks(from(fri, 4, 'Upper A'), 4), ['Upper A,Lower A,Upper B,Lower B', 'Upper C,Lower C,Upper A,Lower A', 'Upper B,Lower B,Upper C,Lower C'])
  is('…the same picked on the Saturday', weeks(from(fri, 5, 'Upper A'), 5).filter(Boolean)[0], 'Upper A,Lower A,Upper B,Lower B')
  is('…and today’s workout stays done', today(from(fri, 4, 'Upper A'), 4), 'done Upper A')
}

// A list with the second turns, out and back the other way.
is('an exported A, B and C comes back on its weekdays', P.splitShapeLabel(IM.parseExportText(EX.exportText(EX.buildExportModel({ program: abc }))).program), '6 workouts · Mon, Tue, Thu, Fri')
is('a rest day’s cardio repeated in a long rotation isn’t called lost', P.toTurns({ ...plainSix(), days: plainSix().days.map((d) => (d.kind === 'rest' ? { ...d, exercises: [{ ...walk('Incline Walk'), id: d.id }] } : d)) }, HIS, { now: at(0) }).droppedCardio, 0)

console.log(`turns: ${n} checks passed`)
await server.close()
