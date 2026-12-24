// What an email link from Supabase brought along in the address bar. Read once,
// as the app loads: supabase-js clears the address as soon as it has the login.

const RESET = 'leon_reset_password' // sessionStorage: the account to set a new password for

function idIn(token) {
  try {
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub || null
  } catch {
    return null
  }
}

// The pieces of an address that matter: `reset` is the account a "forgot
// password" link is for, `expired` a link that's too old or was used before.
export function readAuthLink(hash, search = '') {
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  const q = new URLSearchParams(search)
  return {
    reset: p.get('type') === 'recovery' && p.get('access_token') ? idIn(p.get('access_token')) : null,
    expired: (p.get('error_code') || q.get('error_code')) === 'otp_expired',
  }
}

let expired = false
if (typeof window !== 'undefined') {
  const link = readAuthLink(window.location.hash, window.location.search)
  expired = link.expired
  // Kept for this tab: signing in to another account reloads the page, and the
  // box has to come back after it.
  try { if (link.reset) sessionStorage.setItem(RESET, link.reset) } catch { /* no storage */ }
  if (expired) window.history.replaceState(window.history.state, '', window.location.pathname)
}

export const openedExpiredLink = () => expired

export function resetPending(userId) {
  try { return !!userId && sessionStorage.getItem(RESET) === userId } catch { return false }
}

export function clearReset() {
  try { sessionStorage.removeItem(RESET) } catch { /* no storage */ }
}
