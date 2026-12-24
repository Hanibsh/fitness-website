import { useMemo } from 'react'
import { buildSeries, lateralityHistory, LATERALITY_LABELS } from '../lib/workoutStats'
import { compareLines, farApart } from '../lib/progress'
import { useExerciseMeasures, measureFor, sideFor, sideKey, METRIC_OPTIONS, CARDIO_METRIC_OPTIONS, RANGE_OPTIONS, SWITCH_ITEM } from '../lib/exerciseMeasures'
import CompareLines from './CompareLines'
import GlideSwitch from './GlideSwitch'

const NONE = { logged: [], latest: null }

// All the lifts on the Lift progress card on one graph. They share a scale, so
// the heavier lift is the higher line, unless that would flatten a light one:
// then each gets its own (farApart). `lifts`:
// [{ name, kind }]. The measure, the range and each lift's type of set are the
// same picks its own chart uses.
export default function LiftsTogether({ lifts, sessions, unit }) {
  const { liftMetric, setLiftMetric, cardioMetric, setCardioMetric, rangeId, setRangeId, pickedSides } = useExerciseMeasures()

  const picked = useMemo(
    () =>
      lifts.map(({ name, kind }, slot) => {
        const isCardio = kind === 'cardio'
        const { metric, unitLabel } = measureFor(isCardio ? cardioMetric : liftMetric, isCardio, unit)
        const sides = isCardio ? NONE : lateralityHistory(sessions, name)
        const side = sideFor(metric, sides, pickedSides?.[sideKey(name)])
        return {
          id: name,
          slot,
          label: side && sides.logged.length > 1 ? `${name} (${LATERALITY_LABELS[side].toLowerCase()})` : name,
          unit: unitLabel,
          measure: metric.label,
          points: buildSeries(sessions, name, metric, rangeId, unit, isCardio, side),
        }
      }),
    [lifts, sessions, unit, liftMetric, cardioMetric, rangeId, pickedSides]
  )
  const chart = useMemo(() => compareLines(picked, { overlay: true, perLine: farApart(picked) }), [picked])

  return (
    <div className="px-6 md:px-8 pt-3 pb-6 md:pb-8">
      {lifts.some((l) => l.kind !== 'cardio') && (
        <GlideSwitch options={METRIC_OPTIONS} value={liftMetric} onChange={setLiftMetric} label="Measure" itemClass={SWITCH_ITEM} className="mb-2" />
      )}
      {lifts.some((l) => l.kind === 'cardio') && (
        <GlideSwitch options={CARDIO_METRIC_OPTIONS} value={cardioMetric} onChange={setCardioMetric} label="Cardio measure" itemClass={SWITCH_ITEM} className="mb-2" />
      )}
      <GlideSwitch options={RANGE_OPTIONS} value={rangeId} onChange={setRangeId} label="Range" itemClass={SWITCH_ITEM} className="mb-5" />
      <CompareLines picked={picked} chart={chart} />
    </div>
  )
}
