import { useStoredState } from './useStoredState'
import { COOLDOWN_PLACE, PLACE_AT_EDGE, WARMUP_PLACE } from './sessionPhases'

// Where you last put the warm-up and the cool-down in the log, for a split day
// that has no place of its own for them: [{ warmup, cooldown }, remember(id, place)].
export function usePhasePlaces() {
  const [warmup, setWarmup] = useStoredState(WARMUP_PLACE, PLACE_AT_EDGE)
  const [cooldown, setCooldown] = useStoredState(COOLDOWN_PLACE, PLACE_AT_EDGE)
  return [{ warmup, cooldown }, (id, place) => (id === 'warmup' ? setWarmup : setCooldown)(place)]
}
