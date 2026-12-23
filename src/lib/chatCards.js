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
import { emptyProgram, shownDays } from './program'

export const CARD_TYPES = ['exercise', 'split', 'workout', 'checkin']

export function isCard(card) {
  return !!card && typeof card === 'object' && CARD_TYPES.includes(card.type)
}

export function exerciseCard({ id, name, category = '' }) {
  return { type: 'exercise', id: id || null, name: String(name || '').slice(0, 80), category: category || '' }
}

export function splitCard(program, { sent = false } = {}) {
  const { id, name, days = [], settings } = program
  return {
    type: 'split',
    sent: !!sent,
    program: JSON.parse(JSON.stringify({ id, name: name || 'Split', days, ...(settings ? { settings } : {}) })),
  }
}

export function workoutCard(session, history = [], unit = 'kg') {
  return {
    type: 'workout',
    session: JSON.parse(JSON.stringify(session)),
    prs: sessionPRs(session, history, session.unit || unit),
  }
}

const FOOD_KEYS = Object.keys(INTAKE_BOUNDS)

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
  if (program.settings) copy.settings = JSON.parse(JSON.stringify(program.settings))
  return copy
}
