// Checks for the recovery map (lib/engine.js muscleRecovery): a set drains a
// muscle once, however many of its regions the exercise lists.
//
//   node scripts/test-recovery.mjs
//
// Loaded through Vite's SSR loader like the audits; reads only, writes nothing.
// Exits 1 on the first failed check.

import { createServer } from 'vite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const { muscleRecovery } = await server.ssrLoadModule('/src/lib/engine.js')
const cfg = await server.ssrLoadModule('/src/lib/engineConfig.js')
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

const HOUR = 3600000
const now = Date.now()
const session = (id, date, ex, sets, rir) => ({
  id, date, unit: 'kg',
  exercises: [{ exerciseId: ex.id, name: ex.name, sets: Array.from({ length: sets }, () => ({ reps: 8, weight: 50, rir, completedAt: date })) }],
})

// Every exercise: one set at 1 RIR drains each muscle by its best-trained
// region, and no region reads more tired than its muscle.
for (const ex of db) {
  const best = {}
  for (const [atom, w] of Object.entries(ex.muscles || {})) {
    const g = cfg.ATOM_TO_GROUP[atom]
    if (g) best[g] = Math.max(best[g] || 0, w)
  }
  const base = cfg.FATIGUE_SCORE_COEF[ex.fatigueScore] * cfg.noveltyMult(0)
  const { muscles } = muscleRecovery([session('s', now, ex, 1, 1)], { now })
  for (const m of muscles) {
    const want = Math.round(100 * (1 - ((best[m.muscle] || 0) * base) / cfg.capacityFor(m.muscle)))
    check(`${ex.name}: ${m.muscle} drains once`, m.recoveryPct === want, `got ${m.recoveryPct}%, want ${want}%`)
    check(`${ex.name}: no region under ${m.muscle}`, m.atoms.every((a) => a.recoveryPct >= m.recoveryPct))
  }
}

// Six bench sets, to failure or near it, against Refalo 2023 (PMC9908800): bar
// speed was back within 48 h. Earlier sessions so the lift isn't new.
const bench = db.find((e) => e.id === 'bench-press-flat')
const done = now - 48 * HOUR
const past = Array.from({ length: 8 }, (_, i) => session(`p${i}`, done - (30 + i * 7) * 24 * HOUR, bench, 3, 1))
for (const rir of [0, 1, 3]) {
  const chest = muscleRecovery([...past, session('x', done, bench, 6, rir)], { now }).muscles.find((m) => m.muscle === 'Chest')
  check(`6 bench sets at ${rir} RIR are ready within 48 h`, chest.status === 'ready', `${chest.recoveryPct}%`)
}

console.log(`recovery checks: ${passed} passed`)
await server.close()
process.exit(0)
