// Real-life logger situations, checked against the rules the app runs on:
// coming back tomorrow, training past midnight, swapping days, finishing an old
// leftover, training on a rest day, a session finished on another device.
//
//   node scripts/test-logger-scenarios.mjs
//
// Run it after any change to the logger, the rotation (lib/program.js) or the
// draft rules (lib/draftState.js). Every scenario pins its own "now", so it
// gives the same answer whatever day you run it.
//
// For clicking through the same situations by hand, the dev server has a
// shifted clock: open http://localhost:5173/log?clock=1 (see lib/devClock.js).
//
// Loaded through Vite's SSR loader like the other checks; writes nothing.
// Exits 1 if any check fails.

import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const P = await server.ssrLoadModule('/src/lib/program.js')
const D = await server.ssrLoadModule('/src/lib/draftState.js')
const S = await server.ssrLoadModule('/src/lib/workoutStore.js')
const L = await server.ssrLoadModule('/src/lib/liveWorkout.js')
const W = await server.ssrLoadModule('/src/lib/sessionPhases.js')
const X = await server.ssrLoadModule('/src/lib/splitSync.js')

let failed = 0
let section = ''
function group(name) {
  section = name
  console.log(`\n${name}`)
}
function check(name, cond, detail = '') {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'}  ${name}${!cond && detail ? `  — got ${detail}` : ''}`)
  if (!cond) failed++
}

// ---- Fixtures ---------------------------------------------------------------

const HOUR = 3600e3
const DAY = 24 * HOUR
const at = (dayOffset, hour, min = 0) => new Date(2026, 11, 10 + dayOffset, hour, min).getTime() // 10 Dec 2026 = day 0
const day = (id, kind = 'train') => ({ id, kind, name: id, exercises: kind === 'train' ? [{ id: id + '-x', name: 'x', sets: 2 }] : [] })
// Upper 1, Lower 1, Rest, Rest, Upper 2, Lower 2, Rest — a 4-day U/L rotation.
const split = (patch = {}) => ({
  id: 'split', schedule: 'rotating', days: ['U1', 'L1', 'R1', 'R2', 'U2', 'L2', 'R3'].map((k) => day(k, k.startsWith('R') ? 'rest' : 'train')),
  pointer: 0, lastAdvancedAt: null, advances: [], createdAt: at(-60, 12), updatedAt: at(-1, 12), ...patch,
})
// A draft started at `start` with `sets` logged three minutes apart.
const draft = (start, { sets = 2, dayId = 'U1', programId = 'split', ...rest } = {}) => ({
  startedAt: start, sessionStartedAt: start, date: start, name: dayId, programId, programDayId: programId ? dayId : null,
  exercises: [{ id: 'e', name: 'Bench', kind: 'strength', sets: Array.from({ length: 3 }, (_, i) => (
    i < sets ? { id: `s${i}`, reps: '10', weight: '50', completedAt: start + (i + 1) * 3 * 60e3 } : { id: `s${i}`, reps: '', weight: '' }
  )) }],
  ...rest,
})
const pending = (p, now) => P.todayPlan(p, { now })
const dayAt = (p, date, now) => P.plannedDayForDate(p, date, { now })?.id ?? 'off'

// ---- Coming back to an unfinished workout -----------------------------------

group('Started a workout, closed the app, came back the next day')
{
  const d = draft(at(-1, 18), { sets: 2 })
  const now = at(0, 9)
  check('it is a leftover, not today\'s session', D.isLeftoverDraft(d, { program: split(), now }))
  check('the dashboard calls it "started on an earlier day"', D.isStaleProgramDraft(d, now))
  const empty = draft(at(-1, 18), { sets: 0 })
  check('one with nothing logged is debris (nothing to continue)', !D.draftHasWork(empty) && D.isStaleProgramDraft(empty, now))
  const t = S.sessionTimes(d, now)
  check('finishing it next day doesn\'t record a 15-hour workout', !t.durationMs || t.durationMs < 2 * HOUR, `${Math.round((t.durationMs || 0) / 60e3)} min`)
}

group('Training past midnight')
{
  const d = draft(at(-1, 23, 30), { sets: 3 }) // sets 23:33, 23:36, 23:39
  check('still the session in progress at 00:20', !D.isLeftoverDraft(d, { program: split(), now: at(0, 0, 20) }))
  check('…and still live (ring + rest timer stay)', D.draftIsLive(d, at(0, 0, 20)))
  check('walked away: a leftover by 09:00', D.isLeftoverDraft(d, { program: split(), now: at(0, 9) }))
}

group('A plain (no split) workout')
{
  const d = draft(at(-1, 18), { programId: null })
  check('from yesterday: called out as unfinished', D.isLeftoverDraft(d, { now: at(0, 9) }))
  check('from today: just the session in progress', !D.isLeftoverDraft(draft(at(0, 8), { programId: null }), { now: at(0, 9) }))
}

group('Writing up a past workout (date changed to an earlier day)')
{
  const d = { ...draft(at(0, 8)), date: at(-2, 12), backdated: true }
  check('not treated as a leftover', !D.isLeftoverDraft(d, { program: split(), now: at(0, 9) }))
  check('…and stays in the log', D.draftFate(d, at(0, 9)) === 'keep')
  check('walked away from it: set aside the next day', D.draftFate(d, at(1, 9)) === 'aside', D.draftFate(d, at(1, 9)))
  const late = { ...draft(at(-1, 18), { programId: null, sets: 0 }), date: at(-2, 12), backdated: true, openedAt: at(0, 9) }
  check('a log opened yesterday, given its date today, stays', D.draftFate(late, at(0, 10)) === 'keep')
}

// ---- Another day's exercise in today's workout ------------------------------

group('An old workout never mixes with a new one')
{
  const now = at(0, 9)
  const fate = (d, t = now) => D.draftFate(d, t)
  check('one exercise picked two days ago, nothing logged: gone', fate(draft(at(-2, 18), { programId: null, sets: 0 })) === 'drop')
  check('the same from a split: gone', fate(draft(at(-2, 18), { sets: 0 })) === 'drop')
  check('with sets in it: set aside', fate(draft(at(-2, 18), { programId: null })) === 'aside' && fate(draft(at(-2, 18))) === 'aside')
  check('today\'s, with or without sets: stays', fate(draft(at(0, 8), { programId: null, sets: 0 })) === 'keep' && fate(draft(at(0, 8))) === 'keep')
  check('still training past midnight: stays', fate(draft(at(-1, 23, 30), { sets: 3 }), at(0, 0, 20)) === 'keep')
  const back = D.resumeDraft(draft(at(-2, 18)), now)
  check('brought back: stays, on its own date', fate(back) === 'keep' && back.date === at(-2, 18) && back.backdated)
  check('brought back and left again: set aside the next day', fate(back, at(1, 9)) === 'aside')
  check('an edit opened today stays, one from yesterday closes', fate(draft(Date.now(), { editingId: 'x' }), Date.now()) === 'keep' && fate(draft(Date.now() - DAY, { editingId: 'x' }), Date.now()) === 'drop')
}

group('Workouts set aside')
{
  const kept = new Map()
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) }
  const a = draft(at(-2, 18)), b = draft(at(0, 8), { programId: null })
  kept.set('leon_workout_draft_stash', JSON.stringify(a))
  check('one saved before this change is still there', S.getStashedDraft()?.startedAt === a.startedAt)
  S.stashDraft(b)
  S.stashDraft(b)
  check('a second one doesn\'t write over the first', S.getStashedDraft().startedAt === b.startedAt)
  S.clearStashedDraft()
  check('…which is next', S.getStashedDraft()?.startedAt === a.startedAt)
  S.clearStashedDraft()
  check('and then none', S.getStashedDraft() === null && !kept.size)
  delete globalThis.localStorage
}

group('Finishing: what the split takes on its own')
{
  const pe = (id, name) => ({ ...P.createPlannedExercise(name, { sets: 1 }), id })
  const push = { id: 'push', kind: 'train', name: 'Push', exercises: [pe('a', 'Bench Press'), pe('b', 'Overhead Press')] }
  const p = { id: 'split', schedule: 'rotating', pointer: 0, days: [push] }
  const done = (e, sets = 1) => ({ ...e, sets: Array.from({ length: sets }, (_, i) => ({ ...e.sets[0], id: `${e.id}${i}`, weight: 50, reps: 8 })) })
  const [bench, ohp] = P.draftFromDay(push)
  const extra = done({ ...P.draftFromDay({ exercises: [pe('z', 'Leg Press')] })[0], plannedExerciseId: null })
  const at1 = X.splitAtFinish(X.diffSessionAgainstDay([done(bench, 2), done(ohp), extra], push, { complete: true }))
  check('an extra exercise is asked about', at1.ask.map((c) => `${c.kind} ${c.name}`).join() === 'add Leg Press', JSON.stringify(at1.ask))
  check('an extra set still saves on its own', at1.auto.map((c) => c.kind).join() === 'sets', JSON.stringify(at1.auto))
  const names = (changes) => X.applySplitChanges(p, 'push', changes).program.days[0].exercises.map((e) => e.name).join(', ')
  check('"Just this session" leaves Push as it was', names(at1.auto) === 'Bench Press, Overhead Press', names(at1.auto))
  check('"Keep" adds it', names([...at1.auto, ...at1.ask]) === 'Bench Press, Overhead Press, Leg Press')
  const short = X.splitAtFinish(X.diffSessionAgainstDay([done(bench)], push, { complete: true }))
  check('a lift you ran out of time for isn\'t removed or asked about', !short.auto.length && !short.ask.length, JSON.stringify(short))
}

// ---- Which day is "today's" ---------------------------------------------------

group('Doing a different split day than the one that\'s up')
{
  const p = split({ pointer: 1, lastAdvancedAt: at(-1, 12) }) // Lower 1 up today
  const d = draft(at(0, 17), { dayId: 'U2' })
  check('Upper 2 started today counts as today\'s session', !D.isLeftoverDraft(d, { program: p, now: at(0, 18) }))
  const doneElsewhere = { ...p, advances: [{ date: at(0, 0), dayId: 'U2' }] }
  check('…unless Upper 2 was already finished today on another device', D.isLeftoverDraft(d, { program: doneElsewhere, now: at(0, 18) }))
  check('a draft from a split you\'ve since switched away from is a leftover', D.isLeftoverDraft(d, { program: { ...p, id: 'other' }, now: at(0, 18) }))
}

// ---- The rotation ---------------------------------------------------------------

group('Finishing moves the rotation on')
{
  const p = split({ pointer: 0, lastAdvancedAt: at(-1, 0) })
  const after = P.advanceProgram(p, 'U1', { sessionDate: at(0, 18), now: at(0, 18) })
  check('Upper 1 done → Lower 1 is up tomorrow', dayAt(after, at(1, 12), at(0, 19)) === 'L1', dayAt(after, at(1, 12), at(0, 19)))
  check('today reads "done"', pending(after, at(0, 19)).status === 'done')
}

group('Finishing yesterday\'s leftover AFTER today\'s workout')
{
  // Today: Lower 1 finished (rotation stamped today). Then yesterday's Upper 2 leftover is finished.
  const p = split({ pointer: 1, lastAdvancedAt: at(-1, 0) })
  const today = P.advanceProgram(p, 'L1', { sessionDate: at(0, 18), now: at(0, 18) })
  const old = P.advanceProgram(today, 'U2', { sessionDate: at(-1, 18), now: at(0, 19) })
  check('the rotation doesn\'t wind back', old.pointer === today.pointer && old.lastAdvancedAt === today.lastAdvancedAt, `${old.days[old.pointer].id}`)
  check('today still reads "done"', pending(old, at(0, 20)).status === 'done')
  check('…but the old session is in the history', (old.advances || []).some((a) => a.dayId === 'U2' && a.date === at(-1, 0)))
}

group('Logging a missed day from the calendar')
{
  // Upper 1 has been waiting since Monday; logged today against Tuesday.
  const p = split({ pointer: 0, lastAdvancedAt: at(-4, 0) })
  const after = P.advanceProgram(p, 'U1', { sessionDate: at(-3, 12), now: at(0, 9) })
  check('it still moves the rotation (nothing newer to protect)', after.days[after.pointer].id === 'L1')
  check('today isn\'t marked done by it', pending(after, at(0, 9)).status !== 'done')
}

group('Training on a rest day')
{
  const p = split({ pointer: 2, lastAdvancedAt: at(-1, 0) }) // Rest, Rest, then Upper 2
  check('both rests move forward when you do Upper 2 today', P.restsSkippedTo(p, 'U2', { now: at(0, 18) }) === 2, P.restsSkippedTo(p, 'U2', { now: at(0, 18) }))
  const tapped = split({ pointer: 3, lastAdvancedAt: at(0, 0) }) // first rest already spent today
  check('…only the one still owed if today\'s rest was already used', P.restsSkippedTo(tapped, 'U2', { now: at(0, 18) }) === 1)
  const notRest = split({ pointer: 0, lastAdvancedAt: at(-1, 0) })
  check('skipping over a training day owes nothing', P.restsSkippedTo(notRest, 'L1', { now: at(0, 18) }) === 0)
  // After finish + the two moved rests written as 'rest' mark-offs:
  const after = P.advanceProgram(p, 'U2', { sessionDate: at(0, 18), now: at(0, 18) })
  const annotations = [{ date: at(1, 12), reason: 'rest' }, { date: at(2, 12), reason: 'rest' }]
  const week = [1, 2, 3].map((i) => P.plannedDayForDate(after, at(i, 12), { now: at(0, 19), annotations })?.id ?? 'rest')
  check('rest, rest, then Lower 2', week.join(' → ') === 'rest → rest → L2', week.join(' → '))
}

group('A fixed week')
{
  const p = { ...split(), schedule: 'weekly' }
  check('finishing doesn\'t touch the pointer (the weekday decides)', P.advanceProgram(p, 'U1', { sessionDate: at(0, 18), now: at(0, 18) }) === p)
  // Thu 10 Dec is R2, a rest day. Its optional cardio, once logged, ends the
  // day — the card must not offer "Start cardio" a second time.
  check('a rest day reads rest before anything is logged', P.todayPlan(p, { now: at(0, 9) }).status === 'rest')
  check('a rest day with its cardio logged reads done', P.todayPlan(p, { now: at(0, 19), trainedToday: true }).status === 'done', P.todayPlan(p, { now: at(0, 19), trainedToday: true }).status)
  check('a training day with a session logged reads done', P.todayPlan(p, { now: at(1, 19), trainedToday: true }).status === 'done')
}

// ---- The bubble on the other pages -------------------------------------------
{
  group('Browsing other pages mid-workout (the bubble)')
  const MIN = 60e3
  const start = at(0, 18)
  const rest = { enabled: true, anchor: null, dismissedAt: null }
  const say = (d, now, { restTimer = rest, program = null } = {}) => {
    const b = L.workoutBubble(d, { restTimer, program, now })
    return b ? `${b.kind} ${b.ms == null ? '-' : b.ms / 1000}` : 'none'
  }
  const is = (name, got, want) => check(name, got === want, got)
  const cardio = (timer, extra = {}) => ({ id: 'c', name: 'Walk', kind: 'cardio', sets: [{ id: 'cs', duration: '', timer, ...extra }] })
  const withCardio = (d, c) => ({ ...d, exercises: [...d.exercises, c] })
  const d = draft(start) // two of three sets, the last at 18:06

  is('no workout, no bubble', say(null, start), 'none')
  is('an empty log, no bubble', say({ ...d, exercises: [] }, start), 'none')
  is('started, nothing logged yet: workout time', say(draft(start, { sets: 0 }), start + 2 * MIN), 'workout 120')
  is('after a set: rest', say(d, start + 7 * MIN), 'rest 60')
  is('same moment as the log\'s own clock', String(L.restClock(d, rest).anchorTs), String(start + 6 * MIN))
  is('rest older than 30 min: workout time', say(d, start + 40 * MIN), 'workout 2400')
  is('rest timer switched off: workout time', say(d, start + 7 * MIN, { restTimer: { ...rest, enabled: false } }), 'workout 420')
  is('rest hidden until the next set: workout time', say(d, start + 7 * MIN, { restTimer: { ...rest, dismissedAt: start + 6.5 * MIN } }), 'workout 420')
  is('rest restarted by hand', say(d, start + 9 * MIN, { restTimer: { ...rest, anchor: start + 8 * MIN } }), 'rest 60')
  is('every set done: workout time', say(draft(start, { sets: 3 }), start + 10 * MIN), 'workout 600')
  is('Done lifting: workout time', say({ ...d, liftsDoneAt: start + 6.5 * MIN }, start + 7 * MIN), 'workout 420')

  const running = { from: start + 7 * MIN, at: start + 7 * MIN, ms: 0 }
  is('cardio running after lifts', say(withCardio(d, cardio(running)), start + 9 * MIN), 'cardio 120')
  is('cardio paused', say(withCardio(d, cardio({ ...running, at: null, ms: 90e3 })), start + 12 * MIN), 'cardio 90')
  const pausedWarmup = { from: start + MIN, at: null, ms: 60e3 }
  is('a warm-up left paused, then lifting: rest', say({ ...d, exercises: [cardio(pausedWarmup), ...d.exercises] }, start + 7 * MIN), 'rest 60')
  const only = { ...d, programId: null, programDayId: null, exercises: [cardio(undefined)] }
  is('rest-day cardio, stopwatch not started', say(only, start + 5 * MIN), 'cardio 300')

  is('untouched for over 4 hours: gone', say(d, start + 5 * HOUR), 'none')
  is('past midnight, still training', say(draft(at(0, 23, 50)), at(1, 0, 0)), 'rest 240')
  is('editing a past session: none', say({ ...d, editingId: 'x' }, start + 7 * MIN), 'none')
  is('filling in a missed day: none', say({ ...d, date: at(-1, 18), backdated: true }, start + 7 * MIN), 'none')
  is('already finished on another device: none', say(d, start + 7 * MIN, { program: split({ advances: [{ dayId: 'U1', date: at(0, 17) }] }) }), 'none')
  is('an older split saved here doesn\'t hide it', say(d, start + 7 * MIN, { program: split({ id: 'other' }) }), 'rest 60')

  // ---- Warm-up and cool-down --------------------------------------------------
  group('Warm-up and cool-down')
  const min = (n) => start + n * MIN
  const setAt = (n, extra = {}) => ({ id: `s${n}`, reps: '10', weight: '50', completedAt: min(n), ...extra })
  const lifts = (...sets) => ({ ...draft(start, { sets: 0 }), exercises: [{ id: 'e', name: 'Bench', kind: 'strength', sets: [...sets, { id: 'last', reps: '', weight: '' }] }] })

  // Ten minutes of cardio, then 20 of warming up, then the first set.
  let w = W.startPhase({ ...lifts(), exercises: [cardio({ from: start, at: start, ms: 0 }), ...lifts().exercises] }, 'warmup', min(10))
  const walk = w.exercises[0].sets[0].timer
  check('starting the warm-up pauses cardio and keeps its time', walk.at === null && walk.ms === 10 * MIN, JSON.stringify(walk))
  is('the bubble shows the warm-up', say(w, min(22)), 'warmup 720')
  is('paused, it still shows it', say(W.pausePhase(w, 'warmup', min(15)), min(22)), 'warmup 300')
  is('done: workout time, not the paused cardio', say(W.finishPhase(w, 'warmup', min(30)), min(31)), 'workout 1860')
  check('starting cardio pauses the warm-up', W.pausePhases(w, min(15)).warmup.timer.ms === 5 * MIN)
  check('nothing ticked: the warm-up goes on', W.settleWarmup(w) === w)
  const ticked = { ...w, exercises: [w.exercises[0], ...lifts(setAt(30)).exercises] }
  is('the first set ends it, even noticed later', W.settleWarmup(ticked).warmup.min, '20')
  is('a set filled in from last time doesn\'t', String(W.settleWarmup({ ...w, exercises: lifts(setAt(12, { stampAuto: true })).exercises }).warmup.min), 'undefined')
  is('rest counts from that first set', say(W.settleWarmup(ticked), min(31)), 'rest 60')
  is('a warm-up between lifts stops the rest clock', String(L.restClock(W.startPhase(lifts(setAt(5)), 'warmup', min(6)), rest).anchorTs), 'null')
  is('warm-up minutes put in by hand leave it alone', String(L.restClock(W.setPhaseMinutes(lifts(setAt(5)), 'warmup', '10', min(6)), rest).anchorTs), String(min(5)))

  const cool = W.startPhase(lifts(setAt(5)), 'cooldown', min(6))
  is('starting the cool-down stops the rest clock', String(L.restClock(cool, rest).anchorTs), 'null')
  is('...and it stays stopped once done', String(L.restClock(W.finishPhase(cool, 'cooldown', min(11)), rest).anchorTs), 'null')
  is('a set after it starts resting again', String(L.restClock({ ...cool, exercises: lifts(setAt(5), setAt(8)).exercises }, rest).anchorTs), String(min(8)))
  is('starting the cool-down ends a warm-up left on', W.startPhase(w, 'cooldown', min(25)).warmup.min, '15')
  is('finishing ends a running cool-down', String(W.phaseMs(cool.cooldown, min(14)) / MIN), '8')
  is('one forgotten for hours isn\'t saved', String(W.phaseMs(cool.cooldown, min(600))), 'null')
  is('minutes put in by hand are saved', String(S.makeSession(W.setPhaseMinutes(lifts(setAt(5)), 'warmup', '25'), 'kg').warmupMs), String(25 * MIN))
  is('cleared, nothing is saved', String(S.makeSession(W.setPhaseMinutes(w, 'warmup', ''), 'kg').warmupMs), 'null')
  is('neither changes how long the session took', String(S.sessionTimes(w, min(60)).durationMs), String(60 * MIN))
  is('editing a saved session keeps it', String(W.phaseMs(W.phaseFromMs(20 * MIN))), String(20 * MIN))

  // ---- Moving them ------------------------------------------------------------
  group('Moving the warm-up and cool-down')
  const row = (id, kind = 'strength', supersetId = null) => ({ id, kind, supersetId, name: id, sets: [] })
  const log = (...exercises) => ({ exercises })
  const order = (d, places) => W.logItems(d, places).map((i) => (i.phase ? { warmup: 'W', cooldown: 'C' }[i.phase] : i.block.map((e) => e.id).join('+'))).join(' ')
  const usual = log(row('walk', 'cardio'), row('bench'), row('row'), row('bike', 'cardio'))
  is('untouched: top and bottom', order(usual), 'W walk bench row bike C')
  is('nothing logged, nothing shown', order(log()), '')

  const moved = W.moveLogItem(usual, {}, 0, 1)
  is('dragged under the first cardio', order(moved.draft), 'walk W bench row bike C')
  const places = { warmup: moved.place }
  is('remembered as after one cardio', JSON.stringify([moved.phase, moved.place]), '["warmup",{"cardio":1,"lifts":0}]')
  is('next workout starts there', order(usual, places), 'walk W bench row bike C')
  is('two cardio first: after the first', order(log(row('walk', 'cardio'), row('bike', 'cardio'), row('bench')), places), 'walk W bike bench C')
  is('no cardio that day: the top', order(log(row('bench'), row('row')), places), 'W bench row C')
  is('cardio only at the end: the top', order(log(row('bench'), row('bike', 'cardio')), places), 'W bench bike C')

  const cooled = W.moveLogItem(usual, {}, 5, 4)
  is('cool-down before the last cardio', order(cooled.draft), 'W walk bench row C bike')
  is('...remembered from the bottom', order(log(row('bench'), row('a'), row('b'), row('bike', 'cardio')), { cooldown: cooled.place }), 'W bench a b C bike')
  is('...and the bottom without cardio', order(log(row('bench'), row('a')), { cooldown: cooled.place }), 'W bench a C')

  const liftMoved = W.moveLogItem(moved.draft, places, 3, 2)
  is('moving a lift leaves them in place', order(liftMoved.draft, places), 'walk W row bench bike C')
  check('...and changes nothing remembered', liftMoved.place === null)
  is('a new exercise goes above the cool-down', order({ ...moved.draft, exercises: [...usual.exercises, row('new')] }, places), 'walk W bench row bike new C')
  is('the exercise above it removed: the remembered place', order({ ...moved.draft, exercises: usual.exercises.slice(1) }, places), 'W bench row bike C')

  const paired = log(row('walk', 'cardio'), row('a', 'strength', 's'), row('b', 'strength', 's'), row('c'))
  is('never inside a superset', order(W.moveLogItem(paired, {}, 0, 2).draft), 'walk a+b W c C')
  is('paired up around it: it goes below the pair', order({ ...paired, phaseAt: { warmup: 'a', cooldown: null } }), 'walk a+b W c C')
  const timed = W.moveLogItem(w, {}, 0, 1).draft
  check('a running warm-up keeps its time', timed.warmup === w.warmup && S.makeSession(timed, 'kg').warmupMs === S.makeSession(w, 'kg').warmupMs)
  check('the place isn\'t saved with the workout', !('phaseAt' in S.makeSession(timed, 'kg')))

  // ---- On a split day ---------------------------------------------------------
  group('Warm-up and cool-down on a split day')
  const pe = (id, kind = 'strength', supersetId = null) => ({ id, kind, supersetId, name: id, sets: 2 })
  const splitOf = (exercises, patch = {}) => ({ id: 'sp', name: 'Test', schedule: 'rotating', pointer: 0, days: [{ id: 'd', kind: 'train', name: 'Upper', exercises, ...patch }] })
  const show = (p, last, i = 0) => order({ exercises: p.days[i].exercises }, W.dayPlaces(p.days[i], last))
  const base = splitOf([pe('walk', 'cardio'), pe('bench'), pe('row'), pe('bike', 'cardio')])
  const last = { warmup: { cardio: 1, lifts: 0 } }
  is('an older split: the last place used in the log', show(base, last), 'walk W bench row bike C')
  is('...or top and bottom', show(base), 'W walk bench row bike C')

  const placed = W.moveDayItem(base, 'd', {}, 0, 2)
  is('dragged under the first lift', show(placed), 'walk bench W row bike C')
  is('the day\'s own place wins over the last one', show(placed, last), 'walk bench W row bike C')
  check('the cool-down wasn\'t touched', placed.days[0].cooldown === undefined)
  const same = W.moveDayItem(base, 'd', last, 2, 3)
  is('swapping two lifts moves only them', show(same, last), 'walk W row bench bike C')
  check('...and gives neither a place', !same.days[0].warmup && !same.days[0].cooldown)
  is('a lift dragged above the warm-up stays there', show(W.moveDayItem(base, 'd', {}, 2, 0)), 'bench W walk row bike C')

  const timedDay = W.setDayPhaseMinutes(base, 'd', last, 'warmup', '20')
  is('minutes are kept with the place it was seen at', JSON.stringify(timedDay.days[0].warmup), '{"place":{"cardio":1,"lifts":0},"min":"20"}')
  is('...and read back', String(W.plannedPhaseMin(timedDay.days[0], 'warmup')), '20')
  is('cleared, the place stays', JSON.stringify(W.setDayPhaseMinutes(timedDay, 'd', last, 'warmup', '').days[0].warmup), '{"place":{"cardio":1,"lifts":0}}')
  is('junk minutes read as none', String(W.plannedPhaseMin({ warmup: { min: 'x' } }, 'warmup')), 'null')
  is('a copied day keeps them', show({ days: [P.copyDay(placed.days[0])] }).replace(/[\w-]{30,}/g, 'x'), 'x x W x x C')
  is('read-only lists show one with minutes only', W.dayRows(timedDay.days[0]).map((r) => (r.phase ? `${r.label} ${r.min}` : r.id)).join(', '), 'walk, Warm-up 20, bench, row, bike')

  // A day that comes round twice.
  const twins = { ...base, days: [{ ...base.days[0], twin: 't' }, { id: 'r', kind: 'rest', name: 'Rest', exercises: [] }, { ...base.days[0], id: 'd2', twin: 't', exercises: base.days[0].exercises.map((e) => ({ ...e, id: `${e.id}2`, twin: e.id })) }] }
  twins.days[0].exercises = twins.days[0].exercises.map((e) => ({ ...e, twin: e.id }))
  is('both turns of a repeated day get it', show(P.syncTwins(twins, W.moveDayItem(twins, 'd', {}, 0, 2)), {}, 2), 'walk2 bench2 W row2 bike2 C')

  // Finishing a workout.
  const Y = await server.ssrLoadModule('/src/lib/splitSync.js')
  const did = (id, kind = 'strength', plan = id) => ({ id: `log-${id}`, plannedExerciseId: plan, kind, name: id, sets: [1, 2].map((n) => ({ id: `${id}${n}`, reps: '8', weight: '50', duration: kind === 'cardio' ? '10' : '', completedAt: 1 })).slice(0, kind === 'cardio' ? 1 : 2) })
  const cardioOnce = (p) => ({ ...p, days: p.days.map((d) => ({ ...d, exercises: d.exercises.map((e) => (e.kind === 'cardio' ? { ...e, sets: 1 } : e)) })) })
  const plan = cardioOnce(base)
  const finishDay = (d, p, lastPlaces = {}) => {
    const changes = Y.diffSessionAgainstDay(d.exercises, p.days[0], { complete: true, phases: W.movedPhases(d, p.days[0], lastPlaces) })
      .filter((c) => c.kind !== 'remove').filter((c) => c.kind !== 'repRange')
    return { kinds: changes.map((c) => c.id).join(' '), program: Y.applySplitChanges(p, 'd', changes).program }
  }
  const session = { exercises: [did('walk', 'cardio'), did('bench'), did('row'), did('bike', 'cardio')] }
  is('nothing moved: nothing to save', finishDay(session, plan, last).kinds, '')
  const dragged = W.moveLogItem(session, {}, 0, 1)
  const done = finishDay(dragged.draft, plan, { warmup: dragged.place })
  is('moved in the workout: only that is saved', done.kinds, 'phase:warmup')
  is('...on the split day', show(done.program), 'walk W bench row bike C')
  is('next time there\'s nothing left to save', finishDay(dragged.draft, done.program, {}).kinds, '')
  const skipped = W.moveLogItem({ exercises: [did('bench'), did('row')] }, {}, 0, 1)
  is('cardio skipped that day: still under the same lift', show(finishDay(skipped.draft, plan).program), 'walk bench W row bike C')
  const extra = W.moveLogItem({ exercises: [did('walk', 'cardio'), did('dips', 'strength', null), did('bench'), did('row'), did('bike', 'cardio')] }, {}, 0, 2)
  const withExtra = finishDay(extra.draft, plan).program
  is('under an exercise added that day', show(withExtra).replace(/[\w-]{30,}/, 'dips'), 'walk dips W bench row bike C')
  const asked = Y.splitAtFinish(Y.diffSessionAgainstDay(extra.draft.exercises, plan.days[0], { complete: true, phases: W.movedPhases(extra.draft, plan.days[0], {}) }))
  is('that exercise not kept: under the one before it', show(Y.applySplitChanges(plan, 'd', asked.auto).program), 'walk W bench row bike C')
  check('planned minutes survive the move', W.plannedPhaseMin(finishDay(dragged.draft, cardioOnce(W.setDayPhaseMinutes(base, 'd', {}, 'warmup', '15'))).program.days[0], 'warmup') === 15)

  // Out as text and back.
  const X = await server.ssrLoadModule('/src/lib/programExport.js')
  const I = await server.ssrLoadModule('/src/lib/programImport.js')
  const XL = await server.ssrLoadModule('/src/lib/excelExport.js')
  const real = (names) => names.map(([name, kind, supersetId]) => P.createPlannedExercise(name, { kind, sets: kind === 'cardio' ? 1 : 2, repRange: kind === 'cardio' ? null : { low: 6, high: 10 } })).map((e, i) => ({ ...e, supersetId: names[i][2] || null }))
  let ex = { ...splitOf(real([['Incline Walk', 'cardio'], ['Barbell Curl', 'strength', 's'], ['Cable Lateral Raise', 'strength', 's'], ['Leg Press', 'strength']])), schedule: 'rotating' }
  is('no minutes: the text says nothing', String(/warm-up|cool-down/i.test(X.exportText(X.buildExportModel({ program: ex })))), 'false')
  ex = W.setDayPhaseMinutes(W.setDayPhaseMinutes(W.moveDayItem(ex, 'd', {}, 0, 1), 'd', {}, 'warmup', '20'), 'd', {}, 'cooldown', '5')
  const model = X.buildExportModel({ program: ex })
  const text = X.exportText(model)
  const backDay = I.parseExportText(text).program.days
  is('text and back: one day', String(backDay.length), '1')
  is('...same place and minutes', JSON.stringify([backDay[0].name, backDay[0].exercises.length, backDay[0].warmup, backDay[0].cooldown]), '["Upper",4,{"min":"20","place":{"cardio":1,"lifts":0}},{"min":"5","place":{"cardio":0,"lifts":0}}]')
  const atTop = I.parseExportText(X.exportText(X.buildExportModel({ program: W.setDayPhaseMinutes(splitOf(ex.days[0].exercises), 'd', {}, 'warmup', '10') }))).program.days
  is('right under the day\'s name it isn\'t a day of its own', JSON.stringify([atTop.length, atTop[0].name, atTop[0].warmup]), '[1,"Upper",{"min":"10","place":{"cardio":0,"lifts":0}}]')
  check('Excel has both', ['Warm-up', 'Cool-down'].every((l) => XL.workbookSheets(model)[0].data.some((r) => r.some((c) => c?.value === l))))
  const C = await server.ssrLoadModule('/src/lib/chatCards.js')
  check('a shared split with them can be shown', C.isCard(C.splitCard(ex)))
  check('...but not one made up to break the page', !C.isCard({ type: 'split', program: { name: 'x', days: [{ name: 'a', kind: 'train', exercises: [], warmup: { min: {} } }] } }))
}

await server.close()
if (failed) {
  console.log(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log('\nall logger scenarios passed')
