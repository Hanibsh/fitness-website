// Your favourite exercises, by id. The same rules as the Tools layout
// (useToolsLayout): signed in, the account's list wins; the device keeps a copy
// of every save, so it holds before profiles.favorite_exercises exists in the
// DB and when you're signed out. Saves are instant.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { useAuth } from './auth'
import { fetchProfile, saveProfile } from './profile'
import { currentAccountId } from './snapshot'
import { getExercise } from './exerciseLibrary'

const KEY = 'leon_favourites' // handed over between accounts: workoutStore ACCOUNT_DATA_KEYS

// The device's copy as text, so every star on the page reads the same one.
const listeners = new Set()
let unsaved = null // no storage: kept for this visit
function readRaw() {
  try {
    return localStorage.getItem(KEY) ?? unsaved
  } catch {
    return unsaved
  }
}
function writeLocal(ids) {
  const raw = JSON.stringify(ids)
  try {
    localStorage.setItem(KEY, raw)
    unsaved = null
  } catch {
    unsaved = raw
  }
  listeners.forEach((fn) => fn())
}
function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// Current ids only: a renamed exercise follows its new id, a deleted one goes.
function clean(ids) {
  return [...new Set((Array.isArray(ids) ? ids : []).map((id) => getExercise(id)?.id).filter(Boolean))]
}

function parse(raw) {
  try {
    return JSON.parse(raw)
  } catch {
    return []
  }
}

const sentUp = new Set() // accounts this device's list was offered to this visit

// Another device may have starred things since this page loaded, so a change is
// made to the account's list as it is now, never by sending this device's whole
// copy over it. One at a time, so quick taps don't cross. `change`: list → list.
let queue = Promise.resolve()
let waiting = 0
function saveRemote(userId, change, done) {
  waiting++
  queue = queue
    .then(async () => {
      const next = clean(change((await fetchProfile(userId))?.favorite_exercises))
      await saveProfile(userId, { favorite_exercises: next })
      return next
    })
    .catch(() => null)
    .then((next) => {
      waiting--
      // Mid-taps the screen is ahead of the server; only the last answer counts.
      if (next && !waiting) done(next)
    })
}

// { favourites: Set of ids, toggle(id) }
export function useFavourites() {
  const { user, profile, mergeProfile } = useAuth()
  const raw = useSyncExternalStore(subscribe, readRaw)
  const remote = user ? profile?.favorite_exercises : null
  const ids = useMemo(() => clean(Array.isArray(remote) ? remote : parse(raw)), [remote, raw])
  const favourites = useMemo(() => new Set(ids), [ids])
  const userId = user?.id

  const show = useCallback(
    (next) => {
      writeLocal(next)
      if (userId) mergeProfile({ favorite_exercises: next })
    },
    [userId, mergeProfile]
  )
  // The account may have been switched while the save was on its way.
  const settle = useCallback((next) => currentAccountId() === userId && show(next), [userId, show])

  // An account that has never saved a list takes the one on this device.
  const neverSaved = !!userId && profile?.id === userId && profile.favorite_exercises === null
  useEffect(() => {
    if (!neverSaved || !ids.length || sentUp.has(userId)) return
    sentUp.add(userId)
    saveRemote(userId, (list) => list ?? ids, settle)
  }, [neverSaved, ids, userId, settle])

  const toggle = useCallback(
    (id) => {
      const on = !ids.includes(id)
      const change = (list) => [...(list || []).filter((x) => x !== id), ...(on ? [id] : [])]
      show(change(ids))
      // No list on the account yet: it starts from this device's.
      if (userId) saveRemote(userId, (list) => change(list ?? ids), settle)
    },
    [ids, userId, show, settle]
  )

  return { favourites, toggle }
}
