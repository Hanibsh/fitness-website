import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Users } from 'lucide-react'
import Card from './Card'
import GoalWeek from './GoalWeek'
import SectionHeading from './SectionHeading'
import SeeAllLink from './SeeAllLink'
import { useAuth } from '../lib/auth'
import { useFriends } from '../lib/useFriends'
import { asksGoal, cardFriends, cheerFor, friendLine, friendName, rememberCheer, sendFriendMessage, wasCheered } from '../lib/friends'
import { withMine } from '../lib/friendGoals'

// The dashboard's Friends card: how each friend is doing (only what they share),
// a Cheer for one who just trained, and the weekly goals you have together.
// Everything else is on their page. `sessions` are this device's, so your own
// count is right the moment a workout ends.
export default function FriendsCard({ sessions }) {
  const { user } = useAuth()
  const { friends, loading, error } = useFriends(user?.id)
  const { shown, more } = cardFriends(friends)
  return (
    <Card>
      <SectionHeading icon={Users} right={shown.length > 0 && <SeeAllLink to="/friends" />}>Friends</SectionHeading>
      {!user ? <Empty text="See how your friends are doing." link="Log in" />
        : loading ? <Empty text="Loading…" />
          : error ? <Empty text={error === 'missing' ? 'Friends isn’t switched on yet.' : 'Couldn’t load your friends. Refresh to try again.'} />
            : !shown.length ? <Empty text="Train alongside someone you know." link={friends.length ? 'Open Friends' : 'Add a friend'} />
              : (
                <div className="divide-y divide-border">
                  {shown.map((f) => <Row key={f.id} friend={withMine(f, sessions)} userId={user.id} />)}
                  {more > 0 && <p className="text-[12px] text-text-muted pt-3">{more} more</p>}
                </div>
              )}
    </Card>
  )
}

function Empty({ text, link }) {
  return (
    <p className="text-[13px] text-text-muted">
      {text}{link && <> <Link to="/friends" className="text-text-secondary underline hover:text-text-primary">{link}</Link></>}
    </p>
  )
}

function Row({ friend, userId }) {
  const to = `/friends/${friend.id}`
  return (
    <div className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-3">
        <Link to={to} className="min-w-0 no-underline group">
          <span className="block text-[14px] font-medium text-text-primary truncate group-hover:underline">{friendName(friend)}</span>
          <span className="block text-[12px] text-text-muted mt-0.5 break-words">{friendLine(friend)}</span>
        </Link>
        {asksGoal(friend)
          ? <Link to={to} className="rounded-full shrink-0 border border-text-primary bg-text-primary text-cream text-[12px] font-medium px-3 py-2 no-underline hover:bg-accent-hover transition-colors">Answer</Link>
          : <Cheer friend={friend} userId={userId} />}
      </div>
      {friend.goal?.state === 'on' && <div className="mt-4"><GoalWeek friend={friend} /></div>}
      {friend.cardio?.state === 'on' && <div className="mt-4"><GoalWeek friend={friend} kind="cardio" /></div>}
    </div>
  )
}

// One tap, one short message in your chat; once for each day they train.
function Cheer({ friend, userId }) {
  const text = cheerFor(friend)
  const day = friend.activity?.last_day
  const [sent, setSent] = useState(null) // the day just cheered
  const [state, setState] = useState('')
  if (!text) return null
  const done = sent === day || wasCheered(userId, friend.id, day)

  async function send() {
    setState('sending')
    try {
      await sendFriendMessage(friend.id, text)
      rememberCheer(userId, friend.id, day)
      setSent(day)
      setState('')
    } catch {
      setState('failed')
    }
  }
  if (done) return <span className="shrink-0 text-[12px] text-text-muted px-1 py-2">Cheered</span>
  return (
    <button
      type="button" onClick={send} disabled={state === 'sending'} aria-label={`Cheer: sends ${friendName(friend)} “${text}”`}
      className="rounded-full shrink-0 border border-border hover:border-border-hover bg-white text-text-primary text-[12px] font-medium px-3 py-2 cursor-pointer transition-colors disabled:opacity-50"
    >
      {state === 'failed' ? 'Try again' : 'Cheer'}
    </button>
  )
}
