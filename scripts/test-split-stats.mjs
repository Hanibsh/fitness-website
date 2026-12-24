// Checks "How it went": which split a session counts for (explicit programId,
// plan-row links, a duplicate sharing row ids), and the numbers splitStats
// gives — weeks, sessions, done %, missed-most day, strength change, volume,
// bodyweight, the previous split.
//
//   node scripts/test-split-stats.mjs
//
// Loaded through Vite's SSR loader like the audits; reads only, writes nothing.
// Exits 1 on the first failed check.

import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const S = await server.ssrLoadModule('/src/lib/splitStats.js')

let passed = 0
function check(name, ok, detail = '') {
  if (!ok) {
    console.error(`FAIL  ${name}${detail ? `\n      ${detail}` : ''}`)
    server.close()
    process.exit(1)
  }
  passed++
}

const DAY = 864e5
const T0 = new Date(2026, 8, 7, 12).getTime() // a Monday, noon
const set = (weight, reps) => ({ id: Math.random().toString(36), weight, reps, rir: '', completedAt: 1 })

// A 4-day fixed week: Upper / Lower on Mon, Thu and rest otherwise… kept to
// two training days so the arithmetic is easy.
function makeProgram(id, createdAt, rowPrefix = id) {
  return {
    id, name: id, createdAt, schedule: 'weekly',
    days: [
      { id: `${rowPrefix}-d1`, kind: 'train', name: 'Upper', exercises: [{ id: `${rowPrefix}-r1`, name: 'Flat Bench Press', kind: 'strength', sets: 3 }] },
      { id: `${rowPrefix}-d2`, kind: 'rest', name: 'Rest', exercises: [] },
      { id: `${rowPrefix}-d3`, kind: 'rest', name: 'Rest', exercises: [] },
      { id: `${rowPrefix}-d4`, kind: 'train', name: 'Lower', exercises: [{ id: `${rowPrefix}-r2`, name: 'Back Squat', kind: 'strength', sets: 3 }] },
      { id: `${rowPrefix}-d5`, kind: 'rest', name: 'Rest', exercises: [] },
      { id: `${rowPrefix}-d6`, kind: 'rest', name: 'Rest', exercises: [] },
      { id: `${rowPrefix}-d7`, kind: 'rest', name: 'Rest', exercises: [] },
    ],
  }
}

let n = 0
function session(date, row, name, weight, extra = {}) {
  return {
    id: `s${++n}`, date, unit: 'kg', durationMs: 60 * 60000,
    exercises: [{ id: `e${n}`, name, kind: 'strength', plannedExerciseId: row, sets: [set(weight, 5), set(weight, 5), set(weight, 5)], ...extra }],
  }
}

// Split A: 4 weeks, Upper every week (bench 80 → 90), Lower only once.
const A = makeProgram('A', T0 - DAY)
const aSessions = []
for (let w = 0; w < 4; w++) aSessions.push(session(T0 + w * 7 * DAY, 'A-r1', 'Flat Bench Press', 80 + w * 3.5))
aSessions.push(session(T0 + 3 * DAY, 'A-r2', 'Back Squat', 120))

// Split B: started after A, 2 weeks.
const B = makeProgram('B', T0 + 30 * DAY)
const bStart = T0 + 35 * DAY
const bSessions = [session(bStart, 'B-r1', 'Flat Bench Press', 92), session(bStart + 3 * DAY, 'B-r2', 'Back Squat', 125)]

// C: a duplicate of A made later (same row ids), plus one explicit session.
const C = { ...makeProgram('C', T0 + 60 * DAY, 'A'), id: 'C', name: 'C' }
const cExplicit = session(T0 + 62 * DAY, 'A-r1', 'Flat Bench Press', 95, { programId: 'C' })
const cImplicit = session(T0 + 64 * DAY, 'A-r1', 'Flat Bench Press', 95)

const loose = { id: 'loose', date: T0 + 2 * DAY, unit: 'kg', exercises: [{ id: 'x', name: 'Curl', kind: 'strength', sets: [set(10, 10)] }] }
const all = [...aSessions, ...bSessions, cExplicit, cImplicit, loose]
const programs = [A, B, C]
const by = S.sessionsBySplit(all, programs)

check('A gets its 5 sessions', by.get('A')?.length === 5, `got ${by.get('A')?.length}`)
check('B gets its 2 sessions', by.get('B')?.length === 2)
check('explicit programId wins over a shared row id', by.get('C')?.some((s) => s.id === cExplicit.id))
check('a later session on shared rows goes to the newer split', by.get('C')?.some((s) => s.id === cImplicit.id))
check('A sessions from before C existed stay with A', !by.get('C')?.some((s) => aSessions.includes(s)))
check('a session with no split link counts for none', ![...by.values()].flat().some((s) => s.id === 'loose'))
check('sessions come out oldest first', by.get('A').every((s, i, a) => !i || a[i - 1].date <= s.date))

const counts = (p, list) => S.splitDayCounts(p, list).map((d) => `${d.label} ${d.value}`).join()
check('times done: training days only, in split order', counts(B, all) === 'Upper 1,Lower 1', counts(B, all))
check('times done: a copy leaves out what came before it', counts(C, all) === 'Upper 2,Lower 0', counts(C, all))
check('times done: sessions naming another split don\'t count', counts(A, [cExplicit]) === 'Upper 0,Lower 0', counts(A, [cExplicit]))
check('times done: nothing logged is all zeros', counts(A, []) === 'Upper 0,Lower 0')

const weighIns = [
  { date: T0, weight: 80, unit: 'kg' },
  { date: T0 + 21 * DAY, weight: 81.5, unit: 'kg' },
  { date: T0 + 90 * DAY, weight: 70, unit: 'kg' }, // outside A's span
]
const st = S.splitStats(A, by.get('A'), { allSessions: all, weighIns, unit: 'kg' })
check('span is 22 days → 3 weeks', st.spanDays === 22 && st.weeks === 3, `spanDays ${st.spanDays}, weeks ${st.weeks}`)
check('5 sessions', st.sessions === 5)
check('planned ≈ 2 a week over 22 days', st.planned === 6, `planned ${st.planned}`)
check('done % capped at 100 and right', st.adherence === 83, `adherence ${st.adherence}`)
check('Lower is the most-missed day', st.mostSkipped?.name === 'Lower', JSON.stringify(st.mostSkipped))
const bench = st.lifts.find((l) => l.name === 'Flat Bench Press')
check('bench shows a strength gain', bench && bench.pct > 0 && bench.end > bench.start, JSON.stringify(bench))
check('squat (one session) has no strength line', !st.lifts.some((l) => l.name === 'Back Squat'))
check('typical lift is the bench change', st.strength === bench.pct)
check('PRs counted (bench beat itself 3 times)', st.prs === 3, `prs ${st.prs}`)
check('volume lists chest', st.muscles.some((m) => m.muscle === 'Chest' && m.perWeek > 0), JSON.stringify(st.muscles.slice(0, 3)))
check('avg session 60 min', st.avgMinutes === 60)
check('bodyweight change within the span only', st.bodyweight?.change === 1.5, JSON.stringify(st.bodyweight))

const ongoing = S.splitStats(B, by.get('B'), { allSessions: all, ongoing: true, now: bStart + 13 * DAY })
check('active split runs to today', ongoing.weeks === 2 && ongoing.ongoing)
check('nothing logged → null', S.splitStats(B, [], {}) === null)

check('previous split of B is A', S.previousSplit(B, by, programs)?.id === 'A')
check('A has no previous split', S.previousSplit(A, by, programs) === null)

check('summary line', S.splitSummaryLine(by.get('A')) === 'Ran 3 weeks · 5 sessions', S.splitSummaryLine(by.get('A')))
check('summary line, active', S.splitSummaryLine(by.get('B'), { ongoing: true, now: bStart + 13 * DAY }) === 'Running 2 weeks · 2 sessions')

const rated = S.setSplitReview(A, { rating: 9, note: 'x'.repeat(400) })
check('rating clamps to 5 and note to 300', rated.review.rating === 5 && rated.review.note.length === 300)
check('asks for a review after 3+ sessions, unrated', S.shouldAskReview(A, by) && !S.shouldAskReview(rated, by) && !S.shouldAskReview(B, by))

// ---- Its lifts, for Compare ---------------------------------------------------
// D: bench and a swapped-in curl on Upper, squat on Lower, bench again on Lower.
const D = makeProgram('D', T0 - DAY)
const row = (planned, name, sets, extra = {}) => ({ id: `x${++n}`, name, kind: 'strength', plannedExerciseId: planned, sets, ...extra })
const oneSide = (weight, reps) => ({ ...set('', ''), left: { weight, reps }, right: { weight, reps } })
const dSessions = [
  { id: 'd1', date: T0, unit: 'kg', exercises: [row('D-r1', 'Flat Bench Press', [set(80, 5)]), row('D-r1', 'My Own Curl', [set(20, 10)])] },
  { id: 'd2', date: T0 + 3 * DAY, unit: 'kg', exercises: [row('D-r2', 'Back Squat', [set(120, 5)]), row('D-r2', 'Leg Extension', [oneSide(30, 10)]), row(null, 'Flat Bench Press', [set(60, 8)])] },
  { id: 'd3', date: T0 + 7 * DAY, unit: 'kg', exercises: [row('D-r1', 'Flat Bench Press', [set(82, 5)]), row(null, 'Pull-Up', [set('', 10)]), row(null, 'Incline Walk', [{ duration: 20 }], { kind: 'cardio' })] },
]
const names = (f) => f.lifts.map((l) => l.name).join()
const whole = S.splitLifts(D, dSessions)
check('every loaded lift, most-trained first; cardio and unloaded sets out', whole.lifts[0].name === 'Flat Bench Press' && whole.lifts[0].count === 3 && whole.lifts.length === 4, names(whole))
check('days with lifts, in split order', whole.days.map((d) => d.name).join() === 'Upper,Lower')
check('muscles with lifts, a lift under its main one only', whole.muscles.join() === 'Chest,Arms,Legs', whole.muscles.join())
const upper = S.splitLifts(D, dSessions, { dayId: 'D-d1' })
check('a day: its own sessions only, swapped-in lifts too', names(upper) === 'Flat Bench Press,My Own Curl' && upper.sessions.length === 2 && upper.lifts[0].count === 2, names(upper))
check('a day offers its own muscles', upper.muscles.join() === 'Chest,Arms')
check('a muscle across the whole split', names(S.splitLifts(D, dSessions, { muscle: 'Legs' })).split(',').sort().join() === 'Back Squat,Leg Extension')
check('day and muscle together', names(S.splitLifts(D, dSessions, { dayId: 'D-d3-none', muscle: 'Chest' })) === 'Flat Bench Press' && names(S.splitLifts(D, dSessions, { dayId: 'D-d4', muscle: 'Chest' })) === 'Flat Bench Press')
check('a muscle that day never trained reads as all', S.splitLifts(D, dSessions, { dayId: 'D-d1', muscle: 'Legs' }).muscle === null)

const open = S.comparableSplits([...all, ...dSessions], [A, B, C, D, makeProgram('E', T0)], 'A')
check('Compare offers trained splits, the active one first, then the latest', open.map((o) => o.program.id).join() === 'A,C,B,D', open.map((o) => o.program.id).join())
check('nothing logged from any split: none offered', S.comparableSplits([loose], programs, 'A').length === 0)

console.log(`split stats: ${passed} passed`)
server.close()
