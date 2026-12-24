import { useMemo, useState } from 'react'
import { BarChart3, ChevronLeft, ChevronRight, Clock, Dumbbell, List, PieChart, Scale, Timer } from 'lucide-react'
import BackButton from '../components/BackButton'
import Card from '../components/Card'
import GlideSwitch from '../components/GlideSwitch'
import MiniStat from '../components/MiniStat'
import RangeBars from '../components/RangeBars'
import SectionHeading from '../components/SectionHeading'
import SessionSummary from '../components/SessionSummary'
import StatusChip from '../components/StatusChip'
import { formatDuration } from '../lib/dashboard'
import { weekStart } from '../lib/dashboardInsights'
import { BAR_RANGES, shiftWeek } from '../lib/rangeBuckets'
import { EFFECT_MIN, restByExercise, restByType, restEffect, sessionSplit, timeByWorkout, timeInWindow, timeRange, timeSplit, timeWeek } from '../lib/timeStats'
import { useStoredState } from '../lib/useStoredState'
import { useWorkoutLog } from '../lib/useWorkoutLog'
import { formatRest } from '../lib/workoutStats'
import { getUnit } from '../lib/workoutStore'

// Training time & rest in full — /training-time, opened from the dashboard
// card: any week's totals, bars over a chosen range, what the time goes on, each
// workout's length, rest per exercise against what's recommended, whether
// longer rests keep your reps up, and every session. Numbers: lib/timeStats.js.

const PAGE = 8
const EFFECT_PAGE = 4
const day = (ts) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const weekday = (ts) => new Date(ts).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const minutes = (min) => formatDuration(min * 60000) || '—'
const hours = (h) => `${h} h`
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

const METRICS = {
  hours: { label: 'Hours', value: (b) => b.hours, format: hours },
  length: { label: 'Session', words: 'Session length', value: (b) => b.avgMin, format: minutes },
  // Drawn in minutes, read out as a clock.
  rest: { label: 'Rest', words: 'Rest between sets', value: (b) => (b.restSec == null ? null : b.restSec / 60), format: (v) => formatRest(Math.round(v * 60)) },
}
const METRIC_OPTIONS = Object.entries(METRICS).map(([value, m]) => ({ value, label: m.label, words: m.words }))
const RANGE_OPTIONS = BAR_RANGES.map((r) => ({ value: r.id, label: r.label, words: r.words }))
const SORTS = [{ value: 'sets', label: 'Most sets' }, { value: 'off', label: 'Most off' }]
const SWITCH_ITEM = 'flex-1 py-1.5 text-[12px]'
const arrowCls =
  'w-8 h-8 inline-flex items-center justify-center bg-white border border-border hover:border-border-hover cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-default disabled:hover:border-border'

const REST_CHIP = { short: ['amber', 'Short'], ok: ['green', 'In range'], long: ['muted', 'Long'] }
const restRange = (lo, hi) => (lo === hi ? formatRest(lo) : `${formatRest(lo)}–${formatRest(hi)}`)

// The chart colours every theme re-picks; what's left over stays neutral.
const PARTS = [
  { id: 'lifting', label: 'Lifting', cls: 'bg-series-1' },
  { id: 'rest', label: 'Rest between sets', cls: 'bg-series-2' },
  { id: 'cardio', label: 'Cardio', cls: 'bg-series-3' },
  { id: 'other', label: 'Everything else', sub: 'Setup, changing exercise, waiting', cls: 'bg-border-hover' },
]

function SplitBar({ split, className }) {
  return (
    <div className={`flex gap-0.5 ${className}`} aria-hidden="true">
      {PARTS.filter((p) => split[p.id] > 0).map((p) => (
        <span key={p.id} className={p.cls} style={{ flex: `${split[p.id]} 1 0%` }} />
      ))}
    </div>
  )
}

function ShowMore({ left, onClick }) {
  if (left <= 0) return null
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-3 text-[13px] text-text-primary bg-white border border-border hover:border-border-hover px-4 py-2 cursor-pointer transition-colors"
    >
      Show more
    </button>
  )
}

const Note = ({ children }) => <p className="text-[13px] text-text-muted">{children}</p>

export default function TrainingTime() {
  const data = useWorkoutLog()
  const sessions = data?.sessions
  const now = useMemo(() => Date.now(), [])
  const thisWeek = weekStart(now)

  const [week, setWeek] = useState(thisWeek)
  const [metric, setMetric] = useStoredState('leon_time_metric', 'hours', Object.keys(METRICS))
  const [rangeId, setRangeId] = useStoredState('leon_range_time', '3m', BAR_RANGES.map((r) => r.id))
  const [sort, setSort] = useStoredState('leon_rest_sort', 'sets', SORTS.map((s) => s.value))
  const [shownLifts, setShownLifts] = useState(PAGE)
  const [shownSessions, setShownSessions] = useState(PAGE)
  const [shownEffect, setShownEffect] = useState(EFFECT_PAGE)
  const [open, setOpen] = useState(null)

  // Sessions with a length or a measured rest, newest first.
  const list = useMemo(
    () =>
      (sessions || [])
        .map((s) => ({ session: s, ...timeInWindow([s], -Infinity), split: sessionSplit(s) }))
        .filter((r) => r.avgMin != null || r.restSec != null)
        .sort((a, b) => b.session.date - a.session.date),
    [sessions]
  )
  const first = list.length ? list[list.length - 1].session.date : now
  const range = useMemo(() => timeRange(sessions || [], rangeId, now, first), [sessions, rangeId, now, first])
  const totals = useMemo(() => timeWeek(sessions || [], week), [sessions, week])
  const split = useMemo(() => timeSplit(sessions || [], range.from), [sessions, range])
  const workouts = useMemo(() => timeByWorkout(sessions || [], range.from), [sessions, range])
  const rests = useMemo(() => restByExercise(sessions || [], range.from), [sessions, range])
  const types = useMemo(() => restByType(rests), [rests])
  const effect = useMemo(() => restEffect(sessions || []), [sessions])

  if (!data) return <Shell><Note>Loading…</Note></Shell>
  if (!list.length) {
    return (
      <Shell>
        <Card><Note>Nothing measured yet. Tick off sets as you train.</Note></Card>
      </Shell>
    )
  }

  const words = BAR_RANGES.find((r) => r.id === rangeId).words
  const rangeNote = <p className="text-[12px] text-text-muted -mt-2 mb-4">{words}</p>
  const nothing = <Note>Nothing measured in this range ({words.toLowerCase()}).</Note>
  const isThisWeek = week === thisWeek
  const weekTitle = isThisWeek ? 'This week' : week === shiftWeek(thisWeek, -1) ? 'Last week' : `${day(week)} – ${day(shiftWeek(week, 1) - 1)}`
  const m = METRICS[metric]
  const longest = Math.max(1, ...workouts.map((w) => w.avgMin))
  const sorted = sort === 'off' ? [...rests].sort((a, b) => b.off - a.off || b.count - a.count) : rests

  return (
    <Shell>
      <div className="space-y-3">
        <Card>
          <SectionHeading
            icon={Clock}
            right={
              <div className="flex items-center gap-1.5">
                <button type="button" aria-label="Previous week" className={arrowCls} disabled={week <= weekStart(first)} onClick={() => setWeek(shiftWeek(week, -1))}>
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button type="button" aria-label="Next week" className={arrowCls} disabled={isThisWeek} onClick={() => setWeek(shiftWeek(week, 1))}>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            }
          >
            {weekTitle}
          </SectionHeading>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <MiniStat label="Hours" value={totals.timed ? hours(totals.hours) : '—'} />
            <MiniStat label="Sessions" value={totals.sessions} />
            <MiniStat label="Avg session" value={totals.avgMin != null ? minutes(totals.avgMin) : '—'} />
            <MiniStat label="Avg rest" value={formatRest(totals.restSec) || '—'} />
          </div>
        </Card>

        <Card>
          <SectionHeading icon={BarChart3}>Over time</SectionHeading>
          <GlideSwitch options={RANGE_OPTIONS} value={rangeId} onChange={setRangeId} label="Range" itemClass={SWITCH_ITEM} className="mb-2" />
          <GlideSwitch options={METRIC_OPTIONS} value={metric} onChange={setMetric} label="Measure" itemClass={SWITCH_ITEM} className="mb-5" />
          <RangeBars key={rangeId} range={range} value={m.value} format={m.format} selected={week} onSelect={setWeek} />
        </Card>

        <Card>
          <SectionHeading icon={PieChart}>Where the time goes</SectionHeading>
          {!split ? nothing : (
            <>
              <p className="text-[12px] text-text-muted -mt-2 mb-4">Average of {plural(split.count, 'session')}, {words.toLowerCase()}</p>
              <SplitBar split={split} className="h-4 mb-4" />
              <ul className="m-0 p-0 list-none space-y-2.5">
                {PARTS.filter((p) => split[p.id] > 0).map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3 text-[13px]">
                    <span className="flex items-start gap-2 min-w-0">
                      <span className={`w-2.5 h-2.5 mt-[5px] shrink-0 ${p.cls}`} aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block text-text-primary">{p.label}</span>
                        {p.sub && <span className="block text-[12px] text-text-muted">{p.sub}</span>}
                      </span>
                    </span>
                    <span className="shrink-0 text-text-muted tabular-nums">
                      <span className="text-text-primary font-medium">{Math.round(split[p.id] / 60000)} min</span> · {Math.round((100 * split[p.id]) / split.total)}%
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-[12px] text-text-light mt-4">Lifting is estimated at 3 seconds a rep.</p>
            </>
          )}
        </Card>

        <Card>
          <SectionHeading icon={Dumbbell}>By workout</SectionHeading>
          {!workouts.length ? nothing : (
            <>
              {rangeNote}
              <ul className="m-0 p-0 list-none space-y-4">
                {workouts.map((w) => (
                  <li key={w.name}>
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-[13px] font-medium text-text-primary break-words min-w-0">{w.name}</p>
                      <p className="text-[13px] text-text-primary shrink-0">{minutes(w.avgMin)}</p>
                    </div>
                    <div className="h-1.5 bg-cream-dark mt-1.5 mb-1.5">
                      <div className="h-full bg-text-primary" style={{ width: `${(100 * w.avgMin) / longest}%` }} />
                    </div>
                    <p className="text-[12px] text-text-muted">
                      {[plural(w.sessions, 'session'), w.restSec != null ? `${formatRest(w.restSec)} rest` : null].filter(Boolean).join(' · ')}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        <Card>
          <SectionHeading icon={Timer} right={rests.length > 1 && <GlideSwitch options={SORTS} value={sort} onChange={setSort} label="Sort" itemClass="px-2.5 py-1 text-[11px]" />}>
            Rest by exercise
          </SectionHeading>
          {!rests.length ? nothing : (
            <>
              {rangeNote}
              <div className="grid grid-cols-2 gap-2.5 mb-3">
                <MiniStat label="Compound" value={formatRest(types.compound?.sec) || '—'} />
                <MiniStat label="Isolation" value={formatRest(types.isolation?.sec) || '—'} />
              </div>
              <ul className="m-0 p-0 list-none divide-y divide-border">
                {sorted.slice(0, shownLifts).map((r) => (
                  <li key={r.name} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-text-primary break-words">{r.name}</p>
                      <p className="text-[12px] text-text-muted">
                        {formatRest(r.sec)}
                        {r.lo != null && <> · <span className="whitespace-nowrap">aim for {restRange(r.lo, r.hi)}</span></>}
                      </p>
                    </div>
                    {r.status && <StatusChip tone={REST_CHIP[r.status][0]}>{REST_CHIP[r.status][1]}</StatusChip>}
                  </li>
                ))}
              </ul>
              <ShowMore left={sorted.length - shownLifts} onClick={() => setShownLifts((n) => n + PAGE)} />
            </>
          )}
        </Card>

        <Card>
          <SectionHeading icon={Scale}>Does rest pay off?</SectionHeading>
          {!effect.length ? (
            <Note>Needs {EFFECT_MIN} sets of a lift that repeat the last set’s weight, with both short and long rests.</Note>
          ) : (
            <>
              <p className="text-[12px] text-text-muted -mt-2 mb-2">Reps lost from one set to the next, same weight, all time</p>
              <ul className="m-0 p-0 list-none divide-y divide-border">
                {effect.slice(0, shownEffect).map((e) => (
                  <li key={e.name} className="py-3">
                    <p className="text-[13px] font-medium text-text-primary break-words">{e.name}</p>
                    <p className="text-[12px] text-text-secondary mt-0.5 mb-2">{verdict(e.saved)}</p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <MiniStat label={`After ${formatRest(e.short.sec)}`} value={lostText(e.short.lost)} />
                      <MiniStat label={`After ${formatRest(e.long.sec)}`} value={lostText(e.long.lost)} />
                    </div>
                  </li>
                ))}
              </ul>
              <ShowMore left={effect.length - shownEffect} onClick={() => setShownEffect((n) => n + PAGE)} />
            </>
          )}
        </Card>

        <Card>
          <SectionHeading icon={List}>Recent sessions</SectionHeading>
          <ul className="m-0 p-0 list-none divide-y divide-border">
            {list.slice(0, shownSessions).map((r) => (
              <li key={r.session.id}>
                <button type="button" onClick={() => setOpen(r.session)} className="w-full py-3 bg-transparent border-none cursor-pointer text-left group">
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium text-text-primary break-words group-hover:underline">{r.session.name || 'Workout'}</span>
                      <span className="block text-[12px] text-text-muted mt-0.5">
                        {[r.avgMin != null ? minutes(r.avgMin) : null, r.restSec != null ? `${formatRest(r.restSec)} rest` : null].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="shrink-0 pt-px text-[12px] text-text-muted">{weekday(r.session.date)}</span>
                  </span>
                  {r.split && <SplitBar split={r.split} className="h-1.5 mt-2" />}
                </button>
              </li>
            ))}
          </ul>
          <ShowMore left={list.length - shownSessions} onClick={() => setShownSessions((n) => n + PAGE)} />
        </Card>
      </div>

      {open && <SessionSummary session={open} history={sessions} unit={getUnit()} onClose={() => setOpen(null)} />}
    </Shell>
  )
}

const reps = (n) => `${n} ${n === 1 ? 'rep' : 'reps'}`
const lostText = (n) => (n > 0 ? `−${reps(n)}` : n < 0 ? `+${reps(-n)}` : 'No loss')
// Under half a rep a set is noise, not a pattern.
const verdict = (saved) =>
  saved >= 0.5 ? `Longer rests keep ${saved} more ${saved === 1 ? 'rep' : 'reps'} a set.` : saved <= -0.5 ? 'Longer rests haven’t helped here.' : 'No real difference.'

function Shell({ children }) {
  return (
    <div className="pt-24 pb-24 px-6">
      <div className="max-w-2xl mx-auto">
        <BackButton />
        <h1 className="font-heading text-3xl sm:text-4xl font-medium text-text-primary mb-6">Training time & rest</h1>
        {children}
      </div>
    </div>
  )
}
