// Splits deleted on this device that the server may still have.
//
// The mirror of lib/unsentSplits.js. Deleting a split saves in the background
// and opens the list straight away, so the list's read used to beat the save
// and show the split again; an older save still on its way could even put it
// back for good.
//
// So a deleted split is remembered here, and every read and save of the list
// leaves it out (workoutRemote). It's forgotten once the server's list comes
// back without it and any save sent before the delete has had time to land.
//
// One list per account of { id, at }. A split your coach sent is never left
// out: they can send one again under the same id. withoutSplits is pure; all of
// it is tested by scripts/test-unsent-splits.mjs.

const PREFIX = 'leon_deleted_splits_'
const SETTLE_MS = 5 * 60 * 1000

export function deletedSplitsKey(userId) {
  return PREFIX + userId
}

export function readDeleted(userId) {
  try {
    const list = JSON.parse(localStorage.getItem(deletedSplitsKey(userId)))
    return Array.isArray(list) ? list.filter((e) => e?.id) : []
  } catch {
    return []
  }
}

function writeDeleted(userId, list) {
  try {
    if (list.length) localStorage.setItem(deletedSplitsKey(userId), JSON.stringify(list))
    else localStorage.removeItem(deletedSplitsKey(userId))
  } catch { /* no storage: the delete still goes up */ }
}

export function markDeleted(userId, id, at = Date.now()) {
  writeDeleted(userId, [...readDeleted(userId).filter((e) => e.id !== id), { id, at }])
}

// Forget the ones the server's list no longer has, and any a coach has sent.
export function settleDeleted(userId, serverPrograms, coachIds = [], now = Date.now()) {
  const list = readDeleted(userId)
  if (!list.length) return
  const onServer = new Set(serverPrograms.map((p) => p.id))
  const left = list.filter((e) => !coachIds.includes(e.id) && (onServer.has(e.id) || now - e.at < SETTLE_MS))
  if (left.length !== list.length) writeDeleted(userId, left)
}

// The list without these splits. If the active one goes, the next that isn't
// archived takes over. Returns the SAME state object when none were in it.
export function withoutSplits(state, ids) {
  const programs = state.programs.filter((p) => p.coach || !ids.includes(p.id))
  if (programs.length === state.programs.length) return state
  const next = programs.find((p) => !p.archived) || programs[0]
  const activeId = programs.some((p) => p.id === state.activeId) ? state.activeId : next?.id || null
  return { ...state, programs, activeId }
}

export function withoutDeleted(userId, state) {
  return withoutSplits(state, readDeleted(userId).map((e) => e.id))
}
