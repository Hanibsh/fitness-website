// Notes and targets, both sides (lib/coach.js has the calls):
//   useClientNotes / useClientTargets — the coach, about one linked client
//   useFromCoach                        — the client: what their coach sent them
//   useSessionComments                  — the client: comments on one session
//   useMyCheckins / useClientCheckins   — the weekly check-in, both sides
import { useState, useEffect, useCallback } from 'react'
import { useAuth } from './auth'
import { useMyCoach } from './useMyCoach'
import {
  fetchClientNotes, addCoachNote, deleteCoachNote, fetchClientTargets, saveClientTargets,
  fetchMyNotes, markNotesRead, fetchMyTargets, fetchMyCheckins, saveCheckin, fetchClientCheckins,
} from './coach'
import { weekStart } from './checkins'
import { sendMessage, DEV_CLIENT_ID } from './messages'
import { checkinCard } from './chatCards'

// `coachId`: whose notes, when they aren't yours (the owner looking at another
// coach's client; reading only).
export function useClientNotes(clientUserId, coachId) {
  const { user } = useAuth()
  const from = coachId || user?.id
  const [notes, setNotes] = useState([])

  useEffect(() => {
    if (!clientUserId) return
    let cancelled = false
    fetchClientNotes(from, clientUserId)
      .then((rows) => { if (!cancelled) setNotes(rows) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [from, clientUserId])

  const add = useCallback(
    async (note) => {
      const row = await addCoachNote(user?.id, clientUserId, note)
      if (row) setNotes((prev) => [row, ...prev])
      return row
    },
    [user, clientUserId]
  )

  const remove = useCallback(
    async (id) => {
      await deleteCoachNote(user?.id, id)
      setNotes((prev) => prev.filter((n) => n.id !== id))
    },
    [user]
  )

  return { notes, addNote: add, removeNote: remove }
}

export function useClientTargets(clientUserId) {
  const { user } = useAuth()
  const [targets, setTargets] = useState(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!clientUserId) return
    let cancelled = false
    fetchClientTargets(user?.id, clientUserId)
      .then((t) => { if (!cancelled) { setTargets(t); setLoaded(true) } })
      .catch(() => { if (!cancelled) setLoaded(true) })
    return () => { cancelled = true }
  }, [user, clientUserId])

  const save = useCallback(
    async (next) => {
      await saveClientTargets(user?.id, clientUserId, next)
      setTargets(next)
    },
    [user, clientUserId]
  )

  return { targets, targetsLoaded: loaded, saveTargets: save }
}

// The client's side. `unread` is the set of notes that were new when this
// loaded — they're marked read on the server once `markRead` says they're on
// screen (the "From Leon" card, opened), but keep their "new" dot for as long as
// this screen is open. `newNotes`: how many haven't been on screen yet.
export function useFromCoach(enabled, { markRead = false } = {}) {
  const { user } = useAuth()
  const [notes, setNotes] = useState([])
  const [targets, setTargets] = useState(null)
  const [unread, setUnread] = useState(() => new Set())
  const [seen, setSeen] = useState(null) // the `unread` they've had on screen
  if (markRead && seen !== unread) setSeen(unread)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    Promise.all([fetchMyNotes(user?.id).catch(() => []), fetchMyTargets(user?.id).catch(() => null)]).then(([n, t]) => {
      if (cancelled) return
      setNotes(n)
      setTargets(t)
      setUnread(new Set(n.filter((x) => !x.read_at).map((x) => x.id)))
    })
    return () => { cancelled = true }
  }, [enabled, user])

  useEffect(() => {
    if (seen?.size) markNotesRead(user?.id, [...seen]).catch(() => {})
  }, [seen, user])

  return { notes, targets, unread, newNotes: seen === unread ? 0 : unread.size }
}

// Just the coach's comments on your sessions, for the session summaries opened
// from the log and the calendar: { comments(sessionId), coachName, coachId }.
export function useSessionComments() {
  const { coach } = useMyCoach()
  const { notes } = useFromCoach(!!coach)
  const comments = useCallback((sessionId) => notes.filter((n) => n.kind === 'session' && n.target_id === sessionId), [notes])
  return { comments, coachName: coach?.coach_name, coachId: coach?.coach_id || null }
}

// `coachId`: who coaches this account (null for nobody). Each save also lands
// in the chat with them as a check-in card.
export function useMyCheckins(coachId) {
  const enabled = !!coachId
  const { user } = useAuth()
  const [checkins, setCheckins] = useState([])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    fetchMyCheckins(user?.id)
      .then((rows) => { if (!cancelled) setCheckins(rows) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [enabled, user])

  // This week's check-in, new or edited. `food` (the week's weekly-log
  // numbers) only rides along on the chat card — the page saves it.
  const save = useCallback(
    async (answers, food = null) => {
      const updated = checkins.some((c) => c.week_start === weekStart())
      const row = await saveCheckin(user?.id, weekStart(), answers)
      setCheckins((prev) => [row, ...prev.filter((c) => c.week_start !== row.week_start)])
      const me = user?.id || DEV_CLIENT_ID
      sendMessage({ coachId, clientId: me, senderId: me, card: checkinCard(row, { updated, food }) }).catch(() => {})
      return row
    },
    [user, coachId, checkins]
  )

  return { checkins, saveCheckin: save }
}

export function useClientCheckins(clientUserId) {
  const [checkins, setCheckins] = useState([])
  useEffect(() => {
    if (!clientUserId) return
    let cancelled = false
    fetchClientCheckins(clientUserId)
      .then((rows) => { if (!cancelled) setCheckins(rows) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [clientUserId])
  return checkins
}
