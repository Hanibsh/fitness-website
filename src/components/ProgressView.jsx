import { useEffect, useMemo, useRef, useState } from 'react'
import { TrendingUp } from 'lucide-react'
import MiniStat from './MiniStat'
import ExerciseSelect from './ExerciseSelect'
import ProgressChart from './ProgressChart'
import CompareChart from './CompareChart'
import RangeTabs from './RangeTabs'
import { compareStoreKey, mainLift } from '../lib/progress'
import { liftE1rmSeries, lateralityHistory, LATERALITY_LABELS } from '../lib/workoutStats'
import { recentPRs } from '../lib/dashboard'
import { weightTrend } from '../lib/coachStats'
import { useStoredState } from '../lib/useStoredState'
import { useProgressLines, PROGRESS_RANGE_IDS } from '../lib/useProgressLines'
import { intakeAverages, bodyFatTrend } from '../lib/weeklyLog'

const round1 = (v) => Math.round(v * 10) / 10
const signed = (v) => `${v > 0 ? '+' : ''}${v.toLocaleString('en-US')}`
// "2,275 cal", "81.4 kg", "18.5%"
const withUnit = (v, unit) => `${round1(v).toLocaleString('en-US')}${unit === '%' ? '%' : ` ${unit}`}`
const shortDate = (ts) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' })

// A line chart with its headline: the hovered point, else the latest, and the
// change across the range. `target` draws the dashed line; `sub` is one line
// under the title.
function Chart({ title, points, unit, empty, target = null, sub = null }) {
  const [hovered, setHovered] = useState(null)
  useEffect(() => setHovered(null), [points])
  const shown = hovered != null && points[hovered] ? points[hovered] : points[points.length - 1]
  const change = points.length >= 2 ? round1(points[points.length - 1].value - points[0].value) : null
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 mb-2">
        <div className="min-w-0">
          <h3 className="text-[11px] font-medium uppercase tracking-wider text-text-light">{title}</h3>
          {sub && <p className="text-[11px] text-text-light mt-0.5">{sub}</p>}
        </div>
        {shown && (
          <p className="shrink-0 text-[12px] text-text-muted tabular-nums text-right">
            <span className="text-text-primary font-medium">{withUnit(shown.value, unit)}</span>
            {hovered != null
              ? ` · ${shortDate(shown.date)}`
              : change != null && change !== 0
                ? ` · ${signed(change)}`
                : ''}
          </p>
        )}
      </div>
      {points.length ? (
        <ProgressChart points={points} hoveredIndex={hovered} onHover={setHovered} target={target} />
      ) : (
        <p className="rounded-box text-[13px] text-text-muted py-8 text-center border border-dashed border-border">{empty}</p>
      )}
    </div>
  )
}

const TIME_CHARTS = {
  hours: { title: 'Training hours a week', empty: 'No full week with session times in this range.' },
  length: { title: 'Session length', sub: 'Average each week', empty: 'No session times in this range.' },
  rest: { title: 'Rest between sets', sub: 'Average each week', empty: 'No rest measured in this range.' },
}

// How someone's training and body are going over one chosen range: a few
// numbers, a chart that puts any of the lines side by side (CompareChart),
// then strength, training time and rest, bodyweight, body fat, lean mass and
// food, a chart each, on the same timeline. The Progress page, the coach's Progress tab and the
// chat profile panel all show this.
//
// `weekly`: their weekly food log (lib/weeklyLog.js); `targets`: the food
// a day to aim for (lib/useDailyTargets.js pickTargets), or null.
// `compareKey`: where Compare remembers its picks (lib/progress.js
// compareStoreKey) — one per client on the coach's side. `programs`,
// `activeId`: their splits, for Compare's "+ Split"; `openSplitId`: open it on
// this one (CompareChart). `openLift`: pick this lift under Strength and scroll
// there, then call `onLiftOpened`.
export default function ProgressView({ sessions = [], bodyweight = [], weekly = [], programs = [], activeId = null, openSplitId = null, onSplitOpened, openLift = null, onLiftOpened, targets = null, unit = 'kg', compareKey }) {
  const [rangeId, setRangeId] = useStoredState(compareKey ? 'leon_range_client_progress' : 'leon_range_progress', '3m', PROGRESS_RANGE_IDS)
  const { range, now, cutoff, lifts, idle, weightPoints, food, liftSeries, metrics: compareMetrics, time } = useProgressLines({ sessions, bodyweight, weekly, unit, rangeId })
  // The lift picked here before, else the main one. Remembered next to
  // Compare's picks, so also one per client.
  const liftKey = `${compareKey || compareStoreKey()}:lift`
  const [saved, pickLift] = useStoredState(liftKey, null)
  const lift = lifts.includes(saved) ? saved : mainLift(lifts) || ''

  // Asked for from outside. The log can load after the page does.
  const strengthBox = useRef(null)
  const asked = (openLift && lifts.find((n) => n.toLowerCase() === openLift.toLowerCase())) || null
  useEffect(() => {
    if (!asked) return
    pickLift(asked)
    strengthBox.current?.scrollIntoView({ block: 'start' })
    onLiftOpened?.()
  }, [asked]) // eslint-disable-line react-hooks/exhaustive-deps

  const stats = useMemo(() => {
    const workouts = sessions.filter((s) => s.date >= cutoff).length
    const prs = recentPRs(sessions, unit, Infinity).filter((p) => p.date >= cutoff).length
    const weight = weightTrend(bodyweight, unit, { days: range.days === Infinity ? 36500 : range.days, now })
    return { workouts, prs, weight, intake: intakeAverages(weekly, cutoff), fat: bodyFatTrend(weekly, cutoff) }
  }, [sessions, bodyweight, weekly, unit, cutoff, range, now])
  const lifetime = useMemo(() => {
    if (!sessions.length) return null
    const first = Math.min(...sessions.map((s) => s.date))
    return {
      since: new Date(first).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
      total: sessions.length,
    }
  }, [sessions])
  const vsTarget = (target, unitLabel) => (target ? `target ${target.toLocaleString('en-US')}${unitLabel}` : 'a day')

  const strength = useMemo(
    () => (lift ? liftE1rmSeries(sessions, lift, rangeId, unit) : []),
    [sessions, lift, rangeId, unit]
  )
  // The line follows the type done last; say which, if the lift is logged both ways.
  const strengthSide = useMemo(() => {
    const { logged, latest } = lift ? lateralityHistory(sessions, lift) : { logged: [] }
    return logged.length === 2 ? `${LATERALITY_LABELS[latest]} sets` : null
  }, [sessions, lift])
  const targetLine = (n, unitLabel) => (n ? `Dashed: target ${withUnit(n, unitLabel)}` : null)

  return (
    <div>
      <RangeTabs value={rangeId} onChange={setRangeId} className="mb-5" />

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-7">
        <MiniStat label="Workouts" value={stats.workouts} />
        <MiniStat label="PRs" value={stats.prs} />
        <MiniStat
          label="Bodyweight"
          value={stats.weight.latest != null ? `${stats.weight.latest} ${unit}` : '—'}
          sub={stats.weight.change != null && stats.weight.change !== 0 ? `${signed(stats.weight.change)} ${unit}` : null}
        />
        <MiniStat
          label="Body fat"
          value={stats.fat.latest != null ? `${stats.fat.latest}%` : '—'}
          sub={stats.fat.change != null && stats.fat.change !== 0 ? `${signed(stats.fat.change)}%` : null}
        />
        <MiniStat
          label="Calories"
          value={stats.intake.calories != null ? stats.intake.calories.toLocaleString('en-US') : '—'}
          sub={vsTarget(targets?.calories, '')}
        />
        <MiniStat
          label="Protein"
          value={stats.intake.protein != null ? `${stats.intake.protein} g` : '—'}
          sub={vsTarget(targets?.protein, ' g')}
        />
      </div>
      {/* Lifetime, whatever range is picked — the quick way to see where the
          log starts. */}
      {lifetime && (
        <p className="-mt-5 mb-7 text-[12px] text-text-muted">
          Logging since {lifetime.since} · {lifetime.total} workout{lifetime.total !== 1 ? 's' : ''}
        </p>
      )}

      <div className="space-y-7">
        {/* Only a client's view passes a compareKey, so it doubles as "say they". */}
        {lifts.length + compareMetrics.filter((m) => m.ever).length > 0 && (
          <CompareChart metrics={compareMetrics} lifts={lifts} idle={idle} liftSeries={liftSeries} unit={unit} storeKey={compareKey} forClient={!!compareKey} log={{ sessions, bodyweight, weekly, programs, activeId }} openSplitId={openSplitId} onSplitOpened={onSplitOpened} />
        )}
        <div ref={strengthBox} className="scroll-mt-20">
          <h3 className="inline-flex items-center gap-1.5 text-[15px] font-medium text-text-primary mb-2"><TrendingUp className="w-4 h-4" /> Strength</h3>
          {lifts.length > 0 && (
            <ExerciseSelect value={lift} options={lifts} idle={idle} onChange={pickLift} ariaLabel="Lift to chart" className="w-full mb-3" />
          )}
          <Chart
            title="Est. 1RM"
            points={strength}
            sub={strengthSide}
            unit={unit}
            empty={lifts.length ? 'No sets of this lift in this range.' : 'No lifts logged yet.'}
          />
        </div>
        {time.map((m) => (
          <Chart key={m.id} {...TIME_CHARTS[m.id]} points={m.points} unit={m.unit} />
        ))}
        <Chart title="Bodyweight" points={weightPoints} unit={unit} empty="No weigh-ins in this range." />
        <Chart title="Body fat" points={food.fat} unit="%" empty="No body fat logged in this range." />
        <Chart
          title="Lean mass"
          sub="Weight minus fat, on weeks you logged body fat"
          points={food.lean}
          unit={unit}
          empty="Needs body fat and a weigh-in in the same week."
        />
        <Chart
          title="Calories a day"
          sub={targetLine(targets?.calories, 'cal')}
          points={food.calories}
          unit="cal"
          target={targets?.calories || null}
          empty="No calories logged in this range."
        />
        <Chart
          title="Protein a day"
          sub={targetLine(targets?.protein, 'g')}
          points={food.protein}
          unit="g"
          target={targets?.protein || null}
          empty="No protein logged in this range."
        />
        <Chart
          title="Carbs a day"
          sub={targetLine(targets?.carbs, 'g')}
          points={food.carbs}
          unit="g"
          target={targets?.carbs || null}
          empty="No carbs logged in this range."
        />
        <Chart
          title="Fat intake a day"
          sub={targetLine(targets?.fat, 'g')}
          points={food.fatIntake}
          unit="g"
          target={targets?.fat || null}
          empty="No fat intake logged in this range."
        />
      </div>
    </div>
  )
}
