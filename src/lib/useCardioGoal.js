import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from './auth'
import { saveProfile } from './profile'
import { cleanCardioGoal, getLocalCardioGoal, saveLocalCardioGoal } from './cardioGoal'

const sentUp = new Set() // accounts this device's goal was offered to this visit

// The weekly cardio goal, read and written in one place. The same rules as
// useToolsLayout: signed in, the account's copy wins; the device keeps a copy
// of every save, so it still holds before profiles.cardio_goal exists in the DB
// or when you're signed out. Saves are instant.
export function useCardioGoal() {
  const { user, profile, mergeProfile } = useAuth()
  const [local, setLocal] = useState(() => getLocalCardioGoal())
  const remote = user ? profile?.cardio_goal : null
  const goal = useMemo(() => (remote ? cleanCardioGoal(remote) : local), [remote, local])
  const userId = user?.id

  const save = useCallback(
    (next) => {
      const clean = cleanCardioGoal(next)
      setLocal(clean)
      saveLocalCardioGoal(clean)
      if (userId) {
        mergeProfile({ cardio_goal: clean })
        saveProfile(userId, { cardio_goal: clean }).catch(() => {})
      }
    },
    [userId, mergeProfile]
  )

  // An account that has never saved a goal takes the one on this device. (null
  // is an empty column; undefined means the column isn't there yet.)
  const neverSaved = !!userId && profile?.id === userId && profile.cardio_goal === null
  useEffect(() => {
    if (!neverSaved || !local.by || sentUp.has(userId)) return
    sentUp.add(userId)
    save(local)
  }, [neverSaved, local, userId, save])

  return { goal, save }
}
