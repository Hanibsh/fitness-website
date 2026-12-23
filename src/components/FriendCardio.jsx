import { Link } from 'react-router-dom'
import GoalWeek from './GoalWeek'
import { useAuth } from '../lib/auth'
import { useFriends } from '../lib/useFriends'
import { friendName } from '../lib/friends'
import { withMine } from '../lib/friendGoals'

// Cardio goals with friends, under your own on the Cardio page. Asking and
// stopping happen on the friend's page. Nothing at all without a friend, or
// before the database knows about these.
export default function FriendCardio({ sessions }) {
  const { user } = useAuth()
  const { friends } = useFriends(user?.id)
  const able = friends.filter((f) => f.status === 'active' && f.cardio !== undefined)
  const on = able.filter((f) => f.cardio?.state === 'on')
  const asked = able.filter((f) => f.cardio?.state === 'asked')
  if (!able.length) return null
  return (
    <div className="mt-5 pt-5 border-t border-border space-y-5">
      {on.map((f) => (
        <Link key={f.id} to={`/friends/${f.id}`} className="block no-underline">
          <GoalWeek friend={withMine(f, sessions)} kind="cardio" title={`With ${friendName(f)}`} />
        </Link>
      ))}
      {asked.map((f) => (
        <p key={f.id} className="text-[13px] text-text-muted break-words">
          {friendName(f)} asks for a cardio goal. <Link to={`/friends/${f.id}`} className="text-text-secondary underline hover:text-text-primary">Answer</Link>
        </p>
      ))}
      {!on.length && !asked.length && (
        <p className="text-[13px] text-text-muted">
          <Link to={able.length === 1 ? `/friends/${able[0].id}` : '/friends'} className="text-text-secondary underline hover:text-text-primary">Set a goal with a friend</Link>
        </p>
      )}
    </div>
  )
}
