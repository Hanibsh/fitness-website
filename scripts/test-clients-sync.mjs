// Checks that two devices with the coach's client list open can't wipe each
// other's edits (lib/clientsMerge.js, lib/clientsSync.js and the save in
// lib/workoutRemote.js).
//
//   node scripts/test-clients-sync.mjs
//
// The real sync code runs against a pretend Supabase below; nothing leaves
// this machine. Exits 1 if a check failed.

import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
globalThis.window = { location: { href: 'http://localhost/' }, addEventListener() {}, removeEventListener() {} }

// One row, as the database keeps it: jsonb forgets the order of keys, and an
// update only touches the row when every filter in the address matches.
const net = { row: null, down: false, writes: 0, refused: 0, loseReply: false, beforeWrite: null }
const shuffled = (v) => (Array.isArray(v) ? v.map(shuffled) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, shuffled(v[k])])) : v)
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
let tick = 0
const put = (data) => { net.row = { data: shuffled(data), updated_at: `2026-12-24T10:00:00.${String(++tick).padStart(6, '0')}+00:00` }; net.writes++ }
globalThis.fetch = async (url, init = {}) => {
  const at = new URL(String(url.url || url))
  const method = init.method || 'GET'
  if (net.down) throw new TypeError('Failed to fetch')
  if (!at.pathname.endsWith('/clients')) return json([])
  if (method === 'GET') return json(net.row ? [structuredClone(net.row)] : [])
  const sneak = net.beforeWrite
  net.beforeWrite = null
  if (sneak) sneak()
  const body = JSON.parse(init.body)
  if (method === 'POST') {
    if (net.row) return json({ code: '23505', message: 'duplicate key' }, 409)
    put(body.data)
    return new Response(null, { status: 201 })
  }
  const seen = at.searchParams.get('updated_at')
  if (!net.row || seen !== `eq.${net.row.updated_at}`) { net.refused++; return json([]) }
  put(body.data)
  if (net.loseReply) { net.loseReply = false; throw new TypeError('Failed to fetch') }
  return json([{ user_id: 'me' }])
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
process.env.VITE_SUPABASE_URL = 'http://localhost:1'
process.env.VITE_SUPABASE_ANON_KEY = 'test'
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { syncClients } = await server.ssrLoadModule('/src/lib/clientsSync.js')
const { mergeClients, sameClients } = await server.ssrLoadModule('/src/lib/clientsMerge.js')
const { createClient } = await server.ssrLoadModule('/src/lib/clients.js')
const S = await server.ssrLoadModule('/src/lib/workoutStore.js')

let failed = 0
function check(name, cond) {
  console.log(`${cond ? 'ok  ' : 'FAIL'}  ${name}`)
  if (!cond) failed++
}

// A device: its list, and what it last agreed on with the account.
let clock = 1000
const device = () => ({ list: [], base: null })
const sync = async (d) => { d.list = d.base = await syncClients('me', d.list, d.base) }
const edit = (d, id, patch) => { d.list = d.list.map((c) => (c.id === id ? { ...c, ...patch(c), updatedAt: ++clock } : c)) }
const card = (d, id) => d.list.find((c) => c.id === id)
const saved = (id) => net.row.data.find((c) => c.id === id)
const make = (id, patch = {}) => ({ ...createClient(id), id, createdAt: 1, updatedAt: 1, ...patch })
const split = (id, patch = {}) => ({ id, name: id, days: [{ id: 'd', name: 'A' }], updatedAt: 1, ...patch })

// Phone and PC, both open on the same two clients.
async function pair(clients = [make('anna', { notes: 'Knee.' }), make('ben')]) {
  net.row = null
  const phone = device()
  phone.list = clients
  await sync(phone)
  const pc = device()
  pc.list = pc.base = structuredClone(net.row.data)
  net.writes = net.refused = 0
  return { phone, pc }
}

try {
  {
    const { phone, pc } = await pair()
    edit(phone, 'anna', () => ({ notes: 'Knee. Better now.' }))
    await sync(phone)
    edit(pc, 'ben', () => ({ name: 'Benjamin' }))
    await sync(pc)
    check('an edit on the PC keeps the phone’s newer edit', saved('anna').notes === 'Knee. Better now.' && saved('ben').name === 'Benjamin')
    check('the PC shows the phone’s edit too', card(pc, 'anna').notes === 'Knee. Better now.')
    const before = net.writes
    await sync(phone)
    await sync(pc)
    await sync(phone)
    check('then both agree and nothing is saved again', net.writes === before && sameClients(phone.list, pc.list))
  }
  {
    const { phone, pc } = await pair()
    edit(phone, 'anna', (c) => ({ profile: { ...c.profile, goal: 'recomp' } }))
    edit(pc, 'anna', (c) => ({ profile: { ...c.profile, height: '180' }, status: 'paused' }))
    await sync(phone)
    await sync(pc)
    const a = saved('anna')
    check('different fields of the same client both stay', a.profile.goal === 'recomp' && a.profile.height === '180' && a.status === 'paused')
  }
  {
    const { phone, pc } = await pair()
    edit(phone, 'anna', () => ({ name: 'Ann' }))
    edit(pc, 'anna', () => ({ name: 'Annie' }))
    await sync(pc)
    await sync(phone)
    check('the same field on both: the later edit wins', saved('anna').name === 'Annie')
  }
  {
    const { phone, pc } = await pair()
    edit(phone, 'anna', () => ({ notes: 'Knee.\nSleeps badly.' }))
    edit(pc, 'anna', () => ({ notes: 'Knee.\nLikes rows.' }))
    await sync(phone)
    await sync(pc)
    const { notes } = saved('anna')
    check('notes written on both: both kept, the old text once', notes.includes('Sleeps badly.') && notes.includes('Likes rows.') && notes.split('Knee.').length === 2)
    await sync(phone)
    await sync(pc)
    check('…and they don’t keep growing', saved('anna').notes === notes)
  }
  {
    const { phone, pc } = await pair()
    edit(phone, 'anna', () => ({ notes: 'Shoulder.' }))
    edit(pc, 'anna', () => ({ notes: 'Hip.' }))
    await sync(phone)
    await sync(pc)
    check('notes rewritten on both: neither is lost', /Shoulder\./.test(saved('anna').notes) && /Hip\./.test(saved('anna').notes))
  }
  {
    const { phone, pc } = await pair()
    phone.list = [...phone.list, make('cara')]
    pc.list = [...pc.list, make('dan')]
    await sync(phone)
    await sync(pc)
    check('a client added on each: both there', net.row.data.map((c) => c.id).sort().join() === 'anna,ben,cara,dan')
  }
  {
    const { phone, pc } = await pair()
    phone.list = phone.list.filter((c) => c.id !== 'ben')
    await sync(phone)
    edit(pc, 'anna', () => ({ name: 'Ann' }))
    await sync(pc)
    check('a client deleted on the phone stays deleted', !saved('ben') && !card(pc, 'ben') && saved('anna').name === 'Ann')
  }
  {
    const { phone, pc } = await pair()
    phone.list = phone.list.filter((c) => c.id !== 'ben')
    edit(pc, 'ben', () => ({ notes: 'New plan in January.' }))
    await sync(pc)
    await sync(phone)
    check('deleted here but edited there: the edit is kept', saved('ben')?.notes === 'New plan in January.')
  }
  {
    const { phone, pc } = await pair([make('anna', { programs: [split('s1'), split('s2')] })])
    edit(phone, 'anna', (c) => ({ programs: c.programs.map((p) => (p.id === 's1' ? { ...p, name: 'Upper', updatedAt: ++clock } : p)) }))
    edit(pc, 'anna', (c) => ({ programs: [...c.programs.filter((p) => p.id !== 's2'), split('s3')] }))
    await sync(phone)
    await sync(pc)
    check('splits: one renamed, one deleted, one added', saved('anna').programs.map((p) => p.name).join() === 'Upper,s3')
    edit(pc, 'anna', (c) => ({ programs: [...c.programs].reverse() }))
    await sync(pc)
    await sync(phone)
    check('splits: a new order carries over', card(phone, 'anna').programs.map((p) => p.id).join() === 's3,s1')
  }
  {
    const { phone, pc } = await pair()
    edit(phone, 'anna', () => ({ notes: 'Knee. From the phone.' }))
    edit(pc, 'ben', () => ({ name: 'Benjamin' }))
    // The phone saves between the PC reading the list and saving it.
    net.beforeWrite = () => put(phone.list)
    await sync(pc)
    check('both saving in the same second: the PC tries again, both kept', net.refused === 1 && saved('anna').notes === 'Knee. From the phone.' && saved('ben').name === 'Benjamin')
  }
  {
    const { phone, pc } = await pair()
    net.down = true
    edit(phone, 'anna', () => ({ notes: 'Knee. Written with no signal.' }))
    let threw = false
    await sync(phone).catch(() => { threw = true })
    net.down = false
    edit(pc, 'ben', () => ({ name: 'Benjamin' }))
    await sync(pc)
    // The app is closed and opened again: only what's on the device is left.
    S.saveClients(phone.list, phone.base)
    const reopened = { list: S.getClients(), base: S.getClientsBase() }
    await sync(reopened)
    check('an edit without signal survives closing the app', threw && saved('anna').notes === 'Knee. Written with no signal.' && saved('ben').name === 'Benjamin')
  }
  {
    const { phone } = await pair()
    edit(phone, 'anna', () => ({ notes: 'Knee. Reply got lost.' }))
    net.loseReply = true
    await sync(phone).catch(() => {})
    await sync(phone)
    check('a save whose reply got lost isn’t doubled', saved('anna').notes === 'Knee. Reply got lost.' && net.writes === 1)
  }
  {
    // Typing goes on while a save is under way (useClientsState sync).
    const { phone } = await pair()
    edit(phone, 'anna', () => ({ notes: 'Knee. Do' }))
    const sent = phone.list
    const agreed = await syncClients('me', sent, phone.base)
    edit(phone, 'anna', () => ({ notes: 'Knee. Doing' }))
    check('typing during a save is kept', mergeClients(sent, phone.list, agreed).find((c) => c.id === 'anna').notes === 'Knee. Doing')
  }
  {
    // Two devices, no row yet: the slower one finds it made meanwhile.
    net.row = null
    const a = device()
    a.list = [make('anna')]
    net.beforeWrite = () => put([make('ben')])
    await sync(a)
    check('the very first save on two devices keeps both', net.row.data.map((c) => c.id).sort().join() === 'anna,ben')
  }
  {
    const { phone } = await pair()
    check('nothing changed: the same list comes back, untouched', mergeClients(phone.base, phone.list, structuredClone(net.row.data)) === phone.list)
    store.set('leon_clients', JSON.stringify([make('old')]))
    check('a list saved by the older version still opens', S.getClients()[0].id === 'old' && S.getClientsBase() === null)
  }
} finally {
  await server.close()
}
console.log(failed ? `\n${failed} failed` : '\nall good')
process.exit(failed ? 1 : 0)
