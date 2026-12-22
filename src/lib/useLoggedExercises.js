// The exercises you've logged before (lib/loggedExercises.js), for the
// exercise bank and every exercise search. One copy for the whole app: a split
// has a search per exercise, and they'd all ask at once. It opens on what this
// device already has and catches up with the account behind it.
import { useEffect, useSyncExternalStore } from 'react'
import { useAuth } from './auth'
import { getHistory } from './workoutStore'
import { fetchRemoteHistory } from './workoutRemote'
import { readSnapshot } from './snapshot'
import { loggedExercises } from './loggedExercises'

const STALE_MS = 30 * 1000
const EMPTY = { logged: new Map(), ready: false }

let store = { owner: null, at: 0, value: EMPTY }
const listeners = new Set()

function put(owner, sessions, ready) {
  store = { owner, at: Date.now(), value: { logged: loggedExercises(sessions), ready } }
  listeners.forEach((fn) => fn())
}

function load(userId) {
  const owner = userId || 'device'
  if (store.owner === owner && Date.now() - store.at < STALE_MS) return
  if (!userId) {
    put(owner, getHistory(), true)
    return
  }
  const saved = readSnapshot(userId)?.sessions
  put(owner, saved || [], !!saved)
  fetchRemoteHistory(userId)
    .catch(() => saved || getHistory())
    // Another account may have taken over while this was on its way.
    .then((sessions) => store.owner === owner && put(owner, sessions || [], true))
}

function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// `enabled: false` until it's needed (a search that hasn't been opened).
// { logged: Map, ready }.
export function useLoggedExercises(enabled = true) {
  const { user } = useAuth()
  const userId = user?.id || null
  useEffect(() => {
    if (enabled) load(userId)
  }, [enabled, userId])
  return useSyncExternalStore(subscribe, () => (store.owner === (userId || 'device') ? store.value : EMPTY))
}
