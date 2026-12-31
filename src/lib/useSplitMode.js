import { useCoachAccess } from './useClientsState'
import { useStoredState } from './useStoredState'

export const SPLIT_MODES = [
  { value: 'user', label: 'User', sub: 'The short one' },
  { value: 'coach', label: 'Coach', sub: 'Every question' },
]

// Which Build me a split you get (Hani, 2026-12-31). Everyone gets `user`: the
// few questions a beginner can answer, the app deciding the rest. Only the
// coach gets `coach`, every question, and can switch to see what users see
// (the card on /coach, and a small switch on the wizard itself). It goes for
// their own splits and their clients'.
export function useSplitMode() {
  const { checking, isCoach } = useCoachAccess()
  const [saved, setMode] = useStoredState('leon_split_mode', 'coach', SPLIT_MODES.map((m) => m.value))
  return { checking, isCoach, mode: isCoach ? saved : 'user', setMode }
}
