// Checks the friends rules (supabase/schema.sql section 2m) in a real Postgres:
// runs the WHOLE schema twice, then tries to get at things as a stranger, a
// friend, a blocked person, the coach and someone signed out.
//
//   npm install --no-save @electric-sql/pglite   (once; not a project dependency)
//   node scripts/test-friends-sql.mjs
//
// PGLITE=<folder> uses a copy installed somewhere else. In memory only: it
// never talks to Supabase. Exits 1 if a check failed.
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { SUPABASE_STUB } from './supabase-stub.mjs'

const from = process.env.PGLITE ? pathToFileURL(join(process.env.PGLITE, 'node_modules/@electric-sql/pglite/dist/index.js')).href : '@electric-sql/pglite'
const { PGlite } = await import(from)
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')


const db = new PGlite()
await db.exec(SUPABASE_STUB)
const schema = readFileSync(join(ROOT, 'supabase/schema.sql'), 'utf8')
// Twice: running it again is how changes are applied.
for (const run of ['first', 'second']) {
  try {
    await db.exec(schema)
  } catch (e) {
    console.log(`FAIL  schema.sql, ${run} run: ${e.message}${e.position ? ` at: ${schema.slice(e.position - 1, Number(e.position) + 160)}` : ''}`)
    process.exit(1)
  }
}

let failed = 0
let passed = 0
function check(name, ok, detail) {
  if (ok) return passed++
  failed++
  console.log(`FAIL  ${name}${detail === undefined ? '' : `\n      ${JSON.stringify(detail)}`}`)
}

const id = (n) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`
const ANNA = id(1), BO = id(2), CARL = id(3), LEON = id(4), DEE = id(5)
for (const [u, name] of [[ANNA, 'Anna'], [BO, 'Bo'], [CARL, 'Carl'], [LEON, 'Leon'], [DEE, null]]) {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [u, `secret-${u[0]}@example.test`])
  await db.query('insert into profiles (id, display_name, bodyweight, body_fat) values ($1, $2, 83.7, 19) on conflict (id) do update set display_name = $2, bodyweight = 83.7', [u, name])
}
await db.query('update profiles set is_coach = true where id = $1', [LEON])

// Runs one statement as a signed-in user (null: signed out). Throws on refusal.
async function as(user, sql, params = []) {
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}; select set_config('request.uid', '${user || ''}', false)`)
  try {
    return (await db.query(sql, params)).rows
  } finally {
    await db.exec(`reset role; select set_config('request.uid', '', false)`)
  }
}
const call = async (user, fn, ...args) => (await as(user, `select ${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as v`, args))[0].v
const refused = async (p) => { try { await p; return null } catch (e) { return e.message } }

// ---- Anna's private life -------------------------------------------------------
const day = (n) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - n); d.setUTCHours(12, 0, 0, 0); return d }
const iso = (n) => day(n).toISOString().slice(0, 10)
const secret = { note: 'PRIVATE-NOTE', completedAt: 1700000000123, rest: 120 }
const push = [
  { id: 'e1', name: 'Bench Press', kind: 'strength', note: 'PRIVATE-NOTE', programId: 'pp', laterality: 'both', sets: [
    { id: 's0', type: 'warmup', weight: '40', reps: '10', rir: '5', ...secret },
    { id: 's1', weight: '82.5', reps: '8', rir: '2', ...secret }, { id: 's2', weight: '80', reps: '9', rir: '1' }] },
  { id: 'e2', name: 'Pull-Up', kind: 'strength', bodyweight: true, sets: [{ id: 's3', added: '10', bw: 83.7, weight: 93.7, reps: '6', rir: '1' }] },
  // Marked bodyweight only on the exercise, and only on the set.
  { id: 'e3', name: 'Dip', kind: 'strength', bodyweight: true, sets: [{ id: 's4', weight: 83.7, reps: '12' }] },
  { id: 'e4', name: 'Chin-Up', kind: 'strength', sets: [{ id: 's5', bw: 83.7, weight: 83.7, reps: '9' }] },
  { id: 'e5', name: 'Lateral Raise', kind: 'strength', unilateral: true, sets: [{ id: 's6', left: { weight: '12', reps: '12', rir: '1' }, right: { weight: '14', reps: '11', rir: '0' } }] },
  { id: 'e6', name: 'Treadmill', kind: 'cardio', note: 'PRIVATE-NOTE', sets: [{ id: 's7', duration: '20', distance: '3.1', hr: 151, kcal: 288, speed: 9 }] },
]
const odd = [null, 'text', { name: 'Odd', sets: null }, { name: 'Odd set', sets: [{ weight: 'abc; drop table', reps: '' }, 5] }]
const log = (u, n, name, ex) => db.query('insert into sessions (user_id, date, name, exercises, started_at, ended_at, duration_ms) values ($1, $2, $3, $4, now(), now(), 3723000)', [u, day(n), name, JSON.stringify(ex)])
await log(ANNA, 0, 'Push', push)
await log(ANNA, 7, 'Push', [{ name: 'bench press', sets: [{ weight: '80', reps: '10' }] }])
await log(ANNA, 14, 'Odd', odd)
for (let i = 0; i < 10; i++) await log(ANNA, 40 + i, 'Old', [])
await log(CARL, 1, 'Carl private', push)
const split = { id: 'pp', name: 'Upper Lower', pointer: 0, schedule: 'rotating', lastAdvancedAt: day(3).getTime(), settings: { focus: ['PRIVATE-NOTE'] }, days: [
  { id: 'd1', kind: 'rest', name: 'Rest', note: 'PRIVATE-NOTE', exercises: [] },
  { id: 'd2', kind: 'train', name: 'Upper', note: 'PRIVATE-NOTE', exercises: [{ id: 'x', name: 'Bench Press', sets: 3, repRange: { low: 6, high: 8 }, note: 'PRIVATE-NOTE', rirTarget: { low: 1 } }] },
  { id: 'd3', kind: 'train', name: 'Lower', exercises: [] }] }
const setSplit = (p, u = ANNA) => db.query('insert into programs (user_id, data) values ($1, $2) on conflict (user_id) do update set data = $2', [u, JSON.stringify({ programs: [{ id: 'other', name: 'PRIVATE-OTHER', days: [] }, p], activeId: p.id })])
await setSplit(split)
await db.query(`insert into bodyweight_log (user_id, weight, unit, date) values ($1, 83.7, 'kg', now())`, [ANNA]).catch((e) => console.log('note:', e.message))

// Nothing private may appear in anything a friend can fetch.
const LEAKS = ['PRIVATE', '83.7', '93.7', 'secret-', 'example.test', 'rir', 'hr', 'kcal', '288', '151', '3723000', '1700000000123', 'started', 'programId', 'coach', 'body_fat', 'Carl']
// Random ids are left out: one can hold "288" by chance.
const UUID = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g
const leaks = (v, skip = []) => LEAKS.filter((w) => !skip.includes(w) && JSON.stringify(v ?? null).replace(UUID, '').includes(w))

// ---- Inviting ------------------------------------------------------------------
check('signed out can’t make a link', /permission denied/.test(await refused(call(null, 'friend_invite_create'))))
check('no nickname, no link', (await refused(call(DEE, 'friend_invite_create'))) === 'name_needed')
const { code } = await call(ANNA, 'friend_invite_create')
check('the code is long and random', /^[0-9a-f]{32}$/.test(code) && (await call(ANNA, 'friend_invite_create')).code !== code)
const seen = await call(null, 'friend_invite_info', code)
check('signed out sees only the name', seen.state === 'open' && seen.name === 'Anna' && Object.keys(seen).length === 2, seen)
check('a made-up code says nothing', JSON.stringify(await call(CARL, 'friend_invite_info', 'x')) === '{"state":"invalid"}')
check('nobody can list codes', (await as(BO, 'select * from friend_invites')).length === 0 && (await as(ANNA, 'select * from friend_invites')).length === 0)
check('your own link isn’t for you', (await call(ANNA, 'friend_invite_info', code)).state === 'self' && (await refused(call(ANNA, 'friend_invite_accept', code))) === 'invite_invalid')
check('accepting needs a nickname', (await refused(call(DEE, 'friend_invite_accept', code))) === 'name_needed')
check('accepting only asks', (await call(BO, 'friend_invite_accept', code)).status === 'pending')
check('a link works once', (await call(CARL, 'friend_invite_info', code)).state === 'used' && (await refused(call(CARL, 'friend_invite_accept', code))) === 'invite_invalid')
check('a used link stops naming its maker', (await call(CARL, 'friend_invite_info', code)).name === null)
const AB = (await call(ANNA, 'friends_list')).friends[0].id

// ---- Before the yes ------------------------------------------------------------
check('waiting shows nothing', (await call(BO, 'friends_list')).friends[0].status === 'waiting' && (await call(ANNA, 'friends_list')).friends[0].status === 'confirm')
check('the one who accepted can’t confirm', (await call(BO, 'friend_confirm', AB)) === false)
check('a stranger can’t confirm', (await call(CARL, 'friend_confirm', AB)) === false)
check('no goal yet', (await call(BO, 'friend_goal_ask', AB, 3, 3)) === false && (await call(ANNA, 'friend_goal_ask', AB, 3, 3)) === false)
check('no texting yet', (await refused(call(BO, 'friend_send', AB, 'hi'))) === 'not_friends')
check('no sharing yet', (await call(BO, 'friend_set_shares', AB, ['workouts'])) === false && (await call(BO, 'friend_workouts', AB)) === null)
// Even if a switch were somehow on before the yes, it opens nothing.
await db.query(`update friendships set inviter_shares = '{activity,workouts,records,split}' where id = $1`, [AB])
for (const f of ['friend_workouts', 'friend_records', 'friend_split']) check(`${f}: nothing before the yes`, (await call(BO, f, AB)) === null)
const early = (await call(BO, 'friends_list')).friends[0]
check('the list says nothing before the yes', early.activity === null && early.their_shares.length === 0, early)
await db.query(`update friendships set inviter_shares = '{}' where id = $1`, [AB])
check('news counts the request', (await call(ANNA, 'friends_news')).requests === 1 && (await call(BO, 'friends_news')).requests === 0)
check('Anna confirms', (await call(ANNA, 'friend_confirm', AB)) === true)

// ---- Friends, nothing shared ----------------------------------------------------
const reads = ['friend_workouts', 'friend_records', 'friend_split']
for (const f of reads) check(`${f}: off by default`, (await call(BO, f, AB)) === null)
check('nobody shares by default', (await call(BO, 'friends_list')).friends[0].activity === null)
for (const t of ['sessions', 'profiles', 'programs', 'bodyweight_log', 'injuries', 'day_annotations', 'exercise_notes', 'weekly_log', 'checkins']) {
  const col = t === 'profiles' ? 'id' : 'user_id'
  check(`a friend can’t read ${t}`, (await as(BO, `select * from ${t} where ${col} = $1`, [ANNA])).length === 0)
}
check('a friend can’t share for you', await (async () => {
  await call(BO, 'friend_set_shares', AB, ['activity', 'workouts', 'records', 'split'])
  return (await call(BO, 'friend_workouts', AB)) === null && (await call(ANNA, 'friend_workouts', AB)) !== null
})())
await call(BO, 'friend_set_shares', AB, [])
check('made-up switches are refused', !!(await refused(call(ANNA, 'friend_set_shares', AB, ['bodyweight']))))
check('no direct write to a friendship', (await as(BO, `update friendships set inviter_shares = '{workouts}' where id = $1 returning id`, [AB])).length === 0)
check('no friendship by hand', !!(await refused(as(CARL, 'insert into friendships (inviter_id, friend_id, status) values ($1, $2, $3)', [ANNA, CARL, 'active']))))

// ---- One switch at a time --------------------------------------------------------
const only = async (what, fn) => {
  await call(ANNA, 'friend_set_shares', AB, [what])
  const on = await call(BO, fn, AB)
  const rest = []
  for (const f of reads) if (f !== fn) rest.push(await call(BO, f, AB))
  check(`${what}: opens only itself`, on !== null && rest.every((v) => v === null), rest)
  check(`${what}: nothing private in it`, leaks(on).length === 0, leaks(on))
  return on
}
const workouts = await only('workouts', 'friend_workouts')
check('ten at a time, newest first', workouts.length === 10 && workouts[0].day === iso(0) && (await as(BO, 'select friend_workouts($1, 10) as v', [AB]))[0].v.length === 3)
const [bench, pull, dip, chin, raise, tread] = workouts[0].exercises
check('weights and reps', JSON.stringify(bench.sets) === '[{"reps":10,"type":"warmup","weight":40},{"reps":8,"weight":82.5},{"reps":9,"weight":80}]', bench.sets)
check('bodyweight stays out of pull-ups', JSON.stringify(pull.sets) === '[{"reps":6,"added":10}]', pull.sets)
check('…even when only half marked', JSON.stringify([dip.sets, chin.sets]) === '[[{"reps":12,"added":0}],[{"reps":9,"added":0}]]', [dip.sets, chin.sets])
check('left and right', JSON.stringify(raise.sets) === '[{"left":{"reps":12,"weight":12},"right":{"reps":11,"weight":14}}]', raise.sets)
check('cardio is time and distance', JSON.stringify(tread.sets) === '[{"distance":3.1,"duration":20}]', tread.sets)
check('broken rows don’t break it', workouts[2].name === 'Odd' && workouts[2].exercises.length === 2, workouts[2])

const records = await only('records', 'friend_records')
const rec = (n, one = false) => records.find((r) => r.name.toLowerCase() === n && r.one_side === one)
check('heaviest set, any spelling', rec('bench press').weight === 82.5 && rec('bench press').reps === 8 && records.filter((r) => /bench/i.test(r.name)).length === 1, records)
check('one-sided is its own record', rec('lateral raise', true)?.weight === 14 && !rec('lateral raise'))
check('bodyweight record is the added weight', rec('pull-up').weight === 10 && rec('pull-up').bodyweight === true)

const sp = await only('split', 'friend_split')
check('split and what’s next', sp.name === 'Upper Lower' && sp.days.length === 3 && sp.next.index === 1 && sp.next.day === iso(0), sp.next)
check('sets and reps of the split', JSON.stringify(sp.days[1].exercises) === '[{"name":"Bench Press","cardio":false,"sets":3,"low":6,"high":8}]', sp.days[1])
const nextOf = async (p) => { await setSplit({ ...split, ...p }); return (await call(BO, 'friend_split', AB)).next }
check('trained today: next is tomorrow', JSON.stringify(await nextOf({ pointer: 1, lastAdvancedAt: day(0).getTime() })) === JSON.stringify({ index: 1, day: iso(-1) }))
check('a training day waits', (await nextOf({ pointer: 1, lastAdvancedAt: day(9).getTime() })).index === 1)
check('never started', (await nextOf({ pointer: 2, lastAdvancedAt: null })).index === 2)
check('a fixed week follows the weekday', (await nextOf({ schedule: 'weekly', days: Array.from({ length: 7 }, (_, i) => ({ id: `w${i}`, kind: 'train', name: `W${i}` })) })).index === (new Date().getUTCDay() + 6) % 7)
// Workouts taking turns on fixed weekdays: the one that's up, on the next one.
const utcDay = (n) => (new Date(Date.now() + n * 86400000).getUTCDay() + 6) % 7
const turning = { schedule: 'rotating', pointer: 0, lastAdvancedAt: day(9).getTime(), days: [{ id: 'a', kind: 'train', name: 'A' }, { id: 'b', kind: 'train', name: 'B' }, { id: 'r', kind: 'rest', name: 'Rest' }] }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const midnight = (n) => { const d = day(n); d.setUTCHours(0, 0, 0, 0); return d.getTime() }
check('turns: a training day', same(await nextOf({ ...turning, weekdays: [utcDay(0), utcDay(3)] }), { index: 0, day: iso(0) }))
const allBut = (n) => [1, 2, 3, 4, 5, 6].map((k) => utcDay(n + k))
check('turns: a day off is its rest day', same(await nextOf({ ...turning, weekdays: allBut(0) }), { index: 2, day: iso(0) }))
check('turns: trained today, off tomorrow', same(await nextOf({ ...turning, pointer: 2, lastAdvancedAt: midnight(0), weekdays: allBut(1) }), { index: 2, day: iso(-1) }))
check('turns: trained today, on tomorrow', same(await nextOf({ ...turning, pointer: 1, lastAdvancedAt: midnight(0), weekdays: [utcDay(0), utcDay(1)] }), { index: 1, day: iso(-1) }))
check('turns: no rest day kept, the next workout', same(await nextOf({ ...turning, days: turning.days.slice(0, 2), weekdays: [utcDay(2)] }), { index: 0, day: iso(-2) }))
check('turns: today picked to rest', same(await nextOf({ ...turning, weekdays: [utcDay(0)], restedOn: [{ date: midnight(0), dayId: 'r' }] }), { index: 2, day: iso(0) }))
check('turns: a rest picked before says nothing', same(await nextOf({ ...turning, weekdays: [utcDay(0)], restedOn: [{ date: midnight(1), dayId: 'r' }] }), { index: 0, day: iso(0) }))
check('turns: a day off picked to train', same(await nextOf({ ...turning, weekdays: [utcDay(2)], trainToday: midnight(0) }), { index: 0, day: iso(0) }))
check('turns: the day off’s cardio done', same(await nextOf({ ...turning, weekdays: [utcDay(1)], advances: [{ date: midnight(0), dayId: 'r' }] }), { index: 0, day: iso(-1) }))
check('turns: a phone ahead of UTC', same(await nextOf({ ...turning, pointer: 2, lastAdvancedAt: midnight(0) - 3 * 3600000, weekdays: [utcDay(0), utcDay(1)] }), { index: 0, day: iso(-1) }))
check('turns: a phone behind UTC', same(await nextOf({ ...turning, pointer: 2, lastAdvancedAt: midnight(0) + 8 * 3600000, weekdays: [utcDay(0), utcDay(1)] }), { index: 0, day: iso(-1) }))
// Six workouts, Mon Tue Thu Fri: the app and the server name the same day.
{
  const { createServer } = await import('vite')
  const app = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' })
  const P = await app.ssrLoadModule('/src/lib/program.js')
  const kinds = [['A'], ['B'], ['r1', 1], ['C'], ['D'], ['r2', 1], ['r3', 1], ['E'], ['F']]
  const days = kinds.map(([id, rest]) => ({ id, kind: rest ? 'rest' : 'train', name: id, exercises: [] }))
  const local = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return d.getTime() }
  const localIso = (n) => { const d = new Date(local(n) + 12 * 3600000); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-') }
  const off = []
  for (const weekdays of [[0, 1, 3, 4], [5, 6], [2], [0, 1, 2, 3, 4, 5, 6], [1, 3, 5]]) {
    for (const pointer of [0, 2, 5, 8]) for (const last of [null, 0, 1, 4]) for (const more of [{}, { restedOn: [{ date: local(0), dayId: 'r2' }] }, { trainToday: local(0) }, { advances: [{ date: local(0), dayId: 'r1' }] }]) {
      const p = { id: 'p1', schedule: 'rotating', weekdays, pointer, lastAdvancedAt: last == null ? null : local(last), days, ...more }
      const want = P.upNextDay(p)
      await setSplit({ ...split, ...p, id: split.id })
      const got = (await as(BO, 'select friend_split($1, $2) as v', [AB, localIso(0)]))[0].v
      if (got.next.index !== days.indexOf(want.day) || (got.next.day === localIso(0)) !== want.today) off.push([weekdays, pointer, last, Object.keys(more), got.next, want])
    }
  }
  check('turns: the server names the same day as the app', !off.length, off.slice(0, 3))
  await app.close()
}
await setSplit({ ...split, coach: { updatedAt: 1 } })
check('a coach’s split is hidden', JSON.stringify(await call(BO, 'friend_split', AB)) === '{"hidden":true}')
await setSplit(split)
await db.query(`insert into coach_programs (id, coach_id, client_id, data) values ('pp', $1, $2, '{}')`, [LEON, ANNA])
check('…also with its stamp removed', JSON.stringify(await call(BO, 'friend_split', AB)) === '{"hidden":true}')
await db.query('delete from coach_programs')

await call(ANNA, 'friend_set_shares', AB, ['activity'])
const act = (await call(BO, 'friends_list')).friends[0]
check('activity: last day and streak', act.activity.last_day === iso(0) && act.activity.streak === 3, act.activity)
check('activity: nothing private', leaks(act).length === 0, leaks(act))
check('activity opens nothing else', (await call(BO, 'friend_workouts', AB)) === null)
check('switching off is instant', (await call(ANNA, 'friend_set_shares', AB, [])) && (await call(BO, 'friends_list')).friends[0].activity === null)

// ---- What's next, for the list -----------------------------------------------------
await call(ANNA, 'friend_set_shares', AB, ['split'])
const listed = async (u) => (await call(u, 'friends_list')).friends[0]
check('next day in the list', JSON.stringify((await listed(BO)).next) === JSON.stringify({ name: 'Upper', rest: false, day: iso(0) }), (await listed(BO)).next)
check('…only that way round', (await listed(ANNA)).next === null)
// Whatever a friend's app saves, the other person's page has to open.
await call(ANNA, 'friend_set_shares', AB, ['split', 'activity'])
const broke = []
for (const p of [{ pointer: '999999999999999' }, { pointer: 1e300 }, { pointer: -5 }, { pointer: 1.7 }, { pointer: {} }, { lastAdvancedAt: 99999999999999 }, { lastAdvancedAt: '000000000000' },
  { days: [null] }, { days: [5, 'x'] }, { days: [{ name: { a: 1 } }] }, { days: {} }, { days: Array(7).fill([]) }, { schedule: {} }, { weekdays: {} }, { weekdays: ['x', null, 9, 1.5, {}] }, { weekdays: [2], days: [{ kind: 'rest' }] },
  { weekdays: [2], restedOn: [null, 5, { date: 'x' }], advances: [null, 'x', { date: 1 }], trainToday: {} }, { weekdays: [2], restedOn: {}, advances: 7 }]) {
  await setSplit({ ...split, ...p })
  const e = await refused(listed(BO))
  if (e) broke.push([p, e])
}
for (const date of ['infinity', '-infinity', '0001-01-01', '290000-01-01']) {
  await db.query(`insert into sessions (id, user_id, date, exercises) values ('99999999-0000-4000-8000-000000000008', $1, $2, '[]')`, [ANNA, date])
  const e = await refused(listed(BO))
  if (e) broke.push([date, e])
  await db.query(`delete from sessions where id = '99999999-0000-4000-8000-000000000008'`)
}
check('odd data never takes the friends page down', broke.length === 0, broke)
await call(ANNA, 'friend_set_shares', AB, ['split'])
await setSplit({ ...split, coach: { updatedAt: 1 } })
check('…never from a coach’s split', (await listed(BO)).next === null)
await setSplit(split)
await call(ANNA, 'friend_set_shares', AB, [])
check('…off with the switch', (await listed(BO)).next === null)

// ---- The weekly goal -----------------------------------------------------------------
// Anna trained today (and 7 and 14 days ago); everything else is still switched off.
check('no goal to begin with', (await listed(ANNA)).goal === null)
for (const bad of [[0, 3], [3, 8], [null, 3]]) check(`a goal of ${bad} is refused`, (await refused(call(ANNA, 'friend_goal_ask', AB, ...bad))) === 'bad_goal')
check('a stranger can’t ask', (await call(CARL, 'friend_goal_ask', AB, 3, 3)) === false)
check('Anna asks', (await call(ANNA, 'friend_goal_ask', AB, 1, 2)) === true)
check('asking shows no counts yet', JSON.stringify((await listed(BO)).goal) === '{"state":"asked","mine":2,"theirs":1,"my_days":null,"their_days":null,"weeks":0}', (await listed(BO)).goal)
check('…to the asker either', (await listed(ANNA)).goal.state === 'sent' && (await listed(ANNA)).goal.their_days === null)
check('it’s news for Bo only', (await call(BO, 'friends_news')).requests === 1 && (await call(ANNA, 'friends_news')).requests === 0)
check('you can’t accept your own', (await call(ANNA, 'friend_goal_accept', AB, 1, 2)) === false)
check('a stranger can’t accept', (await call(CARL, 'friend_goal_accept', AB, 2, 1)) === false)
check('no asking over a question', (await call(BO, 'friend_goal_ask', AB, 7, 7)) === false)
check('only the numbers shown can be accepted', (await call(BO, 'friend_goal_accept', AB, 1, 2)) === false && (await call(BO, 'friend_goal_accept', AB, 2, 7)) === false)
check('declining clears it', (await call(BO, 'friend_goal_stop', AB), (await listed(ANNA)).goal === null && (await call(BO, 'friends_news')).requests === 0))
await call(ANNA, 'friend_goal_ask', AB, 1, 2)
check('Bo accepts', (await call(BO, 'friend_goal_accept', AB, 2, 1)) === true && (await call(BO, 'friends_news')).requests === 0)
check('no writing a goal by hand', (await as(BO, 'update friendships set friend_goal = 1 where id = $1 returning id', [AB])).length === 0)
check('no asking over a goal', (await call(ANNA, 'friend_goal_ask', AB, 1, 1)) === false && (await call(BO, 'friend_goal_accept', AB, 2, 1)) === false)
const goalNow = await listed(BO)
check('counts this week, with every switch off', JSON.stringify(goalNow.goal) === '{"state":"on","mine":2,"theirs":1,"my_days":0,"their_days":1,"weeks":0}', goalNow.goal)
check('…and opens nothing else', goalNow.activity === null && goalNow.next === null && (await call(BO, 'friend_workouts', AB)) === null && (await as(BO, 'select * from sessions where user_id = $1', [ANNA])).length === 0)
check('…nothing private in it', leaks(goalNow).length === 0, leaks(goalNow))
await log(ANNA, 0, 'Second today', [])
check('two in one day count once', (await listed(BO)).goal.their_days === 1)
await db.query(`delete from sessions where name = 'Second today'`)

// Weeks in a row, on fixed dates so the weekday of the run doesn't matter.
const weekday = (new Date().getUTCDay() + 6) % 7 // days since Monday
await db.query('update friendships set goal_week = $1, inviter_goal = 1, friend_goal = 1 where id = $2', [iso(weekday + 7), AB])
check('last week missed by Bo: none', (await listed(ANNA)).goal.weeks === 0)
await log(BO, 7, 'Bo', [])
check('both made last week', (await listed(ANNA)).goal.weeks === 1 && (await listed(BO)).goal.weeks === 1)
await log(BO, 14, 'Bo', [])
check('weeks before the goal don’t count', (await listed(ANNA)).goal.weeks === 1)
await db.query('update friendships set goal_week = $1 where id = $2', [iso(weekday + 14), AB])
check('two in a row', (await listed(ANNA)).goal.weeks === 2)
await log(BO, 0, 'Bo', [])
check('this week counts once you both made it', (await listed(ANNA)).goal.weeks === 3)
await db.query(`delete from sessions where user_id = $1 and (date at time zone 'UTC')::date = $2`, [BO, iso(7)])
check('a missed week starts it over', (await listed(ANNA)).goal.weeks === 1, (await listed(ANNA)).goal)
check('either side can stop', (await call(CARL, 'friend_goal_stop', AB), (await listed(ANNA)).goal !== null) && (await call(BO, 'friend_goal_stop', AB), (await listed(ANNA)).goal === null))
await db.query('delete from sessions where user_id = $1', [BO])

// ---- The weekly cardio goal ----------------------------------------------------------
// Anna walked 20 minutes today; every switch is still off.
check('no cardio goal to begin with', (await listed(ANNA)).cardio === null)
for (const bad of [[4, 90], [90, 601], [null, 90]]) check(`a cardio goal of ${bad} is refused`, (await refused(call(ANNA, 'friend_cardio_ask', AB, ...bad))) === 'bad_goal')
check('cardio: a stranger can’t ask', (await call(CARL, 'friend_cardio_ask', AB, 60, 60)) === false)
check('cardio: Anna asks', (await call(ANNA, 'friend_cardio_ask', AB, 15, 90)) === true)
check('cardio: asking shows no minutes yet', JSON.stringify((await listed(BO)).cardio) === '{"state":"asked","mine":90,"theirs":15,"my_minutes":null,"their_minutes":null,"weeks":0}', (await listed(BO)).cardio)
check('cardio: news for Bo only', (await call(BO, 'friends_news')).requests === 1 && (await call(ANNA, 'friends_news')).requests === 0)
await call(ANNA, 'friend_goal_ask', AB, 3, 3)
check('both goals can be asked at once', (await call(BO, 'friends_news')).requests === 2 && (await listed(BO)).goal.state === 'asked')
await call(ANNA, 'friend_goal_stop', AB)
check('stopping one leaves the other', (await listed(BO)).goal === null && (await listed(BO)).cardio.state === 'asked')
check('cardio: not your own, not a stranger, not other numbers', (await call(ANNA, 'friend_cardio_accept', AB, 15, 90)) === false && (await call(CARL, 'friend_cardio_accept', AB, 90, 15)) === false && (await call(BO, 'friend_cardio_accept', AB, 90, 20)) === false)
check('cardio: no asking over a question', (await call(BO, 'friend_cardio_ask', AB, 60, 60)) === false)
check('cardio: Bo accepts', (await call(BO, 'friend_cardio_accept', AB, 90, 15)) === true && (await call(BO, 'friends_news')).requests === 0)
check('cardio: no writing it by hand', (await as(BO, 'update friendships set friend_cardio = 5 where id = $1 returning id', [AB])).length === 0)
const cardioNow = await listed(BO)
check('cardio: minutes this week, with every switch off', JSON.stringify(cardioNow.cardio) === '{"state":"on","mine":90,"theirs":15,"my_minutes":0,"their_minutes":20,"weeks":0}', cardioNow.cardio)
check('cardio: …and opens nothing else', cardioNow.activity === null && cardioNow.goal === null && (await call(BO, 'friend_workouts', AB)) === null && (await as(BO, 'select * from sessions where user_id = $1', [ANNA])).length === 0)
check('cardio: …no calories, heart rate or weight in it', leaks(cardioNow).length === 0, leaks(cardioNow))
const walk = (...d) => [null, { kind: 'cardio', sets: null }, { kind: 'strength', sets: [{ duration: '500' }] }, { kind: 'cardio', name: 'Walk', sets: d.map((duration) => ({ duration, kcal: 288 })) }]
await log(BO, 0, 'Bo', walk('45.5', '44.6', '', 'abc', -10, null))
check('cardio: intervals add up, junk and lifting don’t count', (await listed(ANNA)).cardio.their_minutes === 90, (await listed(ANNA)).cardio)
await db.query(`insert into sessions (id, user_id, date, exercises) values ('99999999-0000-4000-8000-000000000009', $1, now(), $2)`, [BO, JSON.stringify([walk(...Array(3000).fill('999999'))[3]])])
const flooded = await refused(listed(ANNA))
check('cardio: absurd minutes don’t take the friends page down', flooded === null && (await listed(ANNA)).cardio.their_minutes === 100000, flooded)
await db.query(`delete from sessions where id = '99999999-0000-4000-8000-000000000009'`)
check('cardio: this week counts once you both made it', (await listed(ANNA)).cardio.weeks === 1)
await db.query('update friendships set cardio_week = $1 where id = $2', [iso(weekday + 14), AB])
await log(BO, 14, 'Bo', walk('90'))
await log(ANNA, 14, 'Walk', walk('15'))
check('cardio: a missed week starts it over', (await listed(ANNA)).cardio.weeks === 1)
await log(BO, 7, 'Bo', walk('90'))
await log(ANNA, 7, 'Walk', walk('15'))
check('cardio: three in a row, for both', (await listed(ANNA)).cardio.weeks === 3 && (await listed(BO)).cardio.weeks === 3)
check('cardio: either side can stop, a stranger can’t', (await call(CARL, 'friend_cardio_stop', AB), (await listed(ANNA)).cardio !== null) && (await call(BO, 'friend_cardio_stop', AB), (await listed(ANNA)).cardio === null))
await db.query('delete from sessions where user_id = $1', [BO])
await db.query(`delete from sessions where name = 'Walk'`)

// ---- Strangers, the coach, signed out --------------------------------------------
await call(ANNA, 'friend_set_shares', AB, ['activity', 'workouts', 'records', 'split'])
await call(BO, 'friend_send', AB, '  See you at 6?  ')
for (const [who, u] of [['a stranger', CARL], ['the coach', LEON]]) {
  for (const f of reads) check(`${who}: ${f} says no`, (await call(u, f, AB)) === null)
  check(`${who} sees no friendship or message`, (await as(u, 'select * from friendships')).length === 0 && (await as(u, 'select * from friend_messages')).length === 0)
  check(`${who} can’t text, block, remove or report`, (await refused(call(u, 'friend_send', AB, 'x'))) === 'not_friends' && (await call(u, 'friend_block', AB)) === false && (await call(u, 'friend_report', AB, 'spam')) === false && (await call(u, 'friend_remove', AB), (await call(ANNA, 'friends_list')).friends.length === 1))
}
for (const f of [...reads, 'friend_read', 'friend_remove', 'friend_goal_stop', 'friend_cardio_stop']) check(`signed out: ${f} refused`, /permission denied/.test(await refused(call(null, f, AB))))
for (const [f, args] of [['friend_name', [ANNA]], ['friend_sharing', [AB, 'workouts']], ['friend_activity_of', [ANNA, iso(0)]], ['friend_goal_of', [AB, iso(0)]], ['friend_cardio_of', [AB, iso(0)]], ['friend_cardio_minutes', ['[]']], ['friend_next', [AB, iso(0)]]]) {
  check(`${f} can’t be called directly`, /permission denied/.test(await refused(call(BO, f, ...args))))
}
// A coach sees their client's training, but not through friends, nor their friends.
await db.query(`insert into coach_links (coach_id, client_id, card_id, code, status) values ($1, $2, 'c', 'c', 'active')`, [LEON, ANNA])
check('Anna’s coach still sees her log', (await as(LEON, 'select * from sessions where user_id = $1', [ANNA])).length === 13)
check('…but no friends or chats', (await as(LEON, 'select * from friendships')).length === 0 && (await as(LEON, 'select * from friend_messages')).length === 0)
check('being her friend gives Bo no coach access', (await as(BO, 'select is_coach_of($1) as v', [ANNA]))[0].v === false && (await as(BO, 'select * from coach_links')).length === 0 && (await as(BO, 'select * from messages')).length === 0)

// ---- Texting ----------------------------------------------------------------------
const [m] = await as(ANNA, 'select * from friend_messages')
check('the message arrives, trimmed', m.body === 'See you at 6?' && (await call(ANNA, 'friends_news')).unread === 1)
check('the sender can’t mark it read', (await call(BO, 'friend_read', AB), (await as(BO, 'select read_at from friend_messages'))[0].read_at === null))
check('reading it clears the count', (await call(ANNA, 'friend_read', AB), (await call(ANNA, 'friends_news')).unread === 0))
check('no writing as someone else', !!(await refused(as(BO, 'insert into friend_messages (friendship_id, sender_id, body) values ($1, $2, $3)', [AB, ANNA, 'forged']))))
check('no editing', (await as(BO, `update friend_messages set body = 'x' returning id`)).length === 0)
check('no deleting theirs', (await as(ANNA, 'delete from friend_messages where id = $1 returning id', [m.id])).length === 0)
check('empty and huge are refused', !!(await refused(call(BO, 'friend_send', AB, '   '))) && !!(await refused(call(BO, 'friend_send', AB, 'x'.repeat(2001)))))
// Replies and reactions.
const msg = async (mid, u = ANNA) => (await as(u, 'select * from friend_messages where id = $1', [mid]))[0]
await call(ANNA, 'friend_send', AB, 'Yes!', m.id)
const reply = (await as(BO, `select * from friend_messages where body = 'Yes!'`))[0]
check('a reply points at its message', reply.reply_to === m.id && m.reply_to === null)
check('a message starts with no reactions', JSON.stringify(m.reactions) === '[]')
const other = (await db.query(`with f as (insert into friendships (inviter_id, friend_id, status) values ($1, $2, 'active') returning id)
  insert into friend_messages (friendship_id, sender_id, body) select id, $1, 'CARL-SAID' from f returning id, friendship_id`, [CARL, LEON])).rows[0]
await call(BO, 'friend_send', AB, 'sneaky', other.id)
check('…never at one in another chat', (await as(BO, `select * from friend_messages where body = 'sneaky'`))[0].reply_to === null)
check('Anna reacts, and Bo sees it', (await call(ANNA, 'friend_react', m.id, '🔥')) === true && JSON.stringify((await msg(m.id, BO)).reactions) === JSON.stringify([{ emoji: '🔥', user_id: ANNA }]))
await call(BO, 'friend_react', m.id, '👍')
await call(ANNA, 'friend_react', m.id, '😂')
check('one each, the newest counts', (await msg(m.id)).reactions.map((r) => `${r.user_id === ANNA ? 'A' : 'B'}${r.emoji}`).sort().join() === 'A😂,B👍', (await msg(m.id)).reactions)
await call(ANNA, 'friend_react', m.id, null)
check('taking yours off leaves theirs', (await msg(m.id)).reactions.length === 1 && (await msg(m.id)).reactions[0].user_id === BO)
check('a reaction can’t carry text', (await refused(call(BO, 'friend_react', m.id, 'you idiot'))) === 'bad_reaction')
const REACTIONS = JSON.parse(readFileSync(join(ROOT, 'src/lib/messages.js'), 'utf8').match(/export const REACTIONS = (\[.*?\])/)[1].replaceAll("'", '"'))
check('every reaction in the app is allowed', (await Promise.all(REACTIONS.map((e) => refused(call(BO, 'friend_react', m.id, e))))).every((e) => e === null))
check('it changes nothing else', (({ body, read_at, sender_id }) => body === m.body && !!read_at && sender_id === BO)(await msg(m.id)))
check('no reacting in someone else’s chat', (await call(CARL, 'friend_react', m.id, '🔥')) === false && (await call(BO, 'friend_react', other.id, '🔥')) === false)
check('signed out: friend_react refused', /permission denied/.test(await refused(call(null, 'friend_react', m.id, '🔥'))))
await as(BO, 'update friend_messages set reactions = $1 returning id', ['[]'])
check('no writing reactions directly', (await msg(m.id)).reactions.length === 1)
await db.query('delete from friendships where id = $1', [other.friendship_id])
check('deleting your own', (await as(BO, 'delete from friend_messages where id = $1 returning id', [m.id])).length === 1)
check('the reply stays, without it', (await msg(reply.id)).reply_to === null)
await db.query('delete from send_log')
for (let i = 0; i < 30; i++) await call(BO, 'friend_send', AB, `x${i}`)
await as(BO, 'delete from friend_messages where sender_id = $1', [BO])
check('deleting them makes no room', (await refused(call(BO, 'friend_send', AB, 'one more'))) === 'too_fast')
await db.query('delete from send_log')
for (let i = 0; i < 29; i++) await call(BO, 'friend_send', AB, `m${i}`)
await call(BO, 'friend_send', AB, 'last')
check('flooding is stopped', (await refused(call(BO, 'friend_send', AB, 'one more'))) === 'too_fast')
await call(ANNA, 'friend_send', AB, 'ANNA-SAID')

// ---- Report, block, remove ----------------------------------------------------------
check('a report needs a listed reason', !!(await refused(call(ANNA, 'friend_report', AB, 'x'))))
check('Anna reports Bo', (await call(ANNA, 'friend_report', AB, 'harassment', 'note')) === true)
const [rep] = (await db.query('select * from friend_reports')).rows
check('the report keeps his last 20, not hers', rep.reported_id === BO && rep.messages.length === 20 && rep.messages.at(-1).body === 'last' && !JSON.stringify(rep.messages).includes('ANNA-SAID'))
check('nobody can read reports in the app', (await as(ANNA, 'select * from friend_reports')).length === 0 && (await as(BO, 'select * from friend_reports')).length === 0 && (await as(LEON, 'select * from friend_reports')).length === 0)
check('it also blocks: all gone at once', (await call(BO, 'friends_list')).friends.length === 0 && (await call(BO, 'friend_workouts', AB)) === null && (await as(BO, 'select * from friend_messages')).length === 0 && (await db.query('select * from friend_messages')).rows.length === 0)
check('the blocked person isn’t told', (await call(BO, 'friends_list')).blocked.length === 0 && (await as(BO, 'select * from friend_blocks')).length === 0)
const again = (await call(ANNA, 'friend_invite_create')).code
const back = (await call(BO, 'friend_invite_create')).code
check('blocked both ways', (await call(BO, 'friend_invite_info', again)).state === 'invalid' && (await refused(call(BO, 'friend_invite_accept', again))) === 'invite_invalid' && (await refused(call(ANNA, 'friend_invite_accept', back))) === 'invite_invalid')
check('only Anna can unblock', (await call(BO, 'friend_unblock', BO), (await call(ANNA, 'friends_list')).blocked.length === 1))
await call(ANNA, 'friend_unblock', BO)
check('unblocked: starts from nothing', (await call(BO, 'friend_invite_accept', again)).status === 'pending')
check('both said yes: active at once', (await call(ANNA, 'friend_invite_accept', back)).status === 'active')
const two = (await call(ANNA, 'friends_list')).friends[0]
check('nothing shared from before', two.my_shares.length === 0 && two.their_shares.length === 0 && two.last === null && two.goal === null)
await db.query('delete from send_log')
await call(BO, 'friend_send', two.id, 'NASTY')
await call(ANNA, 'friend_send', two.id, 'ANNA-SAID')
await call(BO, 'friend_remove', two.id)
check('removing ends it for both', (await call(ANNA, 'friends_list')).friends.length === 0)
const past = async (u) => (await call(u, 'friends_list')).past
check('both still see who it was', (await past(ANNA)).length === 1 && (await past(ANNA))[0].id === two.id && (await past(BO)).length === 1)
check('…and nothing more than a name', Object.keys((await past(ANNA))[0]).join() === 'id,name' && (await as(ANNA, 'select * from friend_ended')).length === 0 && (await as(BO, 'select * from friend_ended')).length === 0)
check('a stranger can’t use it', (await call(LEON, 'friend_block', two.id)) === false && (await call(LEON, 'friend_report', two.id, 'spam')) === false)
check('it opens nothing', (await call(ANNA, 'friend_workouts', two.id)) === null && (await refused(call(ANNA, 'friend_send', two.id, 'x'))) === 'not_friends')
check('the inside parts can’t be called', (await Promise.all(['friend_end', 'friend_other'].map((f) => refused(call(ANNA, f, two.id))))).every((e) => /permission denied/.test(e)))
check('removed first, she can still report him', (await call(ANNA, 'friend_report', two.id, 'harassment')) === true)
const after = (await db.query('select * from friend_reports order by created_at desc limit 1')).rows[0]
check('…with what he wrote, not what she did', after.reported_id === BO && after.messages.length === 1 && after.messages[0].body === 'NASTY')
check('…and he’s blocked', (await call(ANNA, 'friends_list')).blocked.length === 1 && (await past(ANNA)).length === 0)
check('he can still report her, and isn’t told', (await past(BO)).length === 1 && (await call(BO, 'friends_list')).blocked.length === 0)
await call(ANNA, 'friend_unblock', BO)
const connect = async () => {
  const f = await call(BO, 'friend_invite_accept', (await call(ANNA, 'friend_invite_create')).code)
  await call(ANNA, 'friend_confirm', f.id)
  return f.id
}
const three = await connect()
check('friends again: off the list', (await past(BO)).length === 0 && (await past(ANNA)).length === 0)
check('the old one still blocks the person', (await call(BO, 'friend_block', two.id)) === true && (await call(ANNA, 'friends_list')).friends.length === 0 && (await call(BO, 'friends_list')).blocked.length === 1)
check('blocked first, she can still report him', (await past(ANNA))[0].id === three && (await call(ANNA, 'friend_report', three, 'other')) === true)
await call(ANNA, 'friend_unblock', BO)
await call(BO, 'friend_unblock', ANNA)
const four = await connect()
await call(BO, 'friend_remove', four)
await db.query(`update friend_ended set ended_at = now() - interval '31 days'`)
check('over after 30 days', (await past(ANNA)).length === 0 && (await call(ANNA, 'friend_block', four)) === false)
const asked = await call(BO, 'friend_invite_accept', (await call(ANNA, 'friend_invite_create')).code)
await call(ANNA, 'friend_remove', asked.id)
check('a declined request leaves nothing', (await past(BO)).length === 0 && (await db.query('select * from friend_ended')).rows.length === 0)
await call(BO, 'friend_remove', await connect())

// ---- Odds and ends --------------------------------------------------------------------
const old = (await call(ANNA, 'friend_invite_create')).code
await db.query(`update friend_invites set expires_at = now() - interval '1 minute' where code = $1`, [old])
check('links expire', (await call(BO, 'friend_invite_info', old)).state === 'expired' && (await refused(call(BO, 'friend_invite_accept', old))) === 'invite_invalid')
const off = (await call(ANNA, 'friend_invite_create')).code
await call(ANNA, 'friend_invites_cancel')
check('links can be switched off', (await call(BO, 'friend_invite_info', off)).state === 'invalid')
for (let i = 0; i < 25; i++) await call(ANNA, 'friend_invite_create')
check('at most 20 open links', (await call(ANNA, 'friends_list')).open_invites === 20)
await call(BO, 'friend_invite_accept', (await call(ANNA, 'friend_invite_create')).code)
await db.query('delete from auth.users where id = $1', [ANNA])
const left = await Promise.all(['friend_invites', 'friendships', 'friend_messages', 'friend_blocks', 'friend_reports', 'friend_ended', 'send_log'].map(async (t) => (await db.query(`select * from ${t} where to_jsonb(${t})::text like '%${ANNA}%'`)).rows.length))
check('deleting an account takes all of it', left.every((n) => n === 0), left)

console.log(`${passed} passed${failed ? `, ${failed} failed` : ''}`)
process.exit(failed ? 1 : 0)
