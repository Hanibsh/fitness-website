// Saving a workout on a database that's missing the newest session columns:
// only what the database can't hold is left out, never the workout, and a
// missing warm-up column must not cost the session its length.
//
//   node scripts/test-session-columns.mjs
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

process.env.VITE_SUPABASE_URL ||= 'http://localhost:9'
process.env.VITE_SUPABASE_ANON_KEY ||= 'test'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

// A pretend server: knows `columns`, answers like PostgREST. Nothing leaves here.
let columns = []
let stored = null
globalThis.fetch = async (_url, { body } = {}) => {
  const sent = JSON.parse(body)
  const unknown = Object.keys([sent].flat()[0]).find((k) => !columns.includes(k))
  if (unknown) return Response.json({ code: 'PGRST204', message: `Could not find the '${unknown}' column of 'sessions'` }, { status: 400 })
  stored = sent
  return new Response(null, { status: 201 })
}

const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const R = await server.ssrLoadModule('/src/lib/workoutRemote.js')

const BASE = ['id', 'user_id', 'date', 'name', 'unit', 'exercises']
const TIMES = ['started_at', 'ended_at', 'duration_ms']
const PHASES = ['warmup_ms', 'cooldown_ms']
const session = { id: 'a', date: 1e12, name: 'Push', unit: 'kg', exercises: [], startedAt: 1e12, endedAt: 1e12 + 36e5, durationMs: 36e5, warmupMs: 12e5, cooldownMs: 3e5 }
const ways = {
  finish: () => R.insertRemoteSession('u', session),
  import: () => R.insertRemoteSessions('u', [session]),
  edit: () => R.updateRemoteSession('u', session),
}

let failed = 0
for (const [way, save] of Object.entries(ways)) {
  for (const [name, has] of [['up to date', [...BASE, ...TIMES, ...PHASES]], ['no warm-up columns', [...BASE, ...TIMES]], ['no times at all', BASE]]) {
    columns = has
    stored = null
    try {
      await save()
      const row = [stored].flat()[0]
      assert.deepEqual(Object.keys(row).sort(), [...has].sort())
      assert.equal(row.duration_ms, has.includes('duration_ms') ? 36e5 : undefined)
      assert.equal(row.warmup_ms, has.includes('warmup_ms') ? 12e5 : undefined)
      console.log(`ok  ${way}, ${name}`)
    } catch (e) {
      failed++
      console.error(`FAIL  ${way}, ${name}\n      ${e.message}`)
    }
  }
}

await server.close()
process.exit(failed ? 1 : 0)
