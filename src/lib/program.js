// Training program + schedule.
//
// Pure, portable logic (same pattern as dashboard.js / workoutStats.js). A
// program is an ordered list of days that schedules one of two ways —
// `program.schedule`, chosen when it's made and switchable in the editor
// (scheduleMode below; a split from before the field reads 7 days as weekly):
//
//   - A FIXED WEEK is exactly 7 days, day 1 = Monday … day 7 =
//     Sunday (rest days are ordinary rest slots among the 7). The same day
//     always lands on the same weekday; missing a day never shifts anything.
//   - A ROTATION, any length (7 included): `pointer` is the index of the next
//     day up. Completing a day advances the pointer (mod the cycle length).
//     Training days WAIT for you — a missed day shifts the plan forward, it
//     never skips a workout — while rest days pass on their own, one per
//     elapsed calendar day (see effectiveRotation). The exception is a day you
//     marked off as an INJURY, which spends its slot rather than banking it:
//     the workout you couldn't do isn't owed to you, so nothing after it moves.
//   - TURNS: a rotation with `weekdays` on it. You train on those weekdays and
//     the workouts take turns on them, however many there are (6 workouts over
//     4 days a week). Missed ones wait, as in a rotation; the weekdays never
//     move (see turnWeekdays).
//
// Each training day lists planned exercises with a target set count + rep
// range that pre-fill the logger when you start the session.

import { createExercise, createSet, convertSet, getExerciseNote, saveExerciseNote, exerciseNoteKey, noteForRow } from './workoutStore'
import { getExercise } from './exerciseLibrary'
import { plannedExerciseDbId } from './planStats'
import { lateralityFor, usesBodyweight } from './movements'
import { canonicalExerciseId, newSupersetId, pruneSupersets, regroupSupersets, exerciseBlocks } from './workoutStats'
import { patternPhrase } from '../data/movementPatterns'
import { volumePreference, shapeById, SPLIT_REFRESH_WEEKS } from './generatorConfig'
import { cardioOf, retargetCardio, movementForCardio, loggedActivity } from './cardio'

export { plannedExerciseDbId }

function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

// Move an item within an array by delta, returning a new array. Shared by
// every reorderable list in the builder (routines, days, planned exercises).
export function moveInArray(arr, index, delta) {
  return moveItem(arr, index, index + delta)
}

// Move the item at `from` to position `to` — what a drag-and-drop lands as.
export function moveItem(arr, from, to) {
  if (from === to || from < 0 || from >= arr.length || to < 0 || to >= arr.length) return arr
  const next = arr.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

// ---- Factories -------------------------------------------------------------

// A planned exercise inside a training day. `exerciseId` links to the DB when
// picked from the library (null for custom), `sets` is the target count, and
// `repRange` is the double-progression target. `rirTarget` ({low, high,
// lastSetFailure?}, or null) is how close to failure the working sets should
// go, and whether the last one is a finisher taken to failure — set by the
// generator from training age and volume preference, editable in the split
// editor, shown read-only in the logger. Null on rows built before it existed,
// which read exactly as they always did.
//
// `unilateral` is the plan's opinion on left/right logging, for the movements
// the exercise DB leaves open (a dumbbell press works either way): true = log
// each limb, false = both limbs together, null = no opinion, follow the DB.
// Only ever read for 'both', non-bodyweight movements — a DB-fixed laterality
// can't be overridden by a plan, and bodyweight-loaded sets have no L/R shape.
// Null rather than false so splits built before this field read identically to
// a fresh row, with no migration.
// `slot` is what the row is there to DO, as opposed to what it currently says:
//
//   { pattern: 'vertical-pull', muscle: 'Lats', pinned: false, suggestedId: 'lat-pulldown-wide-grip' }
//
// A row with a slot prescribes a movement PATH and a target muscle; the
// exercise filling it is an implementation detail you can change without
// changing the plan. `pinned` means you have committed to this exact movement
// and don't want to be offered the path. `suggestedId` is the movement the
// generator would pick — it stays put even when the row is OPEN (exerciseId
// null, name reading "Any vertical pull"), because every planned-side
// calculation resolves through it, so an open slot still has honest volume and
// fatigue numbers instead of an estimate. See plannedExerciseDbId.
//
// Null on every hand-built row and on every split written before this existed,
// and null reads exactly as the app read before — nothing migrates.
//
// A cardio row carries `cardio` instead of a rep target: the activity, its
// machine settings and how much per session (see lib/cardio.js). Its `sets` is
// the logger's interval count, which starts at one. `noteFor` is the activity
// its `note` was written for (see cardioNote in workoutStore.js); rows from
// before notes were per duration don't have it.
//
// `warmupSets` is how many warm-up sets come before the working `sets` (Hani,
// 2026-11-16): the generator plans them, the logger opens the day with them as
// W rows, and deleting or adding one in a workout saves back here (splitSync).
// They are never working volume — every count of sets, caps and volume reads
// `sets` alone. Absent on hand-built rows and on everything written before it
// existed, and absent means what it always meant: the logger replays whatever
// warm-ups you logged last time and the plan has no opinion.
export function createPlannedExercise(name, opts = {}) {
  const { exerciseId = null, kind = 'strength', sets = 3, repRange = { low: 6, high: 10 }, rirTarget = null, note = '', unilateral = null, slot = null, cardio = null, warmupSets = null } = opts
  const row = { id: newId(), exerciseId, name: name.trim().slice(0, 60), kind, sets: Math.max(1, sets), repRange, rirTarget, note, unilateral, slot }
  if (kind === 'cardio') {
    const prescription = cardio || cardioOf({ name })
    if (prescription) row.cardio = prescription
    if (loggedActivity(row)) row.noteFor = loggedActivity(row)
  } else if (Number.isFinite(warmupSets)) {
    row.warmupSets = clampWarmups(warmupSets)
  }
  return row
}

// The warm-up count a plan row asks for, or null when it has no opinion.
export const MAX_WARMUP_SETS = 10
function clampWarmups(n) {
  return Math.max(0, Math.min(MAX_WARMUP_SETS, Math.round(Number(n) || 0)))
}
// "2 warm-ups", or null for none / no opinion — the read-only rows' wording.
export function warmupLabel(pe) {
  const n = plannedWarmups(pe)
  return n ? `${n} warm-up${n === 1 ? '' : 's'}` : null
}
export function plannedWarmups(pe) {
  if (!pe || pe.kind === 'cardio' || pe.warmupSets === '' || pe.warmupSets == null) return null
  return Number.isFinite(Number(pe.warmupSets)) ? clampWarmups(pe.warmupSets) : null
}

// A day with something to do in it. A training day always counts — an empty
// one is still a session waiting for exercises — and a rest day counts once it
// holds cardio. Rest days stay rest days either way: their cardio is optional
// and never holds up the rest of the split.
export function hasPlannedWork(day) {
  if (!day) return false
  return day.kind !== 'rest' || (day.exercises || []).length > 0
}

// "1–2 RIR", "1–2 RIR, last set to failure", "Last set to failure", or ''
// when there's no target at all.
export function rirLabel(t) {
  if (!t) return ''
  const hasRange = t.low !== '' && t.low != null
  const high = t.high === '' || t.high == null ? t.low : t.high
  const range = hasRange ? (Number(high) > Number(t.low) ? `${t.low}–${high} RIR` : `${t.low} RIR`) : ''
  if (!t.lastSetFailure) return range
  return range ? `${range}, last set to failure` : 'Last set to failure'
}

// The same said without the jargon, for the user version of Build me a split
// (SplitWizard): how hard every set of a split is, in one line, from the
// rows' own targets. Null when none has one.
export function effortLine(program) {
  const targets = (program?.days || []).flatMap((d) => d.exercises || [])
    .filter((e) => e.kind !== 'cardio' && e.rirTarget)
    .flatMap(({ rirTarget: { low, high } }) => [low, high])
    .filter((n) => n !== '' && n != null && Number.isFinite(Number(n))).map(Number)
  if (!targets.length) return null
  const low = Math.min(...targets)
  const high = Math.max(...targets)
  if (!high) return 'End each set when you can’t do another rep.'
  return `End each set when you could still do ${low === high ? low : `${low}–${high}`} more rep${high === 1 ? '' : 's'}.`
}

// "2 sets of 6–10", in words.
export function setsText(pe) {
  const sets = Number(pe?.sets) || 0
  const { low, high } = pe?.repRange || {}
  const reps = [...new Set([low, high].filter((n) => n !== '' && n != null))].join('–')
  return `${sets} set${sets === 1 ? '' : 's'}${reps ? ` of ${reps}` : ''}`
}

// How often a split trains, in words: days a week when its cycle is whole weeks.
export function frequencyText(program) {
  const total = program.days.length
  const train = program.days.filter((d) => d.kind !== 'rest').length
  const weekly = (train * 7) / total
  if (Number.isInteger(weekly)) return `${weekly} day${weekly === 1 ? '' : 's'} a week`
  return `${train} workouts every ${total} days`
}

// Is this row waiting for you to choose a movement?
export function isOpenSlot(pe) {
  return !!pe?.slot && !pe.exerciseId
}



export function createDay(kind = 'train', name = '') {
  return {
    id: newId(),
    kind,
    name: name || (kind === 'rest' ? 'Rest' : 'Training day'),
    exercises: [],
  }
}

export function emptyProgram(name = 'My split') {
  const now = Date.now()
  return { id: newId(), name, days: [], pointer: 0, createdAt: now, updatedAt: now }
}

// ---- Editing --------------------------------------------------------------
//
// Every mutator below takes a program and returns a NEW one — nothing is
// persisted here, the caller hands the result to saveProgram. They live in this
// module rather than in a page because the split UI is split across two pages
// (the overview edits days, the day page edits exercises) and both need them.

// Keep the "up next" pointer within the (possibly changed) day list.
function clampPointer(p) {
  const pointer = p.days.length ? p.pointer % p.days.length : 0
  return pointer === p.pointer ? p : { ...p, pointer }
}

// Apply a change to one day, leaving the rest of the program alone.
function withDay(program, dayId, fn) {
  return { ...program, days: program.days.map((d) => (d.id === dayId ? fn(d) : d)) }
}

// Apply a change to one exercise within one day.
function withExercise(program, dayId, exId, fn) {
  return withDay(program, dayId, (d) => ({ ...d, exercises: d.exercises.map((e) => (e.id === exId ? fn(e) : e)) }))
}

// The hard-set cap per day this split was generated with, or null for a split
// built by hand (or before settings were stored) — those have no cap to keep.
export function splitSetCap(program) {
  return program?.settings?.volume ? volumePreference(program.settings.volume).setCap : null
}

// A generated split that has run its course: how many weeks it's been going and
// what it brought up, so the wizard can say so before the next one is built.
// Null while it's younger than SPLIT_REFRESH_WEEKS — and always for a split built
// by hand or duplicated (no settings), which never came with a shelf life.
//
// `focus` is null rather than [] when the split predates storing it: "we don't
// know" must not read as "it was balanced". `shape` is the template, or null.
export function splitRefresh(program, { now = Date.now() } = {}) {
  const settings = program?.settings
  const created = program?.createdAt
  if (!settings || !Number.isFinite(created)) return null
  const weeks = Math.floor((now - created) / (7 * 864e5))
  if (weeks < SPLIT_REFRESH_WEEKS) return null
  return {
    weeks,
    focus: Array.isArray(settings.focus) ? [...settings.focus] : null,
    shape: shapeById(settings.shape),
  }
}

export function setProgramName(program, name) {
  return { ...program, name: name.slice(0, 60) }
}

// Takes an already-created day (createDay) rather than a kind, so the caller
// holds its id and can navigate straight into it.
export function appendDay(program, day) {
  return { ...program, days: [...program.days, day] }
}

export function removeDay(program, dayId) {
  return clampPointer({ ...program, days: program.days.filter((d) => d.id !== dayId) })
}

export function moveDay(program, index, delta) {
  return clampPointer({ ...program, days: moveInArray(program.days, index, delta) })
}

// From and to are places in the list (shownDays).
export function moveDayTo(program, from, to) {
  if (turnWeekdays(program)) {
    // The list is in week order; workouts and rest days each keep their slots.
    const moved = moveItem(shownDays(program), from, to)
    const next = { rest: moved.filter((d) => d.kind === 'rest'), train: moved.filter((d) => d.kind !== 'rest') }
    const days = program.days.map((d, i) => (i < moved.length ? next[d.kind === 'rest' ? 'rest' : 'train'].shift() : d))
    return clampPointer({ ...program, days })
  }
  return clampPointer({ ...program, days: moveItem(program.days, from, to) })
}

// A day with fresh ids throughout — the day, every row, its superset pairings
// (still paired, under new ids) — so the same day can be dropped into more than
// one split, or twice into one, without two rows sharing an id. A copy is its
// own day: it never joins the pair (`twin`, below) its original belongs to.
export function copyDay(day) {
  const pairs = new Map()
  const pair = (id) => {
    if (!id) return id
    if (!pairs.has(id)) pairs.set(id, newSupersetId())
    return pairs.get(id)
  }
  const { twin: _twin, ...rest } = day
  return {
    ...rest,
    id: newId(),
    exercises: (day.exercises || []).map((e) => ({ ...e, id: newId(), supersetId: pair(e.supersetId) })),
  }
}

// ---- Versions that come round twice ------------------------------------------
//
// A long Upper/Lower rotation (generator.js buildProgram, 3 versions) holds
// each day twice: U1 L1 R U2 L2 R R U3 L3 R U1 L1 R R … The two copies are
// separate days — their own ids, so the rotation, the log and split sync work
// on them like any day — linked by `day.twin` (same value on both) and, row
// by row, `row.twin`. They're one workout, so whatever changes on one copy is
// made on the other: call this wherever a split is edited, with the split
// before and after the edit.
//
// The second turns are never listed: once the days are over you start again, so
// every list shows each workout once (shownDays). They're there so the rests
// keep their rhythm, 4 workouts to 3 rests every week.

// Where the second turns start, or -1 for a split without them. A workout of its
// own past that point means the list can't stop there, so it counts as without.
function repeatStart(days) {
  const seen = new Set()
  const at = (days || []).findIndex((d) => {
    if (d.kind === 'rest' || !d.twin) return false
    if (seen.has(d.twin)) return true
    seen.add(d.twin)
    return false
  })
  return at !== -1 && days.slice(at).every((d) => d.kind === 'rest' || seen.has(d.twin)) ? at : -1
}

export const hasRepeats = (program) => repeatStart(program?.days) !== -1

// The days a list of this split shows, each workout once. Always the first days
// of `program.days`, so a position in this list is a position in the split —
// except where workouts take turns on fixed weekdays: those come in week order,
// the rest days between the workouts, however they're stored (moveDayTo knows).
export function shownDays(program) {
  const days = program?.days || []
  const at = repeatStart(days)
  const listed = at === -1 ? days : days.slice(0, at)
  const turns = turnWeekdays(program)
  return turns ? inWeekOrder(listed, turns) : listed
}

// The first week from Monday, a rest day on each weekday off, then the workouts
// it had no room for.
function inWeekOrder(days, turns) {
  const rests = days.filter((d) => d.kind === 'rest')
  const workouts = days.filter((d) => d.kind !== 'rest')
  const week = [0, 1, 2, 3, 4, 5, 6].map((w) => (turns.includes(w) ? workouts : rests).shift()).filter(Boolean)
  return [...week, ...workouts, ...rests]
}

// The listed day that stands for `day`: itself, or the first turn of a repeat.
// Later rests stand in turn for the listed ones.
export function shownDay(program, day) {
  if (!day) return null
  const shown = shownDays(program)
  if (shown.length === program.days.length || shown.some((d) => d.id === day.id)) return day
  if (day.kind !== 'rest') return shown.find((d) => d.twin === day.twin) || day
  const rests = shown.filter((d) => d.kind === 'rest')
  const nth = program.days.filter((d) => d.kind === 'rest').findIndex((d) => d.id === day.id)
  return rests.length ? rests[nth % rests.length] : day
}

// "Fixed week · 4 training days", "5-day rotation · 3 training days", or
// "6 workouts · 4 days a week" where they take turns over more than a week.
export function splitShapeLabel(program) {
  const total = program.days.length
  if (!total) return 'Empty — add days'
  const turns = turnWeekdays(program)
  if (turns) {
    const workouts = shownDays(program).filter((d) => d.kind !== 'rest').length
    return `${workouts} workout${workouts === 1 ? '' : 's'} · ${turns.map((w) => WEEKDAY_SHORT[w]).join(', ')}`
  }
  const train = program.days.filter((d) => d.kind !== 'rest').length
  if (hasRepeats(program)) {
    const workouts = shownDays(program).filter((d) => d.kind !== 'rest').length
    return `${workouts} workouts · ${Math.round((train * 7) / total)} days a week`
  }
  const days = `${train} training day${train !== 1 ? 's' : ''}`
  return scheduleMode(program) === 'weekly' ? `Fixed week · ${days}` : `${total}-day rotation · ${days}`
}

export function syncTwins(prev, next) {
  if (!next?.days?.some((d) => d.twin)) return next
  // The schedule switch lays the days out itself (toFixedWeek, toTurns, toRotation).
  if (prev && (prev.schedule !== next.schedule || prev.weekdays !== next.weekdays)) return next
  return syncRepeats(prev, syncContent(prev, next))
}

// What was edited on the listed days, carried to the second turns:
//   a rest day's cardio     → the later rests it stands for
//   two workouts swapped    → the second turns run in the new order too
//   anything else (a rest moved, a day added or removed) → the second turns go,
//     and the rotation is exactly the days on the list
function syncRepeats(prev, next) {
  const at = repeatStart(prev?.days)
  if (at === -1 || prev.days === next.days) return next
  const before = prev.days.slice(0, at)
  const repeats = new Set(prev.days.slice(at).map((d) => d.id))
  const list = next.days.filter((d) => !repeats.has(d.id))
  const later = next.days.filter((d) => repeats.has(d.id))

  const ids = new Set(before.map((d) => d.id))
  const sameSlots =
    later.length === repeats.size &&
    list.length === before.length &&
    list.every((d, i) => ids.has(d.id) && d.kind === before[i].kind)
  if (!sameSlots) return withoutRepeats(prev, next, list)

  let days = [...list, ...later]
  if (list.some((d, i) => d.id !== before[i].id)) {
    const order = list.filter((d) => d.kind !== 'rest').map((d) => later.find((x) => x.twin === d.twin))
    let k = 0
    const reordered = later.map((d) => (d.kind === 'rest' ? d : order[k++ % order.length]))
    if (reordered.some((d) => !d)) return withoutRepeats(prev, next, list)
    days = [...list, ...reordered]
  }

  const old = new Map(prev.days.map((d) => [d.id, d]))
  const rests = days.filter((d) => d.kind === 'rest')
  const n = list.filter((d) => d.kind === 'rest').length
  const source = new Map() // position among the listed rests → the one that changed
  rests.forEach((d, i) => {
    const was = old.get(d.id)
    if (was && was !== d && !source.has(i % n) && twinContent(was) !== twinContent(d)) source.set(i % n, d)
  })
  if (source.size) {
    const place = new Map(rests.map((d, i) => [d.id, i % n]))
    days = days.map((d) => {
      const src = source.get(place.get(d.id))
      if (!src || src === d) return d
      return { ...src, id: d.id, exercises: (src.exercises || []).map((e, i) => ({ ...e, id: d.exercises?.[i]?.id || newId() })) }
    })
  }
  return { ...next, days }
}

// A day with no second turn any more.
function withoutTwin(day) {
  if (!day.twin) return day
  const plain = ({ twin: _twin, ...x }) => x
  return { ...plain(day), exercises: (day.exercises || []).map(plain) }
}

// `next` as just the days in `list`: no second turns, nothing marked as having
// one. Its place in the rotation, and the days it has been through, move to the
// listed day that stood for each.
function withoutRepeats(prev, next, list) {
  const standIn = new Map(prev.days.map((d) => [d.id, shownDay(prev, d).id]))
  // The day that was up, wherever it is now; if it's the one that was removed,
  // whatever took its place.
  const up = standIn.get(prev.days[safeIndex(prev)]?.id)
  const at = list.findIndex((d) => d.id === up)
  const pointer = at !== -1 ? at : Math.max(0, prev.days.findIndex((d) => d.id === up)) % Math.max(1, list.length)
  return {
    ...next,
    days: list.map(withoutTwin),
    pointer,
    ...(next.advances ? { advances: next.advances.map((a) => ({ ...a, dayId: standIn.get(a.dayId) || a.dayId })) } : {}),
  }
}

// The two turns of each workout, made the same again.
function syncContent(prev, next) {
  const before = new Map((prev?.days || []).map((d) => [d.id, d]))
  const source = new Map() // twin → the copy that changed
  for (const d of next.days) {
    if (!d.twin || source.has(d.twin)) continue
    const old = before.get(d.id)
    if (old && old !== d && twinContent(old) !== twinContent(d)) source.set(d.twin, d)
  }
  if (!source.size) return next
  return {
    ...next,
    days: next.days.map((d) => {
      const src = d.twin ? source.get(d.twin) : null
      return src && src !== d ? mirrorTwin(src, d) : d
    }),
  }
}

// What two copies share: everything but their ids (and the superset ids,
// which are per copy).
function twinContent(day) {
  const { id: _id, twin: _twin, exercises, ...rest } = day
  return JSON.stringify({
    ...rest,
    exercises: (exercises || []).map(({ id: _rid, twin: _rtwin, supersetId, ...e }) => ({ ...e, paired: !!supersetId })),
  })
}

// `dst` made to match `src`, keeping dst's own day id and — matched by the
// row's twin key — its row ids, so a session logged on dst still finds its rows.
function mirrorTwin(src, dst) {
  const key = (e) => e.twin || e.id
  const mine = new Map((dst.exercises || []).map((e) => [key(e), e]))
  const pairs = new Map()
  for (const e of src.exercises || []) {
    const m = mine.get(key(e))
    if (e.supersetId && m?.supersetId && !pairs.has(e.supersetId)) pairs.set(e.supersetId, m.supersetId)
  }
  const pair = (id) => {
    if (!id) return id
    if (!pairs.has(id)) pairs.set(id, newSupersetId())
    return pairs.get(id)
  }
  return {
    ...src,
    id: dst.id,
    twin: dst.twin,
    exercises: (src.exercises || []).map((e) => ({
      ...e,
      id: mine.get(key(e))?.id || newId(),
      twin: key(e),
      supersetId: pair(e.supersetId),
    })),
  }
}

// Put `day` in slot `index`, replacing what's there — how a day lands on one
// weekday of a fixed week, which has exactly seven slots to fill.
export function placeDay(program, index, day) {
  if (index < 0 || index >= program.days.length) return program
  return clampPointer({ ...program, days: program.days.map((d, i) => (i === index ? day : d)) })
}

export function setDayName(program, dayId, name) {
  return withDay(program, dayId, (d) => ({ ...d, name: name.slice(0, 40) }))
}

// A note on the whole day ("Go heavy today"), shown at the top of the logger
// when that day's session starts. Optional; absent on every older day.
export const DAY_NOTE_MAX = 300
export function setDayNote(program, dayId, note) {
  return withDay(program, dayId, (d) => ({ ...d, note: note.slice(0, DAY_NOTE_MAX) }))
}

// `sharedNotes: false` is for a split that isn't yours (a client's): its rows
// keep their own notes and never read the per-movement store, which is yours.
export function addExercise(program, dayId, { name, category, exerciseId }, { sharedNotes = true } = {}) {
  const cardio = category === 'Cardio'
  const planned = createPlannedExercise(name, {
    exerciseId,
    kind: cardio ? 'cardio' : 'strength',
    // A cardio row's "sets" are intervals, and it has no rep target.
    ...(cardio ? { sets: 1, repRange: null } : {}),
  })
  // Whatever this movement's note already says, wherever it was written —
  // notes belong to the movement, not to the slot.
  if (sharedNotes) planned.note = getExerciseNote(planned)
  return withDay(program, dayId, (d) => ({ ...d, exercises: [...d.exercises, planned] }))
}

export function removeExercise(program, dayId, exId) {
  return withDay(program, dayId, (d) => ({ ...d, exercises: pruneSupersets(d.exercises.filter((e) => e.id !== exId)) }))
}

// Reorder by BLOCK: a contiguous superset group moves as one unit, exactly like
// the logger — nudging any member moves the whole pair.
export function moveExercise(program, dayId, exId, delta) {
  return withDay(program, dayId, (d) => {
    const blocks = exerciseBlocks(d.exercises)
    const from = blocks.findIndex((b) => b.some((e) => e.id === exId))
    if (from === -1 || from + delta < 0 || from + delta >= blocks.length) return d
    return { ...d, exercises: moveInArray(blocks, from, delta).flat() }
  })
}

// The drag-and-drop form: block `from` lands at block `to` (indexes into
// exerciseBlocks, so a superset still moves whole).
export function moveExerciseBlockTo(program, dayId, from, to) {
  return withDay(program, dayId, (d) => ({ ...d, exercises: moveItem(exerciseBlocks(d.exercises), from, to).flat() }))
}

// ---- Where a day's cardio falls ------------------------------------------------
// Cardio's place in a day is its POSITION, nothing more: before the lifts,
// between them or after, wherever the row sits. Position is what export, import
// and the finish-time split sync already carry. This names the rows ahead of
// the first lift (the warm-up walk) — the rest clock ignores those. A day with
// no lifts has no "before".
export function cardioBeforeIds(exercises) {
  const ids = new Set()
  const list = exercises || []
  if (!list.some((e) => e.kind !== 'cardio')) return ids
  for (const e of list) {
    if (e.kind !== 'cardio') break
    ids.add(e.id)
  }
  return ids
}

export function setExerciseSets(program, dayId, exId, value) {
  const sets = value === '' ? '' : Math.max(1, Math.min(20, parseInt(value, 10) || 1))
  return withExercise(program, dayId, exId, (e) => ({ ...e, sets }))
}

// '' while the field is being typed into, like the set count; plannedWarmups
// reads it as no opinion until a number lands.
export function setExerciseWarmups(program, dayId, exId, value) {
  const warmupSets = value === '' ? '' : clampWarmups(parseInt(value, 10) || 0)
  return withExercise(program, dayId, exId, (e) => ({ ...e, warmupSets }))
}

export function setExerciseRep(program, dayId, exId, field, value) {
  const n = value === '' ? '' : Math.max(1, Math.min(50, parseInt(value, 10) || 0))
  return withExercise(program, dayId, exId, (e) => ({ ...e, repRange: { ...(e.repRange || { low: 6, high: 10 }), [field]: n } }))
}

// A row with no effort target yet starts from the one value typed, on both ends.
// Clearing both ends removes the target rather than leaving an empty shell.
export function setExerciseRir(program, dayId, exId, field, value) {
  const n = value === '' ? '' : Math.max(0, Math.min(10, parseInt(value, 10) || 0))
  return withExercise(program, dayId, exId, (e) => {
    const next = { ...(e.rirTarget || { low: n, high: n }), [field]: n }
    return { ...e, rirTarget: next.low === '' && next.high === '' && !next.lastSetFailure ? null : next }
  })
}

// The finisher: take this movement's last set to failure, or don't.
export function setExerciseLastSetFailure(program, dayId, exId, on) {
  return withExercise(program, dayId, exId, (e) => {
    const next = { ...(e.rirTarget || { low: '', high: '' }), lastSetFailure: !!on }
    if (!on) delete next.lastSetFailure
    return { ...e, rirTarget: next.low === '' && next.high === '' && !next.lastSetFailure ? null : next }
  })
}

// Whether this movement is logged one limb at a time. Two-state, not tri-: for a
// movement the DB leaves open, "no opinion" and "bilateral" look the same in the
// logger, so a third state would have nothing to say. Toggling just makes the
// row explicit — which is what a session syncing back writes anyway.
export function toggleExerciseUnilateral(program, dayId, exId, { sharedNotes = true } = {}) {
  return withExercise(program, dayId, exId, (e) => {
    const next = { ...e, unilateral: !e.unilateral }
    // Notes are keyed by laterality too, so flipping the form flips which note
    // this row is showing. Read the new one rather than carrying the old text
    // across — carrying it would copy a one-arm cue onto the bilateral form
    // (or the reverse) the moment the field next blurs. A row that keeps its
    // own note (sharedNotes: false) just keeps it.
    return sharedNotes ? { ...next, note: getExerciseNote(next) } : next
  })
}

// A note belongs to the MOVEMENT, not to this slot: writing one here writes it
// everywhere that movement appears. The shared store is the source of truth
// (that's what other splits and the logger read); the copy on each planned row
// is kept in step so this split renders right away without a reload.
export function setExerciseNote(program, dayId, exId, note) {
  const target = program.days.find((d) => d.id === dayId)?.exercises.find((e) => e.id === exId)
  if (!target) return program
  // An OPEN slot has no movement yet, so there is nothing for a movement-scoped
  // note to belong to. Writing one to the shared store would file it under the
  // pattern phrase and then show it on every future "any vertical pull" — so it
  // stays on the row until the slot is filled.
  if (!isOpenSlot(target)) saveExerciseNote(target, note)
  const trimmed = note.slice(0, 300)
  const key = exerciseNoteKey(target)
  // Cardio goes by its key alone: a walk and an incline walk of the same length
  // are one note, a 5 and a 40 minute walk two. No key yet = this row only.
  const cardio = target.kind === 'cardio' && loggedActivity(target)
  const sharesNote = (e) =>
    cardio ? e.id === target.id || (!!key && e.kind === 'cardio' && exerciseNoteKey(e) === key) : matchesPlanned(target, e) && exerciseNoteKey(e) === key
  return {
    ...program,
    days: program.days.map((d) => ({
      ...d,
      // Same movement AND same form: the one-arm row and the bilateral row of a
      // movement that can be logged either way hold two different notes, so
      // writing one must not overwrite the other's copy.
      exercises: d.exercises.map((e) =>
        sharesNote(e) ? { ...e, note: trimmed, ...(cardio ? { noteFor: cardio } : {}) } : e
      ),
    })),
  }
}

// A note that belongs to this ROW only — for a split that isn't yours (a
// client's), where writing to the shared per-movement store would put your
// client's cue on every split of your own that has the movement.
export function setRowNote(program, dayId, exId, note) {
  return withExercise(program, dayId, exId, (e) => ({ ...e, note: note.slice(0, 300) }))
}

// Swap a planned exercise's identity (name/DB link/kind) in place — sets, rep
// target and note all stay as planned, only WHAT you're doing changes.
// `pattern` is the movement path of what you picked, when the caller knows it.
// A pick from inside the slot's own path leaves the slot alone; a pick from
// somewhere else RE-POINTS the slot rather than letting it keep claiming a path
// the row no longer follows — a slot that says "vertical pull" above a leg curl
// is worse than no slot at all.
export function substituteExercise(program, dayId, exId, { name, category, exerciseId, pattern }) {
  return withExercise(program, dayId, exId, (e) => {
    const slot = e.slot && pattern && pattern !== e.slot.pattern ? { ...e.slot, pattern } : e.slot
    const kind = category === 'Cardio' ? 'cardio' : 'strength'
    const next = { ...e, name: name.trim().slice(0, 60), exerciseId, kind, slot }
    return withKindFields(next, e)
  })
}

// What a row needs once its movement changes kind, or stays cardio on a new
// machine: a cardio row's activity follows its movement (keeping how much per
// session), and a row that turns into a lift gets a rep target back.
export function withKindFields(next, prev) {
  if (next.kind === 'cardio') {
    const cardio = retargetCardio(prev.cardio || cardioOf(prev), next.name)
    const { cardio: _old, ...rest } = next
    // The note stays on the row but keeps saying what it was written for, so a
    // walk's note doesn't show up on the bike you swapped it for.
    const noteFor = prev.noteFor || (prev.kind === 'cardio' && loggedActivity(prev)) || 'lift'
    return { ...rest, supersetId: null, noteFor, ...(cardio ? { cardio } : {}) }
  }
  if (!next.cardio && next.repRange) return next
  const { cardio: _gone, ...rest } = next
  return { ...rest, repRange: rest.repRange || { low: 6, high: 10 } }
}

// A cardio row's prescription, replaced whole. The name follows the activity
// where the activity has a name of its own for the setting — a walk on an
// incline is an Incline Walk, back to Walking at 0%.
//
// Changing how much to do changes which note the row shows (they're per planned
// amount). A length that already has a note shows that one; otherwise the row
// brings its own along, so going from 40 to 45 minutes doesn't lose it.
export function setExerciseCardio(program, dayId, exId, cardio, { sharedNotes = true } = {}) {
  return withExercise(program, dayId, exId, (e) => {
    const next = { ...e, cardio, name: movementForCardio(cardio.activity, cardio.params) || e.name }
    if (!sharedNotes || exerciseNoteKey(next) === exerciseNoteKey(e)) return next
    const carried = { ...next, note: noteForRow(e), noteFor: loggedActivity(next) }
    const note = noteForRow(carried)
    if (note) saveExerciseNote(carried, note)
    return { ...carried, note }
  })
}

// Commit this row to the movement it currently names, or hand it back to its
// path. Unpinning CLEARS the movement (the row reads "Any vertical pull" again)
// but keeps it as the slot's suggestion, so the numbers don't move and the
// picker still opens on it.
export function setSlotPinned(program, dayId, exId, pinned) {
  return withExercise(program, dayId, exId, (e) => {
    if (!e.slot) return e
    // Nothing to pin to, and nothing to un-pin from: a row with no movement is
    // already as open as it gets.
    if (!e.exerciseId) return e
    if (pinned) return { ...e, slot: { ...e.slot, pinned: true } }
    const suggestedId = e.exerciseId || e.slot.suggestedId || null
    return {
      ...e,
      exerciseId: null,
      name: patternPhrase(e.slot.pattern),
      slot: { ...e.slot, pinned: false, suggestedId },
    }
  })
}

// Same superset model as the logger: partners share a supersetId, groups are
// pulled contiguous on pairing, lone leftovers are pruned back to standalone.
export function pairSuperset(program, dayId, exId, targetId) {
  return withDay(program, dayId, (d) => {
    const a = d.exercises.find((e) => e.id === exId)
    const b = d.exercises.find((e) => e.id === targetId)
    if (!a || !b || a.kind === 'cardio' || b.kind === 'cardio') return d
    const groupId = b.supersetId || a.supersetId || newSupersetId()
    const exercises = d.exercises.map((e) => (e.id === exId || e.id === targetId ? { ...e, supersetId: groupId } : e))
    return { ...d, exercises: regroupSupersets(pruneSupersets(exercises)) }
  })
}

export function unpairSuperset(program, dayId, exId) {
  return withDay(program, dayId, (d) => ({
    ...d,
    exercises: pruneSupersets(d.exercises.map((e) => (e.id === exId ? { ...e, supersetId: null } : e))),
  }))
}

// ---- Scheduling ------------------------------------------------------------

const DAY_MS = 86400000
export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

// How this program schedules. `program.schedule` ('weekly' | 'rotating') is
// the user's choice, set when a split is made and by the Fixed week | Rotation
// switch (toFixedWeek / toRotation). A fixed week still needs exactly 7 days —
// one with a day added or removed runs as a rotation until it's 7 again.
// Splits from before the field existed keep the old rule: 7 days ⇒ weekly.
export function scheduleMode(program) {
  const seven = program?.days?.length === 7
  if (program?.schedule === 'rotating') return 'rotating'
  return seven ? 'weekly' : 'rotating'
}

// A fixed week that has lost (or gained) a day: chosen weekly, running as a
// rotation until it's back to 7.
export function brokenFixedWeek(program) {
  return program?.schedule === 'weekly' && program.days.length !== 7
}

// Rotation → fixed week. The training days land on `weekdays` (Mon=0 … Sun=6,
// one per training day) in their rotation order; the gaps are filled with the
// rotation's own rest days — so one holding cardio keeps it — then fresh ones.
// Both are walked from the first training day on, so a rest day that followed
// Upper in the rotation lands in the first gap after Upper in the week.
// Returns { program, droppedCardio }: how many rest days holding cardio found
// no gap. Null when the counts don't match.
export function toFixedWeek(program, weekdays) {
  const list = shownDays(program)
  const training = list.filter((d) => d.kind !== 'rest')
  const picked = cleanWeekdays(weekdays)
  if (picked.length !== training.length) return null
  const { fill, dropped } = restsForGaps(list, picked)
  const days = []
  let t = 0
  for (let wd = 0; wd < 7; wd++) days.push(picked.includes(wd) ? withoutTwin(training[t++]) : fill.get(wd))
  return { program: { ...withoutTurns(program), days, schedule: 'weekly', pointer: 0, updatedAt: Date.now() }, droppedCardio: dropped.length }
}

const cleanWeekdays = (weekdays) =>
  [...new Set(weekdays)].filter((w) => Number.isInteger(w) && w >= 0 && w <= 6).sort((a, b) => a - b)

// The split's rest days laid on the weekdays that aren't picked, new ones where
// it runs out: { fill: Map weekday → rest day, dropped }, the ones with cardio that
// found no weekday.
function restsForGaps(list, picked) {
  // The rotation's rest days, in order from its first training day.
  const start = Math.max(0, list.findIndex((d) => d.kind !== 'rest'))
  const rests = [...list.slice(start), ...list.slice(0, start)].filter((d) => d.kind === 'rest')
  // Rest days with cardio first, so they're the ones that find a gap.
  const pool = [...rests.filter((d) => d.exercises?.length), ...rests.filter((d) => !d.exercises?.length)]
  const gapDays = [0, 1, 2, 3, 4, 5, 6]
    .map((i) => ((picked[0] ?? 0) + 1 + i) % 7)
    .filter((wd) => !picked.includes(wd))
  const kept = new Set(pool.slice(0, gapDays.length))
  const reused = rests.filter((d) => kept.has(d)) // back in rotation order
  const fill = new Map(gapDays.map((wd, i) => [wd, reused[i] || createDay('rest')]))
  return { fill, dropped: pool.slice(gapDays.length).filter((d) => d.exercises?.length) }
}

// ---- Workouts taking turns on fixed weekdays ----------------------------------
//
// Hani, 2026-12-25: six workouts, trained Mon Tue Thu Fri. A fixed week can only
// repeat the same seven days, so it wanted six weekdays.
//
//   program.schedule     'rotating' — it's a rotation: `pointer` is the workout
//                        that's up, it waits for you, finishing moves it on.
//   program.weekdays     the weekdays you train, Mon=0 … Sun=6.
//   program.weekdaysFrom the day they were picked. Days before it say nothing
//                        about a workout being missed.
//   program.trainToday   a day off you chose to train on (setPointerToDay).
//   program.restedOn     days you chose to rest: [{ date, dayId }], the rest day
//                        picked. The workout that's up waits, as on a day off.
//
// The date decides whether you train, the pointer what. So the rest days in
// `days` aren't slots to pass: they stand for the other weekdays, first one
// first, there for their cardio. `days` is the first week with those rest days
// in it, the workouts left over, then the second turns if there are any
// (shownDays leaves them out).

// The weekdays of a split whose workouts take turns on them, or null.
export function turnWeekdays(program) {
  if (program?.schedule !== 'rotating' || !Array.isArray(program.weekdays)) return null
  const picked = cleanWeekdays(program.weekdays)
  return picked.length && program.days?.some((d) => d.kind !== 'rest') ? picked : null
}

// The program without any of it, for a schedule that isn't this one.
function withoutTurns(program) {
  const { weekdays: _w, weekdaysFrom: _f, trainToday: _t, restedOn: _r, ...rest } = program
  return rest
}

// How a copy of this split schedules: the same way, starting now.
export function scheduleOf(program, { now = Date.now() } = {}) {
  const turns = turnWeekdays(program)
  return {
    ...(program?.schedule ? { schedule: program.schedule } : {}),
    ...(turns ? { weekdays: turns, weekdaysFrom: startOfDay(now) } : {}),
  }
}

// A weekday with no rest day of its own: one was removed.
const PLAIN_REST = { id: 'rest', kind: 'rest', name: 'Rest', exercises: [] }

const daysOff = (turns) => [0, 1, 2, 3, 4, 5, 6].filter((w) => !turns.includes(w))

function restDayOn(program, turns, weekday) {
  return program.days.filter((d) => d.kind === 'rest')[daysOff(turns).indexOf(weekday)] || PLAIN_REST
}

const restPick = (program, date) => (Array.isArray(program.restedOn) ? program.restedOn : []).find((r) => startOfDay(r.date) === date) || null

// The rest day on a date you don't train: the one picked for it, or its weekday's.
function restOn(program, turns, date) {
  const pick = restPick(program, date)
  return (pick && program.days.find((d) => d.kind === 'rest' && d.id === pick.dayId)) || restDayOn(program, turns, mondayIndex(date))
}

// The weekday (Mon=0) a rest day stands for, or null: not this kind of split, a
// workout, or a rest day more than the week has room for.
export function restWeekday(program, day) {
  const turns = turnWeekdays(program)
  if (!turns || day?.kind !== 'rest') return null
  const nth = program.days.filter((d) => d.kind === 'rest').findIndex((d) => d.id === day.id)
  return daysOff(turns)[nth] ?? null
}

// The first workout at or after slot `i`.
function nextWorkout(program, i) {
  const n = program.days.length
  for (let k = 0; k < n; k++) if (program.days[(i + k) % n].kind !== 'rest') return (i + k) % n
  return i % n
}

// The workout `count` turns after the one at `i`.
function workoutAfter(program, i, count) {
  const slots = program.days.map((d, k) => (d.kind === 'rest' ? -1 : k)).filter((k) => k !== -1)
  return slots[(slots.indexOf(i) + count) % slots.length]
}

// How many of the dates [from, to) you train on, less the marked-off ones that
// don't spend a turn. Whole weeks are counted, not walked: the calendar asks for
// every square.
function turnsBetween(turns, from, to, paused) {
  const days = daysBetween(from, to)
  if (days <= 0) return 0
  let count = Math.floor(days / 7) * turns.length
  for (let k = 0, wd = mondayIndex(from); k < days % 7; k++) if (turns.includes((wd + k) % 7)) count++
  for (const d of paused) if (d >= from && d < to && turns.includes(mondayIndex(d))) count--
  return count
}

// The workout that's up after the days between `from` and `to`, both left out:
// it waits, except that an injury on a training day spends its turn.
function walkTurns(program, turns, i, from, to, consumed) {
  let spent = 0
  for (const d of consumed) if (d > from && d < to && turns.includes(mondayIndex(d))) spent++
  return workoutAfter(program, i, spent)
}

// How often a day comes round in an average week.
export function timesAWeek(program, day) {
  if (scheduleMode(program) === 'weekly') return 1
  const turns = turnWeekdays(program)
  if (!turns) return 7 / Math.max(1, program.days.length)
  if (day.kind === 'rest') return restWeekday(program, day) == null ? 0 : 1
  return turns.length / program.days.filter((d) => d.kind !== 'rest').length
}

// A rotation's workouts, taking turns on `weekdays` from here on. The one that's
// up stays up, unless `start` (a listed day's id) says which comes first.
// Returns { program, droppedCardio } like toFixedWeek, or null
// without a weekday or a workout.
export function toTurns(program, weekdays, { now = Date.now(), annotations = [], start = null } = {}) {
  const picked = cleanWeekdays(weekdays)
  const list = shownDays(program)
  const workouts = (days) => days.filter((d) => d.kind !== 'rest')
  if (!picked.length || !workouts(list).length) return null
  const { fill, dropped } = restsForGaps(list, picked)
  // A long rotation has more rest days than a week: one that's the same as a
  // kept one isn't lost.
  const kept = new Set([...fill.values()].map(twinContent))
  const droppedCardio = dropped.filter((d) => !kept.has(twinContent(d))).length
  const days = [...inWeekOrder([...workouts(list), ...daysOff(picked).map((w) => fill.get(w))], picked), ...workouts(program.days.slice(list.length))]
  const today = startOfDay(now)
  const { index, anchor } = effectiveRotation(program, { now, annotations })
  const up = workouts(list).find((d) => d.id === start) || program.days[nextWorkout(program, index)]
  return {
    program: {
      ...withoutTurns(program),
      ...(turnWeekdays(program) && program.restedOn ? { restedOn: program.restedOn } : {}),
      days,
      schedule: 'rotating',
      weekdays: picked,
      weekdaysFrom: today,
      pointer: days.findIndex((d) => d.id === up.id),
      // The days up to today are already in `index`; counted from here on.
      lastAdvancedAt: anchor > today || program.lastAdvancedAt == null ? program.lastAdvancedAt ?? null : addDays(today, -1),
      updatedAt: Date.now(),
    },
    droppedCardio,
  }
}

// The coming weeks of a split whose workouts take turns, until they start over
// (four at most): [{ start, days: [{ date, weekday, day }] }], from the first
// day still to train.
export function comingWeeks(program, { now = Date.now(), annotations = [] } = {}) {
  const turns = turnWeekdays(program)
  if (!turns) return []
  const { anchor } = effectiveRotation(program, { now, annotations })
  const workouts = shownDays(program).filter((d) => d.kind !== 'rest').length
  let weeks = 1
  while (weeks < 4 && (weeks * turns.length) % workouts) weeks++
  const out = []
  for (let start = addDays(anchor, -mondayIndex(anchor)); out.length < weeks; start = addDays(start, 7)) {
    const days = []
    for (let wd = 0; wd < 7; wd++) {
      const date = addDays(start, wd)
      const day = date >= anchor ? plannedDayForDate(program, date, { now, annotations }) : null
      if (day && day.kind !== 'rest') days.push({ date, weekday: wd, day })
    }
    if (days.length || start > anchor) out.push({ start, days })
  }
  return out
}

// Back to a plain rotation: the workouts in order with the rest days between
// them as the coming weeks have them, and today's day still today's.
function turnsToRotation(program, turns, { now }) {
  const today = startOfDay(now)
  const { index, anchor } = effectiveRotation(program, { now })
  const total = program.days.filter((d) => d.kind !== 'rest').length
  const used = new Set()
  const days = []
  for (let date = anchor, placed = 0; ; date = addDays(date, 1)) {
    if (isTurnDate(program, turns, date, today)) {
      if (placed === total) break
      days.push(program.days[workoutAfter(program, index, placed++)])
      continue
    }
    const rest = restOn(program, turns, date)
    days.push(used.has(rest.id) || rest === PLAIN_REST ? { ...copyDay(rest), id: newId() } : rest)
    used.add(rest.id)
  }
  const first = days.findIndex((d) => d.id === program.days[nextWorkout(program, 0)].id)
  return {
    ...withoutTurns(program),
    days: [...days.slice(first), ...days.slice(0, first)],
    pointer: (days.length - first) % days.length,
    lastAdvancedAt: anchor > today ? program.lastAdvancedAt : addDays(today, -1),
    updatedAt: Date.now(),
  }
}

// Do you train on this date? The weekday says, unless you picked for that day.
function isTurnDate(program, turns, date, today) {
  if (restPick(program, date)) return false
  return turns.includes(mondayIndex(date)) || (date === today && program.trainToday === today)
}

// Fixed week → rotation: the 7 days keep their order and today's weekday is
// up next, so nothing jumps on the day you switch.
export function toRotation(program, { now = Date.now() } = {}) {
  const turns = turnWeekdays(program)
  if (turns) return turnsToRotation(program, turns, { now })
  const rotating = { ...program, schedule: 'rotating', updatedAt: Date.now() }
  const today = program.days.length === 7 ? program.days[mondayIndex(now)] : null
  return today ? setPointerToDay(rotating, today.id, { now }) : rotating
}

// Monday-first weekday index (Mon=0 … Sun=6), matching the weekly-streak
// convention in dashboard.js.
function mondayIndex(ts) {
  return (new Date(ts).getDay() + 6) % 7
}

function startOfDay(ts) {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

// Step n calendar days from ts, landing on local midnight. Uses setDate so a
// DST shift (23/25-hour day) still lands on the right day — `ts + n * DAY_MS`
// doesn't.
function addDays(ts, n) {
  const d = new Date(ts)
  d.setDate(d.getDate() + n)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

// Whole calendar days from a to b (both local midnights). Safe across DST,
// unlike (b - a) / DAY_MS, because it rounds off the ±1h a transition adds.
function daysBetween(a, b) {
  return Math.round((b - a) / DAY_MS)
}

// Normalise a pointer into a valid day index.
function safeIndex(program) {
  const n = program.days.length
  return n ? ((program.pointer % n) + n) % n : 0
}

// Mark-off reasons that CONSUME the day's slot rather than pausing the
// rotation. An injury isn't a workout you're owed: you couldn't train that day,
// so the split carries on without it and the calendar keeps its shape — the day
// after an injury is whatever it was always going to be. Every other reason
// still waits for you (and can be moved past by hand, see advanceProgram).
//
// Ids match dayLog.js's DAY_REASONS, spelled out here rather than imported —
// dayLog imports THIS module, so the arrow only points one way.
const SLOT_CONSUMING_REASONS = new Set(['injury'])

// Split the mark-offs into the two things they can do to the rotation, keyed by
// local midnight. Every scheduling read derives its sets from here, so "which
// reasons consume" is answered in exactly one place.
function annotationDays(annotations) {
  const paused = new Set()
  const consumed = new Set()
  for (const a of annotations || []) {
    ;(SLOT_CONSUMING_REASONS.has(a.reason) ? consumed : paused).add(startOfDay(a.date))
  }
  return { paused, consumed }
}

// Does a mark-off with this reason move the rotation on by itself? The logger
// card asks so it can drop the manual "skip ahead" offer for the reasons that
// don't need it — offering to do something that already happened reads as a
// second skip.
export function reasonConsumesSlot(reason) {
  return SLOT_CONSUMING_REASONS.has(reason)
}

// Walk the rotation forward over the days (from, to] — i.e. every calendar day
// strictly after `from` and strictly before `to`, the ones that have fully
// elapsed. THE rule, in one place: a day marked off with a consuming reason
// (injury) eats its slot whatever that slot was, a training day otherwise waits
// for the user (the walk stops dead), a rest day is consumed by one elapsed
// calendar day, and any other mark-off consumes nothing. Both the "where does
// the rotation stand now" read (effectiveRotation) and the "what fell on this
// past date" read (rotationDayForPastDate) go through here so they can't drift
// apart.
function walkRotation(program, index, from, to, { paused, consumed }) {
  const n = program.days.length
  let i = index
  for (let d = addDays(from, 1); d < to; d = addDays(d, 1)) {
    if (consumed.has(d)) {
      i = (i + 1) % n // injured: this slot is spent, training day or not
      continue
    }
    if (program.days[i].kind !== 'rest') break // training day: waits for the user
    if (!paused.has(d)) i = (i + 1) % n // rest day consumed by elapsed day d
  }
  return i
}

// Where a ROTATING program actually stands as of `now` — the single source of
// truth for "which day is up" (todayPlan and plannedDayForDate both build on
// it, so the logger, dashboard and calendar can never disagree again).
//
// Returns { index, anchor }: days[index] is the pending day, planned for the
// `anchor` date (today, or tomorrow when the rotation already advanced today).
//
// Training days wait for the user — the rotation drifts with reality, a missed
// day never skips a workout. Rest days pass on their own: each fully-elapsed
// calendar day since the last advance consumes one pending rest day, no tap
// needed. Today itself is still ongoing, so a rest day SHOWS as rest today and
// auto-passes at tomorrow's read — and so does an injured day, which is what
// lets you still log it anyway before the split moves on. Marked-off dates
// consume no slot unless the reason says otherwise (SLOT_CONSUMING_REASONS),
// matching plannedDayForDate's skip rule. Pure read-time computation — nothing
// is written, so viewing on two devices can't race the synced blob.
export function effectiveRotation(program, { now = Date.now(), annotations = [] } = {}) {
  const today = startOfDay(now)
  if (!program || !program.days?.length) return { index: 0, anchor: today }
  const turns = turnWeekdays(program)
  const index = turns ? nextWorkout(program, safeIndex(program)) : safeIndex(program)
  // Clamp a future stamp (clock skew, another device ahead of us) to today.
  const stamp = program.lastAdvancedAt ? Math.min(startOfDay(program.lastAdvancedAt), today) : null
  if (stamp === today) return { index, anchor: addDays(today, 1) } // advanced today → pointer day is tomorrow's
  if (stamp == null) return { index, anchor: today } // never advanced / legacy blob: no reference point, no auto-pass
  if (turns) return { index: walkTurns(program, turns, index, stamp, today, annotationDays(annotations).consumed), anchor: today }
  return { index: walkRotation(program, index, stamp, today, annotationDays(annotations)), anchor: today }
}

// THE canonical answer to "what does the program say about today?" — every
// surface (logger card, dashboard hero, calendar) derives from this, never
// from the raw pointer. Returns { status, day, annotation }:
//
//   'none'  — no program / empty program (day is null)
//   'done'  — today's slot is complete. Weekly: a training day with a session
//             already logged (`trainedToday`, caller-supplied — this module
//             knows nothing about sessions). Rotating: the pointer advanced
//             today, so `day` is the NEXT day up (planned for tomorrow).
//   'off'   — today is annotated (sick/travel/…); `day` is what was planned.
//   'rest' / 'train' — today's pending day, in `day`.
//
// Precedence: done > off > rest/train (finishing a workout outranks a mark-off).
export function todayPlan(program, { now = Date.now(), annotations = [], trainedToday = false } = {}) {
  if (!program || !program.days?.length) return { status: 'none', day: null, annotation: null }
  const today = startOfDay(now)
  const annotation = annotations.find((a) => startOfDay(a.date) === today) || null
  if (scheduleMode(program) === 'weekly') {
    const day = program.days[mondayIndex(today)]
    // A rest day counts too: once its optional cardio (or anything) is logged,
    // offering "Start cardio" again just invites logging it twice.
    if (trainedToday) return { status: 'done', day, annotation }
    if (annotation) return { status: 'off', day, annotation }
    return { status: day.kind === 'rest' ? 'rest' : 'train', day, annotation }
  }
  const { index, anchor } = effectiveRotation(program, { now, annotations })
  const turns = turnWeekdays(program)
  // Resting today, picked after a workout was finished today: the pick shows.
  if (anchor > today && !(turns && restPick(program, today))) return { status: 'done', day: program.days[index], annotation }
  const off = !!turns && !isTurnDate(program, turns, today, today)
  const day = off ? restOn(program, turns, today) : program.days[index]
  if (off && trainedToday) return { status: 'done', day, annotation }
  if (annotation) return { status: 'off', day, annotation }
  return { status: day.kind === 'rest' ? 'rest' : 'train', day, annotation }
}

// Move the pointer to the slot after `dayId` (mod length). Falls back to
// advancing the current pointer if the id isn't found (e.g. the day was
// deleted). Returns a new program object. `lastAdvancedAt` anchors the
// projection (see effectiveRotation): it's stamped from the SESSION's date —
// not the wall clock — so logging yesterday's missed workout today consumes
// yesterday's slot and today still shows today's plan. Clamped to no later
// than today. Weekly programs are date-driven — nothing to advance, so this
// is a safe no-op there.
//
// A session OLDER than the last advance — yesterday's leftover finished after
// today's workout, or a missed day logged from the calendar after training
// since — is history, not the present: it's recorded in `advances` (so the
// calendar can place that date) but doesn't move the pointer. Moving it wound
// the rotation back to the day after the old session, undoing today's.
export function advanceProgram(program, dayId, { sessionDate = Date.now(), now = Date.now() } = {}) {
  if (!program || !program.days.length) return program
  if (scheduleMode(program) === 'weekly') return program
  const idx = program.days.findIndex((d) => d.id === dayId)
  const turns = turnWeekdays(program)
  const from = idx !== -1 ? idx : turns ? nextWorkout(program, safeIndex(program)) : safeIndex(program)
  const stamp = Math.min(startOfDay(sessionDate), startOfDay(now))
  // A rest day's cardio, where the weekday is what makes it a rest day: noted,
  // and the workout that's up stays up.
  if (turns && program.days[from].kind === 'rest') {
    if ((program.advances || []).some((a) => startOfDay(a.date) === stamp)) return program
    return { ...program, advances: appendAdvance(program.advances, { date: stamp, dayId }), updatedAt: Date.now() }
  }
  if (program.lastAdvancedAt != null && stamp < startOfDay(program.lastAdvancedAt)) {
    return {
      ...program,
      advances: appendAdvance(program.advances, { date: stamp, dayId: program.days[from].id }),
      updatedAt: Date.now(),
    }
  }
  return {
    ...program,
    ...(program.restedOn ? { restedOn: program.restedOn.filter((r) => startOfDay(r.date) !== stamp) } : {}),
    pointer: (from + 1) % program.days.length,
    lastAdvancedAt: stamp,
    advances: appendAdvance(program.advances, { date: stamp, dayId: program.days[from].id }),
    updatedAt: Date.now(),
  }
}

// The workout of this split logged today, from the plan rows the session holds, or
// null. A rest day's cardio isn't one.
export function trainedDay(program, sessions = [], { now = Date.now() } = {}) {
  const today = startOfDay(now)
  const logged = sessions.filter((s) => startOfDay(s.date) === today).sort((a, b) => b.date - a.date)
  for (const s of logged) {
    for (const ex of s.exercises || []) {
      const day = dayForPlannedExercise(program, ex.plannedExerciseId)
      if (day && day.kind !== 'rest') return day
    }
  }
  return null
}

// A workout logged today is done for today, whatever was tapped after it (Hani,
// 2026-12-25: Set as today had it up again). Run on a loaded split with its log:
// the same object when there's nothing to put right.
export function settleToday(program, sessions = [], { now = Date.now(), annotations = [] } = {}) {
  if (!program?.days?.length || scheduleMode(program) === 'weekly') return program
  const today = startOfDay(now)
  const { index, anchor } = effectiveRotation(program, { now, annotations })
  if (anchor > today && !restPick(program, today)) return program
  const day = trainedDay(program, sessions, { now })
  if (!day) return program
  const { trainToday: _t, ...rest } = program
  const up = anchor === today && shownDay(program, program.days[index]).id === shownDay(program, day).id
  return {
    ...rest,
    ...(program.restedOn ? { restedOn: program.restedOn.filter((r) => startOfDay(r.date) !== today) } : {}),
    pointer: up ? (index + 1) % program.days.length : index,
    lastAdvancedAt: today,
    advances: appendAdvance(program.advances, { date: today, dayId: day.id }),
    updatedAt: Date.now(),
  }
}

// Manual correction: point AT `dayId` directly (unlike advanceProgram, which
// moves past a day). Lets a user fix the rotation if it drifted from reality
// — a forgotten skip, a workout logged out of order, etc. The stamp is set to
// YESTERDAY, which effectiveRotation reads as "this day became pending today":
// the chosen day projects onto today (same as the old null-stamp behavior),
// and if it's a rest day it auto-passes starting tomorrow instead of sticking
// until tapped. Deliberately reuses the one existing field — no schema change,
// old blobs with a null/undefined stamp stay valid. No-op if the day isn't
// found.
export function setPointerToDay(program, dayId, { now = Date.now(), trainedToday = false } = {}) {
  if (!program || !program.days.length) return program
  const idx = program.days.findIndex((d) => d.id === dayId)
  if (idx === -1) return program
  const stamp = addDays(now, -1)
  const turns = turnWeekdays(program)
  const { trainToday: _t, ...rest } = program
  const today = startOfDay(now)
  const restedOn = (program.restedOn || []).filter((r) => startOfDay(r.date) !== today)
  // Today's workout is logged: the day comes next, and today stays done.
  if (trainedToday) return { ...rest, ...(program.restedOn ? { restedOn } : {}), pointer: idx, lastAdvancedAt: today, updatedAt: Date.now() }
  // On fixed weekdays a rest day isn't a slot: today is one, and what's up waits.
  if (turns && program.days[idx].kind === 'rest') {
    return { ...rest, restedOn: [...restedOn, { date: today, dayId }].slice(-MAX_ADVANCES), updatedAt: Date.now() }
  }
  return {
    ...rest,
    ...(program.restedOn ? { restedOn } : {}),
    // On a day off, picking a workout for today makes it a day you train.
    ...(turns && !turns.includes(mondayIndex(now)) ? { trainToday: startOfDay(now) } : {}),
    pointer: idx,
    lastAdvancedAt: stamp,
    // The user is telling us the rotation drifted, so anything the history
    // claims from the corrected point on was wrong — drop it. Entries before
    // it still describe days that really happened, so they stay.
    advances: (program.advances || []).filter((a) => startOfDay(a.date) < stamp),
    updatedAt: Date.now(),
  }
}

// Training on a rest day MOVES the rest rather than deleting it. Finishing a
// day moves the pointer past it (advanceProgram), and on a rest day that jump
// also passes over the rest slot(s) between where the rotation stood and the
// day you did — gone, so Lower 1 → Upper 2 (on the rest day) → Lower 2 ran
// three days straight. This counts those rests, for the finish to write back
// as "Rest" mark-offs on the days right after (a paused reason: they consume
// no slot, so the rotation picks up after them where it left off).
//
// Only when the rotation has a REST day up — skipping ahead over a pending
// training day keeps its old meaning (that day is passed, nothing owed).
// Rotation only; on fixed weekdays the rest days are the date's and stay put.
export function restsSkippedTo(program, dayId, { now = Date.now(), annotations = [] } = {}) {
  if (!program?.days?.length || scheduleMode(program) === 'weekly' || turnWeekdays(program)) return 0
  const { index } = effectiveRotation(program, { now, annotations })
  if (program.days[index].kind !== 'rest') return 0
  const n = program.days.length
  let rests = 0
  for (let k = 0, i = index; k < n; k++, i = (i + 1) % n) {
    if (program.days[i].id === dayId) return rests
    if (program.days[i].kind === 'rest') rests++
  }
  return 0 // not in this split
}

// ---- Rotation history ------------------------------------------------------
//
// A rotating split's pointer alone says where you stand TODAY and nothing about
// how you got there, so the calendar couldn't say which slot fell on a date last
// month. Two things answer that now:
//
//   - `advances`: one { date, dayId } per completed day, appended by
//     advanceProgram. Lives on the program blob (jsonb — no migration), and
//     records from here on.
//   - the SESSION LOG, which has held the same fact all along: a logged workout
//     that traces back to a split day says that day was completed on that date.
//     That's what an advance entry is. Reading it means dates from before
//     advance-recording existed still resolve, so an established log doesn't
//     have to wait weeks for its own past to make sense.

// Keep the log bounded — two years of daily training is well under this, and the
// whole blob is synced on every write.
const MAX_ADVANCES = 400

function appendAdvance(advances, entry) {
  // Same day twice (a re-log, an edit) replaces rather than stacks.
  const kept = (advances || []).filter((a) => startOfDay(a.date) !== entry.date)
  return [...kept, entry].sort((a, b) => a.date - b.date).slice(-MAX_ADVANCES)
}

// Every "day X was completed on date D" we can establish, oldest first — the
// recorded advances plus everything the session log proves. Sessions win where
// both speak: they're the workout itself rather than a note about it.
// dayForSession answers null unless the match is unambiguous, so a session that
// can't be placed simply contributes nothing.
//
// Expensive enough (it scores sessions against the split) that callers derive it
// ONCE for a whole range rather than per date — see statusContext.
export function rotationReferences(program, sessions = []) {
  if (!program?.days?.length) return []
  const byDate = new Map()
  for (const a of program.advances || []) byDate.set(startOfDay(a.date), a.dayId)
  for (const s of sessions) {
    const day = dayForSession(program, s)
    if (day) byDate.set(startOfDay(s.date), day.id)
  }
  return [...byDate]
    .map(([date, dayId]) => ({ date, dayId }))
    .sort((a, b) => a.date - b.date)
}

// The day a ROTATING program had pending on a PAST date, or null when nothing we
// know reaches back that far. Finds the last day proven complete at or before the
// target, then walks the rotation forward from the slot after it under the same
// rules as the live read (walkRotation).
export function rotationDayForPastDate(program, target, { annotations = [], references = [] } = {}) {
  const turns = turnWeekdays(program)
  if (turns) return turnForPastDate(program, turns, target, { annotations, references })
  let last = null
  for (const ref of references) {
    if (ref.date > target) break
    last = ref
  }
  if (!last) return null // target predates everything we know
  const idx = program.days.findIndex((d) => d.id === last.dayId)
  if (idx === -1) return null // that day was since deleted from the split
  // The day was completed ON the target date — that's the day it was.
  if (last.date === target) return program.days[idx]
  const start = (idx + 1) % program.days.length
  return program.days[walkRotation(program, start, last.date, target, annotationDays(annotations))]
}

// The same for workouts taking turns on fixed weekdays. A day off needs no
// history: the weekday says so, from the day the weekdays were picked.
function turnForPastDate(program, turns, target, { annotations, references }) {
  let last = null
  for (const ref of references) {
    if (ref.date > target) break
    const i = program.days.findIndex((d) => d.id === ref.dayId)
    if (i === -1 || program.days[i].kind !== 'rest') last = { i, date: ref.date }
  }
  if (last?.date === target) return program.days[last.i] || null
  if (restPick(program, target)) return restOn(program, turns, target)
  if (program.weekdaysFrom != null && target < program.weekdaysFrom) return null
  if (!turns.includes(mondayIndex(target))) return restDayOn(program, turns, mondayIndex(target))
  if (!last || last.i === -1) return null
  const next = nextWorkout(program, (last.i + 1) % program.days.length)
  return program.days[walkTurns(program, turns, next, last.date, target, annotationDays(annotations).consumed)]
}

// ---- Calendar projection -----------------------------------------------------

// Rotating projections drift with reality (any missed day shifts everything), so
// "what's next" refuses to reach further than this. The CALENDAR deliberately
// isn't capped by it — a projected month is a best guess, but a blank month is
// worse than a guess, and the grid is read as a plan rather than a promise.
export const PROJECTION_HORIZON_DAYS = 28

// The day this program plans for a calendar date, or null (empty program, a
// date you've marked off, or a past date history can't reach). Weekly programs
// are deterministic — the weekday decides, except an annotated date is
// suppressed (you already know you're off; no need for a training-day
// projection to say otherwise — the fixed weekly schedule itself doesn't
// shift). Rotating programs project the cycle forward from where the rotation
// actually stands (effectiveRotation — the same answer the logger and
// dashboard use), one day per date, starting at its anchor: today, or
// tomorrow if the rotation already advanced today. A PAUSED annotated date
// doesn't consume a slot: it's skipped and everything after it shifts up by
// one, same as if that day simply hadn't happened yet. An injured one is the
// opposite — it eats its slot like an ordinary day, so the projection after it
// doesn't move, and the date itself still answers WITH the day it ate rather
// than null (the calendar shows you what the injury cost). `annotations` is
// optional so callers that haven't been updated for this still work, just
// without the skip. Past dates are answered from the rotation history
// (rotationDayForPastDate), which reaches back as far as the log does — pass
// `sessions` (or precomputed `references`) for that, or omit them to only look
// forward.
export function plannedDayForDate(program, date, { now = Date.now(), annotations = [], sessions = [], references = null } = {}) {
  if (!program || !program.days.length) return null
  const target = startOfDay(date)
  const { paused: pausedDays } = annotationDays(annotations)
  if (pausedDays.has(target)) return null
  if (scheduleMode(program) === 'weekly') return program.days[mondayIndex(target)]
  const { index, anchor } = effectiveRotation(program, { now, annotations })
  if (target < anchor) {
    return rotationDayForPastDate(program, target, { annotations, references: references || rotationReferences(program, sessions) })
  }
  const turns = turnWeekdays(program)
  if (turns) {
    const today = startOfDay(now)
    if (!isTurnDate(program, turns, target, today)) return restOn(program, turns, target)
    const resting = new Set([...pausedDays, ...(program.restedOn || []).map((r) => startOfDay(r.date))])
    // Today trained by hand on a day off is a turn the weekdays don't count.
    const extra = anchor === today && target > today && !turns.includes(mondayIndex(today)) && isTurnDate(program, turns, today, today) && !pausedDays.has(today)
    return program.days[workoutAfter(program, index, turnsBetween(turns, anchor, target, resting) + (extra ? 1 : 0))]
  }
  // Days from the anchor up to (not including) the target, less the paused ones
  // — those consume no slot. Counted arithmetically rather than walked: the grid
  // asks this for every cell, and a month a year out would otherwise be ~365
  // iterations × 31 cells on every repaint.
  let paused = 0
  for (const d of pausedDays) if (d >= anchor && d < target) paused++
  return program.days[(index + daysBetween(anchor, target) - paused) % program.days.length]
}

// Everything the day classifier needs, derived ONCE so a whole month costs what
// a single day used to. Also fixes the two callers (grid, summary) that used to
// re-derive their own view of "trained that day" and could disagree with the
// panel.
function statusContext(program, { sessions = [], annotations = [], now = Date.now(), inferDay = true } = {}) {
  const sessionsByDay = new Map()
  // The earliest day we have any record of. Before it there was no program and
  // no log, so a blank day there is genuinely nothing rather than a skip —
  // without this floor the grid would call 2019 a skipped session.
  let floor = program?.createdAt ? startOfDay(program.createdAt) : null
  for (const s of sessions) {
    const key = startOfDay(s.date)
    if (!sessionsByDay.has(key)) sessionsByDay.set(key, [])
    sessionsByDay.get(key).push(s)
    if (floor == null || key < floor) floor = key
  }
  const annotationByDay = new Map(annotations.map((a) => [startOfDay(a.date), a]))
  // Derived once here — it scores every session against the split, which would be
  // ruinous per cell.
  const references = rotationReferences(program, sessions)
  return { today: startOfDay(now), now, annotations, sessionsByDay, annotationByDay, references, floor, inferDay }
}

function statusAt(program, target, ctx) {
  const onDate = ctx.sessionsByDay.get(target) || []
  const annotation = ctx.annotationByDay.get(target) || null

  if (onDate.length) {
    // The plan day is only ever inferred from the session itself — dayForSession
    // answers null unless the match is unambiguous, and a null day just means the
    // card can't offer a link back to the split. Skipped for range callers, which
    // never read `day` on a done date and would pay for it once per trained day.
    const day = ctx.inferDay ? onDate.map((s) => dayForSession(program, s)).find(Boolean) || null : null
    return { status: 'done', day, sessions: onDate, annotation }
  }

  if (!program || !program.days.length) return { status: 'none', day: null, sessions: [], annotation }

  // Scheduled view of the date. plannedDayForDate suppresses annotated dates, so
  // ask the weekday directly when we only need to know what WOULD have been on.
  const weekly = scheduleMode(program) === 'weekly'
  const scheduled = weekly
    ? program.days[mondayIndex(target)]
    : plannedDayForDate(program, target, { now: ctx.now, annotations: ctx.annotations, references: ctx.references })

  if (annotation) return { status: 'off', day: scheduled || null, sessions: [], annotation }
  if (scheduled) {
    if (scheduled.kind === 'rest') return { status: 'rest', day: scheduled, sessions: [], annotation }
    if (target < ctx.today) return { status: 'missed', day: scheduled, sessions: [], annotation }
    return { status: target === ctx.today ? 'today' : 'upcoming', day: scheduled, sessions: [], annotation }
  }
  // Rotating, and nothing we know places this date. A past day you didn't train
  // is still an off day, so say that much — but NOT "skipped", which would be
  // calling a rest day a failure on no evidence. It's one or the other and we
  // can't tell which.
  if (target < ctx.today && ctx.floor != null && target >= ctx.floor) {
    return { status: 'unlogged', day: null, sessions: [], annotation }
  }
  return { status: 'none', day: null, sessions: [], annotation }
}

// Where one CALENDAR DATE stands. The calendar's day panel is the caller — it
// needs one answer for any square you tap, past or future, which
// plannedDayForDate alone can't give.
//
// Returns { status, day, sessions, annotation }:
//
//   'done'     — trained that day. `sessions` holds them; `day` is the split day
//                they came from when that's provable, else null.
//   'off'      — marked off (sick/travel/…), nothing logged. `day` is what the
//                schedule would have said, when recoverable.
//   'rest'     — a rest slot in the schedule.
//   'today' / 'upcoming' — a training day still to come.
//   'missed'   — a past training day with nothing logged and no mark-off.
//   'unlogged' — a past day you didn't train, where the split can't say whether
//                it was a rest slot or a session you skipped. Still an off day,
//                just an unattributed one.
//   'none'     — no program, or a date from before you had one.
//
// Precedence is logging first, then a mark-off, matching todayPlan — finishing a
// workout outranks having marked the day off.
//
// Past dates resolve exactly for a WEEKLY split (the weekday decides) and, for a
// rotating one, as far back as the rotation history reaches — which is as far as
// the session log goes, since a logged workout proves the day it completed
// (rotationReferences). Anything older falls back to 'unlogged'.
export function dayStatusForDate(program, date, { sessions = [], annotations = [], now = Date.now() } = {}) {
  return statusAt(program, startOfDay(date), statusContext(program, { sessions, annotations, now }))
}

// Every date in [start, end] classified, as a Map keyed by local midnight. Same
// answers as dayStatusForDate, one shared derivation — this is what lets the
// grid, the day panel and the summary card be structurally incapable of
// disagreeing about what a day was.
export function dayStatusesForRange(program, { start, end, sessions = [], annotations = [], now = Date.now(), inferDay = false } = {}) {
  const ctx = statusContext(program, { sessions, annotations, now, inferDay })
  const last = startOfDay(end)
  const out = new Map()
  for (let d = startOfDay(start); d <= last; d = addDays(d, 1)) out.set(d, statusAt(program, d, ctx))
  return out
}

// The day the split page marks, a rest day too: { day, today }. Today's if it's
// still to do, else tomorrow's (Up next).
export function upNextDay(program, { now = Date.now(), annotations = [] } = {}) {
  if (!program?.days?.length) return { day: null, today: false }
  const today = startOfDay(now)
  const { index, anchor } = effectiveRotation(program, { now, annotations })
  const turns = turnWeekdays(program)
  if (!turns) return { day: program.days[index], today: anchor === today && !annotationDays(annotations).paused.has(today) }
  // A day off's cardio, once logged, is today done.
  const rested = !isTurnDate(program, turns, today, today) && (program.advances || []).some((a) => startOfDay(a.date) === today && program.days.find((d) => d.id === a.dayId)?.kind === 'rest')
  const picked = !rested && restPick(program, today) ? restOn(program, turns, today) : null
  if (picked && picked !== PLAIN_REST) return { day: picked, today: true }
  const from = rested && anchor === today ? addDays(today, 1) : anchor
  for (let i = 0; i <= PROJECTION_HORIZON_DAYS; i++) {
    const date = addDays(from, i)
    const day = plannedDayForDate(program, date, { now, annotations })
    if (day && program.days.includes(day)) return { day, today: date === today }
  }
  return { day: program.days[index], today: false }
}

// The next upcoming TRAINING day strictly after `now`'s date — { date, day }
// or null. Powers "done for today — next: Upper A on Friday".
export function nextTrainingDate(program, { now = Date.now(), annotations = [] } = {}) {
  if (!program || !program.days.length) return null
  for (let i = 1; i <= PROJECTION_HORIZON_DAYS; i++) {
    const date = addDays(now, i)
    const day = plannedDayForDate(program, date, { now, annotations })
    if (day && day.kind === 'train') return { date, day }
  }
  return null
}

// "tomorrow" or "on Friday" — how a nextTrainingDate date reads in a sentence.
export function nextDayLabel(date, now = Date.now()) {
  if (startOfDay(date) === addDays(startOfDay(now), 1)) return 'tomorrow'
  return `on ${new Date(date).toLocaleDateString(undefined, { weekday: 'long' })}`
}

// The training day a logged exercise came from, found by its plan link
// (`plannedExerciseId`, stamped by draftFromDay below). Planned-exercise ids
// are program-unique, so the day is unambiguous. This is how a past session —
// which doesn't store the day it was started from — is traced back to the
// split, so edits to it can be offered back to the plan.
export function dayForPlannedExercise(program, plannedExerciseId) {
  if (!program || !plannedExerciseId) return null
  return program.days.find((d) => (d.exercises || []).some((pe) => pe.id === plannedExerciseId)) || null
}

// Every plan-row id that is the SAME slot as this one: the row itself plus its
// copies on twin days (a day that comes round twice is one workout). This is
// what "last time on this day of this split" matches on, so a lift that's 1st
// on Upper A and 4th on Upper B keeps two separate histories.
export function slotRowIds(program, plannedExerciseId) {
  const ids = new Set()
  if (!plannedExerciseId) return ids
  ids.add(plannedExerciseId)
  const rows = (program?.days || []).flatMap((d) => d.exercises || [])
  const row = rows.find((pe) => pe.id === plannedExerciseId)
  if (!row) return ids
  const key = row.twin || row.id
  for (const pe of rows) if ((pe.twin || pe.id) === key) ids.add(pe.id)
  return ids
}

function nameKey(s) {
  return (s || '').trim().toLowerCase()
}

// Does this logged exercise correspond to this planned one? Library id first
// (survives renames — BOTH sides walk forward through the id aliases, so a
// split built before a rename still recognises a session logged after it),
// then name. Used wherever a session has to be lined up against a plan without
// the benefit of a plan link.
export function matchesPlanned(ex, pe) {
  if (!ex || !pe) return false
  const a = canonicalExerciseId(ex.exerciseId)
  const b = canonicalExerciseId(pe.exerciseId)
  if (a && b) return a === b
  return nameKey(ex.name) === nameKey(pe.name)
}

// The plan row a logged exercise came from, within one day: its plan link if it
// has one, else the first unclaimed row that matches by id/name. `claimed` lets
// callers walk a session in order without two exercises grabbing the same row.
export function plannedRowFor(day, ex, claimed = new Set()) {
  if (!day || !ex) return null
  if (ex.plannedExerciseId) {
    const linked = day.exercises.find((pe) => pe.id === ex.plannedExerciseId)
    if (linked) return linked
  }
  return day.exercises.find((pe) => !claimed.has(pe.id) && matchesPlanned(ex, pe)) || null
}

// Which split day does this session belong to?
//
// Sessions started from the split since mid-2026 carry plan links and answer
// this outright. Everything logged before that — or logged by hand — doesn't,
// so the day is inferred from the workout itself: the day sharing the most
// exercises with it wins. That's a strong signal (an Upper day and a Lower day
// have almost nothing in common) but it must be UNAMBIGUOUS, so a tie is only
// broken by an exact session-name match, and a weak overlap answers null rather
// than guessing. Callers always confirm before writing, naming the day.
export function dayForSession(program, session) {
  if (!program?.days?.length || !session) return null
  const exercises = session.exercises || []
  if (!exercises.length) return null

  for (const ex of exercises) {
    const day = dayForPlannedExercise(program, ex.plannedExerciseId)
    if (day) return day
  }

  const trainingDays = program.days.filter((d) => d.kind !== 'rest' && d.exercises?.length)
  if (!trainingDays.length) return null

  const scored = trainingDays.map((day) => {
    const claimed = new Set()
    let overlap = 0
    for (const ex of exercises) {
      const pe = day.exercises.find((p) => !claimed.has(p.id) && matchesPlanned(ex, p))
      if (pe) {
        claimed.add(pe.id)
        overlap++
      }
    }
    return { day, overlap, nameMatch: !!session.name && nameKey(session.name) === nameKey(day.name) }
  })

  const best = scored.reduce((a, b) => (b.overlap > a.overlap ? b : a))
  // At least half the session has to be recognisable as this day, and at least
  // two exercises — one shared movement means nothing when squats show up on
  // three different days.
  if (best.overlap < 2 || best.overlap < Math.ceil(exercises.length / 2)) return null

  const tied = scored.filter((s) => s.overlap === best.overlap)
  if (tied.length === 1) return best.day
  const named = tied.filter((s) => s.nameMatch)
  return named.length === 1 ? named[0].day : null
}

// ---- Prefill the logger from a planned day ---------------------------------

// Can this planned exercise carry a laterality opinion? Only where the DB
// leaves the question open: a fixed-laterality movement is decided by the
// library, and a bodyweight-loaded one has no left/right shape to choose. The
// builder's toggle and draftFromDay's override below both gate on this, so
// they can never disagree about which rows the field means anything for.
export function canChooseLaterality(pe) {
  if (!pe || pe.kind === 'cardio' || isOpenSlot(pe)) return false
  const lib = pe.exerciseId ? getExercise(pe.exerciseId) : null
  if (lib ? lib.bodyweight : usesBodyweight(pe.name)) return false
  return (lib ? lib.laterality : lateralityFor(pe.name)) === 'both'
}

// The shape a planned row asks for, or null when it has no opinion (or isn't
// entitled to one). Callers treat null as "whatever the DB / history says".
export function plannedLaterality(pe) {
  if (typeof pe?.unilateral !== 'boolean') return null
  return canChooseLaterality(pe) ? pe.unilateral : null
}

// Build a draft's `exercises` array from a training day, reusing the same
// factories the manual "add exercise" flow uses so laterality / bodyweight /
// targets all match. `bodyweight` is the session bodyweight for BW-loaded moves.
export function draftFromDay(day, opts = {}) {
  const sessionBw = Number(opts.bodyweight) || 0
  return (day?.exercises || []).map((pe) => {
    // An OPEN slot starts the session as a question rather than an exercise:
    // no library row, no laterality, and NO SETS, so it can't be logged until
    // the movement is chosen. The logger renders it as a chooser card and
    // rebuilds it through this same path once you pick (see WorkoutTracker).
    if (isOpenSlot(pe)) {
      const ex = createExercise(pe.name, 'strength', { repRange: pe.repRange || undefined })
      ex.rirTarget = pe.rirTarget || null
      ex.sets = []
      ex.exerciseId = null
      ex.slot = { ...pe.slot, sets: Math.max(1, Number(pe.sets) || 1), warmups: plannedWarmups(pe) }
      ex.plannedExerciseId = pe.id
      ex.supersetId = pe.supersetId || null
      return ex
    }
    const strength = pe.kind !== 'cardio'
    const lib = pe.exerciseId ? getExercise(pe.exerciseId) : null
    const laterality = strength ? (lib ? lib.laterality : lateralityFor(pe.name)) : undefined
    const bodyweight = strength ? (lib ? lib.bodyweight : usesBodyweight(pe.name)) : false
    const ex = createExercise(pe.name, pe.kind || 'strength', {
      laterality,
      repRange: pe.repRange || undefined,
      bodyweight,
      bw: sessionBw,
      exerciseId: pe.exerciseId || null,
      note: pe.note || '',
    })
    // The plan's laterality outranks the DB default for the movements the DB
    // leaves open. Applied BEFORE the padding loop below, so every set the
    // target count adds inherits the planned shape rather than the default one.
    const wanted = plannedLaterality(pe)
    if (wanted !== null && wanted !== ex.unilateral) {
      ex.unilateral = wanted
      ex.sets = ex.sets.map((s) => convertSet(s, wanted))
    }
    // createExercise seeds one set; add the rest to hit the target count.
    const target = Math.max(1, Number(pe.sets) || 1)
    const setOpts = ex.bodyweight ? { bodyweight: true, bw: sessionBw } : { unilateral: ex.unilateral }
    while (ex.sets.length < target) {
      ex.sets.push(createSet(ex.sets[ex.sets.length - 1], setOpts))
    }
    // The planned warm-ups open the movement, as W rows ahead of the work.
    const warmups = strength ? plannedWarmups(pe) || 0 : 0
    if (warmups) {
      ex.sets = [...Array.from({ length: warmups }, () => ({ ...createSet(undefined, setOpts), type: 'warmup' })), ...ex.sets]
    }
    // Traces this session exercise back to its slot in the routine, so a
    // mid-session substitution can optionally update the plan too.
    ex.plannedExerciseId = pe.id
    ex.rirTarget = strength ? pe.rirTarget || null : null
    // What the plan asks of a cardio row, read-only in the logger the way the
    // effort target is for a lift.
    if (!strength) {
      const cardio = cardioOf(pe)
      if (cardio) ex.cardio = cardio
    }
    // Planned supersets carry into the session: partners share the same group
    // id in the plan, so the log renders the same A1/A2 pairing.
    ex.supersetId = pe.supersetId || null
    return ex
  })
}

// Starter templates (PPL / Upper-Lower) used to live here — removed 2026-07-20:
// ready-made programs are the upcoming "Programs" feature's job, so the builder
// starts every split from scratch. Git history has them if ever needed.
