import { daysAgoLabel } from '../lib/dashboard'
import { LATERALITY_LABELS } from '../lib/workoutStats'

// One record you beat (lib/dashboard.js recentPRs): the lift, when, old → new.
// On the dashboard's Personal records card and on /records.
export default function RecordRow({ pr, unit }) {
  const when = daysAgoLabel(pr.date) || new Date(pr.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return (
    <div className="rounded-box flex items-center justify-between border border-border bg-cream px-4 py-2.5">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-text-primary break-words">{pr.name}</p>
        <p className="text-[11px] text-text-muted">
          {when} · est. 1RM{pr.laterality ? ` · ${LATERALITY_LABELS[pr.laterality]}` : ''}
        </p>
      </div>
      <p className="text-[13px] font-medium text-text-primary shrink-0 ml-3">
        {pr.from.toLocaleString()} <span className="text-text-light">→</span> {pr.to.toLocaleString()} {unit}
      </p>
    </div>
  )
}
