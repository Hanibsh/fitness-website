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
