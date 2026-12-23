// Your weekly cardio goals. Stored in one list, on the device always and on the
// account (profiles.cardio_goal) when signed in: lib/useCardioGoals.js.
//
//   { goals: [{ id, onCard, steps: [step] }] }      { goals: [] } = none
//
//   step: { from: '2026-12-21',      the Monday it starts
//           by: 'minutes' | 'kcal' | 'distance' | 'sessions',
//           value,
//           unit: 'km' | 'mi',       distance only
//           only: ['Incline Walk'],  just this cardio counts (absent: all)
//           build: { add, to } }     goes up by `add` after each week it was
//                                    reached, until `to`
//
// Changing a goal writes a step for this week, so every past week is judged by
// the goal it had. A week is Monday to Sunday. Calories are the net ones
// stamped on each entry, as everywhere on the cardio card.
//
// The first version kept one goal, { by, value } (or {} once removed). It still
// reads, as a goal that starts this week.

import { cardioInWindow, weekStart } from './dashboardInsights'
import { convertDistance } from './workoutStats'
import { plannedDayForDate } from './program'

export const MAX_GOALS = 5
export const CARD_GOALS = 2

// `step`: what the wheel turns in and picks round to. `add`: the usual build-up.
export const GOAL_TYPES = {
  minutes: { label: 'Minutes', unit: 'min', min: 5, max: 600, step: 5, paceStep: 5, add: 10 },
  kcal: { label: 'Calories', unit: 'cal', min: 1, max: 99999, step: 10, paceStep: 10, add: 100 },
  distance: { label: 'Distance', unit: 'km', min: 0.1, max: 999, step: 1, paceStep: 0.1, add: 1 },
  sessions: { label: 'Sessions', unit: '', min: 1, max: 14, step: 1, paceStep: 1, add: 1 },
}
export const GOAL_BYS = Object.keys(GOAL_TYPES)
export const USUAL_MINUTES = 150 // the health guideline (WHO: 150–300 a week)

const round1 = (n) => Math.round(n * 10) / 10
const roundFor = (by, n) => (by === 'distance' ? round1(n) : Math.round(n))
// Steps of 0.1 leave dust behind (0.30000000000000004).
const upTo = (n, step) => round1(Math.ceil(n / step - 1e-9) * step)
const nearest = (n, step) => round1(Math.round(n / step) * step)
const nameKey = (name) => String(name || 'Cardio').trim().toLowerCase()

// ---- Weeks -------------------------------------------------------------------------

const pad = (n) => String(n).padStart(2, '0')
export function weekKey(ts) {
  const d = new Date(weekStart(ts))
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const keyToTs = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}
// By calendar, so a clock change never moves a Monday.
const addWeeks = (ts, n) => {
  const d = new Date(ts)
  d.setDate(d.getDate() + 7 * n)
  return d.getTime()
}

// ---- Reading what's stored -------------------------------------------------------

const clampFor = (by, value) => {
  const n = roundFor(by, Number(value))
  if (!Number.isFinite(n) || n <= 0) return null
  const { min, max } = GOAL_TYPES[by]
  return Math.min(max, Math.max(min, n))
}

// One step made safe, or null.
export function cleanStep(raw, now = Date.now()) {
  const by = raw?.by
  if (!GOAL_BYS.includes(by)) return null
  const value = clampFor(by, raw.value)
  if (value == null) return null
  const from = /^\d{4}-\d{2}-\d{2}$/.test(raw.from) && !Number.isNaN(keyToTs(raw.from)) ? weekKey(keyToTs(raw.from)) : weekKey(now)
  const step = { from, by, value }
  if (by === 'distance') step.unit = raw.unit === 'mi' ? 'mi' : 'km'
  const only = []
  for (const n of Array.isArray(raw.only) ? raw.only : []) {
    if (typeof n === 'string' && n.trim() && !only.some((o) => nameKey(o) === nameKey(n))) only.push(n.trim().slice(0, 80))
  }
  if (only.length) step.only = only.slice(0, 20)
  const add = roundFor(by, Number(raw.build?.add))
  const to = clampFor(by, raw.build?.to)
  if (add > 0 && to > value) step.build = { add, to }
  return step
}

export const isOldGoal = (saved) => !!saved && !Array.isArray(saved.goals) && !!cleanStep(saved)

// Any stored value in, a list of goals out.
export function cleanGoals(saved, now = Date.now()) {
  if (isOldGoal(saved)) return [{ id: 'g1', onCard: true, steps: [cleanStep({ by: saved.by, value: saved.value }, now)] }]
  const goals = []
  let cards = 0
  for (const g of Array.isArray(saved?.goals) ? saved.goals : []) {
    if (goals.length === MAX_GOALS) break
    const byWeek = new Map()
    for (const raw of Array.isArray(g?.steps) ? g.steps : []) {
      const step = cleanStep(raw, now)
      if (step) byWeek.set(step.from, step)
    }
    if (!byWeek.size) continue
    const id = typeof g.id === 'string' && g.id && !goals.some((o) => o.id === g.id) ? g.id : `g${goals.length + 1}-${byWeek.keys().next().value}`
    const onCard = !!g.onCard && cards < CARD_GOALS
    if (onCard) cards++
    goals.push({ id, onCard, steps: [...byWeek.values()].sort((a, b) => (a.from < b.from ? -1 : 1)) })
  }
  return goals
}

// ---- Changing the list -------------------------------------------------------------

// The list with a goal set: a new one (no `id`), or an edit from this week on.
export function setGoal(goals, { id = null, onCard = false, ...step }, now = Date.now()) {
  const clean = cleanStep({ ...step, from: weekKey(now) }, now)
  if (!clean) return goals
  const old = goals.find((g) => g.id === id)
  if (!old) return cleanGoals({ goals: [...goals, { id: `g${now.toString(36)}`, onCard, steps: [clean] }] }, now)
  const steps = [...old.steps.filter((s) => s.from < clean.from), clean]
  return cleanGoals({ goals: goals.map((g) => (g === old ? { ...g, onCard, steps } : g)) }, now)
}

export const removeGoal = (goals, id) => goals.filter((g) => g.id !== id)

// ---- Weeks against a goal -----------------------------------------------------------

// Sessions sorted into their weeks once, then added up per week and filter:
// (start, dist, only) → { days, minutes, distance, kcal }.
export function weekTotals(sessions) {
  const byWeek = new Map()
  for (const s of sessions || []) {
    const start = weekStart(s.date)
    if (!byWeek.has(start)) byWeek.set(start, [])
    byWeek.get(start).push(s)
  }
  const memo = new Map()
  return (start, dist = 'km', only = null) => {
    const key = `${start}|${dist}|${only ? only.map(nameKey).join('|') : ''}`
    if (!memo.has(key)) memo.set(key, cardioInWindow(byWeek.get(start) || [], dist === 'mi' ? 'lbs' : 'kg', start, addWeeks(start, 1), only))
    return memo.get(key)
  }
}

const doneFor = (by, totals) => (by === 'sessions' ? totals.days : totals[by]) || 0

// The step in your own distance unit.
function inUnit(step, dist) {
  if (step.by !== 'distance' || step.unit === dist) return step
  const conv = (n) => round1(convertDistance(n, step.unit, dist))
  return { ...step, unit: dist, value: conv(step.value), ...(step.build && { build: { add: conv(step.build.add), to: conv(step.build.to) } }) }
}

const MOST_WEEKS = 520 // a broken date can't make this walk forever

// Every week from the goal's first to this one, oldest first, with what was
// asked and done: { start, by, unit, value, only, build, done, pct, left, reached }.
export function goalWeeks(goal, totals, { dist = 'km', now = Date.now() } = {}) {
  const thisWeek = weekStart(now)
  const steps = goal.steps.map((s) => ({ ...inUnit(s, dist), start: keyToTs(s.from) }))
  const out = []
  let i = -1
  let value = 0
  let start = Math.max(steps[0].start, addWeeks(thisWeek, -MOST_WEEKS))
  while (start <= thisWeek) {
    const from = i
    while (i + 1 < steps.length && steps[i + 1].start <= start) i++
    const step = steps[i]
    const last = out[out.length - 1]
    if (i !== from) value = step.value
    else if (step.build && last.reached) value = Math.max(value, Math.min(step.build.to, roundFor(step.by, value + step.build.add)))
    const done = doneFor(step.by, totals(start, dist, step.only))
    out.push({
      start,
      by: step.by,
      unit: step.by === 'distance' ? dist : GOAL_TYPES[step.by].unit,
      value,
      only: step.only || null,
      build: step.build && value < step.build.to ? step.build : null,
      done,
      pct: Math.min(100, Math.floor((done / value) * 100)),
      left: Math.max(0, roundFor(step.by, value - done)),
      reached: done >= value,
    })
    start = addWeeks(start, 1)
  }
  return out
}

// Weeks in a row up to now. This week adds to it once it's reached, and doesn't
// break it before then.
export function goalStreak(weeks) {
  let n = 0
  for (let i = weeks.length - 1; i >= 0; i--) {
    if (weeks[i].reached) n++
    else if (i !== weeks.length - 1) break
  }
  return n
}

// Everything a page shows about each goal: { goal, weeks, now (this week's
// entry), streak, label }.
export function goalViews(goals, sessions, { dist = 'km', now = Date.now() } = {}) {
  const totals = weekTotals(sessions)
  return goals
    .map((goal) => {
      const weeks = goalWeeks(goal, totals, { dist, now })
      const current = weeks[weeks.length - 1]
      return current && { goal, weeks, now: current, streak: goalStreak(weeks), label: goalLabel(current) }
    })
    .filter(Boolean) // starts in a week that isn't here yet: another device's clock
}

// A goal for this number that counts all your cardio: it takes the plan's place.
export const countsAll = (views, by) => views.some((v) => v.now.by === by && !v.now.only)

// ---- Words -----------------------------------------------------------------------------

export const fmtAmount = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 1 })
export const amountText = (n, week) => `${fmtAmount(n)}${week.unit ? ` ${week.unit}` : ''}`

// "Minutes", "Distance · Incline Walk", "Minutes · 3 activities".
export function goalLabel({ by, only }) {
  const what = GOAL_TYPES[by].label
  if (!only?.length) return what
  return `${what} · ${only.length > 2 ? `${only.length} activities` : only.join(', ')}`
}

// Days still open this week, today included unless its cardio is done.
export function daysLeft(now, doneToday) {
  return 7 - ((new Date(now).getDay() + 6) % 7) - (doneToday ? 1 : 0)
}

// Whether today already has cardio that counts for the goal.
export function doneOn(sessions, now, only = null) {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  const from = d.getTime()
  d.setDate(d.getDate() + 1)
  return cardioInWindow(sessions || [], 'kg', from, d.getTime(), only).days > 0
}

// The one line under a bar this week: "60 min to go, 15 min a day".
export function paceText(week, days) {
  if (week.reached) return 'Goal reached'
  const togo = `${amountText(week.left, week)} to go`
  if (days <= 0) return togo
  if (days === 1) return `${togo}, 1 day left`
  if (week.by === 'sessions') return `${togo}, ${days} days left`
  const daily = upTo(week.left / days, GOAL_TYPES[week.by].paceStep)
  return `${togo}, ${amountText(daily, week)} a day`
}

// Your split's rest days still open this week, today included unless its cardio
// is done. Days you marked off don't count.
export function restDaysLeft(program, { now = Date.now(), annotations = [], sessions = [], doneToday = false } = {}) {
  if (!program?.days?.length) return 0
  let n = 0
  const open = daysLeft(now, false)
  for (let i = doneToday ? 1 : 0; i < open; i++) {
    const d = new Date(now)
    d.setDate(d.getDate() + i)
    if (plannedDayForDate(program, d.getTime(), { now, annotations, sessions })?.kind === 'rest') n++
  }
  return n
}

// The same line fitted to those days: "60 min to go. 2 rest days left, 30 min
// each". '' when there are none, or when it would be too much for one day.
const MOST_A_DAY = { minutes: 90, kcal: 900 }
export function restText(week, restDays) {
  if (week.reached || restDays <= 0) return ''
  const each = upTo(week.left / restDays, GOAL_TYPES[week.by].paceStep)
  if (each > (MOST_A_DAY[week.by] ?? Infinity)) return ''
  const togo = `${amountText(week.left, week)} to go`
  if (restDays === 1) return `${togo}, 1 rest day left`
  if (week.by === 'sessions') return `${togo}, ${restDays} rest days left`
  return `${togo}. ${restDays} rest days left, ${amountText(each, week)} each`
}

// "Next week 160 min" once reached, else where it's heading.
export function buildText(week) {
  if (!week.build) return ''
  if (!week.reached) return `Building up to ${amountText(week.build.to, week)}`
  return `Next week ${amountText(Math.min(week.build.to, roundFor(week.by, week.value + week.build.add)), week)}`
}

// The cardio a goal can be narrowed to: what you've logged, newest first, then
// what the split plans.
export function cardioNames(sessions, program = null) {
  const names = new Map()
  const see = (ex) => ex?.kind === 'cardio' && ex.name?.trim() && !names.has(nameKey(ex.name)) && names.set(nameKey(ex.name), ex.name.trim())
  for (const s of [...(sessions || [])].sort((a, b) => b.date - a.date)) (s.exercises || []).forEach(see)
  for (const d of program?.days || []) (d.exercises || []).forEach(see)
  return [...names.values()]
}

// ---- Quick picks ----------------------------------------------------------------------

// Numbers to tap instead of type: [{ label, value }], no number twice.
//   plan   the split's planned week ({ sessions, minutes, kcal }) or null
//   extra  more of them ([{ label, value }]), added at the end
export function goalPicks(by, { sessions, dist = 'km', only = null, plan = null, extra = [], now = Date.now() }) {
  const { step, min, max } = GOAL_TYPES[by]
  const picks = []
  const add = (label, n) => {
    if (!(n > 0)) return
    const value = Math.min(max, Math.max(min, nearest(n, step)))
    if (!picks.some((p) => p.value === value)) picks.push({ label, value })
  }
  // The last 4 full weeks, not counting any before your first cardio.
  const totals = weekTotals(sessions)
  const thisWeek = weekStart(now)
  const filter = only?.length ? only : null
  const first = (sessions || []).reduce((t, s) => (s.date < t && cardioInWindow([s], 'kg', s.date, s.date + 1, filter).days ? s.date : t), Infinity)
  const done = []
  for (let i = 1; i <= 4; i++) {
    const start = addWeeks(thisWeek, -i)
    if (addWeeks(start, 1) > first) done.push(doneFor(by, totals(start, dist, filter)))
  }
  const average = done.length ? done.reduce((a, b) => a + b, 0) / done.length : 0
  add('Average', average)
  if (average > 0) add('A bit more', Math.max(nearest(average, step) + step, average * 1.1))
  if (!filter) add('Your plan', plan?.[by])
  if (by === 'minutes') add('Guideline', USUAL_MINUTES)
  for (const e of extra) add(e.label, e.value)
  return picks
}

// ---- The device's copy ------------------------------------------------------------------

const LOCAL_KEY = 'leon_cardio_goal' // handed over between accounts: workoutStore ACCOUNT_DATA_KEYS

export function getLocalGoals() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY))
  } catch {
    return null
  }
}

export function saveLocalGoals(goals) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ goals }))
  } catch {
    // Storage full or unavailable: the goals just won't survive a reload.
  }
}
