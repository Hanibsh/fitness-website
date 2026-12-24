import { useCallback, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { clearReset, openedExpiredLink, resetPending } from '../lib/authLink'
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

  const button = 'w-full bg-text-primary text-cream font-medium py-3.5 border-none cursor-pointer text-[14px] hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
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
              className="w-full bg-cream border border-border px-4 py-3 text-text-primary text-[13px] outline-none focus:border-text-primary transition-colors"
            />
            {error && <p className="text-[13px] text-red-600" role="alert">{error}</p>}
            <button type="submit" disabled={busy} className={button}>{busy ? 'Saving…' : 'Save password'}</button>
          </form>
        )}
      </div>
    </Modal>
  )
}

// Someone arriving from an email link: a "forgot password" one asks for the new
// password, one that's too old says so (lib/authLink.js).
export default function AuthLinkHandler() {
  const { user } = useAuth()
  const [closed, setClosed] = useState(false)
  const close = useCallback(() => { clearReset(); setClosed(true) }, [])
  // Stays up after saving, which clears the note, until it's closed.
  const [resetFor, setResetFor] = useState(null)
  if (!resetFor && user && resetPending(user.id)) setResetFor(user.id)

  if (closed) return null
  if (user && resetFor === user.id) return <NewPassword user={user} onClose={close} />
  if (openedExpiredLink() && !user) return <AuthModal onClose={close} startError="That link is too old or was already used. Log in, or tap Forgot password for a new one." />
  return null
}
