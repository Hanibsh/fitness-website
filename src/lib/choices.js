// The small view choices on cards (a chart's range, a sort, a tab, the lifts
// being tracked), and three settings: goals, the rep range per exercise and the
// rest timer switch (read and written in workoutStore.js). Kept on this device in one place, { key: { v, t } }, where `t`
// is when it was picked, so two devices can be brought together choice by
// choice, the newest winning. lib/choicesSync.js does that through the account;
// components read and write through lib/useStoredState.js.
//
// The key is handed over between accounts (workoutStore ACCOUNT_DATA_KEYS).
const KEY = 'leon_choices'

// Before 2026-12-24 every choice had its own storage key.
const OLD_KEYS = /^leon_(range_.+|sort_.+|note_.+|progress_compare.*|exercise_(metric|metric_cardio|side|lift|lift:.+)|cardio_metric|chat_profile_tab|friend_tab|records_view|rest_sort|time_metric|workouts_(metric|view))$/

// Only entries that look like ours: whatever is stored, or came from the account.
export function cleanChoices(all) {
  if (!all || typeof all !== 'object' || Array.isArray(all)) return {}
  return Object.fromEntries(
    Object.entries(all).filter(([k, e]) => k.startsWith('leon_') && e && typeof e === 'object' && e.v !== undefined && Number.isFinite(e.t))
  )
}

// Two devices' choices brought together: per choice the newest wins, a tie goes
// to the account. `changed`: what this device has to take over; `behind`: the
// account is missing something this device has.
export function mergeChoices(local, account) {
  const merged = { ...account }
  const changed = []
  let behind = false
  for (const [k, e] of Object.entries(local)) {
    if (account[k] && account[k].t >= e.t) continue
    merged[k] = e
    behind = true
  }
  for (const [k, e] of Object.entries(account)) {
    if (merged[k] === e && JSON.stringify(local[k]?.v) !== JSON.stringify(e.v)) changed.push(k)
  }
  return { merged, changed, behind }
}

let raw // the text `all` was read from
let all = {}

function load() {
  try {
    const now = localStorage.getItem(KEY)
    if (now !== raw) {
      raw = now
      all = {}
      all = cleanChoices(JSON.parse(now))
    }
  } catch { /* no storage: what this visit has */ }
  return all
}

function save(next) {
  all = next
  try {
    const text = JSON.stringify(next)
    localStorage.setItem(KEY, text)
    raw = text
  } catch { /* storage full or off: kept for this visit */ }
}

export const GOALS = 'leon_goals'
export const REST_TIMER_ON = 'leon_rest_timer_on'
export const TARGET_PREFIX = 'leon_target:' // + exercise name: one entry each, so two devices add up

const OLD_TARGETS = 'leon_exercise_targets'
const OLD_REST_TIMER = 'leon_rest_timer' // stays, for the running rest; only its switch moves

const parse = (k) => {
  try { return JSON.parse(localStorage.getItem(k)) } catch { return null }
}

// The three settings from when each had a place of its own on the device.
function moveOldSettings() {
  const next = { ...load() }
  const goals = parse(GOALS)
  // Targets were plain numbers in whatever unit this device logs in.
  if (goals && !next[GOALS]) next[GOALS] = { v: { ...goals, unit: goals.unit || parse('leon_workout_unit') || 'kg' }, t: 0 }
  const targets = parse(OLD_TARGETS)
  for (const [name, v] of Object.entries(targets || {})) {
    if (!next[TARGET_PREFIX + name]) next[TARGET_PREFIX + name] = { v, t: 0 }
  }
  const timer = parse(OLD_REST_TIMER)
  const hasSwitch = !!timer && 'enabled' in timer
  // On is the default, so only "off" was ever a choice.
  if (hasSwitch && timer.enabled === false && !next[REST_TIMER_ON]) next[REST_TIMER_ON] = { v: false, t: 0 }
  if (!goals && !targets && !hasSwitch) return
  save(next)
  if (raw !== JSON.stringify(next)) return // not stored: leave the old ones be
  localStorage.removeItem(GOALS)
  localStorage.removeItem(OLD_TARGETS)
  if (hasSwitch) localStorage.setItem(OLD_REST_TIMER, JSON.stringify({ ...timer, enabled: undefined }))
}

// The old keys move in once. Their time is unknown (0), so anything the account
// already has wins over them. Asked again when another account's data comes back
// on this device, which may have been put away before the move.
export function moveOldKeys() {
  try {
    moveOldSettings()
    const old = Object.keys(localStorage).filter((k) => OLD_KEYS.test(k))
    if (!old.length) return
    const next = { ...load() }
    for (const k of old) {
      if (next[k]) continue
      const text = localStorage.getItem(k)
      let v
      try { v = JSON.parse(text) } catch { v = text } // a few were plain text
      if (v != null) next[k] = { v, t: 0 }
    }
    save(next)
    if (raw === JSON.stringify(next)) old.forEach((k) => localStorage.removeItem(k))
  } catch { /* no storage */ }
}
moveOldKeys()

const listeners = new Map() // key → Set of functions
const writers = new Set()

export const readChoices = () => load()
export const readChoice = (key) => load()[key]?.v

export function onChoice(key, fn) {
  if (!listeners.has(key)) listeners.set(key, new Set())
  listeners.get(key).add(fn)
  return () => listeners.get(key).delete(fn)
}

const tell = (keys) => keys.forEach((k) => listeners.get(k)?.forEach((fn) => fn()))

// Picked here just now. Always newer than what it replaces, even if the other
// device's clock runs ahead.
export function writeChoice(key, v) {
  const now = load()
  save({ ...now, [key]: { v, t: Math.max(Date.now(), (now[key]?.t || 0) + 1) } })
  tell([key])
  writers.forEach((fn) => fn())
}

// Runs after every choice made on this device.
export function onAnyChoice(fn) {
  writers.add(fn)
  return () => writers.delete(fn)
}

// Take over the account's choices.
export function applyChoices(merged, changed) {
  save(merged)
  tell(changed)
}
