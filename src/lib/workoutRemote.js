// Remote workout history — the Supabase side of the store.
// Used when a user is logged in; mirrors the localStorage functions in
// workoutStore.js but talks to the `sessions` table. Row-level security means
// each user only ever touches their own rows.
import { supabase } from './supabase'
import { mergeCoachPrograms, isLockedProgram } from './coachSync'
import { guardWrite, reconcileRotations } from './rotationSync'
import { getProgramsState } from './workoutStore'
import { readUnsent, dropUnsent, withUnsent } from './unsentSplits'
import { settleDeleted, withoutDeleted } from './deletedSplits'
import { saveSnapshotPart, saveSnapshotParts, patchSnapshotPart, readSnapshot, currentAccountId, upsertById, updateById, removeById } from './snapshot'

// DB row <-> app session shape (dates are ms in the app, timestamptz in the DB).
function fromRow(row) {
  return {
    id: row.id,
    date: new Date(row.date).getTime(),
    name: row.name || '',
    unit: row.unit || 'kg',
    exercises: Array.isArray(row.exercises) ? row.exercises : [],
    // When training actually ran. Null on anything logged before these columns
    // existed, or on a session whose window wasn't plausible.
    startedAt: row.started_at ? new Date(row.started_at).getTime() : null,
    endedAt: row.ended_at ? new Date(row.ended_at).getTime() : null,
    durationMs: row.duration_ms ?? null,
    warmupMs: row.warmup_ms ?? null,
    cooldownMs: row.cooldown_ms ?? null,
  }
}

function toRow(userId, session) {
  return {
    id: session.id,
    user_id: userId,
    // Noon-pinned calendar day — the app buckets by this and only this. The
    // clock times below never feed day bucketing.
    date: new Date(session.date).toISOString(),
    name: session.name || null,
    unit: session.unit || 'kg',
    exercises: session.exercises || [],
    started_at: session.startedAt ? new Date(session.startedAt).toISOString() : null,
    ended_at: session.endedAt ? new Date(session.endedAt).toISOString() : null,
    duration_ms: session.durationMs ?? null,
    warmup_ms: session.warmupMs ?? null,
    cooldown_ms: session.cooldownMs ?? null,
  }
}

// True when a write failed only because one of the timing columns isn't in the
// schema yet (schema.sql hasn't been re-run against this database). Lets us
// retry without them so saving a workout never breaks on an older database —
// you lose the timing, not the session.
const PHASE_COLUMNS = ['warmup_ms', 'cooldown_ms']
const TIMING_COLUMNS = ['duration_ms', 'started_at', 'ended_at', ...PHASE_COLUMNS]

function missingTimingColumn(error) {
  if (!error) return false
  return (
    error.code === 'PGRST204' ||
    (typeof error.message === 'string' && TIMING_COLUMNS.some((c) => error.message.includes(c)))
  )
}

const without = (row, columns) => Object.fromEntries(Object.entries(row).filter(([k]) => !columns.includes(k)))

// Runs `send(shape)`, where `shape` drops the columns this database may not have
// yet. Newest columns go first: a database missing only those keeps the rest.
async function sendWithTiming(send) {
  let { error } = await send((row) => row)
  if (missingTimingColumn(error)) ({ error } = await send((row) => without(row, PHASE_COLUMNS)))
  if (missingTimingColumn(error)) ({ error } = await send((row) => without(row, TIMING_COLUMNS)))
  if (error) throw error
}

// The whole workout history, newest first.
//
// For the signed-in account it doesn't download everything each time: this
// device keeps a copy (lib/snapshot.js) and asks only for the sessions
// changed since (sessions.updated_at, stamped by the database), plus the bare
// list of ids so a session deleted on another device drops out here too.
// Anything off — no copy yet, the column not in the database yet, a copy that
// doesn't add up to the server's list — downloads the whole history as before.
//
// Pages often ask at the same moment (the dashboard and its training-hours
// card); they share one download. Each gets its own array.
const historyInFlight = new Map()
export function fetchRemoteHistory(userId) {
  let pending = historyInFlight.get(userId)
  if (!pending) {
    pending = loadHistory(userId).finally(() => historyInFlight.delete(userId))
    historyInFlight.set(userId, pending)
  }
  return pending.then((list) => list.slice())
}

// Rows changed a moment before the last visit are asked for again: a write
// that started before that visit can land after it.
const CURSOR_OVERLAP_MS = 5 * 60 * 1000

function newestUpdate(rows, from = null) {
  let max = from
  for (const r of rows) if (r.updated_at && (!max || Date.parse(r.updated_at) > Date.parse(max))) max = r.updated_at
  return max
}

// The column isn't in the database yet (schema.sql not re-run).
const missingUpdatedAt = (error) => !!error && (error.code === '42703' || /updated_at/.test(error.message || ''))

async function loadHistory(userId) {
  const own = userId === currentAccountId()
  const snap = own ? readSnapshot(userId) : null
  if (Array.isArray(snap?.sessions) && snap.sessionsCursor) {
    const synced = await syncHistory(userId, snap.sessions, snap.sessionsCursor)
    if (synced) return synced
  }
  return fullHistory(userId, own)
}

async function fullHistory(userId, own) {
  const { data, error } = await supabase
    .from('sessions')
    .select('*')
    .eq('user_id', userId)
    .order('date', { ascending: false })
  if (error) throw error
  const rows = data || []
  const sessions = rows.map(fromRow)
  if (own) saveSnapshotParts(userId, { sessions, sessionsCursor: newestUpdate(rows) })
  return sessions
}

// Null means "download it all instead".
async function syncHistory(userId, cached, cursor) {
  const since = new Date(Date.parse(cursor) - CURSOR_OVERLAP_MS).toISOString()
  const [changed, ids] = await Promise.all([
    supabase.from('sessions').select('*').eq('user_id', userId).gt('updated_at', since),
    supabase.from('sessions').select('id').eq('user_id', userId),
  ])
  if (missingUpdatedAt(changed.error)) return null
  if (changed.error) throw changed.error
  if (ids.error) throw ids.error
  const onServer = new Set((ids.data || []).map((r) => r.id))
  const sessions = upsertById(cached.filter((s) => onServer.has(s.id)), (changed.data || []).map(fromRow))
  // Every server session should now be here exactly once; if not, the copy
  // missed something the changes don't cover.
  if (sessions.length !== onServer.size) return null
  if (!changed.data?.length && sessions.length === cached.length) return sessions // nothing new
  saveSnapshotParts(userId, { sessions, sessionsCursor: newestUpdate(changed.data || [], cursor) })
  return sessions
}

// The device's copy (lib/snapshot.js) takes each saved change straight away.
const patchSessions = (userId, fn) => patchSnapshotPart(userId, 'sessions', fn)

export async function insertRemoteSession(userId, session) {
  const row = toRow(userId, session)
  await sendWithTiming((shape) => supabase.from('sessions').insert(shape(row)))
  patchSessions(userId, (list) => upsertById(list, [fromRow(row)]))
  return session
}

export async function insertRemoteSessions(userId, sessions) {
  if (!sessions.length) return
  const rows = sessions.map((s) => toRow(userId, s))
  await sendWithTiming((shape) => supabase.from('sessions').insert(rows.map(shape)))
  patchSessions(userId, (list) => upsertById(list, rows.map(fromRow)))
}

export async function deleteRemoteSession(id) {
  const { error } = await supabase.from('sessions').delete().eq('id', id)
  if (error) throw error
  patchSessions(null, (list) => removeById(list, id))
}

// Move a saved session to another day. Only the date changes; RLS keeps this
// scoped to the user's own rows.
export async function updateRemoteSessionDate(id, date) {
  const { error } = await supabase
    .from('sessions')
    .update({ date: new Date(date).toISOString() })
    .eq('id', id)
  if (error) throw error
  const at = new Date(new Date(date).toISOString()).getTime()
  patchSessions(null, (list) => updateById(list, id, (s) => ({ ...s, date: at })))
}

// Correct when a saved session started and ended. Only the timing columns
// change — `date` stays exactly where it is, so a time edit can never move a
// workout to another day. Degrades to a no-op on a database that hasn't run
// the migration, matching the insert/update paths above.
export async function updateRemoteSessionTimes(id, startedAt, endedAt, durationMs) {
  const patch = {
    started_at: startedAt ? new Date(startedAt).toISOString() : null,
    ended_at: endedAt ? new Date(endedAt).toISOString() : null,
    duration_ms: durationMs ?? null,
  }
  const { error } = await supabase.from('sessions').update(patch).eq('id', id)
  if (error && !missingTimingColumn(error)) throw error
  if (!error) {
    patchSessions(null, (list) => updateById(list, id, (s) => ({
      ...s, startedAt: startedAt || null, endedAt: endedAt || null, durationMs: durationMs ?? null,
    })))
  }
}

// Overwrite a saved session in place (editing a past workout). Updates the
// existing row rather than inserting; RLS scopes it to the user's own rows.
export async function updateRemoteSession(userId, session) {
  const row = toRow(userId, session)
  await sendWithTiming((shape) => supabase.from('sessions').update(shape(row)).eq('id', session.id))
  patchSessions(userId, (list) => updateById(list, session.id, () => fromRow(row)))
  return session
}

// ---- Training programs (routines) ------------------------------------------
// A list of routines + which one is active, stored as one jsonb blob in the
// `programs` table (one row per user, keyed by user_id — same table/column as
// before multi-routine support, just a richer shape inside it, so no schema
// migration was needed). If the table doesn't exist yet, reads return an
// empty state and saves no-op so the app degrades gracefully.
function missingProgramsTable(error) {
  if (!error) return false
  return error.code === '42P01' || (typeof error.message === 'string' && /relation .*programs.* does not exist/i.test(error.message))
}

// A row saved before multi-routine support holds a single program directly
// (has `.days`) rather than `{programs, activeId}`. Wrap it so it survives as
// that user's first (active) routine.
function migrateLegacyProgramShape(data) {
  if (!data) return { programs: [], activeId: null }
  if (Array.isArray(data.programs)) return data
  if (data.days) return { programs: [data], activeId: data.id }
  return { programs: [], activeId: null }
}

// Your splits, with any your coach has sent merged in (lib/coachSync.js) and
// saved back when that changed something. `coach: false` reads the row as it
// is — the coach reading a CLIENT's splits must never merge or write.
// `wait: true` waits for that save, and throws if it didn't land.
export async function fetchRemoteProgramsState(userId, { coach = true, wait = false } = {}) {
  const { state, changed } = await loadProgramsState(userId, { coach })
  if (changed) {
    const saved = upsertRemoteProgramsState(userId, state)
    if (wait) await saved
    else saved.catch(() => {})
  }
  return state
}

async function loadProgramsState(userId, { coach = true } = {}) {
  // Read before asking the server as well as after: a split whose save lands
  // in between is off the waiting list but not in this answer.
  const waiting = coach ? readUnsent(userId) : []
  const { data, error } = await supabase.from('programs').select('data').eq('user_id', userId).maybeSingle()
  if (error) {
    if (error.code === 'PGRST116' || missingProgramsTable(error)) return { state: { programs: [], activeId: null }, changed: false } // no row / no table yet
    throw error
  }
  const fetched = migrateLegacyProgramShape(data?.data)
  if (!coach) return { state: fetched, changed: false }
  // A rotation this device moved on but never got to the server (a finish on a
  // dropped signal) wins over the server's older one, and goes up now.
  const reconciled = reconcileRotations(fetched, getProgramsState())
  const rows = await fetchRemoteCoachPrograms(userId)
  // Splits made here that the server doesn't have yet (lib/unsentSplits.js).
  // Minus the ones deleted here that it still has (lib/deletedSplits.js).
  settleDeleted(userId, fetched.programs, rows?.map((r) => r.id))
  const state = withoutDeleted(userId, withUnsent(reconciled, [...waiting, ...readUnsent(userId)], getProgramsState()))
  // Couldn't ask (offline, or no coaching tables yet): leave everything as it
  // is — reading a failure as "no programs" would unlock every sent split.
  const merged = rows === null || (!rows.length && !state.programs.some(isLockedProgram)) ? state : mergeCoachPrograms(state, rows)
  snapshotProgram(userId, merged)
  return { state: merged, changed: merged !== fetched }
}

// The device's copy keeps the active split, as fetchRemoteProgram returns it.
function snapshotProgram(userId, state) {
  saveSnapshotPart(userId, 'program', state.programs.find((p) => p.id === state.activeId) || null)
}

// The programs this account's CURRENT coach has sent it (RLS hides any from a
// coach it's no longer linked to), or null when the question couldn't be asked.
export async function fetchRemoteCoachPrograms(userId) {
  try {
    const { data, error } = await supabase.from('coach_programs').select('id, data, make_active, updated_at').eq('client_id', userId)
    return error ? null : data || []
  } catch {
    return null
  }
}

export async function upsertRemoteProgramsState(userId, listState) {
  // Whoever is saving may hold a list from before a split was deleted.
  const state = withoutDeleted(userId, listState)
  const { error } = await supabase.from('programs').upsert({ user_id: userId, data: state, updated_at: new Date().toISOString() })
  if (error && !missingProgramsTable(error)) throw error
  dropUnsent(userId, state.programs.map((p) => p.id))
  snapshotProgram(userId, state)
  return state
}

// Get the splits waiting in lib/unsentSplits.js to the server. Stops as soon
// as none are left — sent by another page's read, or deleted meanwhile.
export async function sendUnsentSplits(userId) {
  for (let attempt = 0; readUnsent(userId).length; attempt++) {
    try {
      const { state } = await loadProgramsState(userId)
      if (readUnsent(userId).length) await upsertRemoteProgramsState(userId, state)
      return
    } catch (e) {
      if (attempt >= PUSH_RETRY_MS.length) throw e
      await new Promise((r) => setTimeout(r, PUSH_RETRY_MS[attempt]))
    }
  }
}

// The active routine, or null if none exists yet (same shape callers expect
// from before multi-routine support).
export async function fetchRemoteProgram(userId) {
  const state = await fetchRemoteProgramsState(userId)
  return state.programs.find((p) => p.id === state.activeId) || null
}

// Upsert one routine into the remote list (read-modify-write over the single
// row). Preserves the current active id unless there isn't one yet.
//
// A write older than the server's copy (a retry, or a slow request overtaken by
// a newer one) keeps the server's rotation rather than rolling it back
// (rotationSync.guardWrite).
export async function upsertRemoteProgram(userId, program) {
  const state = await fetchRemoteProgramsState(userId)
  const idx = state.programs.findIndex((p) => p.id === program.id)
  const next = idx === -1 ? program : guardWrite(program, state.programs[idx])
  const programs = idx === -1 ? [...state.programs, next] : state.programs.map((p, i) => (i === idx ? next : p))
  const activeId = state.activeId || program.id
  return upsertRemoteProgramsState(userId, { programs, activeId })
}

// upsertRemoteProgram that doesn't give up on the first dropped request. The
// split is already saved on this device; this is getting it to the server,
// where every page reads it from. Retries back off (a signal that just dropped
// rarely comes back within a second); if all fail, the next load's
// reconcileRotations sends this device's newer rotation up anyway.
const PUSH_RETRY_MS = [2000, 6000, 15000]
export async function pushRemoteProgram(userId, program) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await upsertRemoteProgram(userId, program)
    } catch (e) {
      if (attempt >= PUSH_RETRY_MS.length) throw e
      await new Promise((r) => setTimeout(r, PUSH_RETRY_MS[attempt]))
    }
  }
}

// Did this session reach the server? For a save that errored on the way back —
// the row can land and the reply still be lost — so the caller doesn't undo a
// workout that's actually saved. False when the question can't be answered.
export async function remoteSessionExists(id) {
  try {
    const { data, error } = await supabase.from('sessions').select('id').eq('id', id).maybeSingle()
    return !error && !!data
  } catch {
    return false
  }
}

// The split pages save the WHOLE list from the copy they loaded — which can be
// older than a rotation another page has moved on since (finish a session, then
// come back to an editor still open). Guard each split the same way as a single
// write: the days are the editor's, the newer rotation is kept.
export async function saveRemoteProgramsState(userId, listState) {
  // A split made since this copy was loaded stays in the list.
  const state = withUnsent(listState, readUnsent(userId), getProgramsState())
  const current = await fetchRemoteProgramsState(userId)
  const byId = new Map(current.programs.map((p) => [p.id, p]))
  const programs = state.programs.map((p) => guardWrite(p, byId.get(p.id)))
  return upsertRemoteProgramsState(userId, { ...state, programs })
}

export async function setActiveRemoteProgram(userId, id) {
  const state = await fetchRemoteProgramsState(userId)
  return upsertRemoteProgramsState(userId, { ...state, activeId: id })
}

export async function deleteRemoteProgramById(userId, id) {
  const state = await fetchRemoteProgramsState(userId)
  const programs = state.programs.filter((p) => p.id !== id)
  const next = programs.find((p) => !p.archived) || programs[0]
  const activeId = state.activeId === id ? (next?.id || null) : state.activeId
  return upsertRemoteProgramsState(userId, { programs, activeId })
}

// ---- Specialization blocks -------------------------------------------------
// One row per user, the whole list as a jsonb array. Degrades gracefully if the
// `blocks` table migration hasn't been run (reads null, saves no-op).
function missingBlocksTable(error) {
  if (!error) return false
  return error.code === '42P01' || (typeof error.message === 'string' && /relation .*blocks.* does not exist/i.test(error.message))
}

export async function fetchRemoteBlocks(userId) {
  const { data, error } = await supabase.from('blocks').select('data').eq('user_id', userId).maybeSingle()
  if (error) {
    if (error.code === 'PGRST116' || missingBlocksTable(error)) {
      saveSnapshotPart(userId, 'blocks', null)
      return null
    }
    throw error
  }
  const blocks = Array.isArray(data?.data) ? data.data : null
  saveSnapshotPart(userId, 'blocks', blocks)
  return blocks
}

export async function upsertRemoteBlocks(userId, blocks) {
  const { error } = await supabase.from('blocks').upsert({ user_id: userId, data: blocks, updated_at: new Date().toISOString() })
  if (error && !missingBlocksTable(error)) throw error
  if (!error) saveSnapshotPart(userId, 'blocks', blocks)
  return blocks
}

// ---- Exercise notes ---------------------------------------------------------
// One row per user, the whole {movementKey: note} map as a jsonb object — same
// shape as the local `leon_exercise_notes` map, so syncing it is a straight
// read/replace rather than a per-note diff. Degrades gracefully if the
// `exercise_notes` table migration hasn't been run yet.
function missingExerciseNotesTable(error) {
  if (!error) return false
  return error.code === '42P01' || (typeof error.message === 'string' && /relation .*exercise_notes.* does not exist/i.test(error.message))
}

export async function fetchRemoteExerciseNotes(userId) {
  const { data, error } = await supabase.from('exercise_notes').select('data').eq('user_id', userId).maybeSingle()
  if (error) {
    if (error.code === 'PGRST116' || missingExerciseNotesTable(error)) return {}
    throw error
  }
  return data?.data && typeof data.data === 'object' ? data.data : {}
}

export async function upsertRemoteExerciseNotes(userId, notes) {
  const { error } = await supabase.from('exercise_notes').upsert({ user_id: userId, data: notes, updated_at: new Date().toISOString() })
  if (error && !missingExerciseNotesTable(error)) throw error
  return notes
}

// ---- Coach: client list -----------------------------------------------------
// One row per coach, the whole client list as a jsonb array — same pattern as
// `exercise_notes`. Null when there's no row yet OR the `clients` table hasn't
// been created: either way this device's copy is all there is, and the caller
// seeds the account from it.
function missingClientsTable(error) {
  if (!error) return false
  return error.code === '42P01' || error.code === 'PGRST205' || (typeof error.message === 'string' && /(relation|table) .*clients.* (does not exist|schema cache)/i.test(error.message))
}

// { list, stamp }: `stamp` is the row's updated_at, handed back on the save.
export async function fetchRemoteClients(userId) {
  const { data, error } = await supabase.from('clients').select('data, updated_at').eq('user_id', userId).maybeSingle()
  if (error) {
    if (error.code === 'PGRST116' || missingClientsTable(error)) return null
    throw error
  }
  return data ? { list: Array.isArray(data.data) ? data.data : [], stamp: data.updated_at } : null
}

// Saves the list only if the row is still the one read as `stamp` (null: there
// was no row). False: another device saved first, so read again (clientsSync.js).
export async function saveRemoteClients(userId, clients, stamp) {
  const row = { data: clients, updated_at: new Date().toISOString() }
  if (stamp === null) {
    const { error } = await supabase.from('clients').insert({ user_id: userId, ...row })
    if (error?.code === '23505') return false // the row was made meanwhile
    if (error && !missingClientsTable(error)) throw error
    return true
  }
  const { data, error } = await supabase.from('clients').update(row).eq('user_id', userId).eq('updated_at', stamp).select('user_id')
  if (error) throw error
  return data.length > 0
}

// ---- Bodyweight log --------------------------------------------------------
// Mirrors the localStorage bodyweight functions but talks to the
// `bodyweight_log` table. RLS keeps each user to their own rows.
function bwFromRow(row) {
  return {
    id: row.id,
    date: new Date(row.date).getTime(),
    weight: Number(row.weight),
    unit: row.unit || 'kg',
    // Only read for old weigh-ins saved without a time (workoutStats weighInTime).
    addedAt: row.created_at ? new Date(row.created_at).getTime() : null,
  }
}

function bwToRow(userId, entry) {
  return {
    id: entry.id,
    user_id: userId,
    date: new Date(entry.date).toISOString(),
    weight: entry.weight,
    unit: entry.unit || 'kg',
  }
}

export async function fetchRemoteBodyweight(userId) {
  const { data, error } = await supabase
    .from('bodyweight_log')
    .select('*')
    .eq('user_id', userId)
    .order('date', { ascending: false })
  if (error) throw error
  return (data || []).map(bwFromRow)
}

export async function upsertRemoteBodyweight(userId, entry) {
  const { error } = await supabase.from('bodyweight_log').upsert(bwToRow(userId, entry))
  if (error) throw error
  return entry
}

export async function deleteRemoteBodyweight(id) {
  const { error } = await supabase.from('bodyweight_log').delete().eq('id', id)
  if (error) throw error
}

// ---- Weekly food log ----------------------------------------------------------
// The `weekly_log` table (one row per user per week); the coach can read a
// linked client's.
function weeklyFromRow(row) {
  const n = (v) => (v == null ? null : Number(v))
  return { weekStart: row.week_start, calories: n(row.calories), protein: n(row.protein), carbs: n(row.carbs), fat: n(row.fat), bodyFat: n(row.body_fat) }
}

export async function fetchRemoteWeeklyLog(userId) {
  const { data, error } = await supabase
    .from('weekly_log')
    .select('*') // carbs and fat came later: naming them fails until the SQL is run
    .eq('user_id', userId)
    .order('week_start', { ascending: false })
  if (error) throw error
  return (data || []).map(weeklyFromRow)
}

// Returns the week as it was saved. A database without the carbs and fat
// columns yet (schema.sql, 2026-12-22) still takes the rest of the week.
const MISSING_COLUMN = ['PGRST204', '42703']

export async function upsertRemoteWeeklyLog(userId, entry) {
  const row = {
    user_id: userId,
    week_start: entry.weekStart,
    calories: entry.calories,
    protein: entry.protein,
    body_fat: entry.bodyFat,
    updated_at: new Date().toISOString(),
  }
  const save = (r) => supabase.from('weekly_log').upsert(r, { onConflict: 'user_id,week_start' })
  const { error } = await save({ ...row, carbs: entry.carbs ?? null, fat: entry.fat ?? null })
  if (!error) return entry
  if (!MISSING_COLUMN.includes(error.code)) throw error
  const retry = await save(row)
  if (retry.error) throw retry.error
  return { ...entry, carbs: null, fat: null }
}

// ---- Day annotations --------------------------------------------------------
// Mirrors the localStorage day-annotation functions but talks to the
// `day_annotations` table. Degrades gracefully if the migration hasn't been
// run yet (reads empty, writes throw so the caller falls back to local —
// same pattern as blocks).
function missingDayAnnotationsTable(error) {
  if (!error) return false
  return error.code === '42P01' || (typeof error.message === 'string' && /relation .*day_annotations.* does not exist/i.test(error.message))
}

// `injury_id` arrived after the table did, so a database that hasn't had the
// latest schema.sql run against it won't have the column. Same deal as the
// timing columns on sessions: retry without it rather than lose the mark-off.
function missingInjuryIdColumn(error) {
  if (!error) return false
  return error.code === 'PGRST204' || (typeof error.message === 'string' && error.message.includes('injury_id'))
}

function dayLogFromRow(row) {
  return {
    id: row.id,
    date: new Date(row.date).getTime(),
    reason: row.reason,
    note: row.note || '',
    injuryId: row.injury_id || null,
  }
}

function dayLogToRow(userId, entry) {
  return {
    id: entry.id,
    user_id: userId,
    date: new Date(entry.date).toISOString(),
    reason: entry.reason,
    note: entry.note || null,
    injury_id: entry.injuryId || null,
  }
}

export async function fetchRemoteDayAnnotations(userId) {
  const { data, error } = await supabase
    .from('day_annotations')
    .select('*')
    .eq('user_id', userId)
    .order('date', { ascending: false })
  if (error) {
    if (missingDayAnnotationsTable(error)) {
      saveSnapshotPart(userId, 'annotations', [])
      return []
    }
    throw error
  }
  const annotations = (data || []).map(dayLogFromRow)
  saveSnapshotPart(userId, 'annotations', annotations)
  return annotations
}

export async function upsertRemoteDayAnnotation(userId, entry) {
  const row = dayLogToRow(userId, entry)
  let { error } = await supabase.from('day_annotations').upsert(row)
  if (missingInjuryIdColumn(error)) {
    const { injury_id, ...rest } = row // eslint-disable-line no-unused-vars
    ;({ error } = await supabase.from('day_annotations').upsert(rest))
  }
  if (error) throw error
  patchSnapshotPart(userId, 'annotations', (list) => upsertById(list, [dayLogFromRow(row)]))
  return entry
}

export async function deleteRemoteDayAnnotation(id) {
  const { error } = await supabase.from('day_annotations').delete().eq('id', id)
  if (error) throw error
  patchSnapshotPart(null, 'annotations', (list) => removeById(list, id))
}

// ---- Injuries ----------------------------------------------------------------
// Mirrors the localStorage injury functions but talks to the `injuries` table.
// Same graceful degradation as day annotations: reads empty and writes throw if
// the migration hasn't been run, so the caller falls back to local-only.
//
// `checkins` and `verdicts` ride along as jsonb rather than tables of their own —
// they're only ever read with their injury, and one row keeps a check-in and the
// status change that followed it atomic.
function missingInjuriesTable(error) {
  if (!error) return false
  return error.code === '42P01' || (typeof error.message === 'string' && /relation .*injuries.* does not exist/i.test(error.message))
}

// `rehab` arrived after the table did, so a database that hasn't had the latest
// schema.sql run against it won't have the column. Same treatment as
// day_annotations.injury_id: retry without it rather than lose the whole save.
function missingRehabColumn(error) {
  if (!error) return false
  return error.code === 'PGRST204' || (typeof error.message === 'string' && error.message.includes('rehab'))
}

function injuryFromRow(row) {
  return {
    id: row.id,
    kind: row.kind,
    area: row.area,
    side: row.side || null,
    label: row.label || '',
    status: row.status || 'active',
    startedAt: new Date(row.started_at).getTime(),
    resolvedAt: row.resolved_at ? new Date(row.resolved_at).getTime() : null,
    note: row.note || '',
    checkins: (row.checkins || []).map((c) => ({ ...c, date: new Date(c.date).getTime() })),
    rehab: (row.rehab || []).map((r) => ({ ...r, date: new Date(r.date).getTime() })),
    verdicts: row.verdicts || {},
  }
}

function injuryToRow(userId, injury) {
  return {
    id: injury.id,
    user_id: userId,
    kind: injury.kind,
    area: injury.area,
    side: injury.side || null,
    label: injury.label || null,
    status: injury.status || 'active',
    started_at: new Date(injury.startedAt).toISOString(),
    resolved_at: injury.resolvedAt ? new Date(injury.resolvedAt).toISOString() : null,
    note: injury.note || null,
    // Dates inside the jsonb go over as ISO too, so the column reads the same
    // way from psql as every timestamptz beside it.
    checkins: (injury.checkins || []).map((c) => ({ ...c, date: new Date(c.date).toISOString() })),
    rehab: (injury.rehab || []).map((r) => ({ ...r, date: new Date(r.date).toISOString() })),
    verdicts: injury.verdicts || {},
    updated_at: new Date().toISOString(),
  }
}

export async function fetchRemoteInjuries(userId) {
  const { data, error } = await supabase
    .from('injuries')
    .select('*')
    .eq('user_id', userId)
    .order('started_at', { ascending: false })
  if (error) {
    if (missingInjuriesTable(error)) return []
    throw error
  }
  return (data || []).map(injuryFromRow)
}

export async function upsertRemoteInjury(userId, injury) {
  const row = injuryToRow(userId, injury)
  let { error } = await supabase.from('injuries').upsert(row)
  if (missingRehabColumn(error)) {
    const { rehab, ...rest } = row // eslint-disable-line no-unused-vars
    ;({ error } = await supabase.from('injuries').upsert(rest))
  }
  if (error) throw error
  return injury
}

export async function deleteRemoteInjury(id) {
  const { error } = await supabase.from('injuries').delete().eq('id', id)
  if (error) throw error
}

// Anonymized contribution to the shared strength dataset. No user id is
// attached (the table has no such column) — RLS lets any signed-in user insert
// but no one read it back through the app; you read it in the dashboard.
export async function insertSharedLifts(rows) {
  if (!rows.length) return
  const { error } = await supabase.from('shared_lifts').insert(rows)
  if (error) throw error
}

// Guests can't write to the table directly — they go through the Turnstile-
// protected edge function instead.
const CONTRIBUTE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/contribute-lifts`

export async function submitGuestLifts(token, lifts, hp = '') {
  if (!lifts.length) return
  await fetch(CONTRIBUTE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
    body: JSON.stringify({ token, hp, lifts }),
  })
}
