import { useState, useMemo } from 'react'
import { TrendingUp, TrendingDown, Minus } from 'lucide-react'
import { buildSeries, metricById, lateralityHistory, LATERALITY_LABELS, METRICS, CARDIO_METRICS, RANGES, distanceUnit } from '../lib/workoutStats'
import { useStoredState } from '../lib/useStoredState'
import GlideSwitch from './GlideSwitch'
import ProgressChart from './ProgressChart'

const toOption = (o) => ({ value: o.id, label: o.label })
const METRIC_OPTIONS = METRICS.map(toOption)
const CARDIO_METRIC_OPTIONS = CARDIO_METRICS.map(toOption)
const RANGE_OPTIONS = RANGES.map(toOption)
const METRIC_IDS = METRICS.map((m) => m.id)
const CARDIO_METRIC_IDS = CARDIO_METRICS.map((m) => m.id)
const RANGE_IDS = RANGES.map((r) => r.id)
const NO_SIDES = {}
const SWITCH_ITEM = 'flex-1 py-1.5 text-[11px] sm:text-[12px] whitespace-nowrap'

function fmt(value, unit) {
  return `${Math.round(value).toLocaleString()} ${unit}`
}

function fullDate(ts) {
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

// `exerciseId` (optional) upgrades matching from name-only to id-or-name, so
// logged entries with renamed/aliased ids still attach. `compact` drops the
// outer padding + title for embedding inside a page section (the standalone
// modal keeps its own header).
export default function ExerciseProgress({
  exerciseName,
  sessions,
  unit = 'kg',
  kind = 'strength',
  exerciseId = null,
  compact = false,
  eyebrow = 'Progress',
}) {
  const isCardio = kind === 'cardio'
  // Remembered: the measure (lifts and cardio apart), the range, and the type of
  // set picked for each lift.
  const [liftMetric, setLiftMetric] = useStoredState('leon_exercise_metric', 'e1rm', METRIC_IDS)
  const [cardioMetric, setCardioMetric] = useStoredState('leon_exercise_metric_cardio', 'duration', CARDIO_METRIC_IDS)
  const metricId = isCardio ? cardioMetric : liftMetric
  const setMetricId = isCardio ? setCardioMetric : setLiftMetric
  const [rangeId, setRangeId] = useStoredState('leon_range_exercise', 'all', RANGE_IDS)
  // The point under the finger, for the lift it was on: another lift starts clean.
  const [hover, setHover] = useState(null)
  const hovered = hover?.of === exerciseName ? hover.at : null
  const setHovered = (at) => setHover(at == null ? null : { of: exerciseName, at })

  const metric = metricById(metricId, isCardio)
  // Resolve unit label: weight metrics show the chosen kg/lbs; the cardio
  // distance metric shows km/mi; everything else uses its own fixed unit.
  const unitLabel = metric.unit === 'kg' ? unit : metric.unit === 'dist' ? distanceUnit(unit) : metric.unit
  const target = useMemo(() => (exerciseId ? { id: exerciseId, name: exerciseName } : exerciseName), [exerciseId, exerciseName])

  // Bilateral and unilateral are different strength, so Est. 1RM and Top set show
  // one at a time: the type done last, until you pick the other. Volume and Total
  // reps add both up. The switch only shows for a lift logged both ways.
  const [pickedSides, setPickedSides] = useStoredState('leon_exercise_side', NO_SIDES)
  const sideKey = exerciseName.trim().toLowerCase()
  const sides = useMemo(() => (isCardio ? { logged: [], latest: null } : lateralityHistory(sessions, target)), [isCardio, sessions, target])
  const pickedSide = pickedSides?.[sideKey]
  const side = metric.perLaterality ? (sides.logged.includes(pickedSide) ? pickedSide : sides.latest) : null
  const showSideSwitch = metric.perLaterality && sides.logged.length === 2

  const series = useMemo(
    () => buildSeries(sessions, target, metric, rangeId, unit, isCardio, side),
    [sessions, target, metric, rangeId, unit, isCardio, side]
  )

  const active = hovered != null && series[hovered] ? series[hovered] : series[series.length - 1]
  const best = series.length ? Math.max(...series.map((p) => p.value)) : null
  const change = series.length >= 2 ? series[series.length - 1].value - series[0].value : null
  const pct = change !== null && series[0].value ? (change / series[0].value) * 100 : null

  const Trend = change === null || change === 0 ? Minus : change > 0 ? TrendingUp : TrendingDown
  const trendColor = change === null || change === 0 ? 'text-text-muted' : change > 0 ? 'text-green-600' : 'text-red-600'

  return (
    <div className={compact ? '' : 'p-6 md:p-8 pt-8'}>
      {!compact && (
        <>
          <p className="text-[11px] uppercase tracking-wider text-text-light mb-1">{eyebrow}</p>
          <h2 className="font-heading text-2xl font-medium text-text-primary mb-6 break-words">{exerciseName}</h2>
        </>
      )}

      <GlideSwitch options={isCardio ? CARDIO_METRIC_OPTIONS : METRIC_OPTIONS} value={metricId} onChange={setMetricId} label="Measure" itemClass={SWITCH_ITEM} className="mb-2" />

      {showSideSwitch && (
        <GlideSwitch
          options={sides.logged.map((l) => ({ value: l, label: LATERALITY_LABELS[l] }))}
          value={side}
          onChange={(l) => { setPickedSides({ ...pickedSides, [sideKey]: l }); setHovered(null) }}
          label="Bilateral or unilateral"
          itemClass={SWITCH_ITEM}
          className="mb-2"
        />
      )}

      <GlideSwitch options={RANGE_OPTIONS} value={rangeId} onChange={(id) => { setRangeId(id); setHovered(null) }} label="Range" itemClass={SWITCH_ITEM} className="mb-7" />

      {series.length === 0 ? (
        <div className="text-center py-12 border border-dashed border-border">
          <p className="text-[13px] text-text-muted">No data for this exercise in this range yet.</p>
          <p className="text-[12px] text-text-light mt-1">Log it in a session and it'll show up here.</p>
        </div>
      ) : (
        <>
          {/* summary */}
          <div className="grid grid-cols-3 gap-3 mb-5">
            <div className="bg-cream border border-border px-4 py-3">
              <p className="text-[10px] uppercase tracking-wider text-text-light mb-1">Latest</p>
              <p className="text-[15px] font-medium text-text-primary">{fmt(series[series.length - 1].value, unitLabel)}</p>
            </div>
            <div className="bg-cream border border-border px-4 py-3">
              <p className="text-[10px] uppercase tracking-wider text-text-light mb-1">Best</p>
              <p className="text-[15px] font-medium text-text-primary">{fmt(best, unitLabel)}</p>
            </div>
            <div className="bg-cream border border-border px-4 py-3">
              <p className="text-[10px] uppercase tracking-wider text-text-light mb-1">Change</p>
              <p className={`text-[15px] font-medium flex flex-wrap items-center gap-x-1 ${trendColor}`}>
                <Trend className="w-3.5 h-3.5" />
                {change === null ? '—' : `${change > 0 ? '+' : ''}${Math.round(change).toLocaleString()}`}
                {pct !== null && change !== 0 && (
                  <span className="text-[11px] font-normal">({pct > 0 ? '+' : ''}{Math.round(pct)}%)</span>
                )}
              </p>
            </div>
          </div>

          {/* hovered/latest caption */}
          {active && (
            <p className="text-[12px] text-text-muted mb-2">
              <span className="text-text-primary font-medium">{fmt(active.value, unitLabel)}</span>
              {' · '}{fullDate(active.date)}
              {active.provisional && <span className="text-text-light"> · today, in progress</span>}
            </p>
          )}

          <div className="text-text-primary">
            <ProgressChart points={series} hoveredIndex={hovered} onHover={setHovered} />
          </div>

          {series.length === 1 && (
            <p className="text-[12px] text-text-light mt-3">Log this exercise at least twice to see a trend line.</p>
          )}
        </>
      )}
    </div>
  )
}
