// What the Lift progress charts can show, and the picks they share: the
// measure (lifts and cardio apart), the range, and the type of set picked for
// each lift. One lift (ExerciseProgress) and all of them together (LiftsTogether)
// read the same ones, so switching between the two changes nothing.
import { METRICS, CARDIO_METRICS, RANGES, metricById, distanceUnit } from './workoutStats'
import { useStoredState } from './useStoredState'

const toOption = (o) => ({ value: o.id, label: o.label })
export const METRIC_OPTIONS = METRICS.map(toOption)
export const CARDIO_METRIC_OPTIONS = CARDIO_METRICS.map(toOption)
export const RANGE_OPTIONS = RANGES.map(toOption)
export const SWITCH_ITEM = 'flex-1 py-1.5 text-[11px] sm:text-[12px] whitespace-nowrap'

const METRIC_IDS = METRICS.map((m) => m.id)
const CARDIO_METRIC_IDS = CARDIO_METRICS.map((m) => m.id)
const RANGE_IDS = RANGES.map((r) => r.id)
const NO_SIDES = {}

export function useExerciseMeasures() {
  const [liftMetric, setLiftMetric] = useStoredState('leon_exercise_metric', 'e1rm', METRIC_IDS)
  const [cardioMetric, setCardioMetric] = useStoredState('leon_exercise_metric_cardio', 'duration', CARDIO_METRIC_IDS)
  const [rangeId, setRangeId] = useStoredState('leon_range_exercise', 'all', RANGE_IDS)
  const [pickedSides, setPickedSides] = useStoredState('leon_exercise_side', NO_SIDES)
  return { liftMetric, setLiftMetric, cardioMetric, setCardioMetric, rangeId, setRangeId, pickedSides, setPickedSides }
}

export const sideKey = (name) => name.trim().toLowerCase()

// Bilateral and unilateral are different strength, so Est. 1RM and Top set show
// one at a time: the type done last, until you pick the other. Volume and Total
// reps add both up (null). `sides`: lateralityHistory's answer.
export function sideFor(metric, sides, picked) {
  if (!metric.perLaterality) return null
  return sides.logged.includes(picked) ? picked : sides.latest
}

// The measure and its unit: weights in the chosen kg/lbs, distance in km/mi,
// everything else in its own.
export function measureFor(id, isCardio, unit) {
  const metric = metricById(id, isCardio)
  return { metric, unitLabel: metric.unit === 'kg' ? unit : metric.unit === 'dist' ? distanceUnit(unit) : metric.unit }
}
