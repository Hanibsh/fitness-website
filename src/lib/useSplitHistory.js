import { useEffect, useMemo, useState } from 'react'
import { getHistory, getBodyweightLog } from './workoutStore'
import { fetchRemoteHistory, fetchRemoteBodyweight } from './workoutRemote'
import { readSnapshot } from './snapshot'
import { sessionsBySplit } from './splitStats'

// The log and weigh-ins the split stats read, loaded the way every other page
// loads them: the account when signed in (the saved snapshot first, so numbers
// show at once), this device's copy otherwise. `bySplit` maps a split's id to
// its own sessions (splitStats.js says how a session finds its split).
export function useSplitHistory(user, programs) {
  const [sessions, setSessions] = useState(() => {
    const snap = user ? readSnapshot(user.id) : null
    return snap?.sessions || (user ? null : getHistory())
  })
  const [weighIns, setWeighIns] = useState(() => (user ? [] : getBodyweightLog()))

  useEffect(() => {
    let cancelled = false
    if (!user) {
      setSessions(getHistory())
      setWeighIns(getBodyweightLog())
      return
    }
    fetchRemoteHistory(user.id)
      .then((list) => { if (!cancelled) setSessions(list || []) })
      .catch(() => { if (!cancelled) setSessions((s) => s || getHistory()) })
    fetchRemoteBodyweight(user.id)
      .then((list) => { if (!cancelled) setWeighIns(list || []) })
      .catch(() => { if (!cancelled) setWeighIns(getBodyweightLog()) })
    return () => { cancelled = true }
  }, [user])

  const bySplit = useMemo(() => sessionsBySplit(sessions || [], programs || []), [sessions, programs])
  return { sessions: sessions || [], loading: sessions == null, weighIns, bySplit }
}
