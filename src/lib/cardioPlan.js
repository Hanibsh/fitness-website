// The split generator's cardio planner: what the wizard's Cardio section asks
// for, written into the week as cardio rows.
//
//   plan = {
//     lifting: { on, activity, params, target },   // after lifting
//     rest:    { on, activity, params, target },   // on rest days
//   }
//
// On is every day of that kind, never a number of them (Hani). The halves are
// independent, so either can be off, both on is every day, and each has its own
// amount: more on rest days, or more on lifting days.
// `target` is per session, minutes or calories (lib/cardio.js).
//
// Pure. The rows it writes carry `cardio.plan` ('lifting' | 'rest') and a fixed
// id per day, so planning again — any answer changed — replaces exactly its own
// rows and leaves every other edit where it was, and React keeps its keys.

import { createPlannedExercise } from './program'
import { movementForCardio, sessionMinutes, sessionKcal } from './cardio'

export const DEFAULT_CARDIO_PLAN = {
  lifting: { on: false, activity: 'walk', params: { speedKmh: 5, gradePct: 10 }, target: { by: 'minutes', value: 20 } },
  rest: { on: false, activity: 'walk', params: { speedKmh: 5.5, gradePct: 0 }, target: { by: 'minutes', value: 40 } },
}

// A stored plan with anything missing filled from the defaults — so a split
// saved before a field existed still reopens the wizard cleanly.
export function cardioPlanFrom(saved) {
  const half = (k) => {
    const { on, activity, params, target } = { ...DEFAULT_CARDIO_PLAN[k], ...(saved?.[k] || {}) }
    return { on, activity, params, target }
  }
  return { lifting: half('lifting'), rest: half('rest') }
}

export const cardioPlanOn = (plan) => !!(plan?.lifting?.on || plan?.rest?.on)

const planRowId = (dayId) => `${dayId}:cardio`

function planRow(dayId, half, kind) {
  const row = createPlannedExercise(movementForCardio(half.activity, half.params) || 'Walking', {
    kind: 'cardio',
    sets: 1,
    repRange: null,
    cardio: { activity: half.activity, params: { ...half.params }, target: { ...half.target }, plan: kind },
  })
  return { ...row, id: planRowId(dayId) }
}

const isPlanRow = (e) => e.kind === 'cardio' && !!e.cardio?.plan

// How many weeks one turn of the split takes: 1 for a fixed week, 3 for the
// 21-day Upper/Lower rotation, null for a rotation that isn't whole weeks.
export function cycleWeeks(program) {
  const n = program.days.length
  return n > 0 && n % 7 === 0 ? n / 7 : null
}

// The program with the plan's cardio in it: last on every lifting day, alone on
// every rest day. Rows the planner wrote before are replaced; everything else —
// cardio you added yourself included — is left alone.
export function applyCardioPlan(program, plan) {
  return {
    ...program,
    days: program.days.map((d) => {
      const all = d.exercises || []
      const kept = all.filter((e) => !isPlanRow(e))
      const kind = d.kind === 'rest' ? 'rest' : 'lifting'
      if (!plan?.[kind]?.on) return kept.length === all.length ? d : { ...d, exercises: kept }
      const row = planRow(d.id, plan[kind], kind)
      return { ...d, exercises: [...kept, d.twin ? { ...row, twin: planRowId(d.twin) } : row] }
    }),
    settings: { ...(program.settings || {}), cardio: cardioPlanFrom(plan) },
  }
}

// What one turn of the split's cardio adds up to (a week on a fixed
// week), from the rows themselves — so a day edited by hand counts as edited.
// Minutes and calories are null where they can't be worked out (a calorie target without a bodyweight, say).
//
//   { lifting: { sessions, minutes, kcal }, rest: {...}, total: {...} }
export function weeklyCardio(program, weightKg) {
  const blank = () => ({ sessions: 0, minutes: 0, kcal: 0 })
  const out = { lifting: blank(), rest: blank(), total: blank() }
  const add = (acc, m, k) => {
    acc.sessions++
    acc.minutes = acc.minutes == null || m == null ? null : acc.minutes + m
    acc.kcal = acc.kcal == null || k == null ? null : acc.kcal + k
  }
  for (const d of program.days) {
    for (const e of d.exercises || []) {
      if (e.kind !== 'cardio' || !e.cardio) continue
      const m = sessionMinutes(e.cardio, weightKg)
      const k = sessionKcal(e.cardio, weightKg)
      add(d.kind === 'rest' ? out.rest : out.lifting, m, k)
      add(out.total, m, k)
    }
  }
  return out
}
