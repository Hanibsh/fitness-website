// The coach's client list: load it, and every write path. This device's copy is
// written immediately, the account's either after a pause (typing) or at once
// (adding, deleting). A save never replaces the account's list: it brings this
// device's edits together with whatever other devices saved (clientsSync.js).
import { useState, useEffect, useRef, useCallback } from 'react'
import { useAuth } from './auth'
import { deviceOwner, getClients, getClientsBase, saveClients } from './workoutStore'
import { fetchRemoteClients } from './workoutRemote'
import { mergeClients, sameClients } from './clientsMerge'
import { syncClients } from './clientsSync'
import { normalizeClient } from './clients'
import { mayBeLeon } from './nickname'

const SAVE_AFTER_MS = 700
const LOOK_AGAIN_MS = 15000 // coming back into view, at most this often

export function useClientsState() {
  const { user } = useAuth()
  const [clients, setClients] = useState([])
  const [loading, setLoading] = useState(true)
  // The list on screen, and the one the account last agreed on. Kept per page,
  // not read back from storage: another tab writes there too, and a card it
  // added would look like one deleted here.
  const list = useRef([])
  const base = useRef(null)
  const timer = useRef(null)
  const queue = useRef(Promise.resolve())
  const looked = useRef(0)
  const account = useRef(null) // whose list is loaded; null until it is
  // Cards deleted this visit. Their link is still ending in the background, so
  // the join-link auto-add (CoachLayout) mustn't bring them straight back.
  const removed = useRef(new Set())

  const show = useCallback((next) => {
    list.current = next
    setClients(next)
    saveClients(next, base.current)
  }, [])

  // One at a time, so quick edits don't cross. A failed one (no signal) needs
  // no retry of its own: the edit is still ahead of `base`, so the next sync
  // sends it, even after the app was closed.
  const sync = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = null
    const id = account.current
    if (!id) return
    looked.current = Date.now()
    // Mid-switch this page can still hold the other account's list.
    const mine = () => account.current === id && (deviceOwner() || id) === id
    queue.current = queue.current.then(async () => {
      if (!mine()) return
      const sent = list.current
      const agreed = await syncClients(id, sent, base.current)
      if (!mine()) return
      base.current = agreed
      // Typed while that was on its way: put it on top.
      const next = list.current === sent ? agreed : mergeClients(sent, list.current, agreed)
      // Deleted on another device: this page's links may still say it's active.
      const left = new Set(next.map((c) => c.id))
      for (const c of list.current) if (!left.has(c.id)) removed.current.add(c.id)
      show(next)
    }).catch(() => {})
  }, [show])

  // Keyed on the account, not the user object: the page under the coach area
  // (a half-built program, say) is only swapped for "Loading…" when it's a
  // different account's list — never because the same account was
  // re-announced.
  const userId = user?.id || null
  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      account.current = null
      let next = getClients().map(normalizeClient)
      let agreed = getClientsBase()
      let unsent = false
      if (userId) {
        try {
          const remote = await fetchRemoteClients(userId)
          if (remote === null) {
            // The account has never held a list (or the table isn't there yet):
            // this device's copy is the truth, and it seeds the account.
            unsent = next.length > 0
          } else {
            const theirs = remote.list.map(normalizeClient)
            // Edits that never got sent go on top of the account's list. A copy
            // from before `base` was kept can't tell, so the account's wins.
            next = agreed ? mergeClients(agreed, next, theirs) : theirs
            agreed = theirs
            unsent = !sameClients(next, theirs)
          }
        } catch {
          // keep this device's copy
        }
      }
      if (cancelled) return
      base.current = agreed
      account.current = userId
      looked.current = Date.now()
      show(next)
      setLoading(false)
      if (unsent) sync()
    }
    load()
    return () => { cancelled = true }
  }, [userId, show, sync])

  // Send a waiting edit before the app goes to the background, and pick up what
  // other devices saved when it comes back.
  useEffect(() => {
    const seen = () => {
      if (document.visibilityState === 'hidden') {
        if (timer.current) sync()
      } else if (Date.now() - looked.current > LOOK_AGAIN_MS) sync()
    }
    document.addEventListener('visibilitychange', seen)
    window.addEventListener('online', sync)
    return () => {
      document.removeEventListener('visibilitychange', seen)
      window.removeEventListener('online', sync)
    }
  }, [sync])

  const persist = useCallback(
    (next, { now = false } = {}) => {
      show(next)
      clearTimeout(timer.current)
      if (now) sync()
      else timer.current = setTimeout(sync, SAVE_AFTER_MS)
    },
    [show, sync]
  )

  // A client edit: `mutator` takes the client and returns the new one.
  const updateClient = useCallback(
    (id, mutator, opts) => {
      persist(list.current.map((c) => (c.id === id ? { ...mutator(c), updatedAt: Date.now() } : c)), opts)
    },
    [persist]
  )

  // One card or several; a card already in the list (or just deleted) is skipped.
  const addClient = useCallback(
    (client) => {
      const have = new Set([...list.current.map((c) => c.id), ...removed.current])
      const fresh = (Array.isArray(client) ? client : [client]).filter((c) => !have.has(c.id))
      if (fresh.length) persist([...list.current, ...fresh], { now: true })
    },
    [persist]
  )

  const deleteClient = useCallback(
    (id) => {
      removed.current.add(id)
      persist(list.current.filter((c) => c.id !== id), { now: true })
    },
    [persist]
  )

  return { user, clients, loading, addClient, updateClient, deleteClient }
}

// Whether this account sees the coach area (`profiles.is_coach`, which only the
// owner can switch) and the owner's part of it (`profiles.is_owner`). `checking` holds the page while the profile is still on its
// way, so the coach isn't bounced off their own page on a slow load.
//
// In local development only, localStorage `leon_dev_coach` = '1' stands in for
// the flag, so the area can be worked on without signing in; `leon_dev_owner`
// = '1' beside it makes that coach the owner (lib/owner.js). Production builds
// drop the branch entirely (import.meta.env.DEV is false at build time).
export function useCoachAccess() {
  const { loading, profileLoading, profile } = useAuth()
  let devCoach = false
  let devOwner = false
  if (import.meta.env.DEV) {
    try {
      devCoach = localStorage.getItem('leon_dev_coach') === '1'
      devOwner = devCoach && localStorage.getItem('leon_dev_owner') === '1'
    } catch {
      // storage unavailable — no override
    }
  }
  // The device's copy of the profile can let the coach in before the server
  // answers (row-level security still guards the data); it never shuts anyone
  // out — only the server's answer does.
  const isCoach = devCoach || profile?.is_coach === true
  const isOwner = devOwner || profile?.is_owner === true
  // Someone else owns the app. Not simply "not the owner": until schema.sql has
  // the column, nobody is, and Leon's own account mustn't be told about Leon.
  const underOwner = isCoach && !devCoach && profile?.is_owner === false
  return { checking: !devCoach && (loading || (profileLoading && !isCoach)), isCoach, isOwner, underOwner }
}

// What this coach goes by in what they send out (invites, exports): Leon for
// the owner, the nickname for any other coach.
export function useCoachName() {
  const { user, profile, nickname } = useAuth()
  if (!user || mayBeLeon(profile)) return 'Leon'
  return nickname?.trim() || 'your coach'
}
