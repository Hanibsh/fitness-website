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
// The days (the split itself) have their own stamp, `daysUpdatedAt`, set only
// by an actual edit to them (stampSplitEdit / markSplitEdited). `updatedAt`
// can't answer it: the rotation moves it too, so a device that only trained
// would look like it had the newest split. Whichever copy edited its days last
// keeps them; a copy with no `daysUpdatedAt` counts as never edited, so the
// copy being written or read keeps its days, as before.
//
// Why it matters: an edit made from the calendar saved here at once but went
// up 0.7 s later. Going back read the server's OLD days, saw this device's
// newer `updatedAt`, took only the rotation from here — and sent the old days
// back up, over the edit.

const stamp = (p) => Number(p?.updatedAt) || 0
const daysStamp = (p) => Number(p?.daysUpdatedAt) || 0
const splitContent = (p) => JSON.stringify([p?.name ?? null, p?.days ?? [], p?.schedule ?? null, p?.weekdays ?? null])

// `next` stamped as a split edit when its name, days or schedule differ from `prev`
// (the in-memory copy it was made from). Otherwise as it is.
export function stampSplitEdit(prev, next, now = Date.now()) {
  if (!prev || !next || (prev.days === next.days && prev.name === next.name && prev.schedule === next.schedule && prev.weekdays === next.weekdays)) return next
  return splitContent(prev) === splitContent(next) ? next : { ...next, daysUpdatedAt: now }
}

// Stamped as a split edit outright, for a caller that knows it changed the days.
export const markSplitEdited = (p, now = Date.now()) => (p ? { ...p, daysUpdatedAt: now } : p)

// `target` with `source`'s place in the rotation. The pointer follows the DAY
// it was on (by id), since the two copies' day lists can differ; failing that
// it stays in range.
export function withRotationFrom(target, source) {
  const n = target.days?.length || 0
  const onDay = source.days?.[source.pointer]?.id
  const byId = onDay ? target.days.findIndex((d) => d.id === onDay) : -1
  const pointer = byId !== -1 ? byId : n ? ((Number(source.pointer) || 0) % n + n) % n : 0
  const { trainToday: _t, restedOn: _r, ...rest } = target
  return {
    ...rest,
    ...(source.trainToday ? { trainToday: source.trainToday } : {}),
    ...(source.restedOn ? { restedOn: source.restedOn } : {}),
    pointer,
    lastAdvancedAt: source.lastAdvancedAt ?? null,
    advances: source.advances || [],
    updatedAt: Math.max(stamp(target), stamp(source)),
  }
}

// About to write `incoming` over `current` (the server's copy, or undefined):
// keep the server's rotation if it's the newer one, and its days if those are.
export function guardWrite(incoming, current) {
  if (!current) return incoming
  const rotationStale = stamp(current) > stamp(incoming)
  const daysStale = daysStamp(current) > daysStamp(incoming)
  if (!rotationStale && !daysStale) return incoming
  if (rotationStale && daysStale) return current
  // The server's newer days with this write's rotation, or the reverse.
  return daysStale ? withRotationFrom(current, incoming) : withRotationFrom(incoming, current)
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
    if (!mine) return p
    const rotationNewer = stamp(mine) > stamp(p)
    const daysNewer = daysStamp(mine) > daysStamp(p)
    if (!rotationNewer && !daysNewer) return p
    changed = true
    if (rotationNewer && daysNewer) return mine
    // This device's newer days with the server's rotation, or the reverse.
    return daysNewer ? withRotationFrom(mine, p) : withRotationFrom(p, mine)
  })
  return changed ? { ...remoteState, programs } : remoteState
}
