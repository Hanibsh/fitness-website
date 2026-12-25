import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { MessageCircle } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { getUnit } from '../lib/workoutStore'
import { useFriends } from '../lib/useFriends'
import { activityText, blockFriend, friendName, removeFriend } from '../lib/friends'
import BackButton from '../components/BackButton'
import ConfirmModal from '../components/ConfirmModal'
import FriendGoal from '../components/FriendGoal'
import FriendReport from '../components/FriendReport'
import FriendShares from '../components/FriendShares'
import FriendTraining from '../components/FriendTraining'

// /friends/:id — one friend: what they share with you, what you share with
// them, and the ways out.
export default function FriendPage() {
  const { id } = useParams()
  const { user, loading: authLoading } = useAuth()
  const { friends, loading, error, reload } = useFriends(user?.id)
  const navigate = useNavigate()
  const [asking, setAsking] = useState('') // 'remove' | 'block' | 'report'
  const [problem, setProblem] = useState('')
  const friend = friends.find((f) => f.id === id && f.status === 'active')

  if (!authLoading && !user) return <Navigate to="/friends" replace />
  const leave = () => navigate('/friends', { replace: true })
  const end = (run) => async () => {
    setProblem('')
    try {
      await run(id)
      leave()
    } catch {
      setProblem('That didn’t work. Check your connection and try again.')
    }
  }

  const name = friendName(friend)
  const quiet = 'text-[13px] text-text-muted hover:text-red-600 bg-transparent border-none cursor-pointer py-2 px-0 transition-colors'
  return (
    <div className="pt-24 pb-24 px-6">
      <div data-slide-page className="max-w-2xl mx-auto">
        <BackButton />
        {!friend ? (
          <p className="text-[13px] text-text-muted">
            {loading || authLoading ? 'Loading…' : error ? 'Couldn’t load this. Pull down to try again.' : 'You’re not connected anymore.'}
          </p>
        ) : (
          <div className="space-y-5">
            <div className={`flex items-start justify-between gap-4 ${name.length > 14 ? 'flex-col sm:flex-row' : ''}`}>
              <div className="min-w-0 max-w-full">
                <h1 className="font-heading text-3xl font-medium text-text-primary break-words">{name}</h1>
                {friend.activity && <p className="text-[13px] text-text-muted mt-1">{activityText(friend.activity)}</p>}
              </div>
              <Link
                to={`/friends/${id}/chat`}
                className="rounded-full relative shrink-0 inline-flex items-center gap-2 bg-text-primary text-cream text-[13px] font-medium px-4 py-2.5 no-underline hover:bg-accent-hover transition-colors"
              >
                <MessageCircle className="w-4 h-4" /> Message{friend.unread > 0 && ` (${friend.unread > 9 ? '9+' : friend.unread})`}
              </Link>
            </div>

            <FriendGoal key={`goal ${id}`} friend={friend} reload={reload} />
            <FriendGoal key={`cardio ${id}`} kind="cardio" friend={friend} reload={reload} />
            <FriendTraining key={id} friend={friend} unit={getUnit()} />
            <FriendShares key={`shares ${id}`} friend={friend} onSaved={reload} />

            <div>
              {problem && <p className="text-[13px] text-red-600 mb-2">{problem}</p>}
              <div className="flex flex-wrap gap-x-6">
                <button type="button" onClick={() => setAsking('remove')} className={quiet}>Remove friend</button>
                <button type="button" onClick={() => setAsking('block')} className={quiet}>Block</button>
                <button type="button" onClick={() => setAsking('report')} className={quiet}>Report</button>
              </div>
            </div>
          </div>
        )}
      </div>

      {friend && asking === 'remove' && (
        <ConfirmModal
          title={`Remove ${name}?`}
          message="You stop seeing each other’s training, and the chat is deleted for both of you."
          confirmLabel="Remove"
          onConfirm={end(removeFriend)}
          onClose={() => setAsking('')}
        />
      )}
      {friend && asking === 'block' && (
        <ConfirmModal
          title={`Block ${name}?`}
          message="Removes them, deletes the chat for both of you, and stops them adding you again. They aren’t told."
          confirmLabel="Block"
          onConfirm={end(blockFriend)}
          onClose={() => setAsking('')}
        />
      )}
      {friend && asking === 'report' && <FriendReport friend={friend} onDone={leave} onClose={() => setAsking('')} />}
    </div>
  )
}
