// Things from the app shared into the chat (messages.card). Each is a
// snapshot, so a card reads the same later, even after the split is edited or
// the workout deleted. Pure, so scripts/test-chat.mjs can check them.
//
//   exercise — { type, id, name, category }
//   split    — { type, program: { id, name, days, settings }, sent }
//              `sent`: the coach sent it as the client's locked program, so
//              it's already in their splits.
//   workout  — { type, session, prs } — the PRs worked out on the sender's
//              side, against their whole log (the other person doesn't have it).
//   checkin  — { type, week_start, answers, updated, food } — `food`: the
//              week's { calories, protein, carbs, fat, bodyFat } (lib/weeklyLog.js) or
//              null. Cards sent before 2026-12-22 have no carbs or fat.
import { sessionPRs } from './workoutStats'
import { INTAKE_BOUNDS } from './weeklyLog'
import { emptyProgram, shownDays, scheduleOf } from './program'
import { LOGGED_SETTING_FIELDS } from './cardio'

export const CARD_TYPES = ['exercise', 'split', 'workout', 'checkin']

// A card comes from someone else and could hold anything, so its shape is
// checked before it's drawn or kept (ChatCard also catches what slips by).
const SIDE_FIELDS = ['weight', 'reps', 'rir']
const SET_FIELDS = ['id', 'type', ...SIDE_FIELDS, 'added', 'duration', 'distance', ...LOGGED_SETTING_FIELDS.filter((f) => f !== 'hr')]
const PR_FIELDS = ['kind', 'name', 'value', 'previous', 'laterality']
const FOOD_KEYS = Object.keys(INTAKE_BOUNDS)
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const isText = (v) => v == null || typeof v === 'string'
const isPlain = (v) => v == null || typeof v !== 'object'
const listOf = (v, ok, max = 500) => Array.isArray(v) && v.length <= max && v.every((x) => isObj(x) && ok(x))
const plainIn = (o, keys) => keys.every((k) => isPlain(o[k]))
const maybe = (v, keys = []) => v == null || (isObj(v) && plainIn(v, keys))
// Loops run once per planned set, so a made-up million has to stop here.
const isCount = (v) => isPlain(v) && !(Number(v) > 100)

const isLoggedExercise = (ex) =>
  typeof ex.name === 'string' && isText(ex.kind) && isText(ex.note) && isText(ex.exerciseId) &&
  listOf(ex.sets, (s) => plainIn(s, [...SET_FIELDS, 'kcal', 'hr']) && maybe(s.left, SIDE_FIELDS) && maybe(s.right, SIDE_FIELDS))
const isPlannedExercise = (pe) =>
  typeof pe.name === 'string' && isText(pe.kind) && isText(pe.note) && isText(pe.exerciseId) && isCount(pe.sets) && isCount(pe.warmupSets) &&
  isPlain(pe.supersetId) && maybe(pe.repRange, ['low', 'high']) && maybe(pe.rirTarget, ['low', 'high']) && maybe(pe.slot, ['pattern', 'muscle', 'suggestedId']) &&
  (pe.cardio == null || (maybe(pe.cardio, ['activity']) && maybe(pe.cardio.params) && maybe(pe.cardio.target, ['by', 'value'])))
const isPlannedPhase = (p) => p == null || (isObj(p) && maybe(p.place, ['cardio', 'lifts']))
const isPlannedDay = (d) => isText(d.name) && isText(d.kind) && isPlannedPhase(d.warmup) && isPlannedPhase(d.cooldown) && (d.exercises == null || listOf(d.exercises, isPlannedExercise, 100))

const SHAPES = {
  exercise: (c) => isText(c.id) && isText(c.name) && isText(c.category),
  split: (c) => isObj(c.program) && isText(c.program.name) && listOf(c.program.days, isPlannedDay, 100) && maybe(c.program.settings),
  workout: (c) => isObj(c.session) && isText(c.session.name) && isText(c.session.unit) && isPlain(c.session.date) && plainIn(c.session, ['durationMs', 'warmupMs', 'cooldownMs']) &&
    listOf(c.session.exercises, isLoggedExercise, 200) && (c.prs == null || listOf(c.prs, (p) => typeof p.name === 'string' && plainIn(p, PR_FIELDS))),
  checkin: (c) => isText(c.week_start) && maybe(c.answers, Object.keys(c.answers || {})) && maybe(c.food, FOOD_KEYS),
}

export function isCard(card) {
  return isObj(card) && CARD_TYPES.includes(card.type) && SHAPES[card.type](card)
}

export function exerciseCard({ id, name, category = '' }) {
  return { type: 'exercise', id: id || null, name: String(name || '').slice(0, 80), category: category || '' }
}

export function splitCard(program, { sent = false } = {}) {
  const { id, name, days = [], settings, schedule, weekdays } = program
  return {
    type: 'split',
    sent: !!sent,
    program: JSON.parse(JSON.stringify({ id, name: name || 'Split', days, ...(settings ? { settings } : {}), ...(schedule ? { schedule } : {}), ...(weekdays ? { weekdays } : {}) })),
  }
}

export function workoutCard(session, history = [], unit = 'kg') {
  return {
    type: 'workout',
    session: JSON.parse(JSON.stringify(session)),
    prs: sessionPRs(session, history, session.unit || unit),
  }
}

// A workout as the community may see it: the exercises, sets, weights and
// cardio, without your notes, bodyweight, calories, heart rate or the times of
// day. A bodyweight set keeps only what was added to it, and its weight records
// go, since both would give your bodyweight away. The database does the same to
// every post (schema.sql community_workout): change both.
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] != null && typeof o[k] !== 'object').map((k) => [k, o[k]]))

export function communityCard(card) {
  if (card?.type !== 'workout') return card
  const { session, prs } = card
  const onBodyweight = new Set(session.exercises.filter((ex) => ex.bodyweight || ex.sets.some((s) => 'bw' in s || 'added' in s)).map((ex) => ex.name))
  return {
    type: 'workout',
    session: {
      ...pick(session, ['name', 'date', 'unit', 'durationMs']),
      exercises: session.exercises.map((ex) => ({
        ...pick(ex, ['id', 'exerciseId', 'name', 'kind', 'bodyweight', 'supersetId', 'linkedToPrev']),
        ...(ex.cardio?.activity ? { cardio: pick(ex.cardio, ['activity']) } : {}),
        sets: ex.sets.map((s) => ({
          ...pick(s, onBodyweight.has(ex.name) ? SET_FIELDS.filter((f) => f !== 'weight') : SET_FIELDS),
          ...(s.left ? { left: pick(s.left, SIDE_FIELDS) } : {}),
          ...(s.right ? { right: pick(s.right, SIDE_FIELDS) } : {}),
        })),
      })),
    },
    prs: (prs || []).filter((p) => p.kind === 'reps' || !onBodyweight.has(p.name)).map((p) => pick(p, PR_FIELDS)),
  }
}

export function checkinCard(row, { updated = false, food = null } = {}) {
  const keep = food && FOOD_KEYS.some((k) => food[k] != null)
  return {
    type: 'checkin',
    week_start: row.week_start,
    answers: row.answers || {},
    updated: !!updated,
    food: keep ? Object.fromEntries(FOOD_KEYS.map((k) => [k, food[k] ?? null])) : null,
  }
}

// One line for a card: reply quotes and the chat's empty-text fallbacks.
export function cardLabel(card) {
  if (!isCard(card)) return 'Shared item'
  if (card.type === 'exercise') return `Exercise: ${card.name}`
  if (card.type === 'split') return `Split: ${card.program?.name || 'Split'}`
  if (card.type === 'workout') return `Workout: ${card.session?.name || 'Workout'}`
  return card.updated ? 'Check-in updated' : 'Weekly check-in'
}

// How many training days a shared split has, and how long its cycle is.
export function splitShape(program) {
  const days = program?.days || []
  return { train: shownDays(program).filter((d) => d.kind !== 'rest').length, total: days.length }
}

// A shared split kept by the reader: a new split of their own, same days —
// like "Make my own copy".
export function copyOfSharedSplit(program) {
  const copy = emptyProgram(program.name || 'Split')
  copy.days = JSON.parse(JSON.stringify(program.days || []))
  Object.assign(copy, scheduleOf(program))
  if (program.settings) copy.settings = JSON.parse(JSON.stringify(program.settings))
  return copy
}
