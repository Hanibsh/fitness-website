// Checks how a friend's training is put into words (lib/friends.js), where Back
// goes on the friends pages, and that a kept invite finds its page again. What
// a friend is ALLOWED to see is the database's job: scripts/test-friends-sql.mjs.
//
//   node scripts/test-friends.mjs
//
// Loaded through Vite's SSR loader like the audits; writes nothing. Exits 1 if
// a check failed.
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const f = await server.ssrLoadModule('/src/lib/friends.js')
const goals = await server.ssrLoadModule('/src/lib/friendGoals.js')
const back = await server.ssrLoadModule('/src/lib/back.js')
const invite = await server.ssrLoadModule('/src/lib/pendingInvite.js')

let passed = 0
let failed = 0
function is(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) return passed++
  failed++
  console.log(`FAIL  ${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`)
}

const now = new Date(2026, 11, 23, 0, 30) // just after midnight
is('today', f.dayText('2026-12-23', now), 'Today')
is('yesterday', f.dayText('2026-12-22', now), 'Yesterday')
is('earlier', f.dayText('2026-12-01', now), 'Tue 1 Dec')
is('last year', f.dayText('2025-12-01', now), 'Mon, 1 Dec 2025')
is('the day here, not in UTC', f.localDay(now), '2026-12-23')

is('trained today', f.activityText({ last_day: '2026-12-23', streak: 3 }, now), 'Trained today · 3-week streak')
is('no streak', f.activityText({ last_day: '2026-12-01', streak: 0 }, now), 'Trained on Tue 1 Dec')
is('nothing yet', f.activityText({ last_day: null, streak: 0 }, now), 'No workouts yet')
is('not shared', f.activityText(null, now), '')

// The weekly goal and the dashboard card.
const pal = (x) => ({ id: 'x', status: 'active', name: 'Anna', their_shares: [], activity: null, next: null, goal: null, ...x })
const goal = (x) => ({ state: 'on', mine: 4, theirs: 1, my_days: 1, their_days: 1, weeks: 0, ...x })
is('the question', f.goalAskText(pal({ goal: goal({ state: 'asked' }) })), 'You 4 workouts, Anna 1 workout a week.')
is('waiting', f.goalAskText(pal({ goal: goal({ state: 'sent' }) })), 'Waiting for an answer. You 4 workouts, Anna 1 workout a week.')
is('weeks', [f.weeksText(1), f.weeksText(3)], ['1 week in a row', '3 weeks in a row'])
const today = f.localDay(now)
is('card: trained and next', f.friendLine(pal({ activity: { last_day: today, streak: 5 }, next: { name: 'Lower', rest: false } }), now), 'Trained today · next: Lower')
is('card: only the split', f.friendLine(pal({ next: { name: 'Rest', rest: true } }), now), 'Next: rest')
is('card: nothing shared', [f.friendLine(pal(), now), f.friendLine(pal({ goal: goal() }), now), f.friendLine(pal({ their_shares: ['records'] }), now)], ['Not sharing anything yet', 'Weekly goal', 'See their training'])
is('card: before the SQL is run again', f.friendLine({ status: 'active', their_shares: [], activity: null }, now), 'Not sharing anything yet')
const many = ['a', 'b', 'c', 'd'].map((id) => pal({ id })).concat(pal({ id: 'on', goal: goal() }), pal({ id: 'ask', goal: goal({ state: 'asked' }) }), pal({ id: 'no', status: 'waiting' }))
is('card: questions, goals, then the rest', [f.cardFriends(many).shown.map((x) => x.id), f.cardFriends(many).more], [['ask', 'on', 'a'], 3])
is('cardio question', f.goalAskText(pal({ cardio: goal({ state: 'asked', mine: 90, theirs: 120 }) }), 'cardio'), 'You 90 min, Anna 120 min a week.')
is('card: a cardio question', [f.friendLine(pal({ cardio: goal({ state: 'asked' }) }), now), f.cardFriends([pal({ id: 'a' }), pal({ id: 'c', cardio: goal({ state: 'asked' }) })]).shown[0].id], ['Asks for a cardio goal', 'c'])
const ago = (n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, 12).getTime()
const weekday = (now.getDay() + 6) % 7
is('your count from this device', f.withMyDays(pal({ goal: goal({ my_days: 0 }) }), [{ date: ago(0) }, { date: ago(0) + 3600000 }, { date: ago(weekday + 1) }, { date: ago(-1) }], now.getTime()).goal.my_days, 1)
is('…never below the server’s', f.withMyDays(pal({ goal: goal({ my_days: 3 }) }), [], now.getTime()).goal.my_days, 3)
const walked = (date, duration) => ({ date, exercises: [{ kind: 'cardio', name: 'Walk', sets: [{ duration }] }] })
const mins = (mine, sessions) => goals.withMine(pal({ cardio: { state: 'on', mine: 90, theirs: 90, my_minutes: mine, their_minutes: 0, weeks: 0 } }), sessions, now.getTime()).cardio.my_minutes
is('your cardio from this device', [mins(0, [walked(ago(0), '40'), walked(ago(weekday + 1), '99')]), mins(60, [])], [40, 60])
is('cheer', [0, 1, 2].map((n) => f.cheerFor(pal({ activity: { last_day: f.localDay(new Date(ago(n))), streak: 1 } }), now)), ['Nice work today!', 'Nice work yesterday!', ''])
is('no cheer when they don’t share it', f.cheerFor(pal(), now), '')

is('a set', f.setText({ weight: 82.5, reps: 8 }, 'kg', 'kg'), '82.5 kg × 8')
is('in your unit', f.setText({ weight: 100, reps: 5 }, 'kg', 'lbs'), '220.5 lbs × 5')
is('warm-up', f.setText({ type: 'warmup', weight: 40, reps: 10 }, 'kg', 'kg'), 'Warm-up 40 kg × 10')
is('no weight', f.setText({ reps: 15 }, 'kg', 'kg'), '15 reps')
is('not done', f.setText({ weight: 80 }, 'kg', 'kg'), null)
is('bodyweight', f.setText({ added: 0, reps: 12 }, 'kg', 'kg'), 'Bodyweight × 12')
is('added weight', f.setText({ added: 10, reps: 6 }, 'kg', 'kg'), 'Bodyweight + 10 kg × 6')
is('assisted', f.setText({ added: -20, reps: 6 }, 'kg', 'kg'), 'Bodyweight − 20 kg × 6')
is('each side', f.setText({ left: { weight: 12, reps: 12 }, right: { weight: 14, reps: 11 } }, 'kg', 'kg'), 'L 12 kg × 12 / R 14 kg × 11')
is('cardio', f.setText({ duration: 20, distance: 3.1 }, 'kg', 'kg'), '20 min · 3.1 km')
is('cardio in miles', f.setText({ duration: 20, distance: 5 }, 'kg', 'lbs'), '20 min · 3.1 mi')
is('only what was done', f.workoutRows({ unit: 'kg', exercises: [{ name: 'Bench Press', sets: [{ weight: 80, reps: 8 }, { weight: 80 }] }, { name: 'Dip', sets: [] }] }, 'kg'),
  [{ name: 'Bench Press', sets: ['80 kg × 8'] }])
is('a record', f.recordText({ weight: 14, reps: 11, unit: 'kg', one_side: true }, 'kg'), '14 kg × 11')
is('a bodyweight record', f.recordText({ weight: 0, reps: 11, unit: 'kg', bodyweight: true }, 'kg'), 'Bodyweight × 11')
is('planned', [f.plannedText({ sets: 3, low: 6, high: 8 }), f.plannedText({ sets: 3, low: 10, high: 10 }), f.plannedText({ sets: 1 }), f.plannedText({ sets: 1, cardio: true })], ['3 × 6–8', '3 × 10', '1 set', ''])

is('the switches match the database', f.SHARES.map((s) => s.id), ['activity', 'workouts', 'records', 'split'])

is('back', ['/friends/x/chat', '/friends/x', '/friends/join/abc', '/friends'].map(back.parentOf), ['/friends/x', '/friends', '/friends', '/'])
is('chats open at the bottom', ['/friends/x/chat', '/friends/x', '/friends', '/messages'].map((p) => !!back.isChat(p)), [true, false, false, true])
is('a kept invite', [invite.invitePath('abc'), invite.invitePath(`${invite.FRIEND_INVITE}abc`)], ['/join/abc', '/friends/join/abc'])

console.log(`${passed} passed${failed ? `, ${failed} failed` : ''}`)
await server.close()
process.exit(failed ? 1 : 0)
