import { useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { CalendarCheck, TrendingUp, BarChart3, Timer, ArrowLeftRight, Star } from 'lucide-react'
import Card from '../components/Card'
import SectionHeading from '../components/SectionHeading'
import SourceRow from '../components/MuscleSources'
import MiniStat from '../components/MiniStat'
import SplitRating from '../components/SplitRating'
import SeeAllLink from '../components/SeeAllLink'
import { splitStats, previousSplit, spanLabel, setSplitReview } from '../lib/splitStats'
import { formatRest } from '../lib/workoutStats'
import { getUnit } from '../lib/workoutStore'
import BackButton from '../components/BackButton'

// /split/:id/stats — how a split went, in full. The split page's "How it went"
// card opens it (SeeAllLink). Numbers come from splitStats.js.

const LIFTS_SHOWN = 8

const signed = (n) => (n > 0 ? `+${n}` : `${n}`)
const weeksText = (n) => `${n} week${n === 1 ? '' : 's'}`

export default function SplitStats() {
  const { program, isActive, update, splitHistory, locked = false } = useOutletContext()
  const unit = getUnit()
  const [allLifts, setAllLifts] = useState(false)
  const { sessions = [], bySplit = new Map(), weighIns = [], programs = [], loading } = splitHistory || {}

  const stats = useMemo(
    () => splitStats(program, bySplit.get(program.id) || [], { allSessions: sessions, weighIns, unit, ongoing: isActive }),
    [program, bySplit, sessions, weighIns, unit, isActive]
  )
  const prev = useMemo(() => previousSplit(program, bySplit, programs), [program, bySplit, programs])
  const prevStats = useMemo(
    () => (prev ? splitStats(prev, bySplit.get(prev.id) || [], { allSessions: sessions, weighIns, unit }) : null),
    [prev, bySplit, sessions, weighIns, unit]
  )

  const header = (
    <>
      <BackButton />
      <h1 className="font-heading text-3xl sm:text-4xl font-medium text-text-primary mb-1">How it went</h1>
      <p className="text-[13px] text-text-muted mb-6">{stats ? spanLabel(stats) : '\u00a0'}</p>
    </>
  )

  if (loading) return <>{header}<p className="text-[13px] text-text-muted">Loading…</p></>
  if (!stats) {
    return (
      <>
        {header}
        <Card>
          <p className="text-[13px] text-text-muted">No workouts logged from this split yet.</p>
        </Card>
      </>
    )
  }

  const lifts = allLifts ? stats.lifts : stats.lifts.slice(0, LIFTS_SHOWN)
  const prs = `${stats.prs} PR${stats.prs === 1 ? '' : 's'}`
  const maxSets = Math.max(1, ...stats.muscles.map((m) => m.perWeek))

  return (
    <>
      {header}
      <div className="space-y-3">
        {/* ---- At a glance --------------------------------------------------- */}
        <Card>
          <SectionHeading icon={CalendarCheck}>Consistency</SectionHeading>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <MiniStat label={stats.ongoing ? 'Running' : 'Ran'} value={weeksText(stats.weeks)} />
            <MiniStat label="Sessions" value={stats.sessions} sub={`${stats.perWeek} a week`} />
            <MiniStat label="Done" value={stats.adherence != null ? `${stats.adherence}%` : '—'} sub={stats.planned ? `of ${stats.planned} planned` : null} />
            <MiniStat label="Sets a week" value={stats.weeklySets} />
          </div>
          {stats.mostSkipped && (
            <p className="text-[13px] text-text-secondary mt-4 break-words">
              Missed most: <span className="font-medium text-text-primary">{stats.mostSkipped.name}</span> ({stats.mostSkipped.done} of {stats.mostSkipped.expected})
            </p>
          )}
        </Card>

        {/* ---- Strength ------------------------------------------------------ */}
        <Card>
          {/* The chart is Compare on /progress, opened on this split. */}
          <SectionHeading
            icon={TrendingUp}
            right={stats.lifts.length ? <SeeAllLink to={`/progress?split=${encodeURIComponent(program.id)}`} label="See chart" /> : <span className="text-[13px] text-text-muted">{prs}</span>}
          >
            Strength
          </SectionHeading>
          {stats.lifts.length === 0 ? (
            <p className="text-[13px] text-text-muted">Shows once a lift has 3+ sessions over 2+ weeks.</p>
          ) : (
            <>
              <p className="text-[12px] text-text-muted -mt-2 mb-3">
                Est. 1RM, start → end{stats.strength != null ? ` · typical lift ${signed(stats.strength)}%` : ''} · {prs}
              </p>
              <ul className="m-0 p-0 list-none divide-y divide-border">
                {lifts.map((l) => (
                  <li key={`${l.name}-${l.laterality || ''}`} className="flex items-baseline justify-between gap-3 py-2.5">
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium text-text-primary break-words">
                        {l.name}
                        {l.laterality && <span className="text-text-muted font-normal"> · {l.laterality === 'unilateral' ? 'one side' : 'both sides'}</span>}
                      </span>
                      <span className="block text-[12px] text-text-muted">{l.start} → {l.end} {unit}</span>
                    </span>
                    <span className={`shrink-0 text-[13px] font-medium ${l.pct < 0 ? 'text-red-700 dark:text-red-400' : 'text-text-primary'}`}>{signed(l.pct)}%</span>
                  </li>
                ))}
              </ul>
              {stats.lifts.length > LIFTS_SHOWN && (
                <button
                  type="button"
                  onClick={() => setAllLifts((v) => !v)}
                  className="rounded-full mt-3 min-h-[44px] text-[13px] text-text-primary bg-white border border-border hover:border-border-hover px-4 cursor-pointer transition-colors"
                >
                  {allLifts ? 'Show less' : `Show all ${stats.lifts.length}`}
                </button>
              )}
            </>
          )}
        </Card>

        {/* ---- Volume -------------------------------------------------------- */}
        {stats.muscles.length > 0 && (
          <Card>
            <SectionHeading icon={BarChart3}>Volume</SectionHeading>
            <p className="text-[12px] text-text-muted -mt-2 mb-4">Working sets a week, on average</p>
            <ul className="m-0 p-0 list-none space-y-3">
              {stats.muscles.map((m) => (
                <li key={m.muscle}>
                  <SourceRow sources={m.sources} label={`${m.muscle}, ${m.perWeek} sets a week`}>
                    {(arrow) => (
                      <>
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="text-[13px] text-text-primary break-words min-w-0">{m.muscle}{arrow}</p>
                          <p className="text-[13px] text-text-primary shrink-0">{m.perWeek}</p>
                        </div>
                        <div className="h-1.5 rounded-full overflow-hidden bg-cream-dark mt-1">
                          <div className="h-full bg-text-primary" style={{ width: `${(m.perWeek / maxSets) * 100}%` }} />
                        </div>
                      </>
                    )}
                  </SourceRow>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {/* ---- Sessions & body ----------------------------------------------- */}
        <Card>
          <SectionHeading icon={Timer}>Sessions</SectionHeading>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <MiniStat label="Avg length" value={stats.avgMinutes != null ? `${stats.avgMinutes} min` : '—'} />
            <MiniStat label="Avg rest" value={stats.avgRestSec != null ? formatRest(stats.avgRestSec) : '—'} />
            <MiniStat
              label="Bodyweight"
              value={stats.bodyweight ? `${signed(stats.bodyweight.change)} ${unit}` : '—'}
              sub={stats.bodyweight ? `${stats.bodyweight.start} → ${stats.bodyweight.end}` : 'No weigh-ins'}
            />
          </div>
        </Card>

        {/* ---- Against the split before -------------------------------------- */}
        {prevStats && <CompareCard current={program} prev={prev} a={stats} b={prevStats} />}

        {/* ---- Your verdict -------------------------------------------------- */}
        {!locked && (
          <Card>
            <SectionHeading icon={Star}>Your rating</SectionHeading>
            <SplitRating
              key={program.review?.at || 'none'}
              review={program.review}
              onSave={(r) => update((p) => setSplitReview(p, r))}
            />
          </Card>
        )}
      </div>
    </>
  )
}

// This split next to the one before it, row by row.
function CompareCard({ current, prev, a, b }) {
  const pct = (n) => (n == null ? '—' : `${n}%`)
  const stars = (r) => (r ? `${r.rating}/5` : '—')
  const rows = [
    ['Weeks', a.weeks, b.weeks],
    ['Sessions a week', a.perWeek, b.perWeek],
    ['Done', pct(a.adherence), pct(b.adherence)],
    ['Typical lift', a.strength == null ? '—' : `${signed(a.strength)}%`, b.strength == null ? '—' : `${signed(b.strength)}%`],
    ['PRs', a.prs, b.prs],
    ['Sets a week', a.weeklySets, b.weeklySets],
    ['Avg length', a.avgMinutes != null ? `${a.avgMinutes} min` : '—', b.avgMinutes != null ? `${b.avgMinutes} min` : '—'],
    ...(current.review || prev.review ? [['Your rating', stars(current.review), stars(prev.review)]] : []),
  ]
  return (
    <Card>
      <SectionHeading icon={ArrowLeftRight}>Vs your last split</SectionHeading>
      <table className="w-full text-[13px] border-collapse table-fixed">
        <thead>
          <tr className="text-[10px] uppercase tracking-wider text-text-light">
            <th className="text-left font-normal pb-2 w-[40%]" />
            <th className="text-right font-normal pb-2">This</th>
            <th className="text-right font-normal pb-2 pl-2 truncate" title={prev.name}>{prev.name}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, x, y]) => (
            <tr key={label} className="border-t border-border">
              <td className="py-2 text-text-secondary">{label}</td>
              <td className="py-2 text-right font-medium text-text-primary">{x}</td>
              <td className="py-2 text-right text-text-muted">{y}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
