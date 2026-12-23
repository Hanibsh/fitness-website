import GoalBar from './GoalBar'
import { friendName, weeksText } from '../lib/friends'

// A weekly goal that's on. `kind` 'workouts': a row of dots each, one per day to
// train, filled as the week goes. 'cardio': a bar each, in minutes. On the
// friend's page, the dashboard's Friends card and (cardio) the Cardio page,
// where `title` names who it's with.
export default function GoalWeek({ friend, kind = 'workouts', title }) {
  const cardio = kind === 'cardio'
  const goal = cardio ? friend.cardio : friend.goal
  const Row = cardio ? Bar : Dots
  const [mine, theirs] = cardio ? [goal.my_minutes, goal.their_minutes] : [goal.my_days, goal.their_days]
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 mb-2.5">
        <span className="min-w-0 break-words text-[13px] font-medium text-text-primary">{title || (cardio ? 'Cardio together' : 'This week together')}</span>
        {goal.weeks > 0 && <span className="text-[12px] text-text-muted">{weeksText(goal.weeks)}</span>}
      </div>
      <div className={cardio ? 'space-y-3' : 'space-y-2'}>
        <Row who="You" done={mine} of={goal.mine} />
        <Row who={friendName(friend)} done={theirs} of={goal.theirs} />
      </div>
    </div>
  )
}

function Dots({ who, done, of }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="min-w-0 truncate text-[13px] text-text-muted">{who}</span>
      <span role="img" aria-label={`${done} of ${of} workouts`} className="shrink-0 flex gap-1.5">
        {Array.from({ length: of }, (_, i) => (
          <span key={i} className={`w-3.5 h-3.5 rounded-full border ${i < done ? 'bg-text-primary border-text-primary' : 'border-text-light'}`} />
        ))}
      </span>
    </div>
  )
}

function Bar({ who, done, of }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 mb-1.5">
        <span className="min-w-0 truncate text-[13px] text-text-muted">{who}</span>
        <span className="shrink-0 text-[13px] text-text-primary">{done} / {of} min</span>
      </div>
      <GoalBar label={`${who}, minutes of cardio`} pct={Math.min(100, Math.floor((done / of) * 100))} />
    </div>
  )
}
