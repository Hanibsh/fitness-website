// Card choices on the account (lib/choices.js) and the tracked lifts on the
// Lift progress card (lib/progress.js trackedLifts).
//
//   node scripts/test-choices.mjs
//
// Loaded through Vite's SSR loader like the audits; reads only, writes nothing.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

// A stand-in for the browser's storage, holding what an older version left.
const shelf = {
  leon_range_volume: '30',
  leon_exercise_lift: '"Leg Press"',
  leon_progress_compare_mode: 'stacked', // was plain text
  'leon_progress_compare:lift': 'Pec Deck', // was plain text
  leon_exercise_notes: '{"a":"keep"}', // not a choice
  leon_workout_owner: 'anna',
  leon_workout_unit: '"lbs"',
  leon_goals: '{"monthlyWorkouts":16,"lifts":[{"id":"g1","exercise":"Leg Press","metric":"weight","target":220},{"id":"g2","exercise":"Pull Up","metric":"reps","target":12}]}',
  leon_exercise_targets: '{"leg press":{"low":8,"high":12},"pec deck":{"low":10,"high":15}}',
  leon_rest_timer: '{"enabled":false,"anchor":null,"dismissedAt":null}',
  // Put away for ben before goals and rep ranges moved.
  leon_data_parked_ben: JSON.stringify({ leon_goals: '{"monthlyWorkouts":20,"lifts":[]}' }),
  leon_account_parked_ben: '{"leon_exercise_targets":{"leg curl":{"low":6,"high":8}}}',
}
const storage = { getItem: (k) => (k in shelf ? shelf[k] : null), setItem: (k, v) => { shelf[k] = String(v) }, removeItem: (k) => { delete shelf[k] } }
globalThis.localStorage = new Proxy(storage, { ownKeys: () => Object.keys(shelf), getOwnPropertyDescriptor: (_, k) => ({ value: shelf[k], enumerable: true, configurable: true }), has: (_, k) => k in shelf })

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })

let n = 0
const test = (name, fn) => { fn(); n++; console.log(`ok  ${name}`) }

try {
  const { applyChoices, cleanChoices, mergeChoices, onChoice, readChoice, readChoices, writeChoice } = await server.ssrLoadModule('/src/lib/choices.js')
  const { ALL_LIFTS, compareLines, farApart, trackedLifts } = await server.ssrLoadModule('/src/lib/progress.js')
  const { claimWorkoutSlots, getExerciseTarget, getGoals, getRestTimer, saveExerciseTarget, saveGoals, saveRestTimer, saveUnit } = await server.ssrLoadModule('/src/lib/workoutStore.js')

  test('choices saved by an older version move in, and nothing else does', () => {
    assert.equal(readChoice('leon_range_volume'), 30)
    assert.equal(readChoice('leon_exercise_lift'), 'Leg Press')
    assert.equal(readChoice('leon_progress_compare_mode'), 'stacked')
    assert.equal(readChoice('leon_progress_compare:lift'), 'Pec Deck')
    assert.equal(shelf.leon_range_volume, undefined)
    assert.equal(shelf.leon_exercise_notes, '{"a":"keep"}')
  })

  test('goals, rep ranges and the timer switch move in, nothing lost', () => {
    assert.equal(getGoals().monthlyWorkouts, 16)
    assert.deepEqual(getGoals().lifts.map((l) => l.target), [220, 12])
    assert.deepEqual(getExerciseTarget('Pec Deck'), { low: 10, high: 15 })
    assert.equal(getRestTimer().enabled, false)
    assert.deepEqual([shelf.leon_goals, shelf.leon_exercise_targets], [undefined, undefined])
  })

  test('a weight goal reads in this device’s unit, reps stay reps', () => {
    saveUnit('kg')
    assert.deepEqual(getGoals().lifts.map((l) => l.target), [99.8, 12])
    saveGoals({ monthlyWorkouts: 16, lifts: [{ id: 'g1', exercise: 'Leg Press', metric: 'weight', target: 100 }] })
    saveUnit('lbs')
    assert.equal(getGoals().lifts[0].target, 220.5)
    saveUnit('kg')
    assert.equal(getGoals().lifts[0].target, 100)
  })

  test('rep ranges set on two devices add up', () => {
    saveExerciseTarget('Leg Press', { low: 5, high: 8 })
    const other = { 'leon_target:leg press': { v: { low: 9, high: 9 }, t: 3 }, 'leon_target:hack squat': { v: { low: 6, high: 10 }, t: 3 } }
    const { merged } = mergeChoices(readChoices(), other)
    assert.deepEqual([merged['leon_target:leg press'].v.low, merged['leon_target:hack squat'].v.low, merged['leon_target:pec deck'].v.low], [5, 6, 10])
  })

  test('a running rest stays here and never touches the switch', () => {
    const before = JSON.stringify(readChoices())
    const anchor = Date.now()
    saveRestTimer({ enabled: true, anchor, dismissedAt: null })
    assert.deepEqual(getRestTimer(), { enabled: false, anchor, dismissedAt: null })
    assert.equal(JSON.stringify(readChoices()), before)
  })

  test('an old choice gives way to the account’s, a new one doesn’t', () => {
    const account = { leon_range_volume: { v: 90, t: 5 } }
    assert.deepEqual(mergeChoices(readChoices(), account).changed, ['leon_range_volume'])
    writeChoice('leon_range_volume', 7)
    const { merged, changed, behind } = mergeChoices(readChoices(), account)
    assert.deepEqual([merged.leon_range_volume.v, changed, behind], [7, [], true])
  })

  test('a choice made here beats what it replaces, even from a clock that runs ahead', () => {
    const ahead = Date.now() + 1e9
    applyChoices({ ...readChoices(), leon_rest_sort: { v: 'name', t: ahead } }, ['leon_rest_sort'])
    writeChoice('leon_rest_sort', 'sets')
    assert(readChoices().leon_rest_sort.t > ahead)
  })

  test('only the cards whose choice changed are told', () => {
    const told = []
    const stop = ['a', 'b'].map((k) => onChoice(`leon_${k}`, () => told.push(k)))
    applyChoices({ ...readChoices(), leon_a: { v: 1, t: 1 } }, ['leon_a'])
    stop.forEach((fn) => fn())
    writeChoice('leon_b', 2)
    assert.deepEqual(told, ['a'])
  })

  test('300 random two-device days: both end up the same, on the newest choice', () => {
    let seed = 7
    const rand = (k) => (seed = (seed * 16807) % 2147483647) % k
    for (let day = 0; day < 300; day++) {
      const device = [{}, {}]
      let account = {}
      const newest = {}
      let t = 1
      const sync = (i) => {
        const { merged, behind } = mergeChoices(device[i], account)
        device[i] = merged
        if (behind) account = merged
      }
      for (let step = 0; step < 12; step++) {
        const i = rand(2)
        if (rand(3) === 0) sync(i)
        else {
          const k = `leon_${rand(4)}`
          newest[k] = { v: rand(100), t: t++ }
          device[i] = { ...device[i], [k]: newest[k] }
        }
      }
      sync(0); sync(1); sync(0)
      assert.deepEqual(device[0], newest)
      assert.deepEqual(device[1], newest)
    }
  })

  test('junk from storage or the account is dropped', () => {
    assert.deepEqual(cleanChoices([1]), {})
    assert.deepEqual(cleanChoices({ other: { v: 1, t: 1 }, leon_x: 3, leon_y: { v: 1 }, leon_z: { v: 1, t: 1 } }), { leon_z: { v: 1, t: 1 } })
  })

  test('each account on a device has its own choices', () => {
    writeChoice('leon_range_volume', 30)
    claimWorkoutSlots('ben')
    assert.equal(readChoice('leon_range_volume'), undefined)
    writeChoice('leon_range_volume', 90)
    claimWorkoutSlots('anna')
    assert.equal(readChoice('leon_range_volume'), 30)
    claimWorkoutSlots(null)
    assert.equal(readChoice('leon_range_volume'), undefined)
    claimWorkoutSlots('ben')
    assert.equal(readChoice('leon_range_volume'), 90)
  })

  test('goals and rep ranges follow their account, also ones put away long ago', () => {
    assert.equal(getGoals().monthlyWorkouts, 20)
    assert.deepEqual(getExerciseTarget('Leg Curl'), { low: 6, high: 8 })
    assert.equal(getExerciseTarget('Pec Deck'), null)
    claimWorkoutSlots('anna')
    assert.equal(getGoals().monthlyWorkouts, 16)
    assert.deepEqual(getExerciseTarget('Pec Deck'), { low: 10, high: 15 })
  })

  test('signing in after a tap signed out keeps the account’s goals', () => {
    claimWorkoutSlots(null)
    writeChoice('leon_range_volume', 14)
    saveExerciseTarget('Calf Raise', { low: 12, high: 15 })
    claimWorkoutSlots('anna')
    assert.equal(getGoals().monthlyWorkouts, 16)
    assert.equal(readChoice('leon_range_volume'), 14)
    assert.deepEqual([getExerciseTarget('Calf Raise').low, getExerciseTarget('Pec Deck').low], [12, 10])
  })

  test('tracked lifts: three at most, none twice, only logged ones', () => {
    const names = ['A', 'B', 'C', 'D']
    assert.deepEqual(trackedLifts([], '', names), { lifts: ['A'], current: 'A' })
    assert.deepEqual(trackedLifts([], 'C', names), { lifts: ['C'], current: 'C' })
    assert.deepEqual(trackedLifts(['B', 'B', 'gone', 'C', 'D', 'A'], 'C', names), { lifts: ['B', 'C', 'D'], current: 'C' })
    assert.deepEqual(trackedLifts(['B', 'C'], 'gone', names), { lifts: ['B', 'C'], current: 'B' })
    assert.deepEqual(trackedLifts('junk', null, []), { lifts: [], current: '' })
  })

  test('All needs two lifts, and shares a scale unless one would go flat', () => {
    assert.equal(trackedLifts(['B', 'C'], ALL_LIFTS, ['A', 'B', 'C']).current, ALL_LIFTS)
    assert.equal(trackedLifts(['B'], ALL_LIFTS, ['A', 'B', 'C']).current, 'B')
    assert.equal(trackedLifts([], ALL_LIFTS, []).current, '')
    const line = (id, values) => ({ id, unit: 'kg', points: values.map((value, date) => ({ date, value })) })
    const near = [line('squat', [100, 140]), line('bench', [70, 90]), line('new', [])]
    assert.equal(farApart(near), false)
    assert.equal(compareLines(near, { overlay: true, perLine: farApart(near) }).mode, 'value')
    const far = [line('squat', [100, 140]), line('raise', [10, 14])]
    const chart = compareLines(far, { overlay: true, perLine: farApart(far) })
    assert.deepEqual([chart.mode, chart.lines.map((l) => [l.lo, l.hi, l.change])], ['overlay', [[100, 140, 40], [10, 14, 4]]])
  })
  console.log(`\n${n} checks passed`)
} finally {
  await server.close()
}
