// Logging out clears this device's copies of the account's data: whoever uses
// it next has no business with your splits, notes or client cards. What the
// account doesn't have yet (a weigh-in saved without signal, workouts logged
// signed out) stays, put away for this account (workoutStore claimWorkoutSlots),
// and so does a workout in progress.
//
// First the last edits go up, then each copy is compared with the account.
// Anything that can't be checked is kept: a failure here never loses data.
import { fetchProfile } from './profile'
import { syncChoices } from './choicesSync'
import { syncClients } from './clientsSync'
import {
  fetchRemoteBlocks, fetchRemoteBodyweight, fetchRemoteDayAnnotations, fetchRemoteExerciseNotes, fetchRemoteHistory,
  fetchRemoteInjuries, fetchRemoteProgramsState, fetchRemoteWeeklyLog, sendUnsentSplits, upsertRemoteExerciseNotes,
} from './workoutRemote'
import { deviceOwner, getBlocks, getClients, getClientsBase, getExerciseNotesMap, getProgramsState } from './workoutStore'

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } }
const text = (v) => (v && typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''))

// The entries of a list the account doesn't have, or has differently.
export function notSaved(local, remote, id = 'id') {
  const theirs = new Map((remote || []).map((r) => [r[id], r]))
  return (Array.isArray(local) ? local : []).filter((mine) => {
    const twin = theirs.get(mine?.[id])
    return !twin || Object.keys(mine).some((k) => text(mine[k]) !== text(twin[k]))
  })
}

// Lists that only hold what couldn't be saved, or what was logged signed out.
const LISTS = {
  leon_workout_history: [fetchRemoteHistory],
  leon_bodyweight_log: [fetchRemoteBodyweight],
  leon_weekly_log: [fetchRemoteWeeklyLog, 'weekStart'],
  leon_day_annotations: [fetchRemoteDayAnnotations],
  leon_injuries: [fetchRemoteInjuries],
}
// Settings, and the profile column each is saved in.
const SETTINGS = {
  leon_dashboard_layout: 'dashboard_layout',
  leon_tools_layout: 'tools_layout',
  leon_favourites: 'favorite_exercises',
  leon_cardio_goal: 'cardio_goal',
}

// What to do with each copy: { key: null (clear it) | what's left of it }. A key
// that isn't in there stays as it is.
export async function planClearing(userId) {
  const plan = {}
  const step = async (keys, run) => {
    if (!keys.some((k) => localStorage.getItem(k) != null)) return
    try { Object.assign(plan, await run()) } catch { /* couldn't check: it stays */ }
  }
  await Promise.all([
    ...Object.entries(LISTS).map(([key, [fetch, id]]) => step([key], async () => {
      const left = notSaved(read(key), await fetch(userId), id)
      return { [key]: left.length ? left : null }
    })),
    step(Object.keys(SETTINGS), async () => {
      const profile = await fetchProfile(userId)
      return Object.fromEntries(Object.entries(SETTINGS).filter(([, col]) => profile?.[col] != null).map(([key]) => [key, null]))
    }),
    step(['leon_programs', 'leon_program', `leon_unsent_splits_${userId}`], async () => {
      await sendUnsentSplits(userId)
      const saved = new Set((await fetchRemoteProgramsState(userId, { wait: true })).programs.map((p) => p.id))
      const local = getProgramsState()
      const programs = local.programs.filter((p) => !saved.has(p.id))
      return { leon_program: null, leon_programs: programs.length ? { programs, activeId: local.activeId } : null }
    }),
    step(['leon_exercise_notes'], async () => {
      const remote = await fetchRemoteExerciseNotes(userId)
      const mine = getExerciseNotesMap()
      if (Object.keys(mine).some((k) => text(mine[k]) !== text(remote?.[k]))) await upsertRemoteExerciseNotes(userId, { ...remote, ...mine })
      return { leon_exercise_notes: null }
    }),
    step(['leon_clients'], async () => {
      if (getClients().length) await syncClients(userId, getClients(), getClientsBase())
      return { leon_clients: null }
    }),
    step(['leon_blocks'], async () => (!getBlocks().length || (await fetchRemoteBlocks(userId)) ? { leon_blocks: null } : {})),
    step(['leon_choices'], async () => {
      await syncChoices(userId)
      return { leon_choices: null }
    }),
  ])
  return plan
}

// Applied in one go while the account still owns the copies on this device.
export function applyClearing(userId, plan) {
  if (deviceOwner() !== userId) return
  for (const [key, left] of Object.entries(plan)) {
    try {
      if (left == null) localStorage.removeItem(key)
      else localStorage.setItem(key, JSON.stringify(left))
    } catch { /* no storage */ }
  }
}

// A promise, or null when it takes too long or fails.
export function within(ms, promise) {
  return Promise.race([Promise.resolve(promise).catch(() => null), new Promise((r) => setTimeout(() => r(null), ms))])
}
