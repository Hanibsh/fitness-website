// What the in-progress draft IS — the predicates that decide whether a stored
// draft is a live session, debris from an abandoned tap, or an editing sitting
// someone walked away from.
//
// These lived inside WorkoutTracker while the logger was the only surface that
// could see the draft. The dashboard now offers "Continue / Start new", and the
// two have to reach the same verdict about the same draft: a dashboard that
// counts a leftover as live would invite you to continue a session the logger
// has already swept up. One module, one answer.

import { setHasWork } from './workoutStats'

function isSameDay(a, b) {
  const da = new Date(a), db = new Date(b)
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate()
}

export function draftHasWork(draft) {
  return (draft?.exercises || []).some((e) => (e.sets || []).some((s) => setHasWork(s, e.kind)))
}

// A program-tagged draft dated before today is a LEFTOVER: "Start session" was
// tapped and the workout was never finished on this device (usually because it
// was logged on another one). It has to be called out, because a program draft
// hides today's card — and the draft is per-device localStorage, so the phone
// can sit on last Tuesday's Upper A while the dashboard correctly says Lower A.
// `backdated` is the difference between a draft that ended up in the past and
// one that was OPENED there: the calendar's "Log this workout" on a day you
// missed. Same shape, opposite meaning — this one is exactly what was asked
// for, so it isn't debris and doesn't get told it's not today's session. Until
// the next day: what counts for it is when it was OPENED, not its date.
export function isStaleProgramDraft(draft, now = Date.now()) {
  if (!draft?.programId || draft.editingId) return false
  if (draft.backdated) return openedEarlier(draft, now)
  return !isSameDay(draft.date || draft.startedAt || now, now) && !draftIsLive(draft, now)
}

// A workout you're still IN isn't left over just because the date changed.
// Started at 23:30 and still going at 00:20, it used to flip to "Not today's"
// at midnight — ring and rest timer gone, a banner calling it unfinished. Live
// means touched recently: the session start or the latest logged set within
// LIVE_WINDOW_MS. It keeps the date it started on; this only decides whether
// it's treated as the session in progress.
export const LIVE_WINDOW_MS = 4 * 60 * 60 * 1000
export function lastActivityAt(draft) {
  let at = Number(draft?.sessionStartedAt) || 0
  for (const ex of draft?.exercises || []) {
    for (const s of ex.sets || []) if (s.completedAt > at) at = s.completedAt
  }
  return at || null
}
export function draftIsLive(draft, now = Date.now()) {
  const at = lastActivityAt(draft)
  return !!at && now - at >= 0 && now - at <= LIVE_WINDOW_MS
}

// `openedAt` is stamped when a draft is given a past date or brought back after
// being set aside; otherwise it was opened when it was started.
function openedEarlier(draft, now) {
  return !isSameDay(draft.openedAt || draft.startedAt || now, now) && !draftIsLive(draft, now)
}

// Any unfinished workout from an earlier day that isn't still live — split or
// not. A split one is called out by isStaleProgramDraft above (with its extra
// rules in the logger); this is the same question for a plain workout, which
// used to come back as "Past session" with no word that it was yesterday's,
// and soaked up whatever you added today under yesterday's date.
export function isStaleFreeDraft(draft, now = Date.now()) {
  if (!draft?.exercises?.length || draft.programId || draft.editingId) return false
  if (draft.backdated) return openedEarlier(draft, now)
  return !isSameDay(draft.date || draft.startedAt || now, now) && !draftIsLive(draft, now)
}

// An edit opened on an earlier day and never saved or cancelled. Editing is a
// MODE, not a workout: it takes over the whole editor and hides today's card,
// but it was only ever meant to last as long as the sitting. It's written to
// the same per-device draft slot as everything else, so an edit abandoned on
// the phone reopens as "Editing session" every visit from then on — the split's
// real plan unreachable behind it. `startedAt` is when the edit began (`date`
// belongs to the session being edited, which is naturally in the past).
export function isStaleEditDraft(draft) {
  if (!draft?.editingId) return false
  return !isSameDay(draft.startedAt || draft.date || Date.now(), Date.now())
}

// The logger's full answer to "is this draft left over, rather than the session
// in progress?" — the rules above plus the ones that need the active split.
//
// A split day started today IS today's session, whichever day it is (training
// another day than the rotation has up is an ordinary choice). It's left over
// when: dated before today and no longer live; from a split that's no longer
// active; or that same day was already completed today — the draft lives in
// THIS device's storage, so a session started here and finished on another
// device would otherwise sit here. Until the split loads (`program` null)
// there's nothing to compare against, so it's assumed current rather than
// flashing today's card over a live session.
export function isLeftoverDraft(d, { program = null, now = Date.now() } = {}) {
  if (!d) return false
  if (d.editingId) return isStaleEditDraft(d)
  if (d.backdated) return openedEarlier(d, now)
  if (!d.programId) return isStaleFreeDraft(d, now)
  if (!isSameDay(d.date || d.startedAt || now, now)) return !draftIsLive(d, now)
  if (!program) return false
  if (d.programId !== program.id) return true
  return (program.advances || []).some((a) => a.dayId === d.programDayId && isSameDay(a.date, now))
}

// What to do with a draft found in storage. An old one never stays in the log,
// where whatever you do next would land on top of it (Hani, 2026-12-25: an
// exercise from another day kept showing up in the workout being logged).
//
//   'keep'   the session in progress, or an edit opened today
//   'aside'  from an earlier day with sets in it: out of the log, offered back
//   'drop'   from an earlier day with nothing logged, or an edit walked away from
export function draftFate(draft, now = Date.now()) {
  if (!draft) return 'drop'
  if (draft.editingId) return isStaleEditDraft(draft) ? 'drop' : 'keep'
  if (!draft.exercises?.length) return openedEarlier(draft, now) ? 'drop' : 'keep'
  if (!isStaleProgramDraft(draft, now) && !isStaleFreeDraft(draft, now)) return 'keep'
  return draftHasWork(draft) ? 'aside' : 'drop'
}

// A set-aside draft picked up again: yours to finish today, on its own date.
export function resumeDraft(draft, now = Date.now()) {
  return { ...draft, openedAt: now, backdated: !!draft.backdated || !isSameDay(draft.date || draft.startedAt || now, now) }
}

function loggedSetCount(draft) {
  let n = 0
  for (const ex of draft.exercises || []) {
    for (const s of ex.sets || []) if (setHasWork(s, ex.kind)) n++
  }
  return n
}

// Is there a session worth continuing, and what should we say about it?
//
// Returns null, or a summary for the dashboard's in-progress strip. Anything the
// logger would throw away (draftFate) is not something to offer a Continue for.
//
// An edit opened TODAY is real work in the editor, so it counts — `isEdit` lets
// the caller word it as "editing a past workout" rather than "workout in
// progress", because Continue means something different for it.
export function liveDraft(draft) {
  if (!draft || !Array.isArray(draft.exercises) || !draft.exercises.length) return null
  const fate = draftFate(draft)
  if (fate === 'drop') return null
  return {
    name: (draft.name || '').trim(),
    exerciseCount: draft.exercises.length,
    setCount: loggedSetCount(draft),
    date: draft.date || draft.startedAt || Date.now(),
    startedAt: draft.sessionStartedAt || draft.startedAt || null,
    isEdit: !!draft.editingId,
    programId: draft.programId || null,
    stale: fate === 'aside',
  }
}
