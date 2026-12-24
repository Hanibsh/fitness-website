import { useMemo, useState } from 'react'
import { BarChart3, History, List } from 'lucide-react'
import BackButton from '../components/BackButton'
import Card from '../components/Card'
import GlideSwitch from '../components/GlideSwitch'
import LifetimeStats from '../components/LifetimeStats'
import MiniStat from '../components/MiniStat'
import PreviousWorkouts from '../components/PreviousWorkouts'
import RangeBars from '../components/RangeBars'
import SectionHeading from '../components/SectionHeading'
import SessionSummary from '../components/SessionSummary'
import SummaryActions from '../components/SummaryActions'
import { useAuth } from '../lib/auth'
import { formatDuration, lifetimeStats } from '../lib/dashboard'
import { annotationForDate } from '../lib/dayLog'
import { lifetimePace, workoutRange } from '../lib/lifetime'
import { BAR_RANGES } from '../lib/rangeBuckets'
import { useSessionComments } from '../lib/useCoachNotes'
import { useStoredState } from '../lib/useStoredState'
import { useWorkoutLog } from '../lib/useWorkoutLog'
import { deleteRemoteSession } from '../lib/workoutRemote'
import { deleteSession, getUnit } from '../lib/workoutStore'

// Your workouts in full — /workouts, opened from the dashboard's Workouts card:
// lifetime totals and pace, bars over a chosen range, and every workout.

const RANGE_OPTIONS = BAR_RANGES.map((r) => ({ value: r.id, label: r.label, words: r.words }))
const METRIC_OPTIONS = [
  { value: 'workouts', label: 'Workouts' },
  { value: 'volume', label: 'Volume' },
]
const SWITCH_ITEM = 'flex-1 py-1.5 text-[12px]'
const longDay = (ts) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export default function Workouts() {
  const { user } = useAuth()
  const data = useWorkoutLog()
  const unit = getUnit()
  const now = useMemo(() => Date.now(), [])
  const { comments, coachId, coachName } = useSessionComments()
  const [metric, setMetric] = useStoredState('leon_workouts_metric', 'workouts', METRIC_OPTIONS.map((m) => m.value))
  const [rangeId, setRangeId] = useStoredState('leon_range_workouts', '3m', BAR_RANGES.map((r) => r.id))
  const [open, setOpen] = useState(null)
  // Deleted from here, until the log is next read.
  const [deleted, setDeleted] = useState([])

  const sessions = useMemo(() => (data?.sessions || []).filter((s) => !deleted.includes(s.id)), [data, deleted])
  const stats = useMemo(() => lifetimeStats(sessions, unit), [sessions, unit])
  const pace = useMemo(() => lifetimePace(sessions, now), [sessions, now])
  const range = useMemo(() => workoutRange(sessions, unit, rangeId, now), [sessions, unit, rangeId, now])

  async function remove(session) {
    setOpen(null)
    if (user) {
      try {
        await deleteRemoteSession(session.id)
      } catch {
        return
      }
    } else {
      deleteSession(session.id)
    }
    setDeleted((ids) => [...ids, session.id])
  }

  const format = metric === 'volume'
    ? (v) => `${Math.round(v).toLocaleString()} ${unit}`
    : (v) => `${v} workout${v === 1 ? '' : 's'}`

  return (
    <div className="pt-24 pb-24 px-6">
      <div data-slide-page className="max-w-2xl mx-auto">
        <BackButton />
        <h1 className="font-heading text-3xl sm:text-4xl font-medium text-text-primary mb-6">Workouts</h1>
        {!data ? (
          <p className="text-[13px] text-text-muted">Loading…</p>
        ) : !sessions.length ? (
          <Card><p className="text-[13px] text-text-muted">No workouts yet.</p></Card>
        ) : (
          <div className="space-y-3">
            <Card>
              <SectionHeading icon={History}>Lifetime</SectionHeading>
              <LifetimeStats stats={stats} unit={unit} className="grid-cols-2 sm:grid-cols-3 mb-2.5" />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <MiniStat label="Since" value={longDay(pace.since)} />
                <MiniStat label="Per week" value={pace.perWeek} />
                <MiniStat label="Avg session" value={formatDuration(pace.avgDurationMs) || '—'} />
                <MiniStat label="PRs" value={pace.prs.toLocaleString()} />
              </div>
            </Card>
            <Card>
              <SectionHeading icon={BarChart3}>Over time</SectionHeading>
              <GlideSwitch options={RANGE_OPTIONS} value={rangeId} onChange={setRangeId} label="Range" itemClass={SWITCH_ITEM} className="mb-2" />
              <GlideSwitch options={METRIC_OPTIONS} value={metric} onChange={setMetric} label="Measure" itemClass={SWITCH_ITEM} className="mb-5" />
              <RangeBars key={rangeId} range={range} value={(b) => b[metric]} format={format} whole={metric === 'workouts'} />
            </Card>
            <Card>
              <SectionHeading icon={List}>All workouts</SectionHeading>
              <PreviousWorkouts sessions={sessions} onOpen={setOpen} inCard />
            </Card>
          </div>
        )}
      </div>

      {open && (
        <SessionSummary
          session={open}
          history={sessions}
          unit={unit}
          annotation={annotationForDate(data.annotations, open.date)}
          onClose={() => setOpen(null)}
          coachNotes={comments(open.id)}
          coachName={coachName}
          actions={
            <SummaryActions session={open} sessions={sessions} unit={unit} coachId={coachId} coachName={coachName} onDelete={() => remove(open)} />
          }
        />
      )}
    </div>
  )
}
