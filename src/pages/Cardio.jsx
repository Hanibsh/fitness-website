import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight, ChevronDown, HeartPulse, BarChart3, Activity, List } from 'lucide-react'
import Card from '../components/Card'
import SectionHeading from '../components/SectionHeading'
import MiniStat from '../components/MiniStat'
import SessionSummary from '../components/SessionSummary'
import { useAuth } from '../lib/auth'
import { getHistory, getProgram, getUnit } from '../lib/workoutStore'
import { fetchRemoteHistory, fetchRemoteProgram } from '../lib/workoutRemote'
import { readSnapshot } from '../lib/snapshot'
import { usePlanPerson } from '../lib/profilePrefill'
import { weekStart } from '../lib/dashboardInsights'
import { cardioWeek, cardioWeeks, cardioEntries, cardioDays, cardioByActivity, shiftWeek } from '../lib/cardioStats'
import { W, niceScale, useChartAxis, labelWidth } from '../lib/chartAxis'
import { weeklyCardio } from '../lib/cardioPlan'
import { scheduleMode } from '../lib/program'
import { formatDuration } from '../lib/cardio'

// Your cardio in full — /cardio, opened from the dashboard's Cardio card:
// any week's totals, the last 12 weeks as bars, each activity's share, and
// every day's cardio (tap a day for its entries, an entry for its session).

const WEEKS = 12
const PAGE = 10
const fmt = (n) => (n == null ? '—' : Math.round(n).toLocaleString('en-US'))
const day = (ts) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const weekday = (ts) => new Date(ts).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

const METRICS = [
  { id: 'minutes', label: 'Minutes' },
  { id: 'kcal', label: 'Calories' },
  { id: 'distance', label: 'Distance' },
]

const toggleCls = (on) =>
  `px-2.5 py-1 text-[11px] font-medium border cursor-pointer transition-colors ${
    on ? 'bg-cream-dark text-text-primary border-border-hover' : 'bg-white text-text-light border-border hover:border-border-hover'
  }`
const arrowCls =
  'w-8 h-8 inline-flex items-center justify-center bg-white border border-border hover:border-border-hover cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-default disabled:hover:border-border'

// The account's log when signed in (the dashboard's saved copy first, so it
// opens at once), this device's otherwise or when the server can't be reached.
function useCardioData() {
  const { user } = useAuth()
  const [data, setData] = useState(() => {
    const snap = user ? readSnapshot(user.id) : null
    return snap?.sessions ? { sessions: snap.sessions, program: snap.program || getProgram() } : null
  })
  useEffect(() => {
    let cancelled = false
    const local = () => ({ sessions: getHistory(), program: getProgram() })
    const load = user
      ? Promise.all([fetchRemoteHistory(user.id), fetchRemoteProgram(user.id)])
          .then(([sessions, program]) => ({ sessions: sessions || [], program: program || getProgram() }))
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
  const unit = getUnit()
  const now = useMemo(() => Date.now(), [])
  const thisWeek = weekStart(now)
  const sessions = data?.sessions
  const program = data?.program

  const [week, setWeek] = useState(thisWeek)
  const [metric, setMetric] = useState('minutes')
  const [shown, setShown] = useState(PAGE)
  const [openDay, setOpenDay] = useState(null)
  const [openSession, setOpenSession] = useState(null)

  const entries = useMemo(() => (sessions ? cardioEntries(sessions, unit) : []), [sessions, unit])
  const days = useMemo(() => cardioDays(entries), [entries])
  const weeks = useMemo(() => (sessions ? cardioWeeks(sessions, unit, now, WEEKS) : []), [sessions, unit, now])
  const totals = useMemo(() => (sessions ? cardioWeek(sessions, unit, week) : null), [sessions, unit, week])
  const activities = useMemo(() => cardioByActivity(entries, weeks[0]?.start ?? -Infinity), [entries, weeks])
  // A plan only reads as "a week" on a fixed week; a rotation's cycle isn't 7 days.
  const plan = useMemo(() => {
    if (!program || scheduleMode(program) !== 'weekly') return null
    const t = weeklyCardio(program, person.weightKg).total
    return t.sessions > 0 ? t : null
  }, [program, person.weightKg])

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
            <MiniStat label="Sessions" value={totals.days} sub={isThisWeek && plan ? `of ${plan.sessions} planned` : null} />
            <MiniStat label="Minutes" value={fmt(totals.minutes)} sub={isThisWeek && plan?.minutes ? `of ${fmt(plan.minutes)} planned` : null} />
            <MiniStat label="Distance" value={totals.distance ? `${totals.distance} ${totals.distanceUnit}` : '—'} />
            <MiniStat label="Calories" value={totals.kcal ? fmt(totals.kcal) : '—'} />
          </div>
        </Card>

        {/* ---- 12 weeks ------------------------------------------------------ */}
        <Card>
          <SectionHeading icon={BarChart3}>Last {WEEKS} weeks</SectionHeading>
          <div className="flex flex-wrap gap-1.5 mb-5">
            {METRICS.map((m) => (
              <button key={m.id} type="button" onClick={() => setMetric(m.id)} className={toggleCls(m.id === metric)}>
                {m.label}
              </button>
            ))}
          </div>
          <WeekBars weeks={weeks} metric={metric} plan={plan} selected={week} onSelect={setWeek} unit={weeks[0]?.distanceUnit} />
        </Card>

        {/* ---- By activity --------------------------------------------------- */}
        <Card>
          <SectionHeading icon={Activity}>By activity</SectionHeading>
          {activities.length === 0 ? (
            <p className="text-[13px] text-text-muted">Nothing in the last {WEEKS} weeks.</p>
          ) : (
            <>
              <p className="text-[12px] text-text-muted -mt-2 mb-4">Last {WEEKS} weeks</p>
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
        <Link to="/" className="inline-flex items-center gap-1.5 text-text-muted hover:text-text-primary no-underline text-[13px] mb-6 transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" /> Dashboard
        </Link>
        <h1 className="font-heading text-3xl sm:text-4xl font-medium text-text-primary mb-6">Cardio</h1>
        {children}
      </div>
    </div>
  )
}

// Bars for each week on a round-number grid, the plan as a dashed line where
// the metric has one (a fixed-week split's minutes or calories). Hovering a bar
// reads it out; tapping opens that week above. Axis labels stay 11px at any
// width (lib/chartAxis.js), the same as the progress charts.
const CHART_PX = 176
const BAR_GAP_PX = 2
const BAR_RADIUS_PX = 4

// A rect with only its top corners rounded, anchored to the baseline.
function barPath(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h)
  return `M ${x} ${y + h} V ${y + rr} Q ${x} ${y} ${x + rr} ${y} H ${x + w - rr} Q ${x + w} ${y} ${x + w} ${y + rr} V ${y + h} Z`
}

function WeekBars({ weeks, metric, plan, selected, onSelect, unit }) {
  const [hover, setHover] = useState(null)
  const value = (w) => w[metric] || 0
  const planValue = metric === 'minutes' ? plan?.minutes : metric === 'kcal' ? plan?.kcal : null
  const top = Math.max(planValue || 0, ...weeks.map(value))
  const scale = niceScale(0, top > 0 ? top : 1, 4)
  const axis = useChartAxis(scale.labels, { heightPx: CHART_PX })
  const { ref, k, h, fontSize, pad, plotW, plotH, yLabelX, yLabelDy, dateY } = axis
  const yFor = (v) => pad.t + plotH * (1 - (v - scale.min) / (scale.max - scale.min))
  const band = plotW / weeks.length
  const gap = Math.min(BAR_GAP_PX * k, band / 3)
  const barW = band - gap
  // Week labels from the newest back, as many as fit without touching.
  const labelW = labelWidth('30 Sep', fontSize) + 14 * k
  const every = Math.max(1, Math.ceil(labelW / band))
  const suffix = metric === 'minutes' ? ' min' : metric === 'kcal' ? ' cal' : ` ${unit}`
  const shownWeek = weeks.find((w) => w.start === (hover ?? selected))
  return (
    <div>
      <p className="text-[12px] text-text-muted mb-2 min-h-[18px]">
        {shownWeek ? `Week of ${day(shownWeek.start)}: ${fmt(value(shownWeek))}${suffix}` : 'Tap a week to see it above.'}
        {planValue ? ` · plan ${fmt(planValue)}${suffix}` : ''}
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
        {weeks.map((w, i) => {
          const v = value(w)
          const x = pad.l + i * band + gap / 2
          const y = yFor(v)
          const bh = pad.t + plotH - y
          const on = w.start === selected
          const lit = on || w.start === hover
          const labelled = (weeks.length - 1 - i) % every === 0
          return (
            <g key={w.start}>
              {v > 0 && (
                <path
                  d={barPath(x, y, barW, Math.max(bh, k), BAR_RADIUS_PX * k)}
                  fill="currentColor"
                  className={lit ? 'text-text-primary' : 'text-text-light'}
                />
              )}
              {labelled && (() => {
                // Centred under its bar, unless that would run off the chart's edge.
                const half = labelWidth(day(w.start), fontSize) / 2
                const mid = x + barW / 2
                const [tx, anchor] = mid + half > W ? [x + barW, 'end'] : mid - half < 0 ? [x, 'start'] : [mid, 'middle']
                return (
                  <text x={tx} y={dateY} textAnchor={anchor} fontSize={fontSize} fill="currentColor" className={on ? 'text-text-primary' : 'text-text-light'}>
                    {day(w.start)}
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
                aria-label={`Week of ${day(w.start)}: ${fmt(v)}${suffix}`}
                aria-pressed={on}
                style={{ cursor: 'pointer', outline: 'none' }}
                onMouseEnter={() => setHover(w.start)}
                onFocus={() => setHover(w.start)}
                onBlur={() => setHover(null)}
                onClick={() => onSelect(w.start)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onSelect(w.start)
                  }
                }}
              />
            </g>
          )
        })}
        {planValue > 0 && (
          <line
            x1={pad.l}
            y1={yFor(planValue)}
            x2={W - pad.r}
            y2={yFor(planValue)}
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
