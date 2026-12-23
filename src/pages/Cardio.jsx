import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, ChevronDown, HeartPulse, Target, BarChart3, Activity, List } from 'lucide-react'
import Card from '../components/Card'
import GlideSwitch from '../components/GlideSwitch'
import SectionHeading from '../components/SectionHeading'
import MiniStat from '../components/MiniStat'
import CardioGoals from '../components/CardioGoals'
import FriendCardio from '../components/FriendCardio'
import SessionSummary from '../components/SessionSummary'
import { useAuth } from '../lib/auth'
import { getDayAnnotations, getDraft, getHistory, getProgram, getUnit } from '../lib/workoutStore'
import { fetchRemoteDayAnnotations, fetchRemoteHistory, fetchRemoteProgram } from '../lib/workoutRemote'
import { readSnapshot } from '../lib/snapshot'
import { useStoredState } from '../lib/useStoredState'
import { useCardioGoals } from '../lib/useCardioGoals'
import { countsAll, doneOn, goalViews } from '../lib/cardioGoal'
import { usePlanPerson } from '../lib/profilePrefill'
import { weekStart } from '../lib/dashboardInsights'
import { cardioWeek, cardioRange, CARDIO_RANGES, cardioEntries, cardioDays, cardioByActivity, shiftWeek } from '../lib/cardioStats'
import { W, niceScale, useChartAxis, labelWidth } from '../lib/chartAxis'
import { weeklyCardio } from '../lib/cardioPlan'
import { hasPlannedWork, scheduleMode, todayPlan } from '../lib/program'
import { liveDraft } from '../lib/draftState'
import { formatDuration } from '../lib/cardio'
import { distanceUnit } from '../lib/workoutStats'
import BackButton from '../components/BackButton'

// Your cardio in full — /cardio, opened from the dashboard's Cardio card:
// any week's totals, bars over a chosen range, each activity's share, and
// every day's cardio (tap a day for its entries, an entry for its session).

const PAGE = 10
const fmt = (n) => (n == null ? '—' : Math.round(n).toLocaleString('en-US'))
const day = (ts) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const weekday = (ts) => new Date(ts).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

const METRICS = [
  { id: 'minutes', label: 'Minutes' },
  { id: 'kcal', label: 'Calories' },
  { id: 'distance', label: 'Distance' },
]

const RANGE_OPTIONS = CARDIO_RANGES.map((r) => ({ value: r.id, label: r.label, words: r.words }))
const METRIC_OPTIONS = METRICS.map((m) => ({ value: m.id, label: m.label }))
const RANGE_IDS = CARDIO_RANGES.map((r) => r.id)
const METRIC_IDS = METRICS.map((m) => m.id)
const SWITCH_ITEM = 'flex-1 py-1.5 text-[12px]'
const arrowCls =
  'w-8 h-8 inline-flex items-center justify-center bg-white border border-border hover:border-border-hover cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-default disabled:hover:border-border'

// The account's log when signed in (the dashboard's saved copy first, so it
// opens at once), this device's otherwise or when the server can't be reached.
function useCardioData() {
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

export default function Cardio() {
  const data = useCardioData()
  const person = usePlanPerson()
  const saved = useCardioGoals()
  const unit = getUnit()
  const now = useMemo(() => Date.now(), [])
  const thisWeek = weekStart(now)
  const dist = distanceUnit(unit)
  const sessions = data?.sessions
  const program = data?.program

  const [week, setWeek] = useState(thisWeek)
  const [metric, setMetric] = useStoredState('leon_cardio_metric', 'minutes', METRIC_IDS)
  const [rangeId, setRangeId] = useStoredState('leon_range_cardio', '3m', RANGE_IDS)
  const [shown, setShown] = useState(PAGE)
  const [openDay, setOpenDay] = useState(null)
  const [openSession, setOpenSession] = useState(null)

  const entries = useMemo(() => (sessions ? cardioEntries(sessions, unit) : []), [sessions, unit])
  const days = useMemo(() => cardioDays(entries), [entries])
  const firstDate = entries.length ? entries[entries.length - 1].date : now
  const range = useMemo(() => (sessions ? cardioRange(sessions, unit, rangeId, now, firstDate) : null), [sessions, unit, rangeId, now, firstDate])
  const rangeWords = CARDIO_RANGES.find((r) => r.id === rangeId).words
  const totals = useMemo(() => (sessions ? cardioWeek(sessions, unit, week) : null), [sessions, unit, week])
  const activities = useMemo(() => cardioByActivity(entries, range?.from ?? -Infinity), [entries, range])
  // A plan only reads as "a week" on a fixed week; a rotation's cycle isn't 7 days.
  const plan = useMemo(() => {
    if (!program || scheduleMode(program) !== 'weekly') return null
    const t = weeklyCardio(program, person.weightKg).total
    return t.sessions > 0 ? t : null
  }, [program, person.weightKg])

  const views = useMemo(() => goalViews(saved.goals, sessions || [], { dist, now }), [saved.goals, sessions, dist, now])
  // A rest day with a goal still open: start from here. Not over a workout
  // that's going, and not once today's cardio is in.
  const today = data ? todayPlan(program, { now, annotations: data.annotations }) : null
  const canStart =
    today?.status === 'rest' && week === thisWeek && views.some((v) => !v.now.reached) && !doneOn(sessions, now) && !liveDraft(getDraft())
  const start = canStart && entries.length > 0 && (
    <Link
      to="/log"
      state={hasPlannedWork(today.day) ? { startPlannedDay: today.day.id } : { logCardio: true }}
      className="inline-flex items-center gap-1.5 bg-text-primary text-cream font-medium px-4 py-2 border border-text-primary no-underline text-[13px] hover:bg-accent-hover transition-colors"
    >
      <Activity className="w-3.5 h-3.5" /> Start cardio
    </Link>
  )
  const goalsCard = (
    <Card>
      <SectionHeading icon={Target}>Weekly goals</SectionHeading>
      <CardioGoals saved={saved} views={views} sessions={sessions || []} program={program} plan={plan} annotations={data?.annotations} dist={dist} weightKg={person.weightKg} now={now} week={week} action={start} />
      {week === thisWeek && data && <FriendCardio sessions={data.sessions} />}
    </Card>
  )

  if (!data) {
    return (
      <Shell>
        <p className="text-[13px] text-text-muted">Loading…</p>
      </Shell>
    )
  }

  if (entries.length === 0) {
    return (
      <Shell>
        <Card>
          <p className="text-[13px] text-text-muted mb-4">No cardio logged yet.</p>
          <Link
            to="/log"
            state={{ logCardio: true }}
            className="inline-flex items-center gap-1.5 bg-text-primary text-cream font-medium px-4 py-2 no-underline text-[13px] hover:bg-accent-hover transition-colors"
          >
            <Activity className="w-3.5 h-3.5" /> Log cardio
          </Link>
        </Card>
        <div className="mt-3">{goalsCard}</div>
      </Shell>
    )
  }

  const isThisWeek = week === thisWeek
  const weekTitle = isThisWeek ? 'This week' : week === shiftWeek(thisWeek, -1) ? 'Last week' : `${day(week)} – ${day(shiftWeek(week, 1) - 1)}`
  const firstWeek = weekStart(entries[entries.length - 1].date)
  const weekNav = (
    <div className="flex items-center gap-1.5">
      <button type="button" aria-label="Previous week" className={arrowCls} disabled={week <= firstWeek} onClick={() => setWeek(shiftWeek(week, -1))}>
        <ChevronLeft className="w-4 h-4" />
      </button>
      <button type="button" aria-label="Next week" className={arrowCls} disabled={isThisWeek} onClick={() => setWeek(shiftWeek(week, 1))}>
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  )

  return (
    <Shell>
      <div className="space-y-3">
        {/* ---- One week ------------------------------------------------------ */}
        <Card>
          <SectionHeading icon={HeartPulse} right={weekNav}>{weekTitle}</SectionHeading>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <MiniStat label="Sessions" value={totals.days} sub={isThisWeek && plan && !countsAll(views, 'sessions') ? `of ${plan.sessions} planned` : null} />
            <MiniStat label="Minutes" value={fmt(totals.minutes)} sub={isThisWeek && plan?.minutes && !countsAll(views, 'minutes') ? `of ${fmt(plan.minutes)} planned` : null} />
            <MiniStat label="Distance" value={totals.distance ? `${totals.distance} ${totals.distanceUnit}` : '—'} />
            <MiniStat label="Calories" value={totals.kcal ? fmt(totals.kcal) : '—'} />
          </div>
        </Card>

        {goalsCard}

        {/* ---- Over time ----------------------------------------------------- */}
        <Card>
          <SectionHeading icon={BarChart3}>Over time</SectionHeading>
          <GlideSwitch options={RANGE_OPTIONS} value={rangeId} onChange={setRangeId} label="Range" itemClass={SWITCH_ITEM} className="mb-2" />
          <GlideSwitch options={METRIC_OPTIONS} value={metric} onChange={setMetric} label="Measure" itemClass={SWITCH_ITEM} className="mb-5" />
          <RangeBars key={rangeId} range={range} metric={metric} plan={plan} goals={views} selected={week} onSelect={setWeek} />
        </Card>

        {/* ---- By activity --------------------------------------------------- */}
        <Card>
          <SectionHeading icon={Activity}>By activity</SectionHeading>
          {activities.length === 0 ? (
            <p className="text-[13px] text-text-muted">Nothing in this range ({rangeWords.toLowerCase()}).</p>
          ) : (
            <>
              <p className="text-[12px] text-text-muted -mt-2 mb-4">{rangeWords}</p>
              <ul className="m-0 p-0 list-none space-y-5">
                {activities.map((a) => (
                  <li key={a.name}>
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-[13px] font-medium text-text-primary break-words min-w-0">{a.name}</p>
                      <p className="text-[13px] text-text-primary shrink-0">{a.share}%</p>
                    </div>
                    <div className="h-1.5 bg-cream-dark mt-1.5 mb-1.5">
                      <div className="h-full bg-text-primary" style={{ width: `${a.share}%` }} />
                    </div>
                    <p className="text-[12px] text-text-muted">
                      {[
                        formatDuration(a.minutes),
                        `${a.count}×`,
                        a.distance ? `${a.distance} ${a.longest.distanceUnit}` : null,
                        a.kcal ? `${fmt(a.kcal)} cal` : null,
                      ].filter(Boolean).join(' · ')}
                    </p>
                    <p className="text-[12px] text-text-light mt-0.5">
                      Longest: {[`${a.longest.minutes} min`, a.longest.settings].filter(Boolean).join(' · ')}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        {/* ---- Every day ----------------------------------------------------- */}
        <Card>
          <SectionHeading icon={List}>Recent</SectionHeading>
          <ul className="m-0 p-0 list-none divide-y divide-border">
            {days.slice(0, shown).map((d) => {
              const open = openDay === d.key
              return (
                <li key={d.key}>
                  <button
                    type="button"
                    onClick={() => setOpenDay(open ? null : d.key)}
                    aria-expanded={open}
                    className="w-full flex items-start justify-between gap-3 py-3 bg-transparent border-none cursor-pointer text-left group"
                  >
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium text-text-primary break-words group-hover:underline">{d.names.join(' · ')}</span>
                      <span className="block text-[12px] text-text-muted mt-0.5">
                        {[
                          formatDuration(d.minutes),
                          d.distance ? `${d.distance} ${d.distanceUnit}` : null,
                          d.kcal ? `${fmt(d.kcal)} cal` : null,
                        ].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="shrink-0 pt-px inline-flex items-center gap-1 text-[12px] text-text-muted">
                      {weekday(d.date)}
                      <ChevronDown className={`w-3.5 h-3.5 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </span>
                  </button>
                  {open && (
                    <ul className="m-0 mb-3 p-0 list-none border-l-2 border-border">
                      {d.entries.map((e) => (
                        <li key={e.key}>
                          <button
                            type="button"
                            onClick={() => setOpenSession(sessions.find((s) => s.id === e.sessionId) || null)}
                            className="w-full min-h-[44px] pl-3 py-2 bg-transparent border-none cursor-pointer text-left group"
                          >
                            <span className="block text-[13px] text-text-primary break-words group-hover:underline">{e.name}</span>
                            <span className="block text-[12px] text-text-muted mt-0.5">
                              {[
                                `${e.minutes} min`,
                                e.distance ? `${e.distance} ${e.distanceUnit}` : null,
                                e.kcal ? `${fmt(e.kcal)} cal` : null,
                                e.intervals > 1 ? `${e.intervals} intervals` : null,
                              ].filter(Boolean).join(' · ')}
                            </span>
                            {e.settings && <span className="block text-[12px] text-text-light mt-0.5 break-words">{e.settings}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
          {shown < days.length && (
            <button
              type="button"
              onClick={() => setShown((n) => n + PAGE)}
              className="mt-3 text-[13px] text-text-primary bg-white border border-border hover:border-border-hover px-4 py-2 cursor-pointer transition-colors"
            >
              Show more
            </button>
          )}
        </Card>
      </div>

      {openSession && <SessionSummary session={openSession} history={sessions} unit={unit} onClose={() => setOpenSession(null)} />}
    </Shell>
  )
}

function Shell({ children }) {
  return (
    <div className="pt-24 pb-24 px-6">
      <div className="max-w-2xl mx-auto">
        <BackButton />
        <h1 className="font-heading text-3xl sm:text-4xl font-medium text-text-primary mb-6">Cardio</h1>
        {children}
      </div>
    </div>
  )
}

// Bars over the chosen range on a round-number grid — a bar per day, week,
// month or year (cardioRange) — your weekly goal as a dashed line on weekly bars,
// or the plan where the metric has one (a fixed-week split's minutes or calories). Hovering or
// tapping a bar reads it out; a day or week bar also opens its week above.
// Axis labels stay 11px at any width (lib/chartAxis.js), as on the progress
// charts.
const CHART_PX = 176
const BAR_GAP_PX = 2
const BAR_RADIUS_PX = 4

// A rect with only its top corners rounded, anchored to the baseline.
function barPath(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h)
  return `M ${x} ${y + h} V ${y + rr} Q ${x} ${y} ${x + rr} ${y} H ${x + w - rr} Q ${x + w} ${y} ${x + w} ${y + rr} V ${y + h} Z`
}

// What a bar is called under the chart, and in the read-out above it.
function barLabel(start, kind, dayBars) {
  const d = new Date(start)
  if (kind === 'day') return dayBars <= 7 ? d.toLocaleDateString('en-GB', { weekday: 'short' }) : day(start)
  if (kind === 'week') return day(start)
  if (kind === 'month') return d.getMonth() === 0 ? String(d.getFullYear()) : d.toLocaleDateString('en-GB', { month: 'short' })
  return String(d.getFullYear())
}
function barTitle(start, kind) {
  const d = new Date(start)
  if (kind === 'day') return weekday(start)
  if (kind === 'week') return `Week of ${day(start)}`
  if (kind === 'month') return d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  return String(d.getFullYear())
}

function RangeBars({ range, metric, plan, goals, selected, onSelect }) {
  const { kind, buckets } = range
  const [hover, setHover] = useState(null)
  const [picked, setPicked] = useState(null)
  const value = (b) => b[metric] || 0
  // The dashed line, per bar: what the goal asked that week (the first one that
  // counts all your cardio), or the plan when you have no goal for this number.
  const goalView = goals.find((g) => g.now.by === metric && !g.now.only)
  const planValue = metric === 'minutes' ? plan?.minutes : metric === 'kcal' ? plan?.kcal : null
  const lineFor = (b) => {
    if (kind !== 'week') return null
    if (!goalView) return planValue || null
    const week = goalView.weeks.find((w) => w.start === b.start)
    return week?.by === metric && !week.only ? week.value : null
  }
  const lines = buckets.map(lineFor)
  const top = Math.max(...lines.map((v) => v || 0), ...buckets.map(value))
  const scale = niceScale(0, top > 0 ? top : 1, 4)
  const axis = useChartAxis(scale.labels, { heightPx: CHART_PX })
  const { ref, k, h, fontSize, pad, plotW, plotH, yLabelX, yLabelDy, dateY } = axis
  const yFor = (v) => pad.t + plotH * (1 - (v - scale.min) / (scale.max - scale.min))
  const band = plotW / buckets.length
  const gap = Math.min(BAR_GAP_PX * k, band / 3)
  const barW = band - gap
  const labels = buckets.map((b) => barLabel(b.start, kind, buckets.length))
  // Labels from the newest back, as many as fit without touching.
  const labelW = Math.max(...labels.map((l) => labelWidth(l, fontSize))) + 14 * k
  const every = Math.max(1, Math.ceil(labelW / band))
  const unit = buckets[0]?.distanceUnit
  const suffix = metric === 'minutes' ? ' min' : metric === 'kcal' ? ' cal' : ` ${unit}`
  // A day bar belongs to the week shown above; a week bar is it.
  const inSelected = (b) => (kind === 'day' ? weekStart(b.start) === selected : kind === 'week' ? b.start === selected : false)
  const readout = buckets.find((b) => b.start === hover) || buckets.find((b) => b.start === picked) || buckets[buckets.length - 1]
  const pick = (b) => {
    setPicked(b.start)
    if (kind === 'day' || kind === 'week') onSelect(weekStart(b.start))
  }
  return (
    <div>
      <p className="text-[12px] text-text-muted mb-2 min-h-[18px]">
        {readout ? `${barTitle(readout.start, kind)}: ${fmt(value(readout))}${suffix}` : ''}
        {readout && lineFor(readout) ? ` · ${goalView ? 'goal' : 'plan'} ${fmt(lineFor(readout))}${suffix}` : ''}
      </p>
      <svg ref={ref} viewBox={`0 0 ${W} ${h}`} className="w-full h-auto select-none" onMouseLeave={() => setHover(null)}>
        {scale.values.map((v, i) => (
          <g key={v}>
            <line x1={pad.l} y1={yFor(v)} x2={W - pad.r} y2={yFor(v)} stroke="currentColor" className="text-border" strokeWidth={k} />
            <text x={yLabelX} y={yFor(v) + yLabelDy} textAnchor="end" fontSize={fontSize} fill="currentColor" className="text-text-light">
              {scale.labels[i]}
            </text>
          </g>
        ))}
        {buckets.map((b, i) => {
          const v = value(b)
          const x = pad.l + i * band + gap / 2
          const y = yFor(v)
          const bh = pad.t + plotH - y
          const on = inSelected(b) || b.start === picked
          const lit = on || b.start === hover
          const labelled = (buckets.length - 1 - i) % every === 0
          return (
            <g key={b.start}>
              {v > 0 && (
                <path
                  d={barPath(x, y, barW, Math.max(bh, k), BAR_RADIUS_PX * k)}
                  fill="currentColor"
                  className={lit ? 'text-text-primary' : 'text-text-light'}
                />
              )}
              {labelled && (() => {
                // Centred under its bar, unless that would run off the chart's edge.
                const half = labelWidth(labels[i], fontSize) / 2
                const mid = x + barW / 2
                const [tx, anchor] = mid + half > W ? [x + barW, 'end'] : mid - half < 0 ? [x, 'start'] : [mid, 'middle']
                return (
                  <text x={tx} y={dateY} textAnchor={anchor} fontSize={fontSize} fill="currentColor" className={on ? 'text-text-primary' : 'text-text-light'}>
                    {labels[i]}
                  </text>
                )
              })()}
              {/* The whole column is the target, not just the bar. */}
              <rect
                x={pad.l + i * band}
                y={pad.t}
                width={band}
                height={plotH}
                fill="transparent"
                role="button"
                tabIndex={0}
                aria-label={`${barTitle(b.start, kind)}: ${fmt(v)}${suffix}`}
                aria-pressed={on}
                style={{ cursor: 'pointer', outline: 'none' }}
                onMouseEnter={() => setHover(b.start)}
                onFocus={() => setHover(b.start)}
                onBlur={() => setHover(null)}
                onClick={() => pick(b)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    pick(b)
                  }
                }}
              />
            </g>
          )
        })}
        {lines.some(Boolean) && (
          <path
            d={lines.map((v, i) => (v ? `${lines[i - 1] ? 'L' : 'M'} ${pad.l + i * band} ${yFor(v)} H ${pad.l + (i + 1) * band}` : '')).join(' ')}
            fill="none"
            stroke="currentColor"
            className="text-text-muted pointer-events-none"
            strokeWidth={1.25 * k}
            strokeDasharray={`${5 * k} ${4 * k}`}
          />
        )}
      </svg>
    </div>
  )
}
