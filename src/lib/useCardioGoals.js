import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from './auth'
import { saveProfile } from './profile'
import { cleanGoals, getLocalGoals, isOldGoal, removeGoal, saveLocalGoals, setGoal } from './cardioGoal'

const sentUp = new Set() // accounts this device's goals were offered to this visit

// The weekly cardio goals, read and written in one place. The same rules as
// useToolsLayout: signed in, the account's copy wins; the device keeps a copy
// of every save, so they hold offline and when you're signed out. Saves are
// instant.
export function useCardioGoals() {
  const { user, profile, profileLoading, mergeProfile } = useAuth()
  const [local, setLocal] = useState(() => getLocalGoals())
  const remote = user ? profile?.cardio_goal : null
  const saved = remote || local
  const goals = useMemo(() => cleanGoals(saved), [saved])
  const userId = user?.id

  const save = useCallback(
    (next) => {
      const clean = { goals: cleanGoals({ goals: next }) }
      setLocal(clean)
      saveLocalGoals(clean.goals)
      if (userId) {
        mergeProfile({ cardio_goal: clean })
        saveProfile(userId, { cardio_goal: clean }).catch(() => {})
      }
    },
    [userId, mergeProfile]
  )

  // An account that has never saved goals takes the ones on this device. (null
  // is an empty column; undefined means the column isn't there yet.) Never from
  // the saved copy of the profile, which may be behind another device.
  const fresh = !!userId && !profileLoading
  const neverSaved = fresh && profile?.id === userId && profile.cardio_goal === null
  useEffect(() => {
    if (!neverSaved || !goals.length || sentUp.has(userId)) return
    sentUp.add(userId)
    save(goals)
  }, [neverSaved, goals, userId, save])

  // A goal from the first version has no start date. Saved once in the new
  // shape, so its weeks begin to count.
  const old = isOldGoal(saved) && (!userId || (fresh && saved === remote))
  useEffect(() => {
    if (old) save(goals)
  }, [old, goals, save])

  const set = useCallback((goal) => save(setGoal(goals, goal)), [goals, save])
  const remove = useCallback((id) => save(removeGoal(goals, id)), [goals, save])
  return { goals, set, remove }
}
