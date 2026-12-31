// The plain words on a user's finished split (lib/program.js effortLine,
// setsText, frequencyText): built from the split's own numbers.
//
//   node scripts/test-split-words.mjs
//
// Loaded through Vite's SSR loader like the audits; reads only, writes nothing.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const server = await createServer({ root: join(dirname(fileURLToPath(import.meta.url)), '..'), server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const [P, GEN] = await Promise.all(['program', 'generator'].map((f) => server.ssrLoadModule(`/src/lib/${f}.js`)))

let n = 0
const is = (name, got, want) => { n++; assert.deepEqual(got, want, name) }
const split = (answers) => GEN.generateProgram({ answers: { schedule: 'rotation', equipment: 'gym', volume: 'standard', focus: [], ...answers } }).program
const withRir = (...targets) => ({ days: [{ kind: 'train', exercises: targets.map((rirTarget) => ({ rirTarget })) }] })
const line = (reps) => `End each set when you could still do ${reps}.`

// ---- how hard
is('beginner', P.effortLine(split({ daysPerWeek: 3, experience: 'beginner' })), line('2–3 more reps'))
is('intermediate', P.effortLine(split({ daysPerWeek: 4, experience: 'intermediate' })), line('1–3 more reps'))
is('advanced', P.effortLine(split({ daysPerWeek: 4, experience: 'advanced' })), line('1–2 more reps'))
is('one number', P.effortLine(withRir({ low: 2, high: 2 })), line('2 more reps'))
is('one rep', P.effortLine(withRir({ low: 1, high: 1 })), line('1 more rep'))
is('up to one', P.effortLine(withRir({ low: 0, high: 1 })), line('0–1 more rep'))
is('only failure', P.effortLine(withRir({ low: 0, high: 0 })), 'End each set when you can’t do another rep.')
is('emptied by hand', P.effortLine(withRir({ low: '', high: '' }, { low: 2, high: '' })), line('2 more reps'))
is('typed by hand', P.effortLine(withRir({ low: '2', high: '3' })), line('2–3 more reps'))
is('nothing set', P.effortLine(withRir(null, { low: '', high: '' })), null)
is('cardio has none', P.effortLine({ days: [{ exercises: [{ kind: 'cardio', rirTarget: { low: 5, high: 5 } }] }] }), null)

// ---- how much
is('sets of a range', P.setsText({ sets: 2, repRange: { low: 6, high: 10 } }), '2 sets of 6–10')
is('one set', P.setsText({ sets: 1, repRange: { low: 8, high: 8 } }), '1 set of 8')
is('no range', P.setsText({ sets: 3, repRange: null }), '3 sets')
is('half a range', P.setsText({ sets: 3, repRange: { low: '', high: 12 } }), '3 sets of 12')

// ---- how often
for (const d of [2, 3, 4, 5]) is(`${d} days`, P.frequencyText(split({ daysPerWeek: d, experience: 'beginner' })), `${d} days a week`)
is('6 days', P.frequencyText(split({ daysPerWeek: 6, experience: 'beginner' })), '6 workouts every 8 days')
is('three versions', P.frequencyText(split({ daysPerWeek: 4, experience: 'intermediate', versions: 3 })), '4 days a week')

console.log(`split words: ${n} checks passed`)
await server.close()
