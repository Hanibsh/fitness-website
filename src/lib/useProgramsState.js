// Shared load/persist logic for the routines list — used by both the list
// page and the full-page editor (they mount independently on navigation, so
// each just loads on mount like any other page). The things shared between them
// are a split that was just made (addRoutine) and one just deleted (deleteRoutine).
import { useState, useEffect, useRef } from 'react'
import { useAuth } from './auth'
import { getProgramsState, saveProgramsState, deleteProgramById } from './workoutStore'
import { fetchRemoteProgramsState, saveRemoteProgramsState, sendUnsentSplits, deleteRemoteProgramById } from './workoutRemote'
import { emptyProgram, moveInArray, moveItem } from './program'
import { stampSplitEdit } from './rotationSync'
import { clearUnsentActive, dropUnsent, insertSplit, queueUnsent } from './unsentSplits'
import { markDeleted, withoutSplits } from './deletedSplits'
import { markGone } from './back'

const EMPTY_STATE = { programs: [], activeId: null }

// Every mounted copy of the list. The Programs page and the generator on it
// each hold one, so a split made by the generator is added to both, and one
// deleted from the page leaves both.
const openLists = new Set()

export function useProgramsState() {
  const { user } = useAuth()
  const [programsState, setProgramsState] = useState(EMPTY_STATE)
  const [loading, setLoading] = useState(true)
  const remoteTimer = useRef(null)
  // The state a debounced remote save is waiting to send, or null.
  const pendingRemote = useRef(null)

  useEffect(() => {
    openLists.add(setProgramsState)
    return () => { openLists.delete(setProgramsState) }
  }, [])

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      let state
      if (user) {
        try {
          state = await fetchRemoteProgramsState(user.id)
        } catch {
          state = getProgramsState()
        }
      } else {
        state = getProgramsState()
      }
      if (!cancelled) {
        setProgramsState(state)
        setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [user])

  // Local persists immediately, always. Remote either debounces (continuous
  // edits like typing) or fires right away (discrete actions like switching,
  // duplicating, deleting — decisive clicks that should feel instant/certain).
  function persistLocal(state) {
    saveProgramsState(state)
  }
  function persistRemoteDebounced(state) {
    if (!user) return
    clearTimeout(remoteTimer.current)
    pendingRemote.current = { userId: user.id, state }
    remoteTimer.current = setTimeout(flushRemote, 700)
  }
  function persistRemoteNow(state) {
    if (!user) return
    clearTimeout(remoteTimer.current)
    pendingRemote.current = null
    saveRemoteProgramsState(user.id, state).catch(() => {})
  }
  // Send a waiting save now. Leaving the page (back to the calendar, or the
  // app going to the background) mustn't leave an edit sitting in a timer:
  // the next page reads the server and would show the split without it.
  function flushRemote() {
    clearTimeout(remoteTimer.current)
    const pending = pendingRemote.current
    pendingRemote.current = null
    if (pending) saveRemoteProgramsState(pending.userId, pending.state).catch(() => {})
  }
  const flushRef = useRef(flushRemote)
  flushRef.current = flushRemote
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flushRef.current() }
    const onPageHide = () => flushRef.current()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onPageHide)
      flushRef.current()
    }
  }, [])

  // Upsert one routine's edits back into the full list (stable order).
  // A change to its name or days is stamped as a split edit (rotationSync), so a
  // sync can tell this copy's days are the newest.
  function saveProgram(edited) {
    setProgramsState((prev) => {
      const idx = prev.programs.findIndex((p) => p.id === edited.id)
      const nextProgram = idx === -1 ? edited : stampSplitEdit(prev.programs[idx], edited)
      const programs = idx === -1 ? [...prev.programs, nextProgram] : prev.programs.map((p, i) => (i === idx ? nextProgram : p))
      const activeId = prev.activeId || nextProgram.id
      const next = { programs, activeId }
      persistLocal(next)
      persistRemoteDebounced(next)
      return next
    })
  }

  // Add a split that was just made. It's on this device, in every list on
  // screen and on the waiting list (lib/unsentSplits.js) before this returns,
  // so the caller can open its page, or the list, straight away.
  function addRoutine(program, { makeActive = false, after = null } = {}) {
    const entry = { program, makeActive, after }
    if (user) queueUnsent(user.id, entry)
    // Before the list has loaded, the copy in memory is empty: add to the
    // saved one rather than replacing it.
    persistLocal(insertSplit(loading ? getProgramsState() : programsState, entry))
    if (pendingRemote.current) pendingRemote.current.state = insertSplit(pendingRemote.current.state, entry)
    for (const set of openLists) set((prev) => insertSplit(prev, entry))
    if (user) sendUnsentSplits(user.id).catch(() => {}) // the next page to open tries again
  }

  function duplicateRoutine(program) {
    const copy = emptyProgram(`${program.name} (copy)`)
    copy.days = JSON.parse(JSON.stringify(program.days))
    // A 7-day rotation must stay a rotation (program.js scheduleMode).
    if (program.schedule) copy.schedule = program.schedule
    // Right under the original, so it's where you're looking.
    addRoutine(copy, { after: program.id })
    return copy
  }

  // Archived splits sit folded away under the list (a flag on the split, so it
  // rides the same saved list — no table change). The active one can't be
  // archived; making an archived one active brings it back.
  function setArchived(id, archived) {
    setProgramsState((prev) => {
      if (archived && prev.activeId === id) return prev
      const programs = prev.programs.map((p) => {
        if (p.id !== id) return p
        const { archived: _, ...rest } = p // eslint-disable-line no-unused-vars
        return archived ? { ...rest, archived: true, updatedAt: Date.now() } : { ...rest, updatedAt: Date.now() }
      })
      const next = { ...prev, programs }
      persistLocal(next)
      persistRemoteNow(next)
      return next
    })
  }

  function setActiveRoutine(id) {
    if (user) clearUnsentActive(user.id)
    setProgramsState((prev) => {
      const programs = prev.programs.map((p) => {
        if (p.id !== id || !p.archived) return p
        const { archived: _, ...rest } = p // eslint-disable-line no-unused-vars
        return rest
      })
      const next = { ...prev, programs, activeId: id }
      persistLocal(next)
      persistRemoteNow(next)
      return next
    })
  }

  function moveRoutine(index, delta) {
    setProgramsState((prev) => {
      const next = { ...prev, programs: moveInArray(prev.programs, index, delta) }
      persistLocal(next)
      persistRemoteNow(next)
      return next
    })
  }

  function moveRoutineTo(from, to) {
    setProgramsState((prev) => {
      const next = { ...prev, programs: moveItem(prev.programs, from, to) }
      persistLocal(next)
      persistRemoteNow(next)
      return next
    })
  }

  // Remembered as deleted (lib/deletedSplits.js) before this returns, so the
  // list can open straight away without the server handing the split back.
  function deleteRoutine(id) {
    if (user) {
      dropUnsent(user.id, [id])
      markDeleted(user.id, id)
    }
    markGone(`/split/${id}`)
    const next = deleteProgramById(id) // local: filters + reassigns active + persists, returns new state
    for (const set of openLists) if (set !== setProgramsState) set((prev) => withoutSplits(prev, [id]))
    setProgramsState(next)
    persistRemoteNow(next)
    if (user) deleteRemoteProgramById(user.id, id).catch(() => {})
  }

  return {
    user,
    programsState,
    loading,
    saveProgram,
    addRoutine,
    duplicateRoutine,
    setActiveRoutine,
    setArchived,
    moveRoutine,
    moveRoutineTo,
    deleteRoutine,
  }
}
