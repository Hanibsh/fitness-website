import { useCallback, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { clearReset, dropHeldLogin, heldLogin, openedExpiredLink, resetPending, startReset } from '../lib/authLink'
import { PASSWORD_MIN, friendlyAuthError, passwordProblem } from '../lib/password'
import AuthModal from './AuthModal'
import Modal from './Modal'
import PasswordInput from './PasswordInput'

function NewPassword({ user, onClose }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  async function save(e) {
    e.preventDefault()
    if (busy) return
    const problem = passwordProblem(password)
    setError(problem)
    if (problem) return
    setBusy(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      clearReset()
      // Whoever else was logged in with the old password is out.
      await supabase.auth.signOut({ scope: 'others' }).catch(() => {})
      setDone(true)
    } catch (err) {
      setError(friendlyAuthError(err))
    }
    setBusy(false)
  }

  const button = 'rounded-full w-full bg-text-primary text-cream font-medium py-3.5 border-none cursor-pointer text-[14px] hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
  return (
    <Modal onClose={onClose} maxWidth="max-w-sm">
      <div className="p-7">
        <h2 className="font-heading text-2xl font-medium text-text-primary mb-1">{done ? 'Password saved' : 'New password'}</h2>
        <p className="text-[13px] text-text-muted mb-6 break-words">{done ? 'You’re logged in. Other devices need the new password.' : `For ${user.email}`}</p>
        {done ? (
          <button type="button" onClick={onClose} className={button}>Done</button>
        ) : (
          <form onSubmit={save} className="space-y-3">
            {/* Tells password managers whose password this is. */}
            <input type="email" value={user.email || ''} readOnly autoComplete="username" className="hidden" />
            <PasswordInput
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={`At least ${PASSWORD_MIN} characters`}
              aria-label="New password"
              autoComplete="new-password"
              className="rounded-xl w-full bg-cream border border-border px-4 py-3 text-text-primary text-[13px] outline-none focus:border-text-primary transition-colors"
            />
            {error && <p className="text-[13px] text-red-600" role="alert">{error}</p>}
            <button type="submit" disabled={busy} className={button}>{busy ? 'Saving…' : 'Save password'}</button>
          </form>
        )}
      </div>
    </Modal>
  )
}

// A link that would log you in, when this device didn't ask for one: a link
// opened on another device, or one somebody sent you.
function AskLogin({ login, onDone }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const no = useCallback(() => { dropHeldLogin(); onDone() }, [onDone])

  async function yes() {
    if (busy) return
    setBusy(true)
    setError('')
    // Logging in can reload the page, so everything it needs is put down first.
    if (login.reset) startReset(login.id)
    try {
      const { error } = await supabase.auth.setSession({ access_token: login.access_token, refresh_token: login.refresh_token })
      if (error) throw error
      dropHeldLogin()
      onDone()
    } catch (err) {
      if (login.reset) clearReset()
      const said = friendlyAuthError(err)
      setError(said.startsWith('No connection') ? said : 'That link didn’t work. Log in the usual way instead.')
      setBusy(false)
    }
  }

  return (
    <Modal onClose={no} maxWidth="max-w-sm">
      <div className="p-7">
        <h2 className="font-heading text-2xl font-medium text-text-primary mb-1 pr-6">Is this your account?</h2>
        <p className="text-[14px] font-medium text-text-primary mt-4 break-all">{login.email}</p>
        <p className="text-[13px] text-text-muted mt-1 mb-6">This link logs you in to it. If it isn’t yours, tap No.</p>
        {error && <p className="text-[13px] text-red-600 mb-3" role="alert">{error}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={yes} disabled={busy} className="rounded-full flex-1 bg-text-primary text-cream font-medium py-3 border-none cursor-pointer text-[14px] hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
            {busy ? 'Logging in…' : 'Yes, log in'}
          </button>
          <button type="button" onClick={no} className="rounded-full px-6 text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover cursor-pointer text-[13px] transition-colors">No</button>
        </div>
      </div>
    </Modal>
  )
}

// Someone arriving from an email link: a "forgot password" one asks for the new
// password, one that's too old says so, and a login nobody here asked for is
// checked with you first (lib/authLink.js).
export default function AuthLinkHandler() {
  const { user } = useAuth()
  const [closed, setClosed] = useState(false)
  const [asking, setAsking] = useState(() => (supabase ? heldLogin() : null))
  const answered = useCallback(() => setAsking(null), [])
  const close = useCallback(() => { clearReset(); setClosed(true) }, [])
  // Stays up after saving, which clears the note, until it's closed.
  const [resetFor, setResetFor] = useState(null)
  if (!resetFor && user && resetPending(user.id)) setResetFor(user.id)

  if (asking) return <AskLogin login={asking} onDone={answered} />
  if (closed) return null
  if (user && resetFor === user.id) return <NewPassword user={user} onClose={close} />
  if (openedExpiredLink() && !user) return <AuthModal onClose={close} startError="That link is too old or was already used. Log in, or tap Forgot password for a new one." />
  return null
}
