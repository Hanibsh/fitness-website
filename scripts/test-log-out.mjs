// Checks what logging out clears off this device (lib/clearDevice.js): copies of
// what the account already has go, the only copy of anything stays.
//
//   node scripts/test-log-out.mjs
//
// The real code runs against a pretend Supabase below; nothing leaves this
// machine. Exits 1 if a check failed.
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const store = new Map()
globalThis.localStorage = new Proxy({
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)) },
  removeItem: (k) => { store.delete(k) },
}, { ownKeys: () => [...store.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) })
globalThis.window = { location: { href: 'http://localhost/' }, addEventListener() {}, removeEventListener() {} }

const ME = 'me'
const net = { tables: {}, down: false, broken: '', sent: [] }
globalThis.fetch = async (url, init = {}) => {
  const table = String(url.url || url).match(/\/rest\/v1\/(\w+)/)?.[1]
  if (net.down) throw new TypeError('Failed to fetch')
  if (table === net.broken) return new Response(JSON.stringify({ code: '500', message: 'broken' }), { status: 500 })
  if ((init.method || 'GET') !== 'GET') {
    const body = JSON.parse(init.body)
    net.sent.push([table, body])
    const row = Array.isArray(body) ? body[0] : body
    net.tables[table] = [{ ...net.tables[table]?.[0], ...row }]
    return new Response(init.method === 'PATCH' ? JSON.stringify([row]) : null, { status: init.method === 'PATCH' ? 200 : 201 })
  }
  const rows = net.tables[table] || []
  const single = /pgrst\.object/.test(new Headers(init.headers).get('accept') || '')
  return new Response(JSON.stringify(single ? rows[0] : rows), { status: 200, headers: { 'content-type': 'application/json' } })
}

process.env.VITE_SUPABASE_URL = 'http://localhost:1'
process.env.VITE_SUPABASE_ANON_KEY = 'test'
const server = await createServer({ root: join(dirname(fileURLToPath(import.meta.url)), '..'), server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const { planClearing, applyClearing, notSaved, within } = await server.ssrLoadModule('/src/lib/clearDevice.js')
const { claimWorkoutSlots } = await server.ssrLoadModule('/src/lib/workoutStore.js')

let passed = 0
let failed = 0
const check = (name, ok, got) => {
  if (ok) passed++
  else { failed++; console.log(`FAIL  ${name}`, got === undefined ? '' : JSON.stringify(got)) }
}
const put = (k, v) => localStorage.setItem(k, JSON.stringify(v))
const get = (k) => JSON.parse(localStorage.getItem(k))
const split = (id) => ({ id, name: id, days: [], pointer: 0, updatedAt: 1 })
const client = (id, notes = '') => ({ id, name: id, notes, programs: [], updatedAt: 1 })

function device() {
  store.clear()
  net.sent = []
  net.down = false
  net.broken = ''
  put('leon_programs', { programs: [split('a'), split('b')], activeId: 'a' })
  put('leon_exercise_notes', { bench: 'seat 4', dip: 'new here' })
  put('leon_clients', { list: [client('anna', 'typed just now')], base: [client('anna')] })
  put('leon_dashboard_layout', { cards: [] })
  put('leon_cardio_goal', { goals: [] })
  put('leon_choices', { leon_range_weight: { v: '1y', t: 5 } })
  put('leon_bodyweight_log', [{ id: 'w1', date: 1, weight: 80, unit: 'kg' }, { id: 'w2', date: 2, weight: 81, unit: 'kg' }])
  put('leon_workout_draft', { name: 'Push', exercises: [] })
  put('leon_theme', 'dark')
  localStorage.setItem('leon_workout_owner', ME)
  net.tables = {
    programs: [{ data: { programs: [split('a'), split('b')], activeId: 'a' } }],
    exercise_notes: [{ data: { bench: 'seat 4', row: 'from the phone' } }],
    clients: [{ data: [client('anna')], updated_at: 't1' }],
    profiles: [{ id: ME, dashboard_layout: { cards: [] }, cardio_goal: null, view_choices: {} }],
    bodyweight_log: [{ id: 'w1', date: new Date(1).toISOString(), weight: 80, unit: 'kg' }],
  }
}
const leave = async () => {
  const plan = await planClearing(ME)
  applyClearing(ME, plan)
  claimWorkoutSlots(null)
}
const parked = () => get('leon_data_parked_me') || {}

// ---- With a signal -----------------------------------------------------------------
device()
await leave()
const text = [...store.values()].join()
check('splits, client cards, notes and choices are gone', !/anna|seat 4|new here|leon_programs|leon_range_weight/.test(text + Object.keys(parked())), [...store])
check('the last note went up, with the ones from elsewhere', JSON.stringify(net.tables.exercise_notes[0].data) === JSON.stringify({ bench: 'seat 4', row: 'from the phone', dip: 'new here' }), net.tables.exercise_notes)
check('so did the client card being typed', JSON.stringify(net.tables.clients[0].data).includes('typed just now'), net.tables.clients)
check('and the choice', net.tables.profiles[0].view_choices.leon_range_weight?.v === '1y', net.tables.profiles)
check('a weigh-in the account never got stays, only that one', JSON.parse(parked().leon_bodyweight_log).map((w) => w.id).join() === 'w2', parked())
check('a setting the account has goes, one it doesn’t have stays', !('leon_dashboard_layout' in parked()) && 'leon_cardio_goal' in parked(), [Object.keys(parked()), net.tables.profiles])
check('the workout in progress stays', !!get('leon_workout_parked_me')?.leon_workout_draft && !localStorage.getItem('leon_workout_draft'))
check('the theme stays', get('leon_theme') === 'dark')
claimWorkoutSlots(ME)
check('logging in again brings back what stayed', get('leon_bodyweight_log').length === 1 && get('leon_workout_draft').name === 'Push')

// ---- A split the account doesn't have ------------------------------------------------
device()
put('leon_unsent_splits_me', [{ program: split('fresh') }])
await leave()
check('a new split goes up first', net.tables.programs[0].data.programs.some((p) => p.id === 'fresh') && !localStorage.getItem('leon_unsent_splits_me'))
device()
net.tables.programs[0].data.programs = [split('a')]
await leave()
check('one only on this device stays', JSON.parse(parked().leon_programs).programs.map((p) => p.id).join() === 'b', parked())

// ---- When something can't be checked ---------------------------------------------------
device()
net.broken = 'clients'
await leave()
check('a list that can’t be reached stays, the rest goes', parked().leon_clients?.includes('typed just now') && !('leon_programs' in parked()), Object.keys(parked()))
device()
const before = JSON.stringify([...store])
net.down = true
applyClearing(ME, await planClearing(ME))
check('no signal: nothing is touched', JSON.stringify([...store]) === before)
applyClearing('someone-else', { leon_programs: null })
check('another account’s copies are never cleared', JSON.stringify([...store]) === before)

// ---- Parts -------------------------------------------------------------------------------
check('a changed entry counts as not saved', notSaved([{ id: 1, weight: 80 }], [{ id: 1, weight: '81' }]).length === 1 && notSaved([{ id: 1, weight: 80 }], [{ id: 1, weight: '80', extra: 1 }]).length === 0)
check('nothing to compare is fine', notSaved(null, null).length === 0 && notSaved([{ id: 1 }], null).length === 1)
const t0 = Date.now()
check('a slow one is given up on', (await within(50, new Promise(() => {}))) === null && Date.now() - t0 < 1000 && (await within(50, Promise.reject(new Error('x')))) === null && (await within(50, Promise.resolve(3))) === 3)

console.log(`${passed} passed${failed ? `, ${failed} failed` : ''}`)
process.exit(failed ? 1 : 0)
