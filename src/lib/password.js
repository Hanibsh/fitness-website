// Passwords: the length asked for (also set in Supabase → Authentication, which
// is what enforces it) and Supabase's errors in words that say what to do.
export const PASSWORD_MIN = 10

// Checked here too: a browser only holds typed text to a box's minimum, not what
// a password manager fills in.
export const passwordProblem = (password) => (password.length < PASSWORD_MIN ? `Use at least ${PASSWORD_MIN} characters.` : '')

export function friendlyAuthError(err) {
  const msg = err?.message || ''
  const code = err?.code || ''
  if (/invalid login credentials/i.test(msg)) return 'Wrong email or password. Signed up with Google? Use Continue with Google.'
  if (/email not confirmed/i.test(msg)) return 'Confirm your email first — check your inbox and spam.'
  if (code === 'captcha_failed' || /captcha/i.test(msg)) return 'The bot check didn’t load. Turn off any ad blocker for this site and try again.'
  if (/rate limit|only request this after/i.test(msg)) return 'Too many tries. Wait a bit and try again.'
  if (code === 'email_address_not_authorized') return 'Couldn’t send the email. Try again later.'
  if (code === 'same_password') return 'That’s your current password. Pick a new one.'
  if (code === 'weak_password' || /password should/i.test(msg)) return `Use at least ${PASSWORD_MIN} characters, and nothing easy to guess.`
  if (/session missing|session_not_found/i.test(`${msg} ${code}`)) return 'That link has expired. Ask for a new one.'
  if (/fetch|network/i.test(msg)) return 'No connection. Try again.'
  return msg || 'Something went wrong. Please try again.'
}
