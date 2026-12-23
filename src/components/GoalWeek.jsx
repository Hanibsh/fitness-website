import { friendName, weeksText } from '../lib/friends'

// A weekly goal that's on: a row of dots each, one per day to train, filled as
// the week goes. On the friend's page and the dashboard's Friends card.
export default function GoalWeek({ friend }) {
  const { mine, theirs, my_days: myDays, their_days: theirDays, weeks } = friend.goal
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 mb-2.5">
        <span className="text-[13px] font-medium text-text-primary">This week together</span>
        {weeks > 0 && <span className="text-[12px] text-text-muted">{weeksText(weeks)}</span>}
      </div>
      <div className="space-y-2">
        <Dots who="You" done={myDays} of={mine} />
        <Dots who={friendName(friend)} done={theirDays} of={theirs} />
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
