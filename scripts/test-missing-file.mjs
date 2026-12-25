// An app file that didn't load around an update (lib/missingFile.js): told apart
// from a real crash, bad copies replaced, one reload and no loop. Also that the
// live site's rules (vercel.json) say "not found" for one.
//
//   node scripts/test-missing-file.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const shelf = new Map()
globalThis.sessionStorage = { getItem: (k) => shelf.get(k) ?? null, setItem: (k, v) => shelf.set(k, String(v)), removeItem: (k) => shelf.delete(k) }
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true })
const M = await import('../src/lib/missingFile.js')

// The browsers' messages, the first one from Hani's phone.
for (const m of [
  "'text/html' is not a valid JavaScript MIME type for module script 'https://leonlifts.vercel.app/assets/users-BHUC9r2p.js'.",
  'Importing a module script failed.',
  'Failed to fetch dynamically imported module: https://x/assets/a.js',
  'error loading dynamically imported module: https://x/assets/a.js',
  'Unable to preload CSS for /assets/a.css',
]) assert.ok(M.isMissingFile(new TypeError(m)), m)
for (const e of [new TypeError("Cannot read properties of undefined (reading 'map')"), new Error('Failed to fetch'), null]) assert.ok(!M.isMissingFile(e))

// The stored files: one page kept as a script, one that can't be had again.
const js = (text) => new Response(text, { headers: { 'content-type': 'application/javascript' } })
const page = () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html; charset=utf-8' } })
const store = new Map([
  ['https://x/assets/good.js', js('good')], ['https://x/assets/bad.js', page()], ['https://x/assets/gone.js', page()],
  ['https://x/assets/still.css', page()], ['https://x/log', page()],
])
const cache = {
  keys: async () => [...store.keys()].map((url) => ({ url })), match: async ({ url }) => store.get(url),
  delete: async ({ url }) => store.delete(url), put: async ({ url }, r) => void store.set(url, r),
}
const asked = []
const get = async (url) => {
  asked.push(url)
  if (url.endsWith('gone.js')) return new Response('', { status: 404 })
  return url.endsWith('still.css') ? page() : js('fresh')
}
assert.equal(await M.replaceBadCopies({ keys: async () => ['precache'], open: async () => cache }, get), 3)
assert.deepEqual([...store.keys()].sort(), ['https://x/assets/bad.js', 'https://x/assets/good.js', 'https://x/log'])
assert.equal(await store.get('https://x/assets/bad.js').text(), 'fresh')
assert.equal(await store.get('https://x/assets/good.js').text(), 'good')
assert.ok(!asked.includes('https://x/assets/good.js') && !asked.includes('https://x/log'), 'good copies and pages are left alone')
assert.equal(await M.replaceBadCopies(undefined, get), 0)

// One reload, then not again for a minute.
navigator.onLine = false
assert.equal(M.canRecover(), false, 'offline')
navigator.onLine = true
assert.equal(M.canRecover(), true)
let reloads = 0
await Promise.all([M.recover(() => reloads++), M.recover(() => reloads++)])
assert.equal(reloads, 1)
const after = await import('../src/lib/missingFile.js?reloaded') // the page after the reload
assert.equal(after.canRecover(), false, 'no loop')
assert.equal(after.canRecover(Date.now() + 61_000), true)
globalThis.sessionStorage = { getItem: () => null, setItem: () => { throw new Error('off') }, removeItem: () => {} }
assert.equal(after.canRecover(), false, 'no storage: never by itself')

// vercel.json: every page still opens the app, a missing app file doesn't.
const { source } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).rewrites[0]
const opensApp = (path) => new RegExp(`^${source}$`).test(path)
for (const p of ['/', '/log', '/split/abc/day/d', '/exercises/leg-press', '/assets-guide']) assert.ok(opensApp(p), p)
for (const p of ['/assets/users-BHUC9r2p.js', '/assets/index-x.css']) assert.ok(!opensApp(p), p)

console.log('missing files: all checks passed')
