// An invite (a coach's, or a friend's) opened while signed out survives the
// sign-in round trip (Google sends you back to the home page; an emailed confirmation link opens a
// new tab), and App sends you back to the invite once you're in. Its own tiny
// module so the app shell doesn't pull in the rest of lib/coach.js.
const PENDING_INVITE = 'leon_pending_invite'

// A coach's code is kept bare, a friend's with this in front.
export const FRIEND_INVITE = 'friends/join/'
export const invitePath = (kept) => (kept.startsWith(FRIEND_INVITE) ? `/${kept}` : `/join/${kept}`)

export function rememberInvite(code) {
  try { localStorage.setItem(PENDING_INVITE, code) } catch { /* no storage */ }
}
export function pendingInvite() {
  try { return localStorage.getItem(PENDING_INVITE) } catch { return null }
}
export function forgetInvite() {
  try { localStorage.removeItem(PENDING_INVITE) } catch { /* no storage */ }
}
