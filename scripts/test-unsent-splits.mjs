// Checks that a split you just made can't go missing before the server has it
// (lib/unsentSplits.js + the split list in lib/workoutRemote.js), and that one
// you just deleted can't come back (lib/deletedSplits.js).
//
//   node scripts/test-unsent-splits.mjs
//
// The real sync code runs against a pretend Supabase below; nothing leaves
// this machine. Exits 1 if a check failed.

import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

// ---- A browser and a server, just enough of each ----------------------------

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
globalThis.window = { location: { href: 'http://localhost/' }, addEventListener() {}, removeEventListener() {} }

const net = { row: null, readMs: 5, writeMs: 5, down: false, writes: 0 }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
globalThis.fetch = async (url, init = {}) => {
  const table = String(url.url || url).match(/\/rest\/v1\/(\w+)/)?.[1]
  const write = (init.method || 'GET') !== 'GET'
  if (net.down) throw new TypeError('Failed to fetch')
  if (table !== 'programs') return json([])
  if (!write) {
    const now = structuredClone(net.row)
    await wait(net.readMs)
    return json(now ? [{ data: now }] : [])
  }
  const body = JSON.parse(init.body)
  await wait(net.writeMs)
  net.row = (Array.isArray(body) ? body[0] : body).data
  net.writes++
  return new Response(null, { status: 201 })
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
process.env.VITE_SUPABASE_URL = 'http://localhost:1'
process.env.VITE_SUPABASE_ANON_KEY = 'test'
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const R = await server.ssrLoadModule('/src/lib/workoutRemote.js')
const U = await server.ssrLoadModule('/src/lib/unsentSplits.js')
const D = await server.ssrLoadModule('/src/lib/deletedSplits.js')

let failed = 0
function check(name, cond) {
  console.log(`${cond ? 'ok  ' : 'FAIL'}  ${name}`)
  if (!cond) failed++
}

const ME = 'me'
const split = (id, patch = {}) => ({ id, name: id, days: [], pointer: 0, updatedAt: 1, ...patch })
const ids = (state) => state.programs.map((p) => p.id).join()
async function reset(row = { programs: [split('old')], activeId: 'old' }) {
  await wait(100) // let the last case’s background saves land first
  store.clear()
  Object.assign(net, { row, readMs: 5, writeMs: 5, down: false, writes: 0 })
}
const setLocal = (state) => store.set('leon_programs', JSON.stringify(state))

// ---- Making one, then opening a page ----------------------------------------

await reset()
net.writeMs = 80
U.queueUnsent(ME, { program: split('new') })
let sending = R.sendUnsentSplits(ME)
let page = await R.fetchRemoteProgramsState(ME)
check('the next page has the new split before its save lands', ids(page) === 'old,new' && ids(net.row) === 'old')
check('it doesn’t take over as the active split', page.activeId === 'old')
await sending
check('then the server has it', ids(net.row) === 'old,new')
check('and nothing is left waiting', U.readUnsent(ME).length === 0)

await reset()
net.readMs = 60
U.queueUnsent(ME, { program: split('new') })
const reading = R.fetchRemoteProgramsState(ME) // asks before the save...
await wait(10)
await R.upsertRemoteProgramsState(ME, { programs: [split('old'), split('new')], activeId: 'old' }) // ...which lands first
check('a page that asked before the save landed still has it', ids(await reading) === 'old,new')

await reset(null)
U.queueUnsent(ME, { program: split('first') })
page = await R.fetchRemoteProgramsState(ME)
check('a first split shows, and is active', ids(page) === 'first' && page.activeId === 'first')

// ---- No signal --------------------------------------------------------------

await reset()
net.down = true
U.queueUnsent(ME, { program: split('new') })
let threw = false
await R.fetchRemoteProgramsState(ME).catch(() => { threw = true })
check('with no signal it keeps waiting', threw && U.readUnsent(ME).length === 1)
net.down = false
page = await R.fetchRemoteProgramsState(ME)
await wait(30)
check('the next page to open shows it and sends it', ids(page) === 'old,new' && ids(net.row) === 'old,new' && !U.readUnsent(ME).length)

await reset()
setLocal({ programs: [split('new', { name: 'Renamed' })], activeId: 'old' })
U.queueUnsent(ME, { program: split('new') })
page = await R.fetchRemoteProgramsState(ME)
check('an edit made while it waited is kept', page.programs[1].name === 'Renamed')

// ---- Everything else that touches the list ------------------------------------

await reset()
U.queueUnsent(ME, { program: split('new') })
await R.saveRemoteProgramsState(ME, { programs: [split('old', { name: 'Edited' })], activeId: 'old' })
await wait(30)
check('saving an older copy of the list doesn’t drop it', ids(net.row) === 'old,new' && net.row.programs[0].name === 'Edited')

await reset()
U.queueUnsent(ME, { program: split('new'), makeActive: true })
page = await R.fetchRemoteProgramsState(ME)
check('an import set as active opens active', page.activeId === 'new')

await reset()
U.queueUnsent(ME, { program: split('new'), makeActive: true })
U.clearUnsentActive(ME)
page = await R.fetchRemoteProgramsState(ME)
check('unless another was made active since', page.activeId === 'old')

await reset({ programs: [split('a'), split('b')], activeId: 'a' })
U.queueUnsent(ME, { program: split('copy'), after: 'a' })
check('a copy sits under its original', ids(await R.fetchRemoteProgramsState(ME)) === 'a,copy,b')

await reset()
net.readMs = 40
U.queueUnsent(ME, { program: split('new') })
sending = R.sendUnsentSplits(ME)
await wait(10)
U.dropUnsent(ME, ['new'])
await sending
check('one deleted before it was sent stays deleted', ids(net.row) === 'old')

await reset()
U.queueUnsent('someone-else', { program: split('theirs') })
page = await R.fetchRemoteProgramsState(ME)
check('another account’s waiting split never shows', ids(page) === 'old' && U.readUnsent('someone-else').length === 1)

await reset()
U.queueUnsent(ME, { program: split('mine') })
page = await R.fetchRemoteProgramsState(ME, { coach: false })
check('a coach reading a client adds nothing', ids(page) === 'old')

await reset()
await R.fetchRemoteProgramsState(ME)
await wait(20)
check('nothing waiting: opening a page writes nothing', net.writes === 0)

// ---- Deleting one, then opening the list --------------------------------------

const two = () => ({ programs: [split('old'), split('gone')], activeId: 'gone' })

await reset(two())
net.writeMs = 80
D.markDeleted(ME, 'gone')
const deleting = R.deleteRemoteProgramById(ME, 'gone')
page = await R.fetchRemoteProgramsState(ME)
check('the list doesn’t have a split whose delete hasn’t landed', ids(page) === 'old' && ids(net.row) === 'old,gone')
check('and another takes over as active', page.activeId === 'old')
await deleting
check('then the server has it gone too', ids(net.row) === 'old' && net.row.activeId === 'old')

await reset(two())
net.down = true
D.markDeleted(ME, 'gone')
await R.deleteRemoteProgramById(ME, 'gone').catch(() => {})
net.down = false
page = await R.fetchRemoteProgramsState(ME)
await wait(30)
check('deleted with no signal: the next page leaves it out and sends that', ids(page) === 'old' && ids(net.row) === 'old')

await reset()
net.writeMs = 60
U.queueUnsent(ME, { program: split('new') })
sending = R.sendUnsentSplits(ME)
await wait(25) // its save is on the way...
U.dropUnsent(ME, ['new'])
D.markDeleted(ME, 'new') // ...when it's deleted
await sending
check('a new split’s save landing after its delete...', ids(net.row) === 'old,new')
page = await R.fetchRemoteProgramsState(ME)
await wait(90)
check('...doesn’t bring it back', ids(page) === 'old' && ids(net.row) === 'old')

await reset(two())
D.markDeleted(ME, 'gone')
await R.saveRemoteProgramsState(ME, two())
check('saving a list from before the delete doesn’t either', ids(net.row) === 'old')

await reset()
D.markDeleted(ME, 'gone')
await R.fetchRemoteProgramsState(ME)
check('a fresh delete stays remembered', D.readDeleted(ME).length === 1)
D.markDeleted(ME, 'gone', Date.now() - 10 * 60 * 1000)
await R.fetchRemoteProgramsState(ME)
check('an old one the server has dropped is forgotten', D.readDeleted(ME).length === 0)

await reset({ programs: [split('sent', { coach: { updatedAt: 1 } })], activeId: 'sent' })
D.markDeleted(ME, 'sent')
check('one your coach sends again under the same id shows', ids(D.withoutDeleted(ME, net.row)) === 'sent')
D.settleDeleted(ME, [], ['sent'])
check('and stops counting as deleted', D.readDeleted(ME).length === 0)

await reset(two())
D.markDeleted('someone-else', 'gone')
check('another account’s delete leaves yours alone', ids(await R.fetchRemoteProgramsState(ME)) === 'old,gone')

await server.close()
if (failed) {
  console.error(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log('\nall unsent-split checks passed')
process.exit(0)
