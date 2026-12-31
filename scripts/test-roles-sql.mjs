// Checks the three roles (supabase/schema.sql section 2o) in a real Postgres:
// runs the whole schema twice, then tries to get at coach access and other
// people's clients as a user, a client, a coach, the owner and signed out.
//
//   npm install --no-save @electric-sql/pglite   (once; not a project dependency)
//   node scripts/test-roles-sql.mjs
//
// In memory only: it never talks to Supabase. Exits 1 if a check failed.
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join as joinPath } from 'node:path'
import { SUPABASE_STUB } from './supabase-stub.mjs'

const from = process.env.PGLITE ? pathToFileURL(joinPath(process.env.PGLITE, 'node_modules/@electric-sql/pglite/dist/index.js')).href : '@electric-sql/pglite'
const { PGlite } = await import(from)
const db = new PGlite()
await db.exec(SUPABASE_STUB)
const schema = readFileSync(joinPath(dirname(fileURLToPath(import.meta.url)), '../supabase/schema.sql'), 'utf8')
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
const LEON = id(1), MIA = id(2), TOM = id(3), ANNA = id(4), BO = id(5), DEE = id(6)
const people = [[LEON, 'Leon'], [MIA, 'Mia'], [TOM, 'Tom'], [ANNA, 'Anna'], [BO, 'Bo'], [DEE, null]]
for (const [u, name] of people) {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [u, `u${u[0]}@example.test`])
  await db.query('update profiles set display_name = $2, bodyweight = 80 where id = $1', [u, name])
}
await db.query('update profiles set is_coach = true, is_owner = true where id = $1', [LEON])

async function as(user, sql, params = []) {
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}; select set_config('request.uid', '${user || ''}', false)`)
  try { return (await db.query(sql, params)).rows } finally {
    await db.exec(`reset role; select set_config('request.uid', '', false)`)
  }
}
const refused = async (p) => { try { await p; return null } catch (e) { return e.message } }
const call = async (u, fn, ...args) => (await as(u, `select ${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as v`, args))[0].v
const flags = async (u) => (await db.query('select is_coach, is_owner from profiles where id = $1', [u])).rows[0]

// ---- Nobody makes themselves anything ---------------------------------------------
for (const u of [ANNA, LEON]) {
  await as(u, 'update profiles set is_coach = not is_coach, is_owner = not is_owner where id = $1', [u])
  const f = await flags(u)
  check(`${u === LEON ? 'the owner' : 'a user'} can’t change their own role`, f.is_coach === (u === LEON) && f.is_owner === (u === LEON), f)
}
await as(ANNA, 'insert into profiles (id, is_coach, is_owner) values ($1, true, true) on conflict (id) do update set is_coach = excluded.is_coach, is_owner = excluded.is_owner', [ANNA])
check('not through an upsert either', !(await flags(ANNA)).is_coach && !(await flags(ANNA)).is_owner)
check('only one owner', /profiles_one_owner/.test(await refused(db.query('update profiles set is_owner = true where id = $1', [MIA]))))
for (const u of [null, ANNA]) {
  const who = u ? 'a user' : 'signed out'
  check(`${who}: no list, no lookup, no switch`, !!(await refused(call(u, 'owner_coaches'))) && !!(await refused(call(u, 'owner_find_user', 'u5@example.test'))) && !!(await refused(call(u, 'owner_set_coach', ANNA, true))))
}

// ---- Giving access ------------------------------------------------------------------
const found = await call(LEON, 'owner_find_user', '  U2@Example.test ')
check('found by email, whatever the capitals', found?.id === MIA && found.name === 'Mia' && found.is_coach === false && found.is_self === false, found)
check('nobody by that email', (await call(LEON, 'owner_find_user', 'x@example.test')) === null && (await call(LEON, 'owner_find_user', '')) === null)
check('part of an email finds nobody', (await call(LEON, 'owner_find_user', 'u2%')) === null)
check('the owner finds themselves', (await call(LEON, 'owner_find_user', 'u1@example.test')).is_self === true)
check('a coach needs a nickname', (await refused(call(LEON, 'owner_set_coach', DEE, true))) === 'name_needed' && !(await flags(DEE)).is_coach)
check('not for yourself', !!(await refused(call(LEON, 'owner_set_coach', LEON, false))) && (await flags(LEON)).is_coach)
check('before: no invites', !!(await refused(call(MIA, 'coach_join_code'))))
for (const u of [MIA, TOM]) await call(LEON, 'owner_set_coach', u, true)
check('they’re coaches, not owners', (await flags(MIA)).is_coach && !(await flags(MIA)).is_owner)
check('a coach can’t make coaches', !!(await refused(call(MIA, 'owner_set_coach', ANNA, true))) && !!(await refused(call(MIA, 'owner_coaches'))) && !!(await refused(call(MIA, 'owner_find_user', 'u4@example.test'))))
await as(MIA, 'update profiles set is_coach = true where id = $1', [ANNA])
check('nor straight in the table', !(await flags(ANNA)).is_coach)
await as(MIA, `update profiles set display_name = 'Mia K', is_coach = false where id = $1`, [MIA])
check('saving a coach’s profile keeps the role', (await flags(MIA)).is_coach)
check('only the owner is Leon', (await refused(as(MIA, `update profiles set display_name = 'Leon' where id = $1`, [MIA]))) === 'nickname_reserved' && (await refused(as(LEON, `update profiles set display_name = 'Leon ' where id = $1`, [LEON]))) === null)

// ---- Invites say who's who ------------------------------------------------------------
const mias = await call(MIA, 'coach_join_code')
const leons = await call(LEON, 'coach_join_code')
const info = await call(null, 'invite_info', mias)
check('Mia’s invite: her name, and that she isn’t the owner', info.coach_name === 'Mia K' && info.by_owner === false && info.state === 'open', info)
check('Leon’s invite', (await call(null, 'invite_info', leons)).by_owner === true)
await call(ANNA, 'accept_coach_invite', mias)
await call(BO, 'accept_coach_invite', leons)
await call(TOM, 'accept_coach_invite', leons) // a coach who is Leon's client too
const personal = (await as(MIA, `select * from create_coach_invite('card-1')`))[0].code
const pinfo = await call(null, 'invite_info', personal)
check('a personal invite says the same', pinfo.coach_name === 'Mia K' && pinfo.by_owner === false, pinfo)
const annas = await call(ANNA, 'my_coach')
check('Anna’s coach', annas.coach_name === 'Mia K' && annas.by_owner === false && annas.coach_id === MIA, annas)
check('Bo’s coach', (await call(BO, 'my_coach')).coach_name === 'Leon' && (await call(BO, 'my_coach')).by_owner === true)
check('the name helpers aren’t for the app', !!(await refused(call(ANNA, 'coach_name', LEON))) && !!(await refused(call(ANNA, 'coach_is_owner', LEON))))

// ---- Who reads what -------------------------------------------------------------------
const TABLES = {
  sessions: [`insert into sessions (user_id, date, name, exercises) values ($1, now(), 'Push', '[]')`, 'user_id'],
  bodyweight_log: [`insert into bodyweight_log (user_id, weight, unit, date) values ($1, 80, 'kg', now())`, 'user_id'],
  weekly_log: [`insert into weekly_log (user_id, week_start, calories) values ($1, '2026-12-28', 2500)`, 'user_id'],
  programs: [`insert into programs (user_id, data) values ($1, '{}')`, 'user_id'],
  checkins: [`insert into checkins (user_id, week_start) values ($1, '2026-12-28')`, 'user_id'],
}
for (const u of [ANNA, BO, DEE, MIA]) for (const [sql] of Object.values(TABLES)) await db.query(sql, [u])
await as(MIA, `insert into coach_notes (coach_id, client_id, body) values ($1, $2, 'Good week')`, [MIA, ANNA])
await as(MIA, `insert into coach_targets (coach_id, client_id, data) values ($1, $2, '{"protein":150}')`, [MIA, ANNA])
await as(MIA, `insert into messages (coach_id, client_id, sender_id, body) values ($1, $2, $1, 'private')`, [MIA, ANNA])
await as(MIA, `insert into clients (user_id, data) values ($1, '[{"name":"Unlinked"}]')`, [MIA])
const READS = { ...Object.fromEntries(Object.entries(TABLES).map(([t, [, c]]) => [t, c])), profiles: 'id', coach_notes: 'client_id', coach_targets: 'client_id' }
const sees = async (u, target, t) => (await as(u, `select * from ${t} where ${READS[t]} = $1`, [target])).length
for (const t of Object.keys(READS)) {
  check(`${t}: the owner sees Mia’s client`, (await sees(LEON, ANNA, t)) === 1)
  check(`${t}: Tom, another coach, doesn’t`, (await sees(TOM, ANNA, t)) === 0)
  check(`${t}: signed out doesn’t`, (await sees(null, ANNA, t)) === 0)
  check(`${t}: another client doesn’t`, (await sees(BO, ANNA, t)) === 0)
  if (!t.startsWith('coach_')) {
    check(`${t}: the owner doesn’t see someone without a coach`, (await sees(LEON, DEE, t)) === 0)
    check(`${t}: nor the coach’s own`, (await sees(LEON, MIA, t)) === 0)
    check(`${t}: Mia doesn’t see Leon’s client`, (await sees(MIA, BO, t)) === 0)
  }
}
check('injuries and day markers have the rule too', (await db.query(`select tablename from pg_policies where policyname = 'Owner can view coached clients' and tablename in ('injuries', 'day_annotations')`)).rows.length === 2)
check('chats stay between the two', (await as(LEON, 'select * from messages where client_id = $1', [ANNA])).length === 0)
check('so does the coach’s own list', (await as(LEON, 'select * from clients where user_id = $1', [MIA])).length === 0)
check('the owner can’t join in as the coach', !!(await refused(as(LEON, `insert into messages (coach_id, client_id, sender_id, body) values ($1, $2, $1, 'hi')`, [LEON, ANNA]))) && !!(await refused(as(LEON, `insert into coach_notes (coach_id, client_id, body) values ($1, $2, 'hi')`, [LEON, ANNA]))))
for (const t of Object.keys(READS)) {
  await refused(as(LEON, `delete from ${t} where ${READS[t]} = $1`, [ANNA]))
  check(`${t}: the owner can’t delete it`, (await db.query(`select 1 from ${t} where ${READS[t]} = $1`, [ANNA])).rows.length === 1)
}
await as(LEON, `update sessions set name = 'changed' where user_id = $1`, [ANNA])
await as(LEON, `update profiles set display_name = 'changed', is_coach = true where id = $1`, [ANNA])
await refused(as(LEON, `update coach_targets set data = '{}' where client_id = $1`, [ANNA]))
const after = (await db.query(`select s.name, p.display_name, p.is_coach, t.data from sessions s join profiles p on p.id = s.user_id join coach_targets t on t.client_id = s.user_id where s.user_id = $1`, [ANNA])).rows[0]
check('nor change it', after.name === 'Push' && after.display_name === 'Anna' && !after.is_coach && after.data.protein === 150, after)

const list = await call(LEON, 'owner_coaches')
check('the list: both coaches, not the owner', list.length === 2 && list[0].id === MIA && list[1].id === TOM, list)
check('with their linked clients', list[0].clients.length === 1 && list[0].clients[0].id === ANNA && list[0].clients[0].name === 'Anna' && list[1].clients.length === 0)
check('a coach who is coached keeps both sides', (await call(TOM, 'my_coach')).coach_name === 'Leon' && !!(await call(TOM, 'coach_join_code')))
check('both communities are open to Tom', (await call(TOM, 'community_member', LEON)) === true && (await call(TOM, 'community_member', TOM)) === true && (await call(TOM, 'community_member', MIA)) === false)
check('a coach’s name in their community', (await as(ANNA, 'select * from community_names($1)', [MIA])).some((r) => r.id === MIA && r.name === 'Mia K' && r.is_coach))
check('a coach can’t delete their account', !!(await refused(call(TOM, 'delete_my_account'))))

// ---- Taking it away --------------------------------------------------------------------
await call(LEON, 'owner_set_coach', MIA, false)
check('no longer a coach', !(await flags(MIA)).is_coach && (await call(LEON, 'owner_coaches')).length === 1)
for (const t of Object.keys(TABLES)) check(`${t}: Mia sees nothing, nor does the owner`, (await sees(MIA, ANNA, t)) === 0 && (await sees(LEON, ANNA, t)) === 0)
check('Anna has no coach and keeps her log', (await call(ANNA, 'my_coach')) === null && (await sees(ANNA, ANNA, 'sessions')) === 1)
check('the old links are dead', (await call(null, 'invite_info', mias)).state === 'invalid' && (await call(null, 'invite_info', personal)).state === 'used' && !!(await refused(call(BO, 'accept_coach_invite', mias))) && !!(await refused(call(BO, 'accept_coach_invite', personal))))
check('no new ones', !!(await refused(call(MIA, 'coach_join_code'))) && !!(await refused(as(MIA, `select create_coach_invite('card-2')`))))
check('others are untouched', (await call(BO, 'my_coach')).coach_name === 'Leon')
await call(LEON, 'owner_set_coach', MIA, true)
const again = await call(MIA, 'coach_join_code')
check('given back: a new link, and Anna may return', again !== mias && (await call(ANNA, 'invite_info', again)).state === 'open' && (await refused(call(ANNA, 'accept_coach_invite', again))) === null)
await db.query('update profiles set display_name = null where id = $1', [MIA])
check('a coach without a name isn’t called Leon', (await call(ANNA, 'my_coach')).coach_name === 'Your coach')
await call(LEON, 'owner_set_coach', TOM, false)
check('then they can delete their account', (await refused(call(TOM, 'delete_my_account'))) === null)

// ---- Everyone's own reads stay quick -----------------------------------------------------
await db.exec(`set role authenticated; select set_config('request.uid', '${BO}', false)`)
const plan = (await db.query('explain (costs off) select * from sessions where user_id = $1', [BO])).rows.map((r) => r['QUERY PLAN']).join('\n')
await db.exec('reset role')
check('the owner question is asked once per query', /InitPlan/.test(plan), plan)

console.log(`${passed} passed${failed ? `, ${failed} failed` : ''}`)
process.exit(failed ? 1 : 0)
