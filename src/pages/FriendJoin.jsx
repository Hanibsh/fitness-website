import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Check } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { acceptFriendInvite, friendInviteInfo, subscribeToFriends } from '../lib/friends'
import { FRIEND_INVITE, forgetInvite, rememberInvite } from '../lib/pendingInvite'
import AuthModal from '../components/AuthModal'
import NameField from '../components/NameField'

// /friends/join/:code — the link a friend sends. Open it, sign in, accept; then
// they confirm it was you.
export default function FriendJoin() {
  const { code } = useParams()
  const { user, loading, nickname } = useAuth()
  const navigate = useNavigate()
  const [info, setInfo] = useState(null) // { state, name, id }
  const [authOpen, setAuthOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (loading) return undefined
    let gone = false
    friendInviteInfo(code)
      .then((i) => { if (!gone) setInfo(i) })
      .catch(() => { if (!gone) setInfo({ state: 'error' }) })
    return () => { gone = true }
  }, [code, loading, user])

  // A dead link has nothing to come back to after signing in.
  useEffect(() => {
    if (info && info.state !== 'open' && info.state !== 'error') forgetInvite()
  }, [info])

  // Waiting for their yes: move on when it comes.
  const waiting = info?.state === 'waiting'
  useEffect(() => {
    if (!waiting) return undefined
    return subscribeToFriends(() => friendInviteInfo(code).then(setInfo).catch(() => {}))
  }, [waiting, code])

  async function accept() {
    setBusy(true)
    setError('')
    try {
      const { id, status } = await acceptFriendInvite(code)
      forgetInvite()
      setInfo((i) => ({ ...i, state: status === 'active' ? 'friends' : 'waiting', id }))
    } catch (e) {
      setError(e.message === 'too_many' ? 'One of you has too many friends already.' : 'That didn’t work. Ask for a new link.')
    }
    setBusy(false)
  }

  function signIn() {
    rememberInvite(FRIEND_INVITE + code)
    setAuthOpen(true)
  }

  function decline() {
    forgetInvite()
    navigate('/', { replace: true })
  }

  const name = info?.name || 'Your friend'
  const primary = 'rounded-full inline-flex items-center justify-center bg-text-primary text-cream font-medium px-7 py-3 border-none cursor-pointer text-[14px] hover:bg-accent-hover transition-colors disabled:opacity-50 no-underline'
  const secondary = 'rounded-full inline-flex items-center justify-center px-5 py-3 text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover cursor-pointer text-[13px] transition-colors no-underline'
  const title = 'font-heading text-3xl font-medium text-text-primary mb-3 break-words'
  const says = 'text-text-muted text-[15px] mb-8'

  let body
  if (!info) {
    body = <p className="text-[13px] text-text-muted">Loading…</p>
  } else if (info.state === 'open') {
    body = (
      <>
        <h1 className={title}>{name} wants to add you</h1>
        <p className={says}>You can text, and each choose what the other sees. Nothing is shared until you switch it on.</p>
        {error && <p className="text-[13px] text-red-600 mb-4">{error}</p>}
        {user && !nickname?.trim() ? (
          <div className="rounded-card bg-white border border-border p-5"><NameField /></div>
        ) : (
          <div className="flex flex-wrap gap-3">
            {user
              ? <button type="button" onClick={accept} disabled={busy} className={primary}>{busy ? 'Accepting…' : 'Accept'}</button>
              : <button type="button" onClick={signIn} className={primary}>Log in to accept</button>}
            <button type="button" onClick={decline} className={secondary}>No thanks</button>
          </div>
        )}
      </>
    )
  } else if (info.state === 'waiting') {
    body = (
      <>
        <Check className="w-6 h-6 text-text-primary mb-4" />
        <h1 className={title}>Almost there</h1>
        <p className={says}>{name} still has to confirm it’s you.</p>
        <Link to="/friends" className={primary}>Your friends</Link>
      </>
    )
  } else if (info.state === 'friends') {
    body = (
      <>
        <Check className="w-6 h-6 text-text-primary mb-4" />
        <h1 className={title}>You’re connected</h1>
        <p className={says}>Choose what {name} sees.</p>
        <Link to={`/friends/${info.id}`} className={primary}>Choose</Link>
      </>
    )
  } else if (info.state === 'self') {
    body = (
      <>
        <h1 className={title}>This is your own link</h1>
        <p className={says}>Send it to a friend.</p>
        <Link to="/friends" className={secondary}>Your friends</Link>
      </>
    )
  } else if (info.state === 'error') {
    body = (
      <>
        <h1 className={title}>Couldn’t load this link</h1>
        <p className={says}>Check your connection and try again.</p>
        <button type="button" onClick={() => window.location.reload()} className={secondary}>Try again</button>
      </>
    )
  } else {
    body = (
      <>
        <h1 className={title}>This link doesn’t work anymore</h1>
        <p className={says}>{{ expired: 'It expired. ', used: 'It’s already been used. ' }[info.state] || ''}Ask your friend for a new one.</p>
        <Link to="/" className={secondary}>Home</Link>
      </>
    )
  }

  return (
    <div className="pt-28 pb-24 px-6">
      <div className="max-w-md mx-auto">{body}</div>
      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}
    </div>
  )
}
