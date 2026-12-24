// Checks the limits in supabase/schema.sql (nicknames, 2n, shared_lifts) in a
// real Postgres: runs the whole schema twice, then tries to get past each rule.
// Also checks the app's nickname rules say the same as the database's.
//
//   npm install --no-save @electric-sql/pglite   (once; not a project dependency)
//   node scripts/test-limits-sql.mjs
//
// In memory only: it never talks to Supabase. Exits 1 if a check failed.
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { SUPABASE_STUB } from './supabase-stub.mjs'
import { validateNickname, nicknameError } from '../src/lib/nickname.js'

const from = process.env.PGLITE ? pathToFileURL(join(process.env.PGLITE, 'node_modules/@electric-sql/pglite/dist/index.js')).href : '@electric-sql/pglite'
const { PGlite } = await import(from)
const db = new PGlite()
await db.exec(SUPABASE_STUB)
const schema = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../supabase/schema.sql'), 'utf8')
for (const run of ['first', 'second']) {
  try { await db.exec(schema) } catch (e) {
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
const LEON = id(1), ANNA = id(2), BO = id(3), CARL = id(4)
for (const u of [LEON, ANNA, BO, CARL]) await db.query('insert into auth.users (id, email) values ($1, $2)', [u, `${u[0]}@example.test`])
await db.query('update profiles set is_coach = true where id = $1', [LEON])
for (const c of [ANNA, BO]) await db.query(`insert into coach_links (coach_id, client_id, status, card_id, code) values ($1, $2, 'active', $3, $3)`, [LEON, c, `card-${c[0]}`])

async function as(user, sql, params = [], topic = '') {
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}; select set_config('request.uid', '${user || ''}', false), set_config('realtime.topic', '${topic}', false)`)
  try { return (await db.query(sql, params)).rows } finally {
    await db.exec(`reset role; select set_config('request.uid', '', false), set_config('realtime.topic', '', false)`)
  }
}
const refused = async (p) => { try { await p; return null } catch (e) { return e.message } }
const times = async (n, fn) => { let ok = 0; let why = null; for (let i = 0; i < n; i++) { const r = await refused(fn(i)); if (r) why = r; else ok++ } return { ok, why } }

// ---- Nicknames ------------------------------------------------------------------
const name = (u, v) => refused(as(u, 'insert into profiles (id, display_name) values ($1, $2) on conflict (id) do update set display_name = excluded.display_name', [u, v]))
const nameOf = async (u) => (await db.query('select display_name from profiles where id = $1', [u])).rows[0].display_name
check('a normal name saves', (await name(ANNA, 'Anna')) === null && (await nameOf(ANNA)) === 'Anna')
check('spaces are tidied', (await name(ANNA, '  Anna   K ')) === null && (await nameOf(ANNA)) === 'Anna K')
check('a line break becomes a space', (await name(ANNA, 'Anna\nK')) === null && (await nameOf(ANNA)) === 'Anna K' && validateNickname('Anna\nK').value === 'Anna K')
check('too long', (await name(ANNA, 'x'.repeat(21))) === 'nickname_long')
check('too short', (await name(ANNA, 'x')) === 'nickname_short')
check('a client can’t be Leon', (await name(ANNA, 'Leon')) === 'nickname_reserved')
check('the coach can', (await name(LEON, 'Leon')) === null)
check('a plain update is checked too', (await refused(as(ANNA, 'update profiles set display_name = $2 where id = $1', [ANNA, '<b>hi</b>']))) === 'nickname_characters')
check('a turned-down name changes nothing', (await nameOf(ANNA)) === 'Anna K')
check('clearing it works', (await name(ANNA, '')) === null && (await nameOf(ANNA)) === null)
await db.query('update profiles set display_name = $2 where id = $1', [BO, 'A name from before the rule <3'])
check('an old name doesn’t block the rest', (await refused(as(BO, 'insert into profiles (id, display_name, bodyweight) values ($1, $2, 80) on conflict (id) do update set display_name = excluded.display_name, bodyweight = excluded.bodyweight', [BO, 'A name from before the rule <3']))) === null)
check('the app explains it', !!nicknameError({ message: 'nickname_reserved' }) && nicknameError({ message: 'network' }) === null)

// The app and the database agree. The app may be stricter about odd characters,
// never the other way round: that would be an error nobody can explain.
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/lib/nickname.js'), 'utf8')
const list = (n) => [...new RegExp(`const ${n} = \\[(.*?)\\]`, 's').exec(src)[1].matchAll(/'([a-z]+)'/g)].map((m) => m[1])
const words = [...list('SUBSTRING_BLOCK'), ...list('WORD_BLOCK')]
const leet = (w) => w.replace(/o/g, '0').replace(/i/g, '1').replace(/e/g, '3').replace(/a/g, '4').replace(/s/g, '5')
const names = [
  ...words, ...words.map(leet), ...words.map((w) => w.split('').join('.')), ...words.map((w) => `x${w}x`), ...words.map((w) => `Al ${w}`),
  'Leon', 'LEON', 'Lеon', 'Léon', 'L3on', 'l e o n', 'Coach Leon', 'Leon Coach', 'leonlifts', 'Leon K', 'Leona', 'Leonard', 'Napoleon', 'Real Leon', 'Ｌeon',
  'Anna', "O'Brien", 'Jean-Luc', 'J. R.', 'Zoë', 'Øyvind', 'Müller', 'هانی', 'محمد', 'Дмитрий', 'Ελένη', '李小龙', '田中', '김민수', 'user_99', '1234', 'Bo', 'B', '', 'x'.repeat(20), 'x'.repeat(21),
  'a<b', 'a&b', 'a@b.c', 'a/b', 'a\u200bb', 'a\u202eb', 'ㅤㅤ', '😀😀', 'a"b', 'Cassandra', 'Dickson', 'Scunthorpe', 'Assad',
].filter((n) => n.trim().length)
const db1 = (await db.query('select n, nickname_problem(n) p from unnest($1::text[]) n', [names])).rows
const app = (n) => { const r = validateNickname(n); return r.ok ? null : r.error }
const wrong = db1.filter(({ n, p }) => {
  const a = app(n)
  if (n.length > 20 || n.trim().length < 2) return !a || !p
  if (p) return a !== nicknameError({ message: `nickname_${p}` }) && !(p === 'characters' && a)
  return a !== null && a !== nicknameError({ message: 'nickname_characters' })
})
check('app and database agree on names', wrong.length === 0, wrong.map((w) => [w.n, w.p, app(w.n)]).slice(0, 15))
check('everyday names pass both', ['Anna', "O'Brien", 'Zoë', 'هانی', 'Дмитрий', '李小龙', '김민수', 'Leon K', 'Leona', 'Dickson'].every((n) => !app(n) && !db1.find((x) => x.n === n).p), ['Anna', "O'Brien", 'Zoë', 'هانی', 'Дмитрий', '李小龙', '김민수', 'Leon K', 'Leona', 'Dickson'].filter((n) => app(n) || db1.find((x) => x.n === n).p))
check('lookalike Leons fail', ['Lеon', 'Léon', 'L3on', 'l e o n', 'Coach Leon'].every((n) => app(n) && db1.find((x) => x.n === n).p === 'reserved'))

// ---- Chat, community ------------------------------------------------------------
const msg = (u, client = ANNA, at = null) => as(u, `insert into messages (coach_id, client_id, sender_id, body, created_at) values ($1, $2, $3, 'hi', coalesce($4::timestamptz, now()))`, [LEON, client, u, at])
let r = await times(33, (i) => msg(ANNA, ANNA, i % 2 ? '2020-01-01' : null))
check('30 messages a minute, back-dated or not', r.ok === 30 && r.why === 'too_fast', r)
check('the others can still write', (await refused(msg(LEON))) === null && (await refused(msg(BO, BO))) === null)
await db.query(`update messages set created_at = now() - interval '61 seconds' where sender_id = $1`, [ANNA])
check('a minute later it works again', (await refused(msg(ANNA))) === null)
const post = (u) => as(u, `insert into community_posts (coach_id, author_id, body) values ($1, $2, 'hey') returning id`, [LEON, u])
r = await times(12, () => post(ANNA))
check('10 posts an hour', r.ok === 10 && r.why === 'too_fast', r)
const [{ id: P }] = (await db.query('select id from community_posts limit 1')).rows
r = await times(22, () => as(BO, `insert into post_comments (post_id, author_id, body) values ($1, $2, 'nice')`, [P, BO]))
check('20 comments a minute', r.ok === 20 && r.why === 'too_fast', r)

// ---- Chat files -----------------------------------------------------------------
const MB = 1024 * 1024
const file = (u, client, size = MB) => as(u, `insert into storage.objects (bucket_id, name, owner_id, metadata) values ('chat-media', $1, $2, jsonb_build_object('size', $3::bigint))`, [`${LEON}/${client}/${Math.random()}.jpg`, u, size])
r = await times(42, () => file(ANNA, ANNA))
check('40 files a day for a client', r.ok === 40 && /row-level security/.test(r.why), r)
check('the coach isn’t stopped by that', (await refused(file(LEON, ANNA))) === null)
r = await times(8, () => file(BO, BO, 50 * MB))
check('300 MB in all for a client', r.ok === 6, r)
check('not into someone else’s chat', /row-level security/.test(await refused(file(CARL, ANNA))) && /row-level security/.test(await refused(file(BO, ANNA))))

// ---- Typing ---------------------------------------------------------------------
const topic = `typing:${LEON}:${ANNA}`
const listen = async (u, t) => (await as(u, 'select * from realtime.messages', [], t)).length
const type = (u, t) => refused(as(u, `insert into realtime.messages (topic, extension) values ($1, 'broadcast')`, [t], t))
await db.query(`insert into realtime.messages (topic, extension) values ($1, 'broadcast')`, [topic])
check('both sides hear it', (await listen(ANNA, topic)) === 1 && (await listen(LEON, topic)) === 1)
check('nobody else does', (await listen(BO, topic)) === 0 && (await listen(CARL, topic)) === 0 && (await listen(null, topic)) === 0)
check('both sides can type', (await type(ANNA, topic)) === null && (await type(LEON, topic)) === null)
check('nobody else can', !!(await type(BO, topic)) && !!(await type(null, topic)) && !!(await type(ANNA, 'typing:x:y')) && !!(await type(ANNA, 'other')))
await db.query(`update coach_links set status = 'ended' where client_id = $1`, [ANNA]).catch(() => db.query('delete from coach_links where client_id = $1', [ANNA]))
check('over when coaching is over', (await listen(ANNA, topic)) === 0 && !!(await type(ANNA, topic)))

// ---- Shared lifts ---------------------------------------------------------------
const lift = (u, o = {}, n = 1) => {
  const v = { exercise: 'Bench Press', weight: 80, reps: 8, rir: 2, bodyweight: 80, unit: 'kg', sex: 'male', ...o }
  return refused(as(u, 'insert into shared_lifts (exercise, weight, reps, rir, bodyweight, unit, sex) select $1, $2, $3, $4, $5, $6, $7 from generate_series(1, $8::int)', [v.exercise, v.weight, v.reps, v.rir, v.bodyweight, v.unit, v.sex, n]))
}
check('a normal set is taken', (await lift(ANNA)) === null)
check('bodyweight sets with blanks too', (await lift(ANNA, { weight: null, rir: null, bodyweight: null, sex: null })) === null)
for (const bad of [{ reps: 0 }, { reps: 101 }, { reps: null }, { weight: 1001 }, { weight: -1 }, { exercise: '  ' }, { exercise: 'x'.repeat(61) }, { rir: 11 }, { bodyweight: 5 }, { unit: 'stone' }, { sex: 'x' }]) check(`junk refused: ${JSON.stringify(bad).slice(0, 40)}`, /shared_lifts_sane|null value/.test(await lift(ANNA, bad)))
check('signed out can’t add', !!(await lift(null)))
check('300 sets a day', (await lift(BO, {}, 300)) === null && (await lift(BO)) === 'too_many_lifts')
check('others aren’t held back', (await lift(CARL, {}, 50)) === null)
check('nobody sees the counts', (await as(BO, 'select * from shared_lift_counts')).length === 0)
await db.query('delete from auth.users where id = $1', [BO])
check('deleting an account takes its count', (await db.query('select * from shared_lift_counts where user_id = $1', [BO])).rows.length === 0)

console.log(`${passed} passed${failed ? `, ${failed} failed` : ''}`)
process.exit(failed ? 1 : 0)
