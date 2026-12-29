// Checks that the exercises listed under a muscle add up to the number they're
// listed under, for every chart that opens (lib/muscleSources.js).
//
//   node scripts/test-muscle-sources.mjs
//
// Loaded through Vite's SSR loader like the audits; reads only, writes nothing.
// Exits 1 on the first failed check.

import { createServer } from 'vite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const plan = await server.ssrLoadModule('/src/lib/planStats.js')
const { effectiveWeeklyVolume } = await server.ssrLoadModule('/src/lib/engine.js')
const { monthMuscleSets } = await server.ssrLoadModule('/src/lib/dashboard.js')
const db = JSON.parse(readFileSync(join(ROOT, 'src/data/exercises.json'), 'utf8')).exercises

let passed = 0
function check(name, ok, detail = '') {
  if (!ok) {
    console.error(`FAIL  ${name}${detail ? `\n      ${detail}` : ''}`)
    server.close()
    process.exit(1)
  }
  passed++
}
// A list is rounded to two decimals per line, its total to one.
const addsUp = (name, rows, value) => {
  for (const r of rows) {
    const sum = r.sources.reduce((a, s) => a + s.credit, 0)
    check(`${name}: ${r.muscle}`, Math.abs(sum - r[value]) <= 0.051 + 0.005 * r.sources.length + (rows.slack || 0), `lines ${sum}, total ${r[value]}`)
    for (const s of r.sources) {
      if (!s.parts) continue
      const parts = s.parts.reduce((a, p) => a + p.credit, 0)
      check(`${name}: ${s.name} parts`, Math.abs(parts - s.credit) <= 0.006 * (s.parts.length + 1), `${parts} vs ${s.credit}`)
    }
  }
}

const now = Date.now()
const planned = (ex, sets) => ({ id: ex.id, exerciseId: ex.id, name: ex.name, sets })
const logged = (ex, sets) => ({
  id: ex.id, exerciseId: ex.id, name: ex.name,
  sets: [{ type: 'warmup', reps: 5, weight: 20 }, ...Array.from({ length: sets }, () => ({ reps: 8, weight: 50, rir: 1 }))],
})
const custom = { id: 'x', name: 'My biceps thing' }
const walk = { id: 'w', kind: 'cardio', name: 'Incline Walk', sets: [{ duration: 5 }] }

// The one he asked about: two Zercher sets are the whole of the day's biceps.
const zercher = db.find((e) => e.name === 'Barbell Zercher Squat')
const day = { exercises: [planned(zercher, 2), { ...walk, sets: 1 }] }
const [biceps] = plan.withSources(plan.dayStats(day).muscles.filter((m) => m.muscle === 'Biceps'), plan.daySources([day]))
check('Zercher: biceps', biceps.sets === 0.3 && JSON.stringify(biceps.sources) === JSON.stringify([{ name: zercher.name, sets: 2, credit: 0.25 }]), JSON.stringify(biceps))

// Every exercise in the bank, ten to a day, both planned and logged.
for (let i = 0; i < db.length; i += 10) {
  const some = db.slice(i, i + 10)
  const d = { exercises: [...some.map((e, k) => planned(e, 1 + (k % 4))), planned(custom, 2)] }
  const s = { id: `s${i}`, date: now, exercises: [...some.map((e, k) => logged(e, 1 + (k % 4))), logged(custom, 2), walk] }
  const muscles = plan.dayStats(d).muscles
  addsUp(`day ${i}`, plan.withSources(muscles, plan.daySources([d])), 'sets')
  const session = plan.sessionStats(s).muscles
  check(`plan and log agree ${i}`, JSON.stringify(plan.sessionSources([s])) === JSON.stringify(plan.daySources([d])) && JSON.stringify(session) === JSON.stringify(muscles))
  // A slice adds up rounded muscles, so it can be off by a tenth more.
  const donut = plan.withSources(plan.donutRows(session), plan.sessionSources([s]), { donut: true })
  donut.slack = 0.2
  addsUp(`donut ${i}`, donut, 'value')
  check(`donut ${i}: no more sets than were done`, donut.every((r) => r.sources.every((x) => x.sets <= 4)))
  addsUp(`volume ${i}`, effectiveWeeklyVolume([s], { days: 7, now }), 'sets')
  addsUp(`month ${i}`, monthMuscleSets([s], new Date(now).getFullYear(), new Date(now).getMonth()), 'sets')
}

console.log(`${passed} checks passed`)
await server.close()
