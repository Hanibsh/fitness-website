// Workout data layer.
//
// Every read/write to storage lives in this file. The UI never touches
// localStorage directly — it only calls these functions. That's deliberate:
// if we later add accounts + a backend (e.g. Supabase), we swap the bodies of
// these functions for API calls and the tracker UI keeps working unchanged.

import { convertWeight, canonicalExerciseId, REST_STALE_SEC } from './workoutStats'
import { getExercise, exerciseIdForName, currentExerciseName } from './exerciseLibrary'
import { lateralityFor, usesBodyweight } from './movements'
import { phaseMs } from './sessionPhases'
import { LOGGED_SETTING_FIELDS as CARDIO_SETTING_FIELDS, cardioOf, loggedActivity } from './cardio'
import { GOALS, REST_TIMER_ON, TARGET_PREFIX, cleanChoices, mergeChoices, moveOldKeys, readChoice, readChoices, writeChoice } from './choices'

const DRAFT_KEY = 'leon_workout_draft'
const HISTORY_KEY = 'leon_workout_history'
const UNIT_KEY = 'leon_workout_unit'
const BODYWEIGHT_KEY = 'leon_bodyweight_log'
const REST_TIMER_KEY = 'leon_rest_timer'

function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    // Storage full or unavailable — fail silently so the UI never crashes.
    return false
  }
}

// We aim to keep at least a year of workout history on the device. If storage
// is full we don't just drop the newest save — we trim the oldest sessions
// (first anything past the retention window, then oldest-first) and retry, so a
// packed log degrades gracefully instead of failing to save.
const HISTORY_RETENTION_MS = 366 * 24 * 60 * 60 * 1000

function writeHistory(history) {
  if (write(HISTORY_KEY, history)) return history
  const cutoff = Date.now() - HISTORY_RETENTION_MS
  let trimmed = history.filter((s) => s.date >= cutoff).sort((a, b) => b.date - a.date)
  if (write(HISTORY_KEY, trimmed)) return trimmed
  // Still too large even within a year — drop oldest until it fits.
  while (trimmed.length > 1) {
    trimmed = trimmed.slice(0, -1)
    if (write(HISTORY_KEY, trimmed)) break
  }
  return trimmed
}

// ---- Factories -------------------------------------------------------------

// One limb's numbers, for unilateral (left/right) logging.
function blankSide(prev) {
  return { weight: prev ? prev.weight : '', reps: prev ? prev.reps : '', rir: prev ? prev.rir : '' }
}

export function createSet(prev, opts = false) {
  // `opts` accepts a boolean (legacy: unilateral) or { unilateral, bodyweight, bw }.
  const { unilateral = false, bodyweight = false, bw = 0 } =
    typeof opts === 'boolean' ? { unilateral: opts } : opts
  // A new set copies the previous set's numbers, since you usually repeat
  // the same weight/reps (or duration/distance) — one tap and you're logging.
  if (unilateral) {
    return { id: newId(), left: blankSide(prev?.left), right: blankSide(prev?.right) }
  }
  if (bodyweight) {
    // `added` is external/assist weight; `weight` (the field all stats read) is
    // the effective load = bodyweight + added; `bw` snapshots the bodyweight.
    const added = prev ? prev.added ?? '' : ''
    return { id: newId(), added, reps: prev ? prev.reps : '', rir: prev ? prev.rir : '', bw, weight: (Number(bw) || 0) + (Number(added) || 0) }
  }
  return {
    id: newId(),
    reps: prev ? prev.reps : '',
    weight: prev ? prev.weight : '',
    rir: prev ? prev.rir : '',
    duration: prev ? prev.duration ?? '' : '', // cardio: minutes
    distance: prev ? prev.distance ?? '' : '', // cardio: km/mi
    // cardio: the machine settings carry over to the next interval too
    // (speed, incline, watts, level, stroke, hr — see lib/cardio.js).
    ...(prev ? Object.fromEntries(CARDIO_SETTING_FIELDS.filter((f) => prev[f] !== '' && prev[f] != null).map((f) => [f, prev[f]])) : {}),
  }
}

// ---- Suggestions ("hints") --------------------------------------------------
//
// What you lifted last time shows as a GREY SUGGESTION rather than a typed-in
// value: the numbers are there to aim at, but the set stays empty until you
// actually enter something. That's what lets "I didn't write reps" mean "I
// didn't do that exercise" — which is how a finished session tells the split
// what it skipped. A set carries its suggestion in `hint`, mirroring the shape
// of the set itself, and every reader of a set's real fields ignores it.

// Move a fully-valued set's numbers into `hint`, leaving the set blank.
function asHintSet(s, bw = 0) {
  if (s.left) {
    return { id: s.id, ...(s.type ? { type: s.type } : {}), left: blankSide(), right: blankSide(), hint: { left: s.left, right: s.right } }
  }
  if (s.bw != null) {
    return { id: s.id, ...(s.type ? { type: s.type } : {}), added: '', reps: '', rir: '', bw, weight: Number(bw) || 0, hint: { added: s.added, reps: s.reps, rir: s.rir } }
  }
  return {
    id: s.id, ...(s.type ? { type: s.type } : {}),
    reps: '', weight: '', rir: '', duration: '', distance: '',
    hint: { reps: s.reps, weight: s.weight, rir: s.rir, duration: s.duration, distance: s.distance },
  }
}

// Copy a set's suggestion into its real fields — the "fill from last time" tap.
// Only fills what's still empty, so it can't overwrite something you typed.
//
// `side` narrows a unilateral set to ONE limb: you train left, write left down,
// then train right — so the tap that follows the left arm must not also fill in
// an arm you haven't done yet, which would leave last week's numbers sitting
// there looking logged. Without a side (the exercise-wide "same as last time",
// where the whole thing is already behind you) both limbs are taken up at once.
export function promoteHint(s, onlySide = null) {
  if (!s.hint) return s
  const take = (cur, sug) => (cur === '' || cur == null ? sug ?? '' : cur)
  if (s.left) {
    const side = (k) => ({
      weight: take(s[k]?.weight, s.hint[k]?.weight),
      reps: take(s[k]?.reps, s.hint[k]?.reps),
      rir: take(s[k]?.rir, s.hint[k]?.rir),
    })
    const sides = onlySide === 'left' || onlySide === 'right' ? [onlySide] : ['left', 'right']
    return { ...s, ...Object.fromEntries(sides.map((k) => [k, side(k)])) }
  }
  if (s.bw != null) {
    const added = take(s.added, s.hint.added)
    return { ...s, added, reps: take(s.reps, s.hint.reps), rir: take(s.rir, s.hint.rir), weight: (Number(s.bw) || 0) + (Number(added) || 0) }
  }
  return {
    ...s,
    reps: take(s.reps, s.hint.reps),
    weight: take(s.weight, s.hint.weight),
    rir: take(s.rir, s.hint.rir),
    duration: take(s.duration, s.hint.duration),
    distance: take(s.distance, s.hint.distance),
  }
}

// Typing only the reps means "same weight as last time" — the grey weight is
// right there. Without this the set saved with NO weight, and next week had
// nothing to suggest. So the moment a set (or one limb) first gets reps, a
// still-blank weight takes its suggestion, visibly. Only on that first reps
// entry: clear the weight afterwards and it stays cleared.
export function takeHintWeight(prev, next) {
  const h = next.hint
  if (!h) return next
  const blank = (v) => v === '' || v == null
  const gotReps = (p, n) => !(Number(p?.reps) > 0) && Number(n?.reps) > 0
  if (next.left) {
    let out = next
    for (const k of ['left', 'right']) {
      if (gotReps(prev[k], next[k]) && blank(next[k]?.weight) && !blank(h[k]?.weight)) {
        out = { ...out, [k]: { ...out[k], weight: h[k].weight } }
      }
    }
    return out
  }
  if (!gotReps(prev, next)) return next
  if (next.bw != null) {
    if (!blank(next.added) || blank(h.added)) return next
    return { ...next, added: h.added, weight: (Number(next.bw) || 0) + (Number(h.added) || 0) }
  }
  if (!blank(next.weight) || blank(h.weight)) return next
  return { ...next, weight: h.weight }
}

// Drop the logging scaffolding before a session is stored. Suggestions aren't
// part of the record — and leaving them in would make the NEXT session's
// suggestions come from the last one's suggestions. `stampAuto` is scaffolding
// too: it only marks a timestamp the app guessed on your behalf as still open
// to correction, which is a question that dies with the draft. So is
// `tickFill`: what the done tick filled in, kept only so unticking can undo it.
export function stripHints(exercises) {
  // `hintFrom` / `hintSource` (where borrowed suggestions came from) are
  // scaffolding as well.
  return exercises.map(({ hintFrom: _hintFrom, hintSource: _hintSource, ...ex }) => ({
    ...ex,
    sets: ex.sets.map((s) => {
      // `timer` is a cardio entry's live stopwatch — see cardioTimer.js.
      if (!s.hint && !s.stampAuto && !s.tickFill && !s.timer) return s
      const { hint: _hint, stampAuto: _stampAuto, tickFill: _tickFill, timer: _timer, ...rest } = s
      return rest
    }),
  }))
}

// Convert a set between the flat (bilateral) and left/right (unilateral)
// shapes, preserving whatever was already typed.
export function convertSet(s, unilateral) {
  // Carry the set's type (warm-up/back-off), rest timestamp and suggestion
  // across a shape change so nothing is lost when toggling laterality. The
  // stamp's provisional flag travels with it, or splitting a row into L/R would
  // quietly promote a guessed timestamp into one you'd earned.
  const keep = {
    ...(s.type ? { type: s.type } : {}),
    ...(s.completedAt ? { completedAt: s.completedAt } : {}),
    ...(s.stampAuto ? { stampAuto: true } : {}),
  }
  if (unilateral) {
    if (s.left) return s
    const side = { weight: s.weight ?? '', reps: s.reps ?? '', rir: s.rir ?? '' }
    const hint = s.hint ? { hint: { left: { ...s.hint }, right: { ...s.hint } } } : {}
    return { id: s.id, left: side, right: { ...side }, ...keep, ...hint }
  }
  if (!s.left) return s
  const hint = s.hint?.left ? { hint: { ...s.hint.left } } : {}
  return { id: s.id, weight: s.left.weight ?? '', reps: s.left.reps ?? '', rir: s.left.rir ?? '', duration: '', distance: '', ...keep, ...hint }
}

// Build a fresh sets array for an exercise from the last time it was logged —
// same weight/reps/rir/type (including warm-ups), converted to the current
// unit, with new ids and no completion timestamps (this is a new session).
// Returns null if bodyweight-loaded doesn't match (that's a different logging
// mechanism entirely) — the caller falls back to its own default set.
//
// Laterality is mirrored PER SET from what was actually logged last time, not
// forced to a single exercise-wide shape — a "both" exercise warmed up with both
// legs and then worked one at a time comes back exactly that way, with no flag
// to keep in sync. Two things can override that mirror, and they are
// deliberately NOT the same thing:
//
//   - `opts.laterality` is the exercise DB's FIXED answer ('unilateral' or
//     'bilateral'), and it binds EVERY set. A single-leg press has no bilateral
//     warm-up to remember; its rows can never legitimately differ.
//   - `opts.plannedUnilateral` (true / false / null) is the SPLIT's opinion, and
//     it binds the WORKING sets only. A plan row prescribes working sets and
//     nothing else — warm-ups are ad-hoc ramping it never counted, which is why
//     prescribedSetCount ignores them too — so a warm-up keeps whichever shape
//     you last gave it, and a bilateral ramp into unilateral work survives being
//     replayed instead of needing to be rebuilt every session. Ignored wherever
//     the DB has already fixed the answer.
//
// `asHint` returns the same set-for-set structure with the numbers moved into
// `hint` and the fields left blank — the shape and the ramp carry over, the
// values are only a suggestion until you log them.
export function setsFromPrevious(prevEx, fromUnit, toUnit, opts = {}) {
  const { bodyweight = false, bw = 0, laterality, plannedUnilateral = null, asHint = false } = opts
  if (!prevEx || !Array.isArray(prevEx.sets) || !prevEx.sets.length) return null
  if (bodyweight !== !!prevEx.bodyweight) return null
  const conv = (w) => (w === '' || w == null ? (w ?? '') : Math.round(convertWeight(Number(w), fromUnit, toUnit) * 100) / 100)
  const keep = (s) => (s.type ? { type: s.type } : {})
  const out = (s) => (asHint ? asHintSet(s, bw) : s)
  if (bodyweight) {
    return prevEx.sets.map((s) => {
      const added = conv(s.added)
      return out({ id: newId(), ...keep(s), added, reps: s.reps ?? '', rir: s.rir ?? '', bw, weight: (Number(bw) || 0) + (Number(added) || 0) })
    })
  }
  const fixed = laterality === 'unilateral' ? true : laterality === 'bilateral' ? false : null
  const planned = typeof plannedUnilateral === 'boolean' ? plannedUnilateral : null
  // The shape a set has to take, or null for "keep the shape it was logged in".
  // The DB outranks the split: a laterality the library fixes isn't the plan's
  // to reopen, and a warm-up is nobody's to reshape but yours.
  const wantedShape = (s) => (fixed !== null ? fixed : s.type === 'warmup' ? null : planned)
  return prevEx.sets.map((s) => {
    const mirrored = s.left
      ? {
          id: newId(),
          ...keep(s),
          left: { weight: conv(s.left?.weight), reps: s.left?.reps ?? '', rir: s.left?.rir ?? '' },
          right: { weight: conv(s.right?.weight), reps: s.right?.reps ?? '', rir: s.right?.rir ?? '' },
        }
      : { id: newId(), ...keep(s), reps: s.reps ?? '', weight: conv(s.weight), rir: s.rir ?? '', duration: s.duration ?? '', distance: s.distance ?? '' }
    const wanted = wantedShape(s)
    const shaped = wanted === null || wanted === !!mirrored.left ? mirrored : convertSet(mirrored, wanted)
    return out(shaped)
  })
}

// The sets a SWAPPED-IN movement opens with when it has no history of its own:
// the swapped-out exercise's rows, as grey suggestions. Each field carries what
// was typed, else the grey number it was still showing, so swapping before
// logging anything passes last time's numbers along too. Set count, warm-ups
// and each set's L/R shape come across; a laterality the DB fixes for the new
// movement still reshapes every row (setsFromPrevious).
//
// Weighted <-> bodyweight keeps reps and RIR only: a pulldown's stack weight
// says nothing about what to hang off a pull-up belt. Strength <-> cardio, or
// an old exercise with nothing in it, returns null — nothing worth carrying.
export function hintsFromSwap(oldEx, unit, { kind = 'strength', laterality, bodyweight = false, bw = 0 } = {}) {
  if (!oldEx || !Array.isArray(oldEx.sets) || !oldEx.sets.length) return null
  if ((oldEx.kind === 'cardio') !== (kind === 'cardio')) return null
  const effective = oldEx.sets.map((s) => promoteHint(s))
  const has = (v) => v !== '' && v != null
  const anyValue = effective.some((s) =>
    s.left
      ? ['left', 'right'].some((k) => ['weight', 'reps', 'rir'].some((f) => has(s[k]?.[f])))
      : ['weight', 'added', 'reps', 'rir', 'duration', 'distance'].some((f) => has(s[f]) && !(f === 'weight' && s.bw != null))
  )
  if (!anyValue) return null
  let sets = effective
  if (kind !== 'cardio' && !!oldEx.bodyweight !== !!bodyweight) {
    sets = effective.map((s) => {
      const src = s.left ? s.left : s
      const type = s.type ? { type: s.type } : {}
      return bodyweight
        ? { id: s.id, ...type, added: '', reps: src.reps ?? '', rir: src.rir ?? '', bw }
        : { id: s.id, ...type, weight: '', reps: src.reps ?? '', rir: src.rir ?? '' }
    })
  }
  return setsFromPrevious({ sets, bodyweight: kind !== 'cardio' && !!bodyweight }, unit, unit, {
    laterality: kind === 'cardio' ? undefined : laterality,
    bodyweight: kind !== 'cardio' && !!bodyweight,
    bw,
    asHint: true,
  })
}

// `kind` is 'strength' (weight/reps/RIR) or 'cardio' (duration/distance) — it
// decides which section of the log an exercise lives in and which fields
// render. `laterality` ('bilateral' | 'unilateral' | 'both') comes from the
// exercise DB and controls the L/R logging: bilateral exercises never offer it,
// unilateral ones are fixed to it, and "both" exposes a toggle. `repRange` is
// the double-progression target. Older saved exercises lack these and are
// treated as bilateral strength ("both") with no target.
export function createExercise(name, kind = 'strength', opts = {}) {
  const laterality = kind === 'cardio' ? undefined : opts.laterality || 'both'
  const unilateral = laterality === 'unilateral'
  const bodyweight = kind !== 'cardio' && !!opts.bodyweight
  const firstSet = createSet(undefined, bodyweight ? { bodyweight: true, bw: opts.bw || 0 } : { unilateral })
  const ex = { id: newId(), name, kind, sets: [firstSet] }
  // Stable pointer into the exercise DB (`src/data/exercises.json`) when the
  // movement was picked from the library — null for custom/typed entries.
  // Downstream analytics look movements up by this instead of guessing by name.
  ex.exerciseId = opts.exerciseId || null
  if (kind !== 'cardio') {
    ex.laterality = laterality
    // Bodyweight-loaded moves (pull-ups, dips…) log added weight against your
    // bodyweight; they aren't offered the unilateral toggle.
    ex.bodyweight = bodyweight
    ex.unilateral = bodyweight ? false : unilateral
    // Opt-in: only carry a rep-range target if one was passed (e.g. remembered
    // from a previous session). Otherwise the user adds it per exercise.
    ex.repRange = opts.repRange || null
  }
  // Free-text note (form cues, machine settings, anything worth remembering).
  // Seeded from the routine's planned note when starting a session; editable
  // per-session without writing back to the routine template.
  ex.note = opts.note || ''
  return ex
}

// Flatten an exercise's sets to plain {weight,reps,rir} entries — one per limb
// for unilateral sets — so stats/graph code can treat everything uniformly.
// Warm-up sets are dropped: they don't count toward working volume. Checked
// PER SET (not the exercise-wide flag) so a "both" exercise with a mix of
// bilateral and unilateral sets flattens correctly.
export function effectiveSets(ex) {
  const working = ex.sets.filter((s) => s.type !== 'warmup')
  if (ex.kind === 'cardio') return working
  return working.flatMap((s) => (s.left ? [s.left, s.right].filter(Boolean) : [s]))
}

export function emptyDraft() {
  // `date` is the session's logged date — defaults to now but can be set to a
  // past day to backfill a missed workout. `name` is an optional label for the
  // session (e.g. Push, Pull, Legs).
  return { startedAt: Date.now(), date: Date.now(), name: '', exercises: [] }
}

// ---- Guest data-sharing preference (for non-logged-in users) --------------

const GUEST_SHARE_KEY = 'leon_guest_share'

export function getGuestShare() {
  return read(GUEST_SHARE_KEY, { share: false, sex: '', bodyweight: '' })
}

export function saveGuestShare(value) {
  write(GUEST_SHARE_KEY, value)
}

// ---- Training goals --------------------------------------------------------
// Follow the account (lib/choices.js). `monthlyWorkouts` is a
// target count; `lifts` is a list of { id, exercise, metric, target } goals —
// `metric` ('weight' | 'e1rm' | 'reps', defaulting to 'weight' for goals saved
// before metric existed) picks which stat of the exercise is being chased;
// `target` is a rep count, or a weight in the unit saved with the goals: kg or
// lbs is set per device, so reading converts to the one in use here.
export function getGoals(unit = getUnit()) {
  const g = readChoice(GOALS)
  if (!g || typeof g !== 'object') return { monthlyWorkouts: 12, lifts: [] }
  const here = (l) => (l.metric === 'reps' || !g.unit || g.unit === unit
    ? l
    : { ...l, target: Math.round(convertWeight(Number(l.target), g.unit, unit) * 10) / 10 })
  return {
    monthlyWorkouts: Number(g.monthlyWorkouts) > 0 ? Number(g.monthlyWorkouts) : 12,
    lifts: Array.isArray(g.lifts) ? g.lifts.filter((l) => l && typeof l.exercise === 'string').map(here) : [],
  }
}

export function saveGoals(goals, unit = getUnit()) {
  writeChoice(GOALS, { ...goals, unit })
}

export function newGoalId() {
  return newId()
}

// ---- Training programs (routines) ------------------------------------------
// A list of saved routines + which one is active. The rotating-schedule logic
// lives in program.js. `getProgram()`/`saveProgram()` resolve/persist against
// the ACTIVE routine specifically (same signatures as the old single-program
// version), so any consumer that only cares about "today's program"
// (Dashboard, WorkoutTracker) needed zero changes when this became a list —
// only the Routine builder deals with the full list.
const PROGRAMS_KEY = 'leon_programs'
const LEGACY_PROGRAM_KEY = 'leon_program' // pre-multi-routine single-program blob

// One-time migration: a user who already built a routine before multi-routine
// support has it under the old single-blob key. Wrap it into the new shape so
// it survives as their first (active) routine. The old key is left in place
// untouched — harmless, and a safety net.
function migrateLegacyProgram() {
  const legacy = read(LEGACY_PROGRAM_KEY, null)
  if (!legacy) return { programs: [], activeId: null }
  return { programs: [legacy], activeId: legacy.id }
}

export function getProgramsState() {
  const state = read(PROGRAMS_KEY, null)
  if (state && Array.isArray(state.programs)) return state
  return migrateLegacyProgram()
}

export function saveProgramsState(state) {
  write(PROGRAMS_KEY, state)
  return state
}

// The active routine, or null if none exists yet.
export function getProgram() {
  const { programs, activeId } = getProgramsState()
  return programs.find((p) => p.id === activeId) || null
}

// Upsert a routine into the list IN PLACE (stable order — updating a routine,
// e.g. advancing its pointer, shouldn't reshuffle the list). Preserves
// whichever routine is currently active unless there isn't one yet (the
// first-ever routine auto-activates, matching the original behavior).
export function saveProgram(program) {
  const state = getProgramsState()
  const idx = state.programs.findIndex((p) => p.id === program.id)
  const programs = idx === -1 ? [...state.programs, program] : state.programs.map((p, i) => (i === idx ? program : p))
  const activeId = state.activeId || program.id
  saveProgramsState({ programs, activeId })
  return program
}

export function setActiveProgram(id) {
  const state = getProgramsState()
  return saveProgramsState({ ...state, activeId: id })
}

export function deleteProgramById(id) {
  const state = getProgramsState()
  const programs = state.programs.filter((p) => p.id !== id)
  // The next active split is one you haven't archived, when there is one.
  const next = programs.find((p) => !p.archived) || programs[0]
  const activeId = state.activeId === id ? (next?.id || null) : state.activeId
  return saveProgramsState({ programs, activeId })
}

// ---- "Build a split from your workouts" nudge ------------------------------
// Device-local, like the unit picker: a dismissal is "not now, on this screen",
// not an account-level preference. Stores the timestamp rather than a flag so
// the offer could be brought back later without a migration.
const SPLIT_NUDGE_KEY = 'leon_split_nudge_dismissed'

export function getSplitNudgeDismissed() {
  return read(SPLIT_NUDGE_KEY, 0)
}

export function dismissSplitNudge() {
  write(SPLIT_NUDGE_KEY, Date.now())
}

// ---- Export choices ----------------------------------------------------------
// What the last export included (programExport.js DEFAULT_EXPORT_PREFS shape).
// Device-local on purpose: it's how you like the text to read on this screen,
// not something an account needs to carry.
const EXPORT_PREFS_KEY = 'leon_export_prefs'

export function getExportPrefs() {
  const p = read(EXPORT_PREFS_KEY, null)
  return p && typeof p === 'object' ? p : null
}

export function saveExportPrefs(prefs) {
  write(EXPORT_PREFS_KEY, prefs)
}

// ---- Coach: client list ----------------------------------------------------
// The coach's clients (lib/clients.js shape), one array. This device's copy of
// what the `clients` table holds for the signed-in coach — see useClientsState.
// Kept with `base`, the list this device and the account last agreed on: what
// differs from it is an edit the account doesn't have yet (clientsMerge.js).
// One key, so the two can't be parted. It used to be the bare array.
const CLIENTS_KEY = 'leon_clients'

export function getClients() {
  const c = read(CLIENTS_KEY, [])
  if (Array.isArray(c)) return c
  return Array.isArray(c?.list) ? c.list : []
}

export function getClientsBase() {
  const c = read(CLIENTS_KEY, null)
  return Array.isArray(c?.base) ? c.base : null
}

export function saveClients(clients, base = null) {
  write(CLIENTS_KEY, { list: clients, base })
  return clients
}

// ---- Specialization blocks -------------------------------------------------
// A list of muscle-group specialization phases, stored as one JSON array (the
// block logic lives in blocks.js; the per-muscle summary in dashboard.js).
const BLOCKS_KEY = 'leon_blocks'

export function getBlocks() {
  const b = read(BLOCKS_KEY, [])
  return Array.isArray(b) ? b : []
}

export function saveBlocks(blocks) {
  write(BLOCKS_KEY, blocks)
  return blocks
}

// ---- Unit preference (kg / lbs) -------------------------------------------

export function getUnit() {
  return read(UNIT_KEY, 'kg')
}

export function saveUnit(unit) {
  write(UNIT_KEY, unit)
}

// ---- Cached account nickname ----------------------------------------------
// The nickname itself lives in the account (profiles.display_name), but the
// dashboard greets you by it on the very first frame — long before a network
// round trip could answer. So the last known value is kept here, keyed by user
// id because a shared device can hold two accounts, and the auth context seeds
// from it and reconciles once the profile actually arrives. Without the cache a
// slow, offline, or failed profile fetch silently downgrades the greeting to
// the email name, which reads as the app having forgotten your name.
const NICKNAME_KEY = 'leon_profile_name'

export function getCachedNickname(userId) {
  if (!userId) return ''
  const map = read(NICKNAME_KEY, null)
  const value = map && typeof map === 'object' ? map[userId] : null
  return typeof value === 'string' ? value : ''
}

export function saveCachedNickname(userId, nickname) {
  if (!userId) return
  const stored = read(NICKNAME_KEY, null)
  const next = stored && typeof stored === 'object' ? { ...stored } : {}
  if (nickname) next[userId] = nickname
  else delete next[userId] // cleared on purpose — don't resurrect it next open
  write(NICKNAME_KEY, next)
}

// ---- Rest timer (preference + live anchor) ---------------------------------
// The on/off switch follows the account (lib/choices.js REST_TIMER_ON); the
// running rest belongs to the workout on this device.
//
// `anchor` is a manual "rest starts now" tap and `dismissedAt` a "hide it until
// my next set" tap. Both live here rather than in React state so a reload
// mid-rest doesn't silently discard them. An anchor older than the stale
// window is ignored on read, so yesterday's never resurfaces.
export function getRestTimer() {
  const stored = read(REST_TIMER_KEY, null) || {}
  const fresh = (ts) => (ts && Date.now() - ts <= REST_STALE_SEC * 1000 ? ts : null)
  return {
    enabled: readChoice(REST_TIMER_ON) !== false, // on for anyone who's never touched it
    anchor: fresh(stored.anchor),
    dismissedAt: fresh(stored.dismissedAt),
  }
}

export function saveRestTimer(state) {
  write(REST_TIMER_KEY, { anchor: state.anchor, dismissedAt: state.dismissedAt })
  return state
}

// ---- Draft (the in-progress session) --------------------------------------

export function getDraft() {
  return read(DRAFT_KEY, null)
}

export function saveDraft(draft) {
  write(DRAFT_KEY, draft)
}

export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch {
    // ignore
  }
}

// Drafts set aside, newest last. When you jump into editing a past workout, any
// unfinished session goes here and the editor is reused; finishing or cancelling
// the edit restores it so nothing in progress is lost. An unfinished workout from
// an earlier day waits here too, which is why it's a pile and not one slot: a
// second one must not write over the first. Before that it held a single draft.
const DRAFT_STASH_KEY = 'leon_workout_draft_stash'

function readStash() {
  const stored = read(DRAFT_STASH_KEY, null)
  return (Array.isArray(stored) ? stored : [stored]).filter((d) => d && Array.isArray(d.exercises))
}

// The newest one, or null.
export function getStashedDraft() {
  return readStash().at(-1) || null
}

// The same draft put away twice is still one (React runs updaters twice in dev).
export function stashDraft(draft) {
  write(DRAFT_STASH_KEY, [...readStash().filter((d) => d.startedAt !== draft.startedAt), draft])
}

// Takes the newest one off; any older ones stay.
export function clearStashedDraft() {
  const rest = readStash().slice(0, -1)
  try {
    if (rest.length) write(DRAFT_STASH_KEY, rest)
    else localStorage.removeItem(DRAFT_STASH_KEY)
  } catch {
    // ignore
  }
}

// ---- Whose in-progress session this is -------------------------------------
//
// The draft, its stash and the rest timer live only on this device, in one
// set of slots, while everything else is read from the signed-in account. So
// the slots are tagged with the account they belong to. When a different
// account takes over (switch, "Add account", sign out, another tab), the old
// owner's set is put away under its id and the new owner's comes back.
// Idempotent: a second call for the same account does nothing, so every auth
// event can call it safely. Returns true when the slots changed, so a page
// already showing the old owner's session can be reloaded.
//
// Coming from a guest (or a device from before the tag existed), the session
// carries into the account, as it always has: start logging, then sign in.
const OWNER_KEY = 'leon_workout_owner'
const PARKED_PREFIX = 'leon_workout_parked_'
const SESSION_KEYS = [DRAFT_KEY, DRAFT_STASH_KEY, REST_TIMER_KEY]

export function parkedWorkoutKey(userId) {
  return PARKED_PREFIX + userId
}

// Per-movement notes and rep targets are this device's copy of ONE account's
// data, so they're handed over on a switch the same way. They used to sit in a
// shared slot, and signing in merged that slot into the new account's saved
// notes — copying one account's notes into another for good. Unlike the
// workout slots these are maps, so a guest's carry into the account by
// merging (the guest's typed-just-now note wins) rather than by replacing.
const ACCOUNT_PARKED_PREFIX = 'leon_account_parked_'
// Rep targets live in lib/choices.js now; the key stays for sets put away before.
const ACCOUNT_MAP_KEYS = ['leon_exercise_notes', 'leon_exercise_targets']

export function parkedAccountKey(userId) {
  return ACCOUNT_PARKED_PREFIX + userId
}

function takeAccountMaps() {
  const maps = {}
  for (const k of ACCOUNT_MAP_KEYS) {
    const m = read(k, null)
    if (m && typeof m === 'object') maps[k] = m
    try { localStorage.removeItem(k) } catch { /* no storage */ }
  }
  return maps
}

function handOverAccountMaps(owner, next) {
  const current = takeAccountMaps()
  if (owner) {
    try {
      if (Object.keys(current).length) localStorage.setItem(parkedAccountKey(owner), JSON.stringify(current))
      else localStorage.removeItem(parkedAccountKey(owner))
    } catch { /* storage full: dropping beats handing it to the wrong account */ }
  }
  if (!next) return
  const parked = read(parkedAccountKey(next), {}) || {}
  // From a guest, what was typed signed-out comes along into the account.
  const carried = owner ? {} : current
  for (const k of ACCOUNT_MAP_KEYS) {
    const merged = { ...(parked[k] || {}), ...(carried[k] || {}) }
    if (Object.keys(merged).length) write(k, merged)
  }
  try { localStorage.removeItem(parkedAccountKey(next)) } catch { /* no storage */ }
}

// Everything else this device keeps a copy of for the signed-in account: its
// splits, history, weigh-ins, food weeks, day notes, injuries, goals, blocks,
// client list, card layouts and card choices (lib/choices.js). Signed in, the pages save here as well as to
// the account (to open fast and work offline); signed out, they read only
// here. So these are handed over too, or the signed-out pages show the last
// account's splits. Whole values, like the workout slots: from a guest, what's
// on the device carries into the account; otherwise the account gets its own
// copy back (or nothing, and its synced data loads as usual). Device settings
// (theme, kg/lbs) stay shared. Any NEW key holding account data
// belongs in this list.
const DATA_PARKED_PREFIX = 'leon_data_parked_'
const ACCOUNT_DATA_KEYS = [
  HISTORY_KEY, BODYWEIGHT_KEY,
  'leon_programs', 'leon_program', 'leon_goals', 'leon_blocks', 'leon_clients',
  'leon_weekly_log', 'leon_day_annotations', 'leon_injuries',
  'leon_dashboard_layout', 'leon_tools_layout', 'leon_split_nudge_dismissed',
  'leon_favourites', 'leon_cardio_goal', 'leon_choices',
]

export function parkedDataKey(userId) {
  return DATA_PARKED_PREFIX + userId
}

function handOverAccountData(owner, next) {
  let changed = false
  if (owner) {
    const current = {}
    for (const k of ACCOUNT_DATA_KEYS) {
      try {
        const raw = localStorage.getItem(k)
        if (raw != null) current[k] = raw
        localStorage.removeItem(k)
      } catch { /* no storage */ }
    }
    if (Object.keys(current).length) changed = true
    try {
      if (changed) localStorage.setItem(parkedDataKey(owner), JSON.stringify(current))
      else localStorage.removeItem(parkedDataKey(owner))
    } catch { /* storage full: dropping beats handing it to the wrong account */ }
  }
  if (!next) return changed
  const parked = read(parkedDataKey(next), null)
  if (parked && typeof parked === 'object') {
    for (const [k, raw] of Object.entries(parked)) {
      if (!ACCOUNT_DATA_KEYS.includes(k)) continue
      try {
        if (!owner && k === 'leon_choices' && localStorage.getItem(k) != null) {
          // Goals and rep ranges are in here: bring the two together.
          localStorage.setItem(k, JSON.stringify(mergeChoices(readChoices(), cleanChoices(JSON.parse(raw))).merged))
          changed = true
          continue
        }
        // From a guest, what's already on the device wins.
        if (!owner && localStorage.getItem(k) != null) continue
        localStorage.setItem(k, raw)
        changed = true
      } catch { /* no storage */ }
    }
  }
  try { localStorage.removeItem(parkedDataKey(next)) } catch { /* no storage */ }
  return changed
}

function takeSessionSlots() {
  const slots = {}
  for (const k of SESSION_KEYS) {
    try {
      const raw = localStorage.getItem(k)
      if (raw != null) slots[k] = raw
      localStorage.removeItem(k)
    } catch { /* no storage */ }
  }
  return slots
}

// Whose data the slots and copies on this device are right now.
export function deviceOwner() {
  try { return localStorage.getItem(OWNER_KEY) || null } catch { return null }
}

export function claimWorkoutSlots(userId) {
  let owner
  try { owner = localStorage.getItem(OWNER_KEY) } catch { return false }
  const next = userId || ''
  if ((owner || '') === next) return false
  let moved = false
  if (owner) {
    // A real account's session: put it away for that account.
    const slots = takeSessionSlots()
    try {
      if (Object.keys(slots).length) {
        moved = true
        localStorage.setItem(parkedWorkoutKey(owner), JSON.stringify(slots))
      } else localStorage.removeItem(parkedWorkoutKey(owner))
    } catch { /* storage full: dropping beats handing it to the wrong account */ }
  }
  if (next) {
    const parked = read(parkedWorkoutKey(next), null)
    // From a guest, a session already in progress wins over one put away.
    if (parked && !(!owner && getDraft())) {
      takeSessionSlots()
      moved = true
      try {
        for (const [k, raw] of Object.entries(parked)) localStorage.setItem(k, raw)
        localStorage.removeItem(parkedWorkoutKey(next))
      } catch { /* no storage */ }
    }
  }
  handOverAccountMaps(owner || '', next)
  if (handOverAccountData(owner || '', next)) moved = true
  moveOldKeys()
  try {
    if (next) localStorage.setItem(OWNER_KEY, next)
    else localStorage.removeItem(OWNER_KEY)
  } catch { /* no storage */ }
  return moved
}

// ---- History (completed sessions) -----------------------------------------

export function getHistory() {
  return read(HISTORY_KEY, [])
}

// Turn the in-progress draft into a finished session object (no persistence —
// the caller decides whether it goes to localStorage or Supabase).
export function makeSession(draft, unit = 'kg') {
  // NOTE: `draft.startedAt` and `session.startedAt` are NOT the same thing.
  // The draft's is wall-clock "when this draft/edit was opened" — it exists the
  // moment the log page has no draft to restore, and doubles as the
  // double-submit key in WorkoutTracker. The session's is "when you started
  // training", which is `draft.sessionStartedAt`. This object is built field by
  // field and never spreads the draft, so the two can't mix.
  const now = Date.now()
  const { startedAt, endedAt, durationMs } = sessionTimes(draft, now)
  return {
    id: newId(),
    date: draft.date || Date.now(),
    name: draft.name || '',
    unit,
    startedAt,
    endedAt,
    durationMs,
    // Minutes inside that length, not on top of it (sessionPhases.js).
    warmupMs: phaseMs(draft.warmup, now),
    cooldownMs: phaseMs(draft.cooldown, now),
    // Rows started from a split remember which split, so its stats page
    // (splitStats.js) can count the session even after a duplicate shares its
    // row ids. Kept on the rows, not the session: no table change.
    exercises: stripHints(draft.exercises).map((ex) =>
      draft.programId && ex.plannedExerciseId && !ex.programId ? { ...ex, programId: draft.programId } : ex
    ),
  }
}

// How long the workout took: from the moment you START it — the "Start session"
// tap, or adding your first exercise if you went straight in — to the moment you
// finish it. That's the wall clock a person means by "how long was I training",
// and it's what the summary card reports.
//
// It deliberately counts the time either side of the sets: your setup, the walk
// between machines, the queue for the rack. The cost is that a session you
// started and then wandered away from reads long — which is why the window is
// editable on the saved session, and why the ceiling below is generous rather
// than tight. Recording something correctable beats recording nothing.
//
// `sessionWindow` (first stamped set → last) stays as the fallback for drafts
// that were already in flight when this shipped, and for anything backfilled.
//
// (`durationMs` does sync — sessions.duration_ms has existed since the duration
// column was added. workoutRemote.js degrades gracefully when a database hasn't
// run the migration, which is a different thing.)
const MIN_SESSION_MS = 60 * 1000
const MAX_SESSION_MS = 12 * 60 * 60 * 1000

export function sessionTimes(draft, now = Date.now()) {
  const started = draft?.sessionStartedAt
  if (started) {
    const ms = now - started
    if (ms >= MIN_SESSION_MS && ms <= MAX_SESSION_MS) {
      return { startedAt: started, endedAt: now, durationMs: ms }
    }
  }
  return sessionWindow(draft?.exercises)
}

// When the first set of a session was stamped, or null before anything's been
// logged. Deliberately ungated: the live "session so far" clock in the logger
// runs from the moment you log your first set, whereas sessionWindow below is
// about what's worth SAVING and throws away anything implausible.
export function firstSetAt(exercises) {
  let first = Infinity
  for (const ex of exercises || []) {
    for (const s of ex.sets || []) {
      if (s.completedAt && s.completedAt < first) first = s.completedAt
    }
  }
  return first === Infinity ? null : first
}

export function sessionWindow(exercises) {
  const none = { startedAt: null, endedAt: null, durationMs: null }
  const first = firstSetAt(exercises)
  if (!first) return none
  let last = 0
  for (const ex of exercises || []) {
    for (const s of ex.sets || []) {
      if (s.completedAt > last) last = s.completedAt
    }
  }
  // A single stamp leaves nothing to measure between.
  if (last <= first) return none
  const ms = last - first
  if (ms < MIN_SESSION_MS || ms > MAX_SESSION_MS) return none
  return { startedAt: first, endedAt: last, durationMs: ms }
}

// Add a finished session to the local (anonymous) history, newest-first by date
// so a backdated session lands in the right chronological spot.
export function addLocalSession(session) {
  const history = [session, ...getHistory()].sort((a, b) => b.date - a.date)
  return writeHistory(history)
}

// Replace a session in local history (e.g. after moving it to another day) and
// re-sort so it lands in the right chronological spot.
export function updateLocalSession(session) {
  const history = [session, ...getHistory().filter((s) => s.id !== session.id)].sort((a, b) => b.date - a.date)
  return writeHistory(history)
}

export function clearLocalHistory() {
  try {
    localStorage.removeItem(HISTORY_KEY)
  } catch {
    // ignore
  }
}

export function deleteSession(id) {
  const history = getHistory().filter((s) => s.id !== id)
  write(HISTORY_KEY, history)
  return history
}

// ---- Bodyweight log --------------------------------------------------------
//
// A separate time series from the single `bodyweight` profile field (which is
// "current weight" for the strength tools). Each entry keeps the unit it was
// logged in so the chart can normalise to the display unit. Newest-first.

export function getBodyweightLog() {
  return read(BODYWEIGHT_KEY, [])
}

// Build an entry. `date` defaults to noon today so there's one weigh-in per
// calendar day and the timestamp never lands on a day boundary (tz-safe).
export function makeBodyweightEntry(weight, unit = 'kg', date) {
  let when = date
  if (when == null) {
    const d = new Date()
    d.setHours(12, 0, 0, 0)
    when = d.getTime()
  }
  return { id: newId(), date: when, weight: Number(weight), unit }
}

// Upsert by id, keeping the log sorted newest-first.
export function saveBodyweightEntry(entry) {
  const log = [entry, ...getBodyweightLog().filter((e) => e.id !== entry.id)].sort((a, b) => b.date - a.date)
  write(BODYWEIGHT_KEY, log)
  return log
}

export function deleteBodyweightEntry(id) {
  const log = getBodyweightLog().filter((e) => e.id !== id)
  write(BODYWEIGHT_KEY, log)
  return log
}

// ---- Weekly food log ---------------------------------------------------------
// One entry per week (lib/weeklyLog.js has the shape), newest week first.
const WEEKLY_KEY = 'leon_weekly_log'

export function getWeeklyLog() {
  return read(WEEKLY_KEY, [])
}

// Upsert by week.
export function saveWeeklyEntry(entry) {
  const log = [entry, ...getWeeklyLog().filter((e) => e.weekStart !== entry.weekStart)].sort((a, b) => b.weekStart.localeCompare(a.weekStart))
  write(WEEKLY_KEY, log)
  return log
}

// ---- Day annotations (sick / injury / travel / rest / other) --------------
//
// Independent of workouts — a day can have BOTH a logged session and an
// annotation (e.g. "trained anyway, still recovering"). One annotation per
// calendar day; noon-anchored like the bodyweight log so it never lands on a
// day boundary. Reason list + summary math live in dayLog.js (pure, no
// storage), same split as workoutStats.js for sessions.
const DAY_LOG_KEY = 'leon_day_annotations'

export function getDayAnnotations() {
  return read(DAY_LOG_KEY, [])
}

export function makeDayAnnotation(reason, note, date) {
  let when = date
  if (when == null) {
    const d = new Date()
    d.setHours(12, 0, 0, 0)
    when = d.getTime()
  }
  return { id: newId(), date: when, reason, note: (note || '').trim().slice(0, 300) }
}

// Upsert by id, keeping the log sorted newest-first.
export function saveDayAnnotation(entry) {
  const log = [entry, ...getDayAnnotations().filter((e) => e.id !== entry.id)].sort((a, b) => b.date - a.date)
  write(DAY_LOG_KEY, log)
  return log
}

export function deleteDayAnnotation(id) {
  const log = getDayAnnotations().filter((e) => e.id !== id)
  write(DAY_LOG_KEY, log)
  return log
}

// ---- Injuries --------------------------------------------------------------
//
// A condition with a lifespan, not a day: it opens, it gets better or worse over
// weeks, and it changes what the app recommends the whole time. Deliberately NOT
// modelled as a run of day annotations — marking a day 'injury' spends that day's
// split slot, so a three-week injury would burn twenty-one of them. An annotation
// can POINT at an injury via `injuryId`; that's the only link between the two.
//
// Check-ins and per-exercise verdicts live inside the row rather than in tables
// of their own: they're small, they're never queried apart from their injury, and
// one row keeps the whole thing atomic to save. Model + risk math are in
// injuries.js (pure, no storage), same split dayLog.js has.
const INJURY_KEY = 'leon_injuries'

export function getInjuries() {
  return read(INJURY_KEY, [])
}

// `kind` is 'joint' (an area id from injuryConfig's JOINT_AREAS) or 'muscle' (an
// engine muscle name). Noon-anchored like the other logs so the start date never
// lands on a day boundary and shifts under a timezone.
export function makeInjury({ kind, area, side = null, label = '', note = '', startedAt } = {}) {
  let when = startedAt
  if (when == null) {
    const d = new Date()
    d.setHours(12, 0, 0, 0)
    when = d.getTime()
  }
  return {
    id: newId(),
    kind,
    area,
    side,
    label: (label || '').trim().slice(0, 80),
    status: 'active',
    startedAt: when,
    resolvedAt: null,
    note: (note || '').trim().slice(0, 600),
    checkins: [],
    rehab: [],
    verdicts: {},
  }
}

// One pain rating. Noon-anchored so a day has one check-in; appending twice on
// the same day replaces rather than stacks (see addCheckin).
export function makeCheckin(pain, note, date) {
  let when = date
  if (when == null) {
    const d = new Date()
    d.setHours(12, 0, 0, 0)
    when = d.getTime()
  }
  return { id: newId(), date: when, pain: Math.max(0, Math.min(10, Number(pain))), note: (note || '').trim().slice(0, 300) }
}

// Upsert by id, newest-first by onset.
export function saveInjury(injury) {
  const list = [injury, ...getInjuries().filter((i) => i.id !== injury.id)].sort((a, b) => b.startedAt - a.startedAt)
  write(INJURY_KEY, list)
  return list
}

export function deleteInjury(id) {
  const list = getInjuries().filter((i) => i.id !== id)
  write(INJURY_KEY, list)
  return list
}

// Pure helpers that return a NEW injury — the caller still has to saveInjury it.
// Kept here beside the factories rather than in injuries.js because they build
// storage shapes (ids, noon anchors) rather than reason about them.
export function addCheckin(injury, checkin) {
  const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString()
  const checkins = [checkin, ...(injury.checkins || []).filter((c) => !sameDay(c.date, checkin.date))]
    .sort((a, b) => b.date - a.date)
  return { ...injury, checkins }
}

// One thing you did about it. Noon-anchored like everything else the app dates.
export function makeRehabEntry(kind, note, date) {
  let when = date
  if (when == null) {
    const d = new Date()
    d.setHours(12, 0, 0, 0)
    when = d.getTime()
  }
  return { id: newId(), date: when, kind, note: (note || '').trim().slice(0, 300) }
}

// Note the difference from addCheckin above, which REPLACES same-day entries:
// rehab entries stack. A day can hold both a physio appointment and the
// stretching you did that evening, and a second entry is a second fact rather
// than a correction to the first.
export function addRehab(injury, entry) {
  const rehab = [entry, ...(injury.rehab || [])].sort((a, b) => b.date - a.date)
  return { ...injury, rehab }
}

export function removeRehab(injury, entryId) {
  return { ...injury, rehab: (injury.rehab || []).filter((r) => r.id !== entryId) }
}

// 'hurts' | 'ok' | null (null clears it back to the estimated risk).
export function setVerdict(injury, exerciseId, verdict) {
  const verdicts = { ...(injury.verdicts || {}) }
  if (verdict) verdicts[exerciseId] = verdict
  else delete verdicts[exerciseId]
  return { ...injury, verdicts }
}

// Resolving stamps the end date; reopening clears it, so the calendar band and
// every penalty follow from `status` and `resolvedAt` staying in step.
export function setInjuryStatus(injury, status, when = Date.now()) {
  if (status === 'resolved') {
    const d = new Date(when)
    d.setHours(12, 0, 0, 0)
    return { ...injury, status, resolvedAt: injury.resolvedAt || d.getTime() }
  }
  return { ...injury, status, resolvedAt: null }
}

// ---- Stats -----------------------------------------------------------------

export function sessionStats(session) {
  let sets = 0
  let volume = 0
  for (const ex of session.exercises) {
    const cardio = ex.kind === 'cardio'
    for (const set of ex.sets) {
      // Warm-ups are logged but never count toward working volume or set totals.
      if (set.type === 'warmup') continue
      if (cardio) {
        // A cardio entry "counts" once it has time on it; it adds no volume.
        if (Number(set.duration) > 0) sets += 1
      } else if (set.left) {
        // A unilateral set counts once (one set of the exercise), but volume
        // sums both limbs. Checked per set, not the exercise flag, so a
        // "both" exercise can mix bilateral and unilateral sets correctly.
        const l = set.left || {}, r = set.right || {}
        const lr = Number(l.reps) || 0, rr = Number(r.reps) || 0
        if (lr > 0 || rr > 0) sets += 1
        volume += (Number(l.weight) || 0) * lr + (Number(r.weight) || 0) * rr
      } else {
        const reps = Number(set.reps) || 0
        const weight = Number(set.weight) || 0
        if (reps > 0) sets += 1
        volume += reps * weight
      }
    }
  }
  return { exercises: session.exercises.length, sets, volume }
}

// ---- Per-exercise rep-range targets (double progression) -------------------
// Follow the account (lib/choices.js), one entry per exercise name, so
// re-adding an exercise prefills the range you last trained it in.
const targetKey = (name) => TARGET_PREFIX + name.trim().toLowerCase()

export function getExerciseTarget(name) {
  const saved = readChoice(targetKey(name))
  if (saved) return saved
  // Saved under the name the exercise had before a rename.
  const now = currentExerciseName(name)
  const old = Object.keys(readChoices()).find((k) => k.startsWith(TARGET_PREFIX) && currentExerciseName(k.slice(TARGET_PREFIX.length)) === now)
  return old ? readChoice(old) : null
}

export function saveExerciseTarget(name, repRange) {
  if (!name || !repRange || !(repRange.low > 0) || !(repRange.high >= repRange.low)) return
  writeChoice(targetKey(name), { low: repRange.low, high: repRange.high })
}

// ---- Per-MOVEMENT notes -----------------------------------------------------
//
// A note belongs to the movement, not to the slot it happens to sit in: "pin 7,
// elbows tucked" is the same cue whether Lat Pulldown shows up on Pull day, on
// Upper day, or in a different split entirely. So notes live in one map keyed by
// the movement rather than being copied per planned row and per session.
//
// Keyed by canonical exercise id (survives library renames), falling back to the
// lowercased name only for movements the library has never heard of. A row with
// no id but a name the DB knows is resolved back to that id first: older logs
// and hand-typed rows predate the id link, and without that step "Dumbbell
// Curl" typed by hand would keep a note of its own, separate from the one the
// same movement carries everywhere it was picked from the bank.
const EX_NOTES_KEY = 'leon_exercise_notes' // handed over per account: see ACCOUNT_MAP_KEYS

// Can this movement be logged either way? Only one the DB leaves open ("both"),
// which is exactly the set of movements that get the L/R toggle in the builder
// and the logger. Read from the DB rather than from the row, so a planned row
// and the session it becomes always agree about which movements have two forms.
function lateralityIsOpen(ex, id) {
  if (!ex || ex.kind === 'cardio') return false
  const name = ex.name || ''
  const lib = id ? getExercise(id) : null
  if (lib ? lib.bodyweight : usesBodyweight(name)) return false
  return (lib ? lib.laterality : lateralityFor(name)) === 'both'
}

// The `::unilateral` half of a key, split out so the migration below can take a
// key apart and put it back together around a rewritten base.
const UNI_SUFFIX = '::unilateral'

// Laterality is part of the key. A curl done one arm at a time is a different
// setup from the same curl done with both — different bench, different bracing,
// different cue — so "elbow into the pad" written against one has no business
// showing up on the other. Only a movement that can appear in two forms gets
// two notes; a fixed one keeps the bare key, which is also the key whatever it
// already says was written under.
//
// Cardio is keyed by activity and PLANNED amount instead (see cardioNoteKey).
export function exerciseNoteKey(ex) {
  if (ex?.kind === 'cardio' && loggedActivity(ex)) return cardioNoteKey(ex)
  return movementNoteKey(ex)
}

function movementNoteKey(ex) {
  const id = canonicalExerciseId(ex?.exerciseId || exerciseIdForName(ex?.name))
  const base = id || (ex?.name || '').trim().toLowerCase()
  if (!base) return ''
  return ex?.unilateral && lateralityIsOpen(ex, id) ? `${base}${UNI_SUFFIX}` : base
}

// A 5 min warm-up walk and a 40 min walk are two different things to remember,
// so each cardio has a note per planned amount: `cardio:walk::40min`,
// `cardio:walk::300kcal`. Speed and incline don't split it (an incline walk is
// a walk), and neither does what you actually logged — 37 of a planned 40
// minutes is still the 40-minute walk. Cardio added by hand in a workout has no
// planned amount, so it shares one `::any` note per activity.
//
// '' while a plan row's amount is blank or still being typed (nobody plans
// under 50 calories; that's the start of "300"): it has no note of its own yet.
const MIN_KCAL_FOR_NOTE = 50
function cardioNoteKey(ex) {
  // A logged exercise's sets are a list, a plan row's a count. Only a plan row
  // written before rows carried a prescription falls back to the default one.
  const logged = Array.isArray(ex.sets)
  const cardio = logged ? ex.cardio : cardioOf(ex)
  const base = `cardio:${loggedActivity(ex)}`
  if (!cardio?.target) return logged ? `${base}::any` : ''
  const { by } = cardio.target
  const value = Number(cardio.target.value)
  if (!(value > 0) || (by === 'kcal' && value < MIN_KCAL_FOR_NOTE)) return ''
  return `${base}::${value}${by === 'kcal' ? 'kcal' : 'min'}`
}

// Cardio's own note if it has one — an empty one counts, it was cleared on
// purpose. Until then:
//   - a row marked `noteFor` shows the copy it carries, as long as it's still
//     the activity that copy was written for;
//   - anything older shows the one note its movement had when every duration
//     shared it, so nothing already written disappears.
function cardioNote(ex) {
  const key = exerciseNoteKey(ex)
  const map = getExerciseNotesMap()
  if (key && Object.hasOwn(map, key)) return map[key]
  if (ex.noteFor) return ex.noteFor === loggedActivity(ex) ? ex.note || '' : ''
  return map[movementNoteKey(ex)] || ex.note || ''
}

// The note to show on a row or a logged exercise: the shared one, else the
// copy it carries. Always this, never `getExerciseNote(ex) || ex.note` — a
// cleared cardio note is '' and has to stay cleared.
export function noteForRow(ex) {
  return ex?.kind === 'cardio' ? cardioNote(ex) : getExerciseNote(ex) || ex?.note || ''
}

// The whole map, for the caller that needs to sync it as a unit (login merge,
// push-to-remote) rather than one movement at a time.
export function getExerciseNotesMap() {
  return read(EX_NOTES_KEY, {})
}

export function saveExerciseNotesMap(map) {
  write(EX_NOTES_KEY, map || {})
}

export function getExerciseNote(ex) {
  if (ex?.kind === 'cardio') return cardioNote(ex)
  const key = exerciseNoteKey(ex)
  if (!key) return ''
  return getExerciseNotesMap()[key] || ''
}

export function saveExerciseNote(ex, note) {
  const key = exerciseNoteKey(ex)
  if (!key) return
  const map = getExerciseNotesMap()
  const trimmed = (note || '').slice(0, 300)
  // A cleared cardio note is kept as '' so the older shared one stays hidden.
  if (trimmed || key.startsWith('cardio:')) map[key] = trimmed
  else delete map[key]
  saveExerciseNotesMap(map)
}

// One-time lift of the notes that already exist, so nothing written before this
// was shared disappears: planned rows first (deliberate, template-level cues),
// then session notes, newest first. Never overwrites a key already present, and
// runs at most once — after that the map is the source of truth and an empty
// note is a real answer.
const EX_NOTES_MIGRATED_KEY = 'leon_exercise_notes_migrated'

// Notes written under a bare NAME by a row that had no id, for a movement the
// library does know — fold them onto that movement's id key, which is where
// every reader now looks. Left alone they'd simply go quiet, and the note would
// read as never written. An id key that already says something wins: it was
// written against the movement itself rather than against one row's spelling.
//
// Separately flagged from the seed below, because it has to run for everyone —
// including the accounts that passed the seed long ago.
const EX_NOTES_FOLDED_KEY = 'leon_exercise_notes_folded'

function foldNameKeyedNotes() {
  if (read(EX_NOTES_FOLDED_KEY, false)) return
  const map = read(EX_NOTES_KEY, {})
  let changed = false
  for (const [key, note] of Object.entries(map)) {
    const uni = key.endsWith(UNI_SUFFIX)
    const base = uni ? key.slice(0, -UNI_SUFFIX.length) : key
    const id = canonicalExerciseId(exerciseIdForName(base))
    if (!id || id === base) continue
    // Re-derived rather than reassembled, so a name that turns out to belong to
    // a FIXED-laterality movement loses a `::unilateral` it should never have
    // carried — the DB is only consultable now that the name has an id.
    const target = exerciseNoteKey({ exerciseId: id, name: base, unilateral: uni })
    if (!map[target]) map[target] = note
    delete map[key]
    changed = true
  }
  if (changed) write(EX_NOTES_KEY, map)
  write(EX_NOTES_FOLDED_KEY, true)
}

export function migrateExerciseNotes(programs = [], sessions = []) {
  foldNameKeyedNotes()
  if (read(EX_NOTES_MIGRATED_KEY, false)) return
  const map = read(EX_NOTES_KEY, {})
  const seed = (ex) => {
    const key = exerciseNoteKey(ex)
    if (!key || !ex.note || map[key]) return
    map[key] = ex.note.slice(0, 300)
  }
  for (const p of programs) for (const d of p.days || []) for (const pe of d.exercises || []) seed(pe)
  for (const s of sessions) for (const ex of s.exercises || []) seed(ex)
  write(EX_NOTES_KEY, map)
  write(EX_NOTES_MIGRATED_KEY, true)
}
