// Where you are in a split — the rotation — must never be lost to a sync.
// Pure merges, tested by scripts/test-rotation-sync.mjs.
//
// A split's rotation (pointer, lastAdvancedAt, advances) is written by the
// device you trained on: finishing a session moves it on. That write goes to
// localStorage first and the server second, in the background — and the server
// is what every page reads back. On a weak signal the server write could fail
// in silence, and the next load quietly put the rotation back where it was:
// Upper B finished, Upper B up again.
//
// Two guards, both answering "whose rotation is newer?" by the split's
// `updatedAt` (stamped by everything that moves the rotation — advanceProgram,
// setPointerToDay, the schedule switch):
//
//   - on WRITE, a stale write (a retry, or a slow request landing after a
//     newer one) keeps the server's newer rotation instead of rolling it back;
//   - on READ, this device's copy wins the rotation when it's newer than the
//     server's — the write that never arrived — and gets sent up.
//
// Only the rotation moves between copies. The days (the split itself) always
// come from the copy being written or read: a split edited on another device
// doesn't bump `updatedAt`, so trading whole programs by timestamp could throw
// those edits away.

const stamp = (p) => Number(p?.updatedAt) || 0

// `target` with `source`'s place in the rotation. The pointer follows the DAY
// it was on (by id), since the two copies' day lists can differ; failing that
// it stays in range.
export function withRotationFrom(target, source) {
  const n = target.days?.length || 0
  const onDay = source.days?.[source.pointer]?.id
  const byId = onDay ? target.days.findIndex((d) => d.id === onDay) : -1
  const pointer = byId !== -1 ? byId : n ? ((Number(source.pointer) || 0) % n + n) % n : 0
  return {
    ...target,
    pointer,
    lastAdvancedAt: source.lastAdvancedAt ?? null,
    advances: source.advances || [],
    updatedAt: Math.max(stamp(target), stamp(source)),
  }
}

// About to write `incoming` over `current` (the server's copy, or undefined):
// keep the server's rotation if it's the newer one.
export function guardWrite(incoming, current) {
  if (!current || stamp(current) <= stamp(incoming)) return incoming
  return withRotationFrom(incoming, current)
}

// The server's split list, with any rotation this device holds that's newer.
// Matches by program id only — a split this device never had stays as the
// server has it, and a local-only one isn't added (the local list can belong
// to another account on this device). Returns the SAME state object when
// nothing changed, so the caller knows whether to send it up.
export function reconcileRotations(remoteState, localState) {
  const local = new Map((localState?.programs || []).map((p) => [p.id, p]))
  let changed = false
  const programs = (remoteState?.programs || []).map((p) => {
    const mine = local.get(p.id)
    if (!mine || stamp(mine) <= stamp(p)) return p
    changed = true
    return withRotationFrom(p, mine)
  })
  return changed ? { ...remoteState, programs } : remoteState
}
