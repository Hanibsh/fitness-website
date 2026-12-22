// Splits made on this device that the server doesn't have yet.
//
// Every page reads the split list back from the server when it opens. Making a
// split saves it in the background and opens another page straight away, so
// that page's read used to beat the save: "That split couldn't be found", and
// on a dropped signal the save never went at all.
//
// So a new split waits here from the moment it's made until a save that
// includes it has landed. Every read of the list adds what's waiting
// (workoutRemote.loadProgramsState) and sends it up, so a save that failed is
// retried by the next page that opens.
//
// One entry per account. An entry: { program, after, makeActive } — `after` is
// the split a copy sits under. withUnsent and insertSplit are pure, tested by
// scripts/test-unsent-splits.mjs.

const PREFIX = 'leon_unsent_splits_'

export function unsentSplitsKey(userId) {
  return PREFIX + userId
}

export function readUnsent(userId) {
  try {
    const list = JSON.parse(localStorage.getItem(unsentSplitsKey(userId)))
    return Array.isArray(list) ? list.filter((e) => e?.program?.id) : []
  } catch {
    return []
  }
}

function writeUnsent(userId, list) {
  try {
    if (list.length) localStorage.setItem(unsentSplitsKey(userId), JSON.stringify(list))
    else localStorage.removeItem(unsentSplitsKey(userId))
  } catch { /* no storage: the save still goes up, it just isn't retried */ }
}

export function queueUnsent(userId, entry) {
  writeUnsent(userId, [...readUnsent(userId).filter((e) => e.program.id !== entry.program.id), entry])
}

// These reached the server (or were deleted), so nothing's waiting on them.
export function dropUnsent(userId, ids) {
  const list = readUnsent(userId)
  const left = list.filter((e) => !ids.includes(e.program.id))
  if (left.length !== list.length) writeUnsent(userId, left)
}

// Another split was made active since: a waiting one mustn't take that back.
export function clearUnsentActive(userId) {
  const list = readUnsent(userId)
  if (list.some((e) => e.makeActive)) writeUnsent(userId, list.map((e) => ({ ...e, makeActive: false })))
}

// The list with one new split in it: under `after` when that's there, else
// last. Active when asked, or when nothing else is.
export function insertSplit(state, { program, after = null, makeActive = false }) {
  if (state.programs.some((p) => p.id === program.id)) return state
  const at = after ? state.programs.findIndex((p) => p.id === after) : -1
  const programs = [...state.programs]
  programs.splice(at === -1 ? programs.length : at + 1, 0, program)
  return { ...state, programs, activeId: makeActive || !state.activeId ? program.id : state.activeId }
}

// The server's list plus the splits still waiting. `localState` is this
// device's list, which has any edit made since the split was. Returns the SAME
// state object when nothing was missing.
export function withUnsent(state, entries, localState) {
  return entries.reduce((s, entry) => {
    const local = localState?.programs?.find((p) => p.id === entry.program.id)
    return insertSplit(s, local ? { ...entry, program: local } : entry)
  }, state)
}
