import { useState } from 'react'
import { Link } from 'react-router-dom'
import { MessageCircle, ChevronRight } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useFriends } from '../lib/useFriends'
import { activityText, blockFriend, confirmFriend, friendName, removeFriend, unblockPerson } from '../lib/friends'
import AuthModal from '../components/AuthModal'
import BackButton from '../components/BackButton'
import ConfirmModal from '../components/ConfirmModal'
import FriendInvite from '../components/FriendInvite'
import FriendReport from '../components/FriendReport'
import NameField from '../components/NameField'
import SlideClosed from '../components/SlideClosed'

// /friends — people you added: who's waiting for your yes, who you have, and
// the link to add one more. A tab of the chat pill (Navbar).
export default function Friends() {
  const { user, loading: authLoading, nickname } = useAuth()
  const { friends, blocked, past, openInvites, loading, error, reload } = useFriends(user?.id)
  const [authOpen, setAuthOpen] = useState(false)
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const [asking, setAsking] = useState(null) // { what: 'block' | 'report', friend } someone who's gone

  // One button at a time, then the list as the server has it.
  const act = (key, run) => async () => {
    setBusy(key)
    setProblem('')
    try {
      await run()
    } catch {
      setProblem('That didn’t work. Check your connection and try again.')
    }
    await reload()
    setBusy('')
  }

  const requests = friends.filter((f) => f.status === 'confirm')
  const active = friends.filter((f) => f.status === 'active')
  const waiting = friends.filter((f) => f.status === 'waiting')
  const primary = 'rounded-full bg-text-primary text-cream text-[13px] font-medium px-4 py-2.5 border border-text-primary cursor-pointer hover:bg-accent-hover transition-colors disabled:opacity-50'
  const secondary = 'rounded-full bg-white text-text-muted hover:text-text-primary text-[13px] px-4 py-2.5 border border-border hover:border-border-hover cursor-pointer transition-colors disabled:opacity-50'
  const quiet = 'shrink-0 text-[12px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer py-2 px-0 transition-colors disabled:opacity-50'

  let body
  if (!user && !authLoading) {
    body = (
      <>
        <p className="text-[14px] text-text-muted mb-6">See each other’s training and text. You choose what each friend sees.</p>
        <button type="button" onClick={() => setAuthOpen(true)} className={primary}>Log in</button>
      </>
    )
  } else if (loading) {
    body = <p className="text-[13px] text-text-muted">Loading…</p>
  } else if (error) {
    body = <p className="text-[13px] text-text-muted">{error === 'missing' ? 'Friends isn’t switched on yet.' : 'Couldn’t load your friends. Pull down to try again.'}</p>
  } else {
    body = (
      <div className="space-y-5">
        <SlideClosed ids={friends.map((f) => f.id)} />
        {problem && <p className="text-[13px] text-red-600">{problem}</p>}

        {requests.map((f) => (
          <section key={f.id} data-slide-item={f.id} className="rounded-card bg-white border border-text-primary p-5">
            <h2 className="text-[15px] font-medium text-text-primary mb-1 break-words">{friendName(f)} wants to connect</h2>
            <p className="text-[13px] text-text-muted mb-4">Only confirm if you gave them your link. Nothing is shared until you switch it on.</p>
            <div className="flex gap-3">
              <button type="button" disabled={!!busy} onClick={act(f.id, () => confirmFriend(f.id))} className={primary}>
                {busy === f.id ? 'Confirming…' : 'Confirm'}
              </button>
              <button type="button" disabled={!!busy} onClick={act(`no-${f.id}`, () => removeFriend(f.id))} className={secondary}>Decline</button>
            </div>
          </section>
        ))}

        {active.length + waiting.length > 0 && (
          <div className="rounded-box overflow-hidden bg-white border border-border divide-y divide-border">
            {active.map((f) => (
              <div key={f.id} data-slide-item={f.id} className="flex items-stretch">
                <Link to={`/friends/${f.id}`} className="group flex-1 min-w-0 flex items-center gap-2 pl-4 py-3.5 no-underline">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium text-text-primary truncate">{friendName(f)}</span>
                    <span className="block text-[12px] text-text-muted truncate mt-0.5">
                      {(f.goal?.state === 'asked' && 'Asks for a weekly goal') || (f.cardio?.state === 'asked' && 'Asks for a cardio goal') || activityText(f.activity) || (f.their_shares.length ? 'See their training' : 'Not sharing anything yet')}
                    </span>
                  </span>
                  <ChevronRight className="w-4 h-4 shrink-0 text-text-light group-hover:text-text-primary transition-colors" />
                </Link>
                <Link
                  to={`/friends/${f.id}/chat`}
                  aria-label={f.unread ? `Message ${friendName(f)}, ${f.unread} unread` : `Message ${friendName(f)}`}
                  className="shrink-0 w-14 flex items-center justify-center text-text-muted hover:text-text-primary no-underline transition-colors"
                >
                  <span className="relative flex">
                    <MessageCircle className="w-5 h-5" />
                    {f.unread > 0 && (
                      <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-text-primary text-cream text-[9px] font-semibold flex items-center justify-center">
                        {f.unread > 9 ? '9+' : f.unread}
                      </span>
                    )}
                  </span>
                </Link>
              </div>
            ))}
            {waiting.map((f) => (
              <div key={f.id} data-slide-item={f.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="min-w-0 text-[13px] text-text-muted truncate">Waiting for {friendName(f)} to confirm</span>
                <button type="button" disabled={!!busy} onClick={act(f.id, () => removeFriend(f.id))} className={quiet}>Cancel</button>
              </div>
            ))}
          </div>
        )}

        {/* Keyed: someone new means the link on screen is used up. */}
        {nickname?.trim()
          ? <FriendInvite key={friends.length} openInvites={openInvites} onChange={reload} />
          : <section className="rounded-card bg-white border border-border p-5"><NameField /></section>}

        {past.length > 0 && (
          <section>
            <h2 className="text-[11px] uppercase tracking-wider text-text-light mb-1">No longer friends</h2>
            {past.map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 text-[13px] text-text-muted truncate">{friendName(f)}</span>
                <span className="shrink-0 flex gap-5">
                  <button type="button" disabled={!!busy} onClick={() => setAsking({ what: 'block', friend: f })} aria-label={`Block ${friendName(f)}`} className={quiet}>Block</button>
                  <button type="button" disabled={!!busy} onClick={() => setAsking({ what: 'report', friend: f })} aria-label={`Report ${friendName(f)}`} className={quiet}>Report</button>
                </span>
              </div>
            ))}
            <p className="text-[12px] text-text-light mt-1">Listed for 30 days.</p>
          </section>
        )}

        {blocked.length > 0 && (
          <section>
            <h2 className="text-[11px] uppercase tracking-wider text-text-light mb-1">Blocked</h2>
            {blocked.map((b) => (
              <div key={b.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 text-[13px] text-text-muted truncate">{friendName(b)}</span>
                <button type="button" disabled={!!busy} onClick={act(b.id, () => unblockPerson(b.id))} className={quiet}>Unblock</button>
              </div>
            ))}
          </section>
        )}
      </div>
    )
  }

  return (
    <div className="pt-24 pb-28 px-6">
      <div data-slide-page className="max-w-2xl mx-auto">
        <BackButton />
        <h1 className="font-heading text-3xl font-medium text-text-primary mb-6">Friends</h1>
        {body}
      </div>
      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}
      {asking?.what === 'block' && (
        <ConfirmModal
          title={`Block ${friendName(asking.friend)}?`}
          message="Stops them adding you again. They aren’t told."
          confirmLabel="Block"
          onConfirm={act(asking.friend.id, () => blockFriend(asking.friend.id))}
          onClose={() => setAsking(null)}
        />
      )}
      {asking?.what === 'report' && <FriendReport friend={asking.friend} onDone={() => { setAsking(null); reload() }} onClose={() => setAsking(null)} />}
    </div>
  )
}
