// What an email link or a Google login from Supabase brought along in the
// address bar. Read once, as the app loads and before supabase-js looks there
// (supabase.js imports this first).
//
// supabase-js would log in with whatever login the address holds, so anyone
// could send a link that quietly puts you in THEIR account and read what you
// log next. A login you asked for on this device goes straight through; any
// other is held back until you say yes (AuthLinkHandler).

const RESET = 'leon_reset_password' // sessionStorage: the account to set a new password for
const HELD = 'leon_link_login' // sessionStorage: a login waiting for your yes
const ASKED = 'leon_login_asked' // localStorage: { google: when, emails: { address: when } }
const MINUTE = 60_000
const GOOGLE_FOR = 15 * MINUTE
const EMAIL_FOR = 7 * 24 * 60 * MINUTE

function inside(token) {
  try {
    const raw = atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)))) || {}
  } catch {
    return {}
  }
}

// The pieces of an address that matter: `login` the account it would log in
// to, `reset` the account a "forgot password" link is for, `expired` a link
// that's too old or was used before.
export function readAuthLink(hash = '', search = '') {
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  const q = new URLSearchParams(search)
  const token = p.get('access_token')
  const { sub = null, email = '', exp = 0 } = token ? inside(token) : {}
  const reset = p.get('type') === 'recovery' ? sub : null
  return {
    login: token ? { access_token: token, refresh_token: p.get('refresh_token') || '', id: sub, email, until: exp * 1000, reset: !!reset } : null,
    reset,
    expired: (p.get('error_code') || q.get('error_code')) === 'otp_expired',
  }
}

const keyOf = (email) => String(email || '').trim().toLowerCase()

// Did this device ask for that login a moment ago?
export function askedFor(login, asked, now = Date.now()) {
  const recent = (at, span) => Number(at) > 0 && now - at >= 0 && now - at < span
  const emails = asked?.emails || {}
  const key = keyOf(login.email)
  return recent(asked?.google, GOOGLE_FOR) || (!!key && Object.hasOwn(emails, key) && recent(emails[key], EMAIL_FOR))
}

function readAsked() {
  try { return JSON.parse(localStorage.getItem(ASKED)) || {} } catch { return {} }
}
function writeAsked(asked) {
  try { localStorage.setItem(ASKED, JSON.stringify(asked)) } catch { /* no storage: the link asks */ }
}

// Called as you tap Continue with Google ('google'), Sign up or Send link (the email).
export function rememberLoginAsked(what) {
  const asked = readAsked()
  if (what === 'google') writeAsked({ ...asked, google: Date.now() })
  else writeAsked({ ...asked, emails: { ...asked.emails, [keyOf(what)]: Date.now() } })
}

// On logging out: the emails in there are nobody else's business.
export function forgetLoginAsked() {
  try { localStorage.removeItem(ASKED) } catch { /* no storage */ }
}

let expired = false
let held = null
if (typeof window !== 'undefined') {
  const link = readAuthLink(window.location.hash, window.location.search)
  expired = link.expired
  const asked = readAsked()
  const clearAddress = () => window.history.replaceState(window.history.state, '', window.location.pathname)
  if (link.login && !askedFor(link.login, asked)) {
    clearAddress()
    // Too old to use, or not something we can read. An expired token must never
    // get as far as the question: only a live one is checked by the server.
    if (link.login.until > Date.now() + MINUTE && link.login.id && link.login.email && link.login.refresh_token) {
      held = link.login
      // Kept for this tab, so a reload asks again.
      try { sessionStorage.setItem(HELD, JSON.stringify(held)) } catch { /* no storage */ }
    } else expired = true
  } else {
    // Kept for this tab: signing in to another account reloads the page, and
    // the new-password box has to come back after it.
    try { if (link.reset) sessionStorage.setItem(RESET, link.reset) } catch { /* no storage */ }
    if (expired) clearAddress()
    if (!link.login) {
      try { held = JSON.parse(sessionStorage.getItem(HELD)) } catch { /* no storage */ }
      if (held && !(held.until > Date.now() + MINUTE)) dropHeldLogin()
    }
  }
  // Google's answer is one trip: back here, with or without it, it's over.
  if (asked.google) writeAsked({ ...asked, google: undefined })
}

export const openedExpiredLink = () => expired

// The login waiting for a yes: { email, access_token, refresh_token, id, reset, until }, or null.
export const heldLogin = () => held

export function dropHeldLogin() {
  held = null
  try { sessionStorage.removeItem(HELD) } catch { /* no storage */ }
}

export function startReset(userId) {
  try { sessionStorage.setItem(RESET, userId) } catch { /* no storage */ }
}

export function resetPending(userId) {
  try { return !!userId && sessionStorage.getItem(RESET) === userId } catch { return false }
}

export function clearReset() {
  try { sessionStorage.removeItem(RESET) } catch { /* no storage */ }
}
