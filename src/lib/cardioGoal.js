// Your weekly cardio goal: minutes or calories, one at a time.
//
//   { by: 'minutes' | 'kcal', value }   a goal
//   {}                                  removed (saved like this, not as null,
//                                       so another device's old copy can't
//                                       bring it back)
//
// Kept on the device always, and on the account (profiles.cardio_goal) when
// signed in: lib/useCardioGoal.js. A week is Monday to Sunday, and calories are
// the net ones stamped on each entry, as everywhere on the cardio card.

export const GOAL_MINUTES = { min: 5, max: 600, step: 5, usual: 150 }
export const GOAL_KCAL_MAX = 99999

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

// Any stored value in, a goal or {} out.
export function cleanCardioGoal(saved) {
  const value = Math.round(Number(saved?.value))
  if (!Number.isFinite(value) || value <= 0) return {}
  if (saved.by === 'minutes') return { by: 'minutes', value: clamp(value, GOAL_MINUTES.min, GOAL_MINUTES.max) }
  if (saved.by === 'kcal') return { by: 'kcal', value: Math.min(value, GOAL_KCAL_MAX) }
  return {}
}

// A week's totals (cardioInWindow) against the goal; null without one.
//   { done, target, pct (0-100), left, reached, unit }
export function goalProgress(goal, totals) {
  const { by, value: target } = cleanCardioGoal(goal)
  if (!by) return null
  const done = Math.round(Number(totals?.[by]) || 0)
  return {
    done,
    target,
    pct: Math.min(100, Math.floor((done / target) * 100)),
    left: Math.max(0, target - done),
    reached: done >= target,
    unit: by === 'minutes' ? 'min' : 'cal',
  }
}

// What the minutes wheel opens on: the split's planned week, else the usual.
export function suggestedMinutes(planned) {
  const { min, max, step, usual } = GOAL_MINUTES
  return planned > 0 ? clamp(Math.round(planned / step) * step, min, max) : usual
}

const LOCAL_KEY = 'leon_cardio_goal' // handed over between accounts: workoutStore ACCOUNT_DATA_KEYS

export function getLocalCardioGoal() {
  try {
    return cleanCardioGoal(JSON.parse(localStorage.getItem(LOCAL_KEY)))
  } catch {
    return {}
  }
}

export function saveLocalCardioGoal(goal) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(goal))
  } catch {
    // Storage full or unavailable: the goal just won't survive a reload.
  }
}
