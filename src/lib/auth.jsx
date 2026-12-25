import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { fetchProfile, saveProfile } from './profile'
import { setTheme, storedTheme, themeById } from './theme'
import { claimWorkoutSlots, getCachedNickname, getExerciseNotesMap, parkedAccountKey, parkedDataKey, parkedWorkoutKey, saveCachedNickname, saveExerciseNotesMap } from './workoutStore'
import { fetchRemoteExerciseNotes, upsertRemoteExerciseNotes } from './workoutRemote'
import { forgetAccount, listAccounts, rememberSession, setAccountName } from './accounts'
import { unsentSplitsKey } from './unsentSplits'
import { deletedSplitsKey } from './deletedSplits'
import { dropSnapshot, readSnapshot, saveSnapshotPart } from './snapshot'
import { deleteAllPhotos, dropDevicePhotos } from './dashboardPhotos'
import { applyClearing, planClearing, within } from './clearDevice'
import { forgetLoginAsked } from './authLink'

// Tracks the signed-in user across the app. If Supabase isn't configured
// (no env vars), it stays "signed out" and everything runs anonymously.
// Also carries the user's profile row so any component can read it without its
// own fetch — the dashboard uses `nickname`, the anatomy map defaults its
// sex toggle from `profile.sex`, and the calculators prefill from it (see
// lib/profilePrefill.js). `setNickname` lets editors update the name live
// everywhere (and keeps the device's copy in step); `refreshProfile` re-reads
// the row after the profile page saves.
//
// The nickname is mirrored to the device rather than living only in memory: the
// dashboard greets you by it on the first frame, so a slow or failed profile
// fetch would otherwise silently drop you back to your email name until you
// retyped it. Cached value first, server value once it lands.
// The theme follows the account, like the dashboard layout: a saved one wins
// over the device's and becomes the device's too, so the next load paints it
// before the profile arrives. With none saved yet, this device's pick seeds
// the account. `undefined` means the column isn't in the DB yet — leave it.
function reconcileTheme(userId, p) {
  if (p.theme === undefined) return
  if (themeById(p.theme)) {
    if (p.theme !== storedTheme()) setTheme(p.theme)
    return
  }
  const local = storedTheme()
  if (local) saveProfile(userId, { theme: local }).catch(() => {})
}

const AuthContext = createContext({
  user: null,
  loading: true,
  profile: null,
  profileLoading: false,
  nickname: '',
  setNickname: () => {},
  refreshProfile: async () => {},
  mergeProfile: () => {},
  signOut: async () => {},
  switchAccount: async () => {},
  deleteAccount: async () => {},
})

// After deleting an account: drop this device's copy of its data (every
// leon_* key). Kept: the other remembered accounts and the workouts they have
// in progress, the theme, the install banner choice, the keyboard's height, and
// the dev tools' own keys.
const KEEP_KEYS = new Set(['leon_accounts', 'leon_theme', 'leon_install_dismissed', 'leon_keyboard'])
function clearDeviceData(userId) {
  const others = (k) =>
    (k.startsWith(parkedWorkoutKey('')) && k !== parkedWorkoutKey(userId)) ||
    (k.startsWith(parkedAccountKey('')) && k !== parkedAccountKey(userId)) ||
    (k.startsWith(parkedDataKey('')) && k !== parkedDataKey(userId)) ||
    (k.startsWith(unsentSplitsKey('')) && k !== unsentSplitsKey(userId)) ||
    (k.startsWith(deletedSplitsKey('')) && k !== deletedSplitsKey(userId))
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('leon_') && !KEEP_KEYS.has(k) && !others(k) && !k.startsWith('leon_dev_') && !k.startsWith('leon_debug_'))
      .forEach((k) => localStorage.removeItem(k))
  } catch { /* no storage */ }
}

// The account supabase-js saved on this device last time, read straight from
// storage so the app opens on it without waiting for the server. Supabase
// still checks the session in the background: if it's no longer valid,
// supabase-js deletes it and announces SIGNED_OUT, and the app signs out then.
// While there's no signal, the saved session stays, so neither does a failed
// token refresh on a bad connection sign you out.
function savedUser() {
  if (!supabase) return null
  try {
    const s = JSON.parse(localStorage.getItem(supabase.auth.storageKey))
    return s?.refresh_token && s.user?.id ? s.user : null
  } catch {
    return null
  }
}

// A sign-in link (email confirmation, password reset) brings its session in
// the address bar; supabase-js reads it from there, so that one open waits.
function arrivingFromLink() {
  return /access_token=|[?&]code=/.test(window.location.hash + window.location.search)
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(savedUser)
  const [loading, setLoading] = useState(() => !!supabase && !savedUser() && arrivingFromLink())
  // The device's copy of the profile row first (lib/snapshot.js), so cards that
  // need your bodyweight or settings don't pop in late; the server's replaces it.
  const [profile, setProfile] = useState(() => readSnapshot(savedUser()?.id)?.profile ?? null)
  // Which account the profile (or its failure) has come back for. A page that
  // depends on a profile flag — the coach area — waits while this lags the
  // signed-in user, rather than reading "no profile yet" as "not allowed".
  // Derived, not set at fetch time, so there's no render in between where the
  // user is known and the fetch hasn't started.
  const [profileSettledFor, setProfileSettledFor] = useState(null)
  const [nickname, setNicknameState] = useState('')

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }
    supabase.auth.getSession().then(({ data }) => {
      const next = data.session?.user ?? savedUser()
      setUser((prev) => (prev && next && prev.id === next.id ? prev : next))
      setLoading(false)
    })
    // Every session is remembered for the account switcher (lib/accounts.js),
    // refreshes included, so its stored token is never a spent one. Logging
    // into a second account straight over the first ("Add account") reloads
    // on the home page, like a switch, so no page carries the old account's
    // state across and the new account opens on its dashboard.
    //
    // The workout in progress is device-only, so it's handed over here too: the
    // old account's is put away and the new one's comes back (workoutStore
    // claimWorkoutSlots). If that changed anything, the page reloads, so no
    // open logger keeps showing (and saving) the other account's session.
    // Only while the app is first loading does it reload in place, so a link
    // opened straight to a page still lands there.
    let lastId = null
    let knownId = savedUser()?.id ?? null // whose copy to forget on a sign-out
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // The first announcement comes with no session when the token couldn't
      // be refreshed (no signal); the saved one still counts until Supabase
      // deletes it.
      const next = session?.user ?? (event === 'INITIAL_SESSION' ? savedUser() : null)
      const id = next?.id ?? null
      if (session) rememberSession(session)
      const moved = claimWorkoutSlots(id)
      if (moved || (event === 'SIGNED_IN' && lastId && id && id !== lastId)) {
        if (event === 'INITIAL_SESSION') window.location.reload()
        else window.location.assign('/')
        return
      }
      // Signed out by the server (the session ended elsewhere): this device
      // forgets that account's copy of its data too, as signOut does.
      if (event === 'SIGNED_OUT' && knownId) {
        dropSnapshot(knownId)
        dropDevicePhotos(knownId)
      }
      lastId = id
      if (id) knownId = id
      // Supabase announces the session again every time the app comes back
      // into view and on every token refresh, each time with a NEW user
      // object. Same account → keep the one we have, or every page keyed on
      // `user` reloads its data (and the coach area unmounted a half-built
      // program). A real change to the account (USER_UPDATED) still lands.
      setUser((prev) => (prev && next && prev.id === next.id && event !== 'USER_UPDATED' ? prev : next))
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  // Load the profile whenever the signed-in user changes.
  useEffect(() => {
    let cancelled = false
    if (!supabase || !user) {
      setProfile(null)
      setNicknameState('') // in-memory only — the device's copy waits for the next sign-in
      return
    }
    // Show the last name and profile we knew for this account straight away,
    // then let the server's answer correct them.
    setNicknameState(getCachedNickname(user.id))
    setProfile((p) => (p && p.id === user.id ? p : readSnapshot(user.id)?.profile ?? null))
    fetchProfile(user.id)
      .then((p) => {
        if (cancelled) return
        setProfile(p || null)
        setProfileSettledFor(user.id)
        // A missing row (p === null) means the profile has never been saved, so
        // there's nothing to reconcile against — keep what the device knows.
        if (!p) return
        const name = p.display_name || ''
        setNicknameState(name)
        saveCachedNickname(user.id, name)
        reconcileTheme(user.id, p)
      })
      .catch((e) => {
        // Deliberately keep the cached name rather than blanking the greeting:
        // an unreachable profile row is not the same as an empty one.
        console.warn('Profile load failed; keeping the cached nickname:', e?.message || e)
        if (!cancelled) setProfileSettledFor(user.id)
      })
    return () => { cancelled = true }
  }, [user])

  // Reconcile exercise notes once per sign-in: bring in anything saved from
  // another device, keep anything typed on this one since (this device wins on
  // a same-movement conflict — it's the freshest), then push the merged result
  // back so the account is caught up too. Best-effort; a failure just means
  // notes stay local-only until the next successful login.
  useEffect(() => {
    if (!supabase || !user) return
    let cancelled = false
    fetchRemoteExerciseNotes(user.id)
      .then((remote) => {
        if (cancelled) return
        const merged = { ...remote, ...getExerciseNotesMap() }
        saveExerciseNotesMap(merged)
        return upsertRemoteExerciseNotes(user.id, merged)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [user])

  // Editors call this after persisting a new nickname; mirroring it here means
  // the cache can never drift from what the UI is showing.
  // The switcher lists accounts by nickname, so keep its copy current too.
  useEffect(() => {
    if (user && nickname) setAccountName(user.id, nickname)
  }, [user, nickname])

  const setNickname = useCallback((value) => {
    setNicknameState(value)
    if (user) saveCachedNickname(user.id, value)
  }, [user])

  const refreshProfile = useCallback(async () => {
    if (!supabase || !user) return null
    try {
      const p = await fetchProfile(user.id)
      setProfile(p || null)
      if (p) {
        const name = p.display_name || ''
        setNicknameState(name)
        saveCachedNickname(user.id, name)
      }
      return p
    } catch {
      return null
    }
  }, [user])

  // For settings saved on their own (the dashboard layout), outside the profile
  // form: puts the saved fields into the shared row without re-reading it.
  const mergeProfile = useCallback((fields) => {
    setProfile((p) => ({ ...(p || {}), ...fields }))
  }, [])

  const profileLoading = !!user && profileSettledFor !== user.id

  // Keep the device's copy in step with every change (a fetch, a save, a merge).
  useEffect(() => {
    if (user && profile && profile.id === user.id) saveSnapshotPart(user.id, 'profile', profile)
  }, [user, profile])

  // Always ends with this device logged out, signal or not. With a signal the
  // last edits go up and the device's copies are cleared first (lib/clearDevice),
  // and the account is logged out on its other devices too, as it always was.
  // Without one the copies stay put away for this account: they may be all
  // there is.
  async function signOut() {
    if (!supabase) return
    const id = user?.id
    if (id && navigator.onLine !== false) {
      const plan = await within(5000, planClearing(id))
      if (plan) applyClearing(id, plan)
      // No answer just now: hardly worth a second wait.
      await within(plan ? 3000 : 300, supabase.auth.getSession().then(({ data }) => data.session && supabase.auth.admin.signOut(data.session.access_token, 'global')))
    }
    if (id) {
      forgetAccount(id)
      saveCachedNickname(id, '')
      forgetLoginAsked()
      dropSnapshot(id)
      await within(1000, dropDevicePhotos(id))
    }
    // "local" forgets the session before it asks the server anything. Only a
    // login that has to be renewed first can hold it up, for up to half a minute.
    await within(1000, supabase.auth.signOut({ scope: 'local' }))
    if (id) forgetAccount(id) // a renewal on the way out would have put it back
    if (savedUser()) {
      try { localStorage.removeItem(supabase.auth.storageKey) } catch { /* no storage */ }
      claimWorkoutSlots(null)
      window.location.assign('/')
    }
  }

  // Deletes the signed-in account for good (Profile → Privacy). Chat files the
  // user sent and their dashboard photos go first — Supabase won't delete storage files from SQL — then
  // delete_my_account() removes the login, and every table follows it
  // (supabase/schema.sql §5). Last, this device forgets the account and its
  // copy of the data, and the page reloads on the home page, signed out.
  async function deleteAccount() {
    if (!supabase || !user) return
    const { data: sent } = await supabase
      .from('messages').select('media_path')
      .eq('sender_id', user.id).not('media_path', 'is', null)
    const paths = (sent || []).map((m) => m.media_path).filter((p) => p && !p.startsWith('data:'))
    if (paths.length) await supabase.storage.from('chat-media').remove(paths).catch(() => {})
    await deleteAllPhotos(user.id)

    const { error } = await supabase.rpc('delete_my_account')
    if (error) throw error

    forgetAccount(user.id)
    clearDeviceData(user.id)
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
    window.location.assign('/')
  }

  // Swaps the session for another remembered account, then reloads on the
  // home page so the new account starts clean, on its dashboard. A token that no longer works (that
  // account logged out everywhere) drops it from the list and throws.
  async function switchAccount(id) {
    const a = listAccounts().find((r) => r.id === id)
    if (!supabase || !a) return
    const { error } = await supabase.auth.setSession({
      access_token: a.access_token,
      refresh_token: a.refresh_token,
    })
    if (error) {
      forgetAccount(id)
      throw error
    }
    window.location.assign('/')
  }

  return (
    <AuthContext.Provider value={{ user, loading, profile, profileLoading, nickname, setNickname, refreshProfile, mergeProfile, signOut, switchAccount, deleteAccount }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
