import { Navigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useFriendChat, useFriends } from '../lib/useFriends'
import { FRIEND_MESSAGE_MAX, friendName } from '../lib/friends'
import BackButton from '../components/BackButton'
import { ChatScreen } from '../components/Chat'
import { ChatLoading } from '../components/ChatFrame'

// /friends/:id/chat — texting one friend. Text only.
export default function FriendChat() {
  const { id } = useParams()
  const { user, loading: authLoading } = useAuth()
  const { friends, loading, error } = useFriends(user?.id)
  const friend = friends.find((f) => f.id === id && f.status === 'active')

  if (!authLoading && !user) return <Navigate to="/friends" replace />
  return (
    <div className="pt-24 px-6">
      <div className="max-w-2xl mx-auto">
        {friend ? <Texts key={id} friend={friend} meId={user.id} /> : loading || authLoading ? <ChatLoading /> : (
          <>
            <BackButton />
            <p className="text-[13px] text-text-muted">
              {error ? 'Couldn’t load this. Pull down to try again.' : 'You’re not connected anymore.'}
            </p>
          </>
        )}
      </div>
    </div>
  )
}

function Texts({ friend, meId }) {
  const chat = useFriendChat(friend.id, meId)
  return (
    <ChatScreen
      chat={chat}
      meId={meId}
      otherName={friendName(friend)}
      titleTo={`/friends/${friend.id}`}
      textOnly
      maxLength={FRIEND_MESSAGE_MAX}
    />
  )
}
