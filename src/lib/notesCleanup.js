// One-time cleanup for exercise notes copied between accounts.
//
// Before notes were handed over per account (claimWorkoutSlots), signing in
// merged the device's notes into the new account's saved ones, so an account
// switched into could end up holding another account's notes word for word.
// Which account wrote a copied note can't be told from the data, so the user
// decides: Profile shows the matches in the account they're in, and removing
// them takes them out of THIS account only — on the device and online.
import { listAccounts, accountName } from './accounts'
import { getExerciseNotesMap, saveExerciseNotesMap, parkedAccountKey } from './workoutStore'
import { fetchRemoteExerciseNotes, upsertRemoteExerciseNotes } from './workoutRemote'

const NOTES_KEY = 'leon_exercise_notes'

function parkedNotes(id) {
  try {
    const parked = JSON.parse(localStorage.getItem(parkedAccountKey(id)))
    const notes = parked?.[NOTES_KEY]
    return notes && typeof notes === 'object' ? notes : {}
  } catch {
    return {}
  }
}

// Other accounts on this device whose notes match this account's exactly.
// [{ id, name, keys }] — empty when there's nothing to clean.
export function copiedNotes(userId) {
  if (!userId) return []
  const mine = getExerciseNotesMap()
  const names = new Map(listAccounts().map((a) => [a.id, accountName(a)]))
  const prefix = parkedAccountKey('')
  const ids = new Set()
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(prefix)) ids.add(k.slice(prefix.length))
  } catch { /* no storage */ }
  const out = []
  for (const id of ids) {
    if (id === userId) continue
    const theirs = parkedNotes(id)
    const keys = Object.keys(mine).filter((k) => mine[k] && theirs[k] === mine[k])
    if (keys.length) out.push({ id, name: names.get(id) || 'another account', keys })
  }
  return out
}

// Take those notes out of this account: the device's copy first, then the
// saved one. Online, a note is only removed if it still says exactly what was
// copied — anything edited since stays.
export async function removeCopiedNotes(userId, keys) {
  const mine = getExerciseNotesMap()
  const copied = {}
  for (const k of keys) if (k in mine) copied[k] = mine[k]
  const local = { ...mine }
  for (const k of Object.keys(copied)) delete local[k]
  saveExerciseNotesMap(local)
  const remote = await fetchRemoteExerciseNotes(userId)
  const cleaned = { ...remote }
  for (const [k, v] of Object.entries(copied)) if (cleaned[k] === v) delete cleaned[k]
  await upsertRemoteExerciseNotes(userId, cleaned)
}
