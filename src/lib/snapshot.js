// A copy of the signed-in account's own data, kept on this device so the
// dashboard opens on it straight away instead of waiting for the server. The
// server's answer replaces it a moment later.
//
// One entry per account (the account switcher keeps several signed in), under
// `leon_snapshot_<userId>`. Parts:
//   sessions     — the workout history, as fetchRemoteHistory returns it
//   sessionsCursor — the newest `updated_at` among them (server time), so the
//                  next visit downloads only what changed since; null when
//                  the list can't be trusted to be whole
//   program      — the active split, as fetchRemoteProgram returns it (may be null)
//   blocks       — as fetchRemoteBlocks returns it (may be null)
//   annotations  — as fetchRemoteDayAnnotations returns it
//   profile      — the profile row
//
// lib/workoutRemote.js keeps it current: every read stores what came back and
// every write on this device patches it in, so a workout you just finished or a
// split you just edited is already there on the next open. Only the account
// that's signed in is stored — a coach reading or writing a client's data
// leaves no copy behind.

import { supabase } from './supabase'

const PREFIX = 'leon_snapshot_'
const YEAR_MS = 366 * 24 * 60 * 60 * 1000

const keyFor = (userId) => `${PREFIX}${userId}`

// The account signed in on this device, from supabase-js's own saved session.
export function currentAccountId() {
  if (!supabase) return null
  try {
    return JSON.parse(localStorage.getItem(supabase.auth.storageKey))?.user?.id || null
  } catch {
    return null
  }
}

export function readSnapshot(userId) {
  if (!userId) return null
  try {
    const snap = JSON.parse(localStorage.getItem(keyFor(userId)))
    return snap && typeof snap === 'object' ? snap : null
  } catch {
    return null
  }
}

// Enough to draw the dashboard without the server.
export function hasDashboardSnapshot(snap) {
  return !!snap && Array.isArray(snap.sessions) && 'program' in snap && 'blocks' in snap && Array.isArray(snap.annotations)
}

function tryWrite(userId, snap) {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(snap))
    return true
  } catch {
    return false
  }
}

// Storage is shared with everything else the app keeps, so a long history
// that doesn't fit gives way: first sessions over a year old, then the copies
// kept for other accounts. If it still won't fit, no copy at all — better than
// a stale one.
function write(userId, snap) {
  if (tryWrite(userId, snap)) return
  if (Array.isArray(snap.sessions)) {
    const cutoff = Date.now() - YEAR_MS
    // No longer the whole history, so the next visit downloads it all again.
    snap = { ...snap, sessions: snap.sessions.filter((s) => s.date >= cutoff), sessionsCursor: null }
    if (tryWrite(userId, snap)) return
  }
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX) && k !== keyFor(userId))
      .forEach((k) => localStorage.removeItem(k))
  } catch { /* no storage */ }
  if (tryWrite(userId, snap)) return
  dropSnapshot(userId)
}

// Store parts as the server just gave them.
export function saveSnapshotParts(userId, parts) {
  if (!userId || userId !== currentAccountId()) return
  write(userId, { ...(readSnapshot(userId) || {}), ...parts, savedAt: Date.now() })
}

export function saveSnapshotPart(userId, part, value) {
  saveSnapshotParts(userId, { [part]: value })
}

// Change one part after a write on this device. Only a part that's already
// stored is changed — patching an empty one would leave it looking complete.
export function patchSnapshotPart(userId, part, fn) {
  const id = userId || currentAccountId()
  if (!id || id !== currentAccountId()) return
  const snap = readSnapshot(id)
  if (!snap || !(part in snap)) return
  write(id, { ...snap, [part]: fn(snap[part]) })
}

export function dropSnapshot(userId) {
  try { localStorage.removeItem(keyFor(userId)) } catch { /* no storage */ }
}

// Newest first, like the server's order.
const byDateDesc = (a, b) => b.date - a.date

export function upsertById(list, items) {
  const add = new Map(items.map((x) => [x.id, x]))
  const kept = (list || []).filter((x) => !add.has(x.id))
  return [...kept, ...add.values()].sort(byDateDesc)
}

export function updateById(list, id, fn) {
  return (list || []).map((x) => (x.id === id ? fn(x) : x)).sort(byDateDesc)
}

export function removeById(list, id) {
  return (list || []).filter((x) => x.id !== id)
}
