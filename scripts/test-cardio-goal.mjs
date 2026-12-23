// Checks the weekly cardio goals (src/lib/cardioGoal.js).
//
//   node scripts/test-cardio-goal.mjs
//
// Nothing leaves this machine. Exits 1 if a check failed.

// Clocks change here, on 29 March and 25 October 2026.
process.env.TZ = 'Europe/Brussels'

import assert from 'node:assert/strict'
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
const G = await server.ssrLoadModule('/src/lib/cardioGoal.js')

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

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime()
const NOW = at(2026, 12, 23) // a Wednesday; its Monday is the 21st
let n = 0
const cardio = (date, duration, { name = 'Incline Walk', distance = '', kcal, unit = 'kg' } = {}) => ({
  id: `s${++n}`, date, unit, exercises: [{ kind: 'cardio', name, sets: [{ duration: String(duration), distance: String(distance), kcal }] }],
})
const goal = (...steps) => ({ id: 'a', onCard: true, steps })
const view = (g, sessions, opts = {}) => G.goalViews(G.cleanGoals({ goals: [g] }, NOW), sessions, { now: NOW, ...opts })[0]

// ---- Reading what's stored ----
check('the first version’s goal becomes a goal from this week, on the card', () => {
  assert.deepEqual(G.cleanGoals({ by: 'minutes', value: 150 }, NOW), [{ id: 'g1', onCard: true, steps: [{ from: '2026-12-21', by: 'minutes', value: 150 }] }])
  assert.equal(G.isOldGoal({ by: 'kcal', value: 900 }), true)
  assert.equal(G.isOldGoal({}), false)
  assert.equal(G.isOldGoal({ goals: [] }), false)
})
check('bad stored values are no goals', () => {
  for (const bad of [null, undefined, {}, [], 'x', 5, { goals: 'x' }, { goals: [null, 1, {}, { steps: 'x' }, { steps: [null, { by: 'steps', value: 3 }, { by: 'kcal', value: 0 }] }] }, { by: 'minutes', value: 'abc' }]) {
    assert.deepEqual(G.cleanGoals(bad, NOW), [])
  }
})
check('at most 5 goals, 2 on the card, no id twice', () => {
  const many = Array.from({ length: 8 }, () => ({ id: 'same', onCard: true, steps: [{ from: '2026-12-21', by: 'minutes', value: 50 }] }))
  const clean = G.cleanGoals({ goals: many }, NOW)
  assert.equal(clean.length, 5)
  assert.equal(clean.filter((g) => g.onCard).length, 2)
  assert.equal(new Set(clean.map((g) => g.id)).size, 5)
})
check('steps are made safe', () => {
  assert.equal(G.cleanStep({ by: 'minutes', value: 5000 }, NOW).value, 600)
  assert.equal(G.cleanStep({ by: 'sessions', value: 2.6 }, NOW).value, 3)
  assert.deepEqual(G.cleanStep({ by: 'distance', value: '12.34', unit: 'x', only: [' Run ', 'run', '', 4], build: { add: 0.5, to: 20 } }, NOW), { from: '2026-12-21', by: 'distance', value: 12.3, unit: 'km', only: ['Run'], build: { add: 0.5, to: 20 } })
  assert.equal(G.cleanStep({ by: 'minutes', value: 100, build: { add: 10, to: 100 } }, NOW).build, undefined)
  assert.equal(G.cleanStep({ by: 'minutes', value: 100, from: '2026-12-24' }, NOW).from, '2026-12-21')
  assert.equal(G.cleanStep({ by: 'minutes', value: 100, from: '2026-99-99x' }, NOW).from, '2026-12-21')
})

// ---- Each type ----
const week = [cardio(at(2026, 12, 21), 40, { distance: 4, kcal: 300 }), cardio(at(2026, 12, 22), 50, { name: 'Running', distance: 8, kcal: 500 })]
check('minutes, calories, distance and sessions', () => {
  const now = (by, value, o) => view(goal({ from: '2026-12-21', by, value, ...o }), week).now
  assert.deepEqual([now('minutes', 150).done, now('minutes', 150).left, now('minutes', 150).pct], [90, 60, 60])
  assert.deepEqual([now('kcal', 1000).done, now('kcal', 1000).left], [800, 200])
  assert.deepEqual([now('distance', 20).done, now('distance', 20).left, now('distance', 20).unit], [12, 8, 'km'])
  assert.deepEqual([now('sessions', 2).done, now('sessions', 2).reached], [2, true])
})
check('only the chosen cardio counts, whatever the capitals', () => {
  const v = view(goal({ from: '2026-12-21', by: 'minutes', value: 100, only: ['incline walk'] }), week)
  assert.equal(v.now.done, 40)
  assert.equal(v.label, 'Minutes · incline walk')
  assert.equal(view(goal({ from: '2026-12-21', by: 'minutes', value: 100, only: ['A', 'B', 'C'] }), week).label, 'Minutes · 3 activities')
  assert.equal(G.countsAll([v], 'minutes'), false)
})
check('a km goal reads in miles, and the other way', () => {
  const v = view(goal({ from: '2026-12-21', by: 'distance', value: 20, unit: 'km', build: { add: 2, to: 30 } }), week, { dist: 'mi' })
  assert.deepEqual([v.now.value, v.now.done, v.now.unit, v.now.build], [12.4, 7.5, 'mi', { add: 1.2, to: 18.6 }])
  assert.equal(view(goal({ from: '2026-12-21', by: 'distance', value: 10, unit: 'mi' }), week).now.value, 16.1)
})
check('never full before it’s reached', () => {
  const v = view(goal({ from: '2026-12-21', by: 'kcal', value: 801 }), week)
  assert.deepEqual([v.now.pct, v.now.reached], [99, false])
})

// ---- History ----
const minutes = (from, value, o) => ({ from, by: 'minutes', value, ...o })
check('an edit leaves past weeks alone and replaces this week’s', () => {
  let list = G.cleanGoals({ goals: [goal(minutes('2026-12-07', 100))] }, NOW)
  list = G.setGoal(list, { id: 'a', onCard: true, by: 'minutes', value: 200 }, NOW)
  list = G.setGoal(list, { id: 'a', onCard: false, by: 'minutes', value: 180 }, NOW)
  assert.deepEqual(list[0].steps.map((s) => [s.from, s.value]), [['2026-12-07', 100], ['2026-12-21', 180]])
  assert.equal(list[0].onCard, false)
  const v = view(list[0], [])
  assert.deepEqual(v.weeks.map((w) => w.value), [100, 100, 180])
})
check('adding and removing', () => {
  let list = G.setGoal([], { onCard: true, by: 'sessions', value: 3 }, NOW)
  list = G.setGoal(list, { onCard: true, by: 'kcal', value: 900 }, NOW + 1)
  assert.equal(list.length, 2)
  assert.equal(G.setGoal(list, { by: 'kcal', value: '' }, NOW), list)
  assert.deepEqual(G.removeGoal(list, list[0].id).map((g) => g.steps[0].by), ['kcal'])
})
check('no goal in weeks before it was set', () => {
  assert.equal(view(goal(minutes('2026-12-14', 100)), [cardio(at(2026, 12, 1), 200)]).weeks.length, 2)
})
check('build-up waits for a week you reached, repeats a missed one, stops at the end', () => {
  const g = goal(minutes('2026-11-16', 100, { build: { add: 20, to: 130 } }))
  const done = [cardio(at(2026, 11, 17), 100), cardio(at(2026, 11, 24), 90), cardio(at(2026, 12, 1), 125), cardio(at(2026, 12, 8), 130), cardio(at(2026, 12, 15), 200)]
  const v = view(g, done)
  assert.deepEqual(v.weeks.map((w) => w.value), [100, 120, 120, 130, 130, 130])
  assert.equal(v.weeks[0].build.to, 130)
  assert.equal(v.now.build, null)
})
check('changing a building goal starts from the new number', () => {
  const g = goal(minutes('2026-12-07', 100, { build: { add: 20, to: 200 } }), minutes('2026-12-14', 60, { build: { add: 10, to: 200 } }))
  assert.deepEqual(view(g, [cardio(at(2026, 12, 8), 100), cardio(at(2026, 12, 15), 60)]).weeks.map((w) => w.value), [100, 60, 70])
})
check('what comes next week', () => {
  const g = goal(minutes('2026-12-21', 80, { build: { add: 10, to: 85 } }))
  assert.equal(G.buildText(view(g, week).now), 'Next week 85 min')
  assert.equal(G.buildText(view(g, []).now), 'Building up to 85 min')
  assert.equal(G.buildText(view(goal(minutes('2026-12-21', 80)), week).now), '')
})
check('weeks in a row: this week adds once reached, and doesn’t break it before', () => {
  const g = goal(minutes('2026-11-30', 60))
  const back = [cardio(at(2026, 12, 8), 60), cardio(at(2026, 12, 15), 60)]
  assert.equal(view(g, back).streak, 2)
  assert.equal(view(g, [...back, ...week]).streak, 3)
  assert.equal(view(g, [back[0]]).streak, 0)
  assert.equal(view(g, []).streak, 0)
})
check('weeks stay Mondays across both clock changes', () => {
  for (const [from, now, count] of [['2026-03-16', at(2026, 4, 8), 4], ['2026-10-12', at(2026, 11, 4), 4]]) {
    const late = new Date(now - 7 * 864e5)
    const [v] = G.goalViews(G.cleanGoals({ goals: [goal(minutes(from, 10))] }, now), [cardio(new Date(late.getFullYear(), late.getMonth(), late.getDate() + 4, 23, 30).getTime(), 10)], { now })
    assert.equal(v.weeks.length, count)
    for (const w of v.weeks) assert.deepEqual([new Date(w.start).getDay(), new Date(w.start).getHours()], [1, 0])
    assert.deepEqual(v.weeks.map((w) => w.reached), [false, false, true, false]) // Sunday 23:30 is still that week
  }
})
check('a goal from a week that isn’t here yet is left out, and an ancient one ends', () => {
  assert.equal(view(goal(minutes('2027-03-01', 10)), week), undefined)
  assert.ok(view(goal(minutes('1800-01-01', 10)), week).weeks.length <= 521)
})

// ---- The line under the bar ----
check('pace on every weekday', () => {
  const w = view(goal(minutes('2026-12-21', 150)), week).now
  const said = []
  for (let d = 21; d <= 27; d++) said.push(G.paceText(w, G.daysLeft(at(2026, 12, d), false)))
  assert.deepEqual(said, ['60 min to go, 10 min a day', '60 min to go, 10 min a day', '60 min to go, 15 min a day', '60 min to go, 15 min a day', '60 min to go, 20 min a day', '60 min to go, 30 min a day', '60 min to go, 1 day left'])
  assert.equal(G.paceText(w, G.daysLeft(at(2026, 12, 27), true)), '60 min to go')
})
check('pace for the other types', () => {
  const now = (by, value) => view(goal({ from: '2026-12-21', by, value }), week).now
  assert.equal(G.paceText(now('sessions', 3), 4), '1 to go, 4 days left')
  assert.equal(G.paceText(now('distance', 13), 4), '1 km to go, 0.3 km a day')
  assert.equal(G.paceText(now('kcal', 12000), 5), '11,200 cal to go, 2,240 cal a day')
  assert.equal(G.paceText(now('kcal', 800), 5), 'Goal reached')
})
check('today counts as done only for cardio the goal counts', () => {
  const today = [cardio(at(2026, 12, 23, 8), 20, { name: 'Running' })]
  assert.equal(G.doneOn(today, NOW), true)
  assert.equal(G.doneOn(today, NOW, ['Incline Walk']), false)
  assert.equal(G.doneOn(week, NOW), false)
})

const pick = (by, sessions, o = {}) => G.goalPicks(by, { sessions, now: NOW, ...o }).map((p) => `${p.label} ${p.value}`)

// ---- Rest days ----
const day = (kind) => ({ id: kind + ++n, kind, name: kind, exercises: [] })
const fixed = { schedule: 'weekly', days: ['train', 'rest', 'train', 'rest', 'train', 'rest', 'rest'].map(day) }
check('rest days left on a fixed week', () => {
  assert.equal(G.restDaysLeft(fixed, { now: NOW }), 3) // Thu, Sat, Sun
  assert.equal(G.restDaysLeft(fixed, { now: at(2026, 12, 24) }), 3)
  assert.equal(G.restDaysLeft(fixed, { now: at(2026, 12, 24), doneToday: true }), 2)
  assert.equal(G.restDaysLeft(fixed, { now: at(2026, 12, 27), doneToday: true }), 0)
  assert.equal(G.restDaysLeft(fixed, { now: NOW, annotations: [{ date: at(2026, 12, 26), reason: 'sick' }] }), 2)
  assert.equal(G.restDaysLeft(null, { now: NOW }), 0)
  assert.equal(G.restDaysLeft({ days: [] }, { now: NOW }), 0)
})
check('rest days left on a rotation', () => {
  const rotation = { schedule: 'rotating', pointer: 0, days: ['train', 'rest', 'train'].map(day) }
  assert.equal(G.restDaysLeft(rotation, { now: NOW }), 2) // Wed train, Thu rest, Fri, Sat, Sun rest
})
check('the line for them, and when it stays away', () => {
  const now = (by, value) => view(goal({ from: '2026-12-21', by, value }), week).now
  assert.equal(G.restText(now('minutes', 150), 2), '60 min to go. 2 rest days left, 30 min each')
  assert.equal(G.restText(now('minutes', 150), 1), '60 min to go, 1 rest day left')
  assert.equal(G.restText(now('sessions', 4), 3), '2 to go, 3 rest days left')
  assert.equal(G.restText(now('minutes', 400), 2), '')
  assert.equal(G.restText(now('minutes', 150), 0), '')
  assert.equal(G.restText(now('minutes', 90), 2), '')
})

// ---- Fat loss ----
const C = await server.ssrLoadModule('/src/lib/calorieTargets.js')
check('a fat loss goal uses the calculator’s numbers', () => {
  const free = C.calorieTargets({ tdee: 2600, weightKg: 80, sex: 'male' })['lose-moderate']
  assert.equal(C.fatLossKcal(free), 1750)
  const floored = C.calorieTargets({ tdee: 1700, weightKg: 80, sex: 'male' })['lose-moderate']
  assert.equal(floored.moveKcal, 240)
  assert.equal(C.fatLossKcal(floored), 1750)
  const more = C.calorieTargets({ tdee: 1600, weightKg: 80, sex: 'male' })['lose-moderate']
  assert.equal(C.fatLossKcal(more), 7 * more.moveKcal)
  assert.deepEqual(pick('kcal', [], { extra: [{ label: 'Fat loss', value: 1750 }] }), ['Fat loss 1750'])
})

// ---- Quick picks ----
check('picks: average of the last 4 full weeks, a bit more, plan, guideline', () => {
  const past = [cardio(at(2026, 11, 24), 120), cardio(at(2026, 12, 1), 100), cardio(at(2026, 12, 8), 140), cardio(at(2026, 12, 15), 120), ...week]
  assert.deepEqual(pick('minutes', past, { plan: { minutes: 90 } }), ['Average 120', 'A bit more 130', 'Your plan 90', 'Guideline 150'])
  assert.deepEqual(pick('sessions', past), ['Average 1', 'A bit more 2'])
})
check('weeks before your first cardio don’t drag the average down; empty ones since do', () => {
  assert.deepEqual(pick('minutes', [cardio(at(2026, 12, 8), 100)]), ['Average 50', 'A bit more 55', 'Guideline 150'])
})
check('no history, no average; no number twice', () => {
  assert.deepEqual(pick('minutes', week, { plan: { minutes: 150 } }), ['Your plan 150'])
  assert.deepEqual(pick('distance', []), [])
})
check('picks follow the chosen cardio, without the plan', () => {
  const past = [cardio(at(2026, 12, 15), 60), cardio(at(2026, 12, 16), 40, { name: 'Running' })]
  assert.deepEqual(pick('minutes', past, { only: ['Running'], plan: { minutes: 90 } }), ['Average 40', 'A bit more 45', 'Guideline 150'])
})
check('cardio to choose from: logged first, then planned, once each', () => {
  const program = { days: [{ exercises: [{ kind: 'cardio', name: 'Rowing' }, { kind: 'cardio', name: 'running' }, { name: 'Squat' }] }] }
  assert.deepEqual(G.cardioNames(week, program), ['Running', 'Incline Walk', 'Rowing'])
})

// ---- The device's copy ----
check('the device copy survives, and so does removing everything', () => {
  assert.equal(G.getLocalGoals(), null)
  const list = G.setGoal([], { by: 'kcal', value: 900 }, NOW)
  G.saveLocalGoals(list)
  assert.deepEqual(G.cleanGoals(G.getLocalGoals(), NOW), list)
  G.saveLocalGoals([])
  assert.deepEqual(G.getLocalGoals(), { goals: [] })
  store.set('leon_cardio_goal', '{broken')
  assert.equal(G.getLocalGoals(), null)
})

await server.close()
process.exit(failed ? 1 : 0)
