import { useEffect, useState } from 'react'
import { useAuth } from './auth'
import { getDayAnnotations, getHistory, getProgram } from './workoutStore'
import { fetchRemoteDayAnnotations, fetchRemoteHistory, fetchRemoteProgram } from './workoutRemote'
import { readSnapshot } from './snapshot'

// { sessions, program, annotations }, or null while loading: the account's log
// when signed in (the dashboard's saved copy first, so a page opens at once),
// this device's otherwise or when the server can't be reached. The pages behind
// the dashboard cards read it (Cardio, Training time & rest, Workouts).
export function useWorkoutLog() {
  const { user } = useAuth()
  const [data, setData] = useState(() => {
    const snap = user ? readSnapshot(user.id) : null
    return snap?.sessions ? { sessions: snap.sessions, program: snap.program || getProgram(), annotations: snap.annotations || [] } : null
  })
  useEffect(() => {
    let cancelled = false
    const local = () => ({ sessions: getHistory(), program: getProgram(), annotations: getDayAnnotations() })
    const load = user
      ? Promise.all([fetchRemoteHistory(user.id), fetchRemoteProgram(user.id), fetchRemoteDayAnnotations(user.id).catch(() => [])])
          .then(([sessions, program, annotations]) => ({ sessions: sessions || [], program: program || getProgram(), annotations: annotations || [] }))
          .catch(local)
      : Promise.resolve(local())
    load.then((d) => { if (!cancelled) setData(d) })
    return () => { cancelled = true }
  }, [user])
  return data
}
