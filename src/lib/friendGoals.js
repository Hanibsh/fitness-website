// The goals you share with a friend, with your own numbers from this device:
// they're right the moment a workout ends, before the server's count moves.
// Apart from lib/friends.js because the top bar loads that one on every page.
import { cardioThisWeek } from './dashboardInsights'
import { withMyDays } from './friends'

export function withMine(friend, sessions = [], now = Date.now()) {
  const f = withMyDays(friend, sessions, now)
  if (f.cardio?.state !== 'on') return f
  const { minutes } = cardioThisWeek(sessions, 'kg', now)
  return { ...f, cardio: { ...f.cardio, my_minutes: Math.max(f.cardio.my_minutes, minutes) } }
}
