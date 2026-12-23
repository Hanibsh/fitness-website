// Checks the weekly cardio goal (src/lib/cardioGoal.js).
//
//   node scripts/test-cardio-goal.mjs
//
// Nothing leaves this machine. Exits 1 if a check failed.

import assert from 'node:assert/strict'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
}
const { cleanCardioGoal, goalProgress, suggestedMinutes, getLocalCardioGoal, saveLocalCardioGoal } = await import('../src/lib/cardioGoal.js')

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

check('keeps a good goal, from text too', () => {
  assert.deepEqual(cleanCardioGoal({ by: 'minutes', value: '150' }), { by: 'minutes', value: 150 })
  assert.deepEqual(cleanCardioGoal({ by: 'kcal', value: 1200.4, extra: 1 }), { by: 'kcal', value: 1200 })
})
check('bad stored values are no goal', () => {
  for (const bad of [null, undefined, {}, [], 'x', 5, { by: 'kcal' }, { by: 'kcal', value: '' }, { by: 'kcal', value: 0 }, { by: 'minutes', value: -5 }, { by: 'minutes', value: 'abc' }, { by: 'steps', value: 10 }]) {
    assert.deepEqual(cleanCardioGoal(bad), {})
    assert.equal(goalProgress(bad, { minutes: 10, kcal: 10 }), null)
  }
})
check('out of range is pulled back in', () => {
  assert.equal(cleanCardioGoal({ by: 'minutes', value: 2 }).value, 5)
  assert.equal(cleanCardioGoal({ by: 'minutes', value: 5000 }).value, 600)
  assert.equal(cleanCardioGoal({ by: 'kcal', value: 1e9 }).value, 99999)
})
check('progress counts the goal’s own number', () => {
  const week = { minutes: 90, kcal: 700 }
  assert.deepEqual(goalProgress({ by: 'minutes', value: 150 }, week), { done: 90, target: 150, pct: 60, left: 60, reached: false, unit: 'min' })
  assert.deepEqual(goalProgress({ by: 'kcal', value: 1400 }, week), { done: 700, target: 1400, pct: 50, left: 700, reached: false, unit: 'cal' })
})
check('reached exactly and past it; never full early', () => {
  assert.equal(goalProgress({ by: 'minutes', value: 150 }, { minutes: 150 }).reached, true)
  const over = goalProgress({ by: 'minutes', value: 150 }, { minutes: 170 })
  assert.deepEqual([over.done, over.pct, over.left, over.reached], [170, 100, 0, true])
  const almost = goalProgress({ by: 'kcal', value: 1000 }, { kcal: 999 })
  assert.deepEqual([almost.pct, almost.reached], [99, false])
})
check('an empty week is zero', () => {
  assert.equal(goalProgress({ by: 'kcal', value: 1000 }, null).done, 0)
})
check('minutes suggestion follows the plan', () => {
  assert.equal(suggestedMinutes(null), 150)
  assert.equal(suggestedMinutes(0), 150)
  assert.equal(suggestedMinutes(92), 90)
  assert.equal(suggestedMinutes(2000), 600)
})
check('the device copy survives, and so does a removal', () => {
  assert.deepEqual(getLocalCardioGoal(), {})
  saveLocalCardioGoal({ by: 'kcal', value: 900 })
  assert.deepEqual(getLocalCardioGoal(), { by: 'kcal', value: 900 })
  saveLocalCardioGoal({})
  assert.deepEqual(getLocalCardioGoal(), {})
  store.set('leon_cardio_goal', '{broken')
  assert.deepEqual(getLocalCardioGoal(), {})
})

process.exit(failed ? 1 : 0)
