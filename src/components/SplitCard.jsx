import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { CalendarRange } from 'lucide-react'
import Card from './Card'
import SectionHeading from './SectionHeading'
import SeeAllLink from './SeeAllLink'
import { splitDistribution } from '../lib/dashboard'
import { splitDayCounts } from '../lib/splitStats'
import { SPLIT_REFRESH_WEEKS } from '../lib/generatorConfig'

const WEEK = 7 * 86400000
const linkClass = 'text-text-secondary underline hover:text-text-primary'

function Bars({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.id}>
          <div className="flex justify-between gap-3 text-[12px] mb-1">
            <span className="min-w-0 break-words text-text-secondary">{r.label}</span>
            <span className="shrink-0 text-text-muted">{r.value}</span>
          </div>
          <div className="rounded-full w-full h-2 bg-cream border border-border overflow-hidden">
            <div className="h-full bg-text-primary transition-all" style={{ width: `${(100 * r.value) / max}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

// The dashboard's split card: how far into the active split you are, and how
// often you've done each of its days (it was two cards until 2026-12-24).
// A generated split is built to run SPLIT_REFRESH_WEEKS; one made by hand has no
// shelf life, so it only counts the weeks. With no active split the bars sort
// the whole log by session name instead.
export default function SplitCard({ program, sessions, now }) {
  const rows = useMemo(
    () => (program ? splitDayCounts(program, sessions) : splitDistribution(sessions).map((r) => ({ ...r, id: r.label }))),
    [program, sessions]
  )
  const week = Number.isFinite(program?.createdAt) ? Math.max(1, Math.floor((now - program.createdAt) / WEEK) + 1) : null
  const shelf = week && program.settings ? SPLIT_REFRESH_WEEKS : null
  const logged = rows.some((r) => r.value > 0)

  return (
    <Card>
      <SectionHeading icon={CalendarRange} right={program && logged && <SeeAllLink to={`/split/${program.id}/stats`} />}>
        Your split
      </SectionHeading>
      {program ? (
        <>
          <p className="text-[13px] text-text-primary font-medium break-words">{program.name || 'Your split'}</p>
          {week && (
            <p className="text-[12px] text-text-muted">
              Week {week}
              {shelf ? (week > shelf ? ` · built for ${shelf} weeks` : ` of ${shelf}`) : ''}
            </p>
          )}
          {shelf && (
            <div className="rounded-full mt-3 w-full h-2 bg-cream border border-border overflow-hidden">
              <div className="h-full bg-text-primary" style={{ width: `${Math.min(100, (100 * week) / shelf)}%` }} />
            </div>
          )}
          {shelf && week > shelf && (
            <p className="mt-3 text-[12px] text-text-muted">
              Time for a new emphasis.{' '}
              <Link to="/split/generate" className={linkClass}>
                Build a new split
              </Link>
            </p>
          )}
          {rows.length > 0 && <p className="mt-5 mb-2 text-[10px] uppercase tracking-wider text-text-light">Times done</p>}
        </>
      ) : (
        <p className={`text-[13px] text-text-muted ${logged ? 'mb-4' : ''}`}>
          No active split.{' '}
          <Link to="/programs" className={linkClass}>
            Programs
          </Link>
        </p>
      )}
      <Bars rows={rows} />
    </Card>
  )
}
