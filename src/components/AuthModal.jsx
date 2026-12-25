import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { PASSWORD_MIN, friendlyAuthError, passwordProblem } from '../lib/password'
import { captchaToken } from '../lib/turnstile'
import { rememberLoginAsked } from '../lib/authLink'
import Modal from './Modal'
import PasswordInput from './PasswordInput'

function GoogleIcon() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

const TITLE = { login: 'Log in', signup: 'Create your account', forgot: 'Forgot password' }
const INTRO = {
  login: 'Save your workouts and sync across devices.',
  signup: 'Free — save your workouts and track your progress over time.',
  forgot: 'We’ll email you a link to set a new one.',
}
const ACTION = { login: 'Log in', signup: 'Sign up', forgot: 'Send link' }

// Email + password sign up / log in, "Forgot password", plus "Continue with
// Google". `startError`: something to say as it opens.
export default function AuthModal({ onClose, startError = '' }) {
  const [mode, setMode] = useState('login') // 'login' | 'signup' | 'forgot'
  const botCheck = useRef(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(startError)
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  async function google() {
    if (busy) return
    setError('')
    setBusy(true)
    rememberLoginAsked('google')
    // Redirect back to where the app actually lives — on GitHub Pages that's
    // /fitness-website/, not the origin root (which would 404).
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin + import.meta.env.BASE_URL,
        // Always show Google's account picker, even with one account signed in.
        queryParams: { prompt: 'select_account' },
      },
    })
    if (error) {
      setError(error.message)
      setBusy(false)
    }
  }

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setInfo('')
    const problem = mode === 'signup' ? passwordProblem(password) : ''
    setError(problem)
    if (problem) return
    setBusy(true)
    const home = window.location.origin + import.meta.env.BASE_URL
    try {
      // Proof this is a person, asked for by Supabase. Each one works once.
      const token = await captchaToken(botCheck.current)
      if (mode !== 'login') rememberLoginAsked(email)
      if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: home, captchaToken: token })
        if (error) throw error
        // Never says whether the email has an account.
        setInfo('If that email has an account, a link is on its way. Check spam too.')
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: home, captchaToken: token },
        })
        if (error) throw error
        // Supabase fakes success for an email that's already registered (no
        // email is sent) — the tell is a user with no identities.
        if (data.user && data.user.identities?.length === 0) {
          setError('This email already has an account. Log in, or use Continue with Google.')
        } else if (data.session) onClose() // auto-confirmed → straight in
        else setInfo('Check your email (and spam) to confirm, then log in.')
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken: token } })
        if (error) throw error
        onClose()
      }
    } catch (err) {
      setError(friendlyAuthError(err))
    } finally {
      setBusy(false)
    }
  }

  function go(next) {
    setMode(next)
    setError('')
    setInfo('')
  }

  const inputClass =
    'rounded-xl w-full bg-cream border border-border px-4 py-3 text-text-primary text-[13px] outline-none focus:border-text-primary transition-colors'

  return (
    <Modal onClose={onClose} maxWidth="max-w-sm">
      <div className="p-7">
        <h2 className="font-heading text-2xl font-medium text-text-primary mb-1">
          {TITLE[mode]}
        </h2>
        <p className="text-[13px] text-text-muted mb-6">
          {INTRO[mode]}
        </p>

        {mode !== 'forgot' && (
          <>
          <button
            onClick={google}
            disabled={busy}
            className="rounded-full w-full flex items-center justify-center gap-2.5 bg-white border border-border text-text-primary font-medium py-3 cursor-pointer text-[13px] hover:border-border-hover transition-colors mb-5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <GoogleIcon /> Continue with Google
          </button>

          <div className="flex items-center gap-3 mb-5">
            <div className="flex-1 h-px bg-border" />
            <span className="text-[11px] uppercase tracking-wider text-text-light">or</span>
            <div className="flex-1 h-px bg-border" />
          </div>
          </>
        )}

        <form onSubmit={submit} className="space-y-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            autoComplete="email"
            className={inputClass}
          />
          {mode !== 'forgot' && (
            <PasswordInput
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? `Password (at least ${PASSWORD_MIN} characters)` : 'Password'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              className={inputClass}
            />
          )}

          {error && <p className="text-[13px] text-red-600" role="alert">{error}</p>}
          {info && <p className="text-[13px] text-text-secondary" role="status">{info}</p>}
          {/* The bot check draws here, and only when it wants a tap. */}
          <div ref={botCheck} className="empty:hidden" />

          <button
            type="submit"
            disabled={busy}
            className="rounded-full w-full bg-text-primary text-cream font-medium py-3.5 border-none cursor-pointer text-[14px] hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? 'Please wait…' : ACTION[mode]}
          </button>
        </form>

        {mode === 'login' && (
          <p className="mt-3 text-center">
            <button type="button" onClick={() => go('forgot')} className="py-2 px-3 text-[13px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer underline">
              Forgot password?
            </button>
          </p>
        )}

        <p className={`text-[13px] text-text-muted text-center ${mode === 'login' ? 'mt-2' : 'mt-5'}`}>
          {mode === 'login' ? "Don't have an account?" : mode === 'signup' ? 'Already have an account?' : 'Remembered it?'}{' '}
          <button
            type="button"
            onClick={() => go(mode === 'login' ? 'signup' : 'login')}
            className="text-text-primary font-medium bg-transparent border-none cursor-pointer underline"
          >
            {mode === 'login' ? 'Sign up' : 'Log in'}
          </button>
        </p>

        <p className="text-[11px] text-text-light mt-4 text-center leading-relaxed">
          By continuing you agree to our{' '}
          <Link to="/privacy" onClick={onClose} className="text-text-muted hover:text-text-primary underline">
            privacy policy
          </Link>.
        </p>
      </div>
    </Modal>
  )
}
