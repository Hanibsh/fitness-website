import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import CardioGoalModal from './CardioGoalModal'
import GoalBar from './GoalBar'
import { weekStart } from '../lib/dashboardInsights'
import { MAX_GOALS, amountText, buildText, daysLeft, doneOn, fmtAmount, goalLabel, paceText, restDaysLeft, restText } from '../lib/cardioGoal'

const QUIET = 'text-[12px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer py-2 px-0 transition-colors'
const BUTTON = 'inline-flex items-center gap-1.5 bg-white text-text-muted hover:text-text-primary text-[13px] px-4 py-2 border border-border hover:border-border-hover cursor-pointer transition-colors'

// The weekly cardio goals. On the dashboard's Cardio card (`card`): the ones
// picked for it, two at most, a bar and one line each. On the Cardio page: all
// of them for the week shown, with everything there is to say.
//
//   saved     useCardioGoals()
//   views     goalViews() of its goals
//   plan      the split's planned week, or null: a number the pop-up offers
//   annotations  your marked-off days, for the rest days left (page only)
//   action    a button beside "Add goal"
//   week      the week shown (a Monday); only this week's goals can be changed
export default function CardioGoals({ card = false, saved, views, sessions, program, plan, annotations = [], dist, weightKg, now, week = weekStart(now), action = null, className = '' }) {
  const [editing, setEditing] = useState(null) // a view, or 'new'
  const past = week !== weekStart(now)
  const rows = views
    .filter((v) => !card || v.goal.onCard)
    .map((v) => ({ view: v, entry: v.weeks.find((w) => w.start === week) }))
    .filter((r) => r.entry)
  const none = views.length === 0
  const lineFor = (entry) => {
    if (past) return pastText(entry)
    const doneToday = doneOn(sessions, now, entry.only)
    const fitted = card ? '' : restText(entry, restDaysLeft(program, { now, annotations, sessions, doneToday }))
    return fitted || paceText(entry, daysLeft(now, doneToday))
  }

  // Goals exist, just none picked for the card.
  if (card && !none && !rows.length && !editing) return null
  return (
    <div className={className}>
      {rows.length > 0 && (
        <ul className={`m-0 p-0 list-none ${card ? 'space-y-2' : 'space-y-5'}`}>
          {rows.map(({ view, entry }) => (
            <GoalRow
              key={view.goal.id}
              view={view}
              entry={entry}
              card={card}
              past={past}
              line={lineFor(entry)}
              onEdit={() => setEditing(view)}
            />
          ))}
        </ul>
      )}
      {rows.length === 0 && past && <p className="text-[13px] text-text-muted">No goal that week.</p>}
      {rows.some((r) => r.entry.by === 'kcal') && !weightKg && (
        <p className="text-[12px] text-text-muted mt-1">
          <Link to="/account" className="text-text-secondary underline hover:text-text-primary">Add your bodyweight</Link> to count calories.
        </p>
      )}
      {!past && (none || !card) && (
        <div className={`flex flex-wrap gap-2 ${rows.length ? 'mt-4' : ''}`}>
          {action}
          {saved.goals.length < MAX_GOALS && (
            <button type="button" onClick={() => setEditing('new')} className={BUTTON}>
              {none ? 'Set weekly goal' : <><Plus className="w-3.5 h-3.5" /> Add goal</>}
            </button>
          )}
        </div>
      )}
      {editing && (
        <CardioGoalModal
          view={editing === 'new' ? null : editing}
          saved={saved}
          sessions={sessions}
          program={program}
          plan={plan}
          dist={dist}
          now={now}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

const pastText = (entry) => (entry.reached ? 'Goal reached' : `${amountText(entry.left, entry)} short`)

function GoalRow({ view, entry, card, past, line, onEdit }) {
  const label = goalLabel(entry)
  const more = card || past ? '' : [view.streak > 1 && `${view.streak} weeks in a row`, buildText(entry)].filter(Boolean).join(' · ')
  return (
    <li>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 mb-1.5">
        <span className="min-w-0 text-[13px] text-text-secondary break-words">{label}</span>
        <span className="text-[13px] font-medium text-text-primary">{fmtAmount(entry.done)} / {amountText(entry.value, entry)}</span>
      </div>
      <GoalBar label={label} pct={entry.pct} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 py-1.5">
          <p className="text-[12px] text-text-muted">{line}</p>
          {more && <p className="text-[12px] text-text-muted">{more}</p>}
        </div>
        {!past && <button type="button" aria-label={`Edit goal: ${label}`} onClick={onEdit} className={QUIET}>Edit</button>}
      </div>
    </li>
  )
}
