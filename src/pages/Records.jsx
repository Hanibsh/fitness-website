import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Trophy } from 'lucide-react'
import BackButton from '../components/BackButton'
import Card from '../components/Card'
import GlideSwitch from '../components/GlideSwitch'
import MiniStat from '../components/MiniStat'
import RecordRow from '../components/RecordRow'
import SectionHeading from '../components/SectionHeading'
import { useAuth } from '../lib/auth'
import { liftRecords, personalRecords, recentPRs } from '../lib/dashboard'
import { exerciseIdForName } from '../lib/exerciseLibrary'
import { readSnapshot } from '../lib/snapshot'
import { useStoredState } from '../lib/useStoredState'
import { LATERALITY_LABELS } from '../lib/workoutStats'
import { fetchRemoteHistory } from '../lib/workoutRemote'
import { getHistory, getUnit } from '../lib/workoutStore'

// Your records in full — /records, opened from the dashboard's Personal records
// card: the overall bests, then every record beaten or each lift's own bests.

const PAGE = 20
const VIEWS = [
  { value: 'recent', label: 'Recent' },
  { value: 'lifts', label: 'By lift' },
]
const VIEW_IDS = VIEWS.map((v) => v.value)
const withUnit = (n, unit) => (n ? `${n.toLocaleString()} ${unit}` : '—')
const monthOf = (ts) => new Date(ts).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

// The account's log when signed in (the dashboard's saved copy first, so it
// opens at once), this device's otherwise. Null until there's one to show.
function useSessions() {
  const { user } = useAuth()
  const [sessions, setSessions] = useState(() => (user ? readSnapshot(user.id)?.sessions || null : getHistory()))
  useEffect(() => {
    let cancelled = false
    const load = user ? fetchRemoteHistory(user.id).then((s) => s || []) : Promise.resolve(getHistory())
    load
      .then((s) => { if (!cancelled) setSessions(s) })
      .catch(() => { if (!cancelled) setSessions((s) => s || getHistory()) })
    return () => { cancelled = true }
  }, [user])
  return sessions
}

export default function Records() {
  const sessions = useSessions()
  const unit = getUnit()
  const [view, setView] = useStoredState('leon_records_view', 'recent', VIEW_IDS)
  const bests = useMemo(() => personalRecords(sessions || [], unit), [sessions, unit])
  const prs = useMemo(() => recentPRs(sessions || [], unit, Infinity), [sessions, unit])
  const lifts = useMemo(() => liftRecords(sessions || [], unit), [sessions, unit])

  return (
    <div className="pt-24 pb-24 px-6">
      <div data-slide-page className="max-w-2xl mx-auto">
        <BackButton />
        <h1 className="font-heading text-3xl sm:text-4xl font-medium text-text-primary mb-6">Personal records</h1>
        {!sessions ? (
          <p className="text-[13px] text-text-muted">Loading…</p>
        ) : lifts.length === 0 ? (
          <Card><p className="text-[13px] text-text-muted">No lifts logged yet.</p></Card>
        ) : (
          <div className="space-y-3">
            <Card>
              <SectionHeading icon={Trophy}>Your bests</SectionHeading>
              <div className="grid grid-cols-2 min-[420px]:grid-cols-3 gap-2.5">
                <MiniStat label="Best weight" value={withUnit(bests.bestWeight.value, unit)} sub={bests.bestWeight.name} />
                <MiniStat label="Best est. 1RM" value={withUnit(bests.bestE1rm.value, unit)} sub={bests.bestE1rm.name} />
                <div className="col-span-2 min-[420px]:col-span-1 [&>*]:h-full">
                  <MiniStat label="Best reps" value={bests.bestReps.value || '—'} sub={bests.bestReps.name} />
                </div>
              </div>
            </Card>
            <Card>
              <GlideSwitch options={VIEWS} value={view} onChange={setView} label="Show" itemClass="flex-1 px-2 py-2.5 text-[13px]" className="mb-5" />
              {view === 'lifts' ? <Lifts lifts={lifts} unit={unit} /> : <Recent prs={prs} unit={unit} />}
            </Card>
          </div>
        )}
      </div>
    </div>
  )
}

function Recent({ prs, unit }) {
  const [shown, setShown] = useState(PAGE)
  if (!prs.length) return <p className="text-[13px] text-text-muted">Beat a lift’s est. 1RM and it shows here.</p>
  const months = []
  for (const pr of prs.slice(0, shown)) {
    const label = monthOf(pr.date)
    if (months.at(-1)?.label !== label) months.push({ label, prs: [] })
    months.at(-1).prs.push(pr)
  }
  return (
    <>
      <div className="space-y-6">
        {months.map((m) => (
          <section key={m.label}>
            <h3 className="text-[13px] font-medium text-text-primary mb-2.5">{m.label}</h3>
            <div className="space-y-2.5">
              {m.prs.map((pr, i) => <RecordRow key={i} pr={pr} unit={unit} />)}
            </div>
          </section>
        ))}
      </div>
      {shown < prs.length && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="mt-4 text-[13px] text-text-primary bg-white border border-border hover:border-border-hover px-4 py-2 cursor-pointer transition-colors"
        >
          Show more
        </button>
      )}
    </>
  )
}

function Lifts({ lifts, unit }) {
  return (
    <ul className="m-0 p-0 list-none divide-y divide-border -my-3">
      {lifts.map((l) => {
        const id = exerciseIdForName(l.name)
        const body = (
          <>
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0 text-[13px] font-medium text-text-primary break-words group-hover:underline">
                {l.name}
                {l.laterality && <span className="font-normal text-text-muted"> · {LATERALITY_LABELS[l.laterality]}</span>}
              </span>
              {id && <ChevronRight className="w-4 h-4 shrink-0 mt-0.5 text-text-light" aria-hidden="true" />}
            </span>
            <span className="grid grid-cols-3 gap-2 mt-1.5">
              <Best label="Heaviest" value={withUnit(l.weight, unit)} />
              <Best label="Est. 1RM" value={withUnit(l.e1rm, unit)} />
              <Best label="Most reps" value={l.reps} />
            </span>
          </>
        )
        return (
          <li key={`${l.name} ${l.laterality}`}>
            {id ? <Link to={`/exercises/${id}`} className="block py-3 no-underline group">{body}</Link> : <div className="py-3">{body}</div>}
          </li>
        )
      })}
    </ul>
  )
}

function Best({ label, value }) {
  return (
    <span className="min-w-0">
      <span className="block text-[11px] text-text-muted">{label}</span>
      <span className="block text-[13px] text-text-primary break-words tabular-nums">{value}</span>
    </span>
  )
}
