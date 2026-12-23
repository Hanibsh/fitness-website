// Checks where Back goes (lib/back.js): the page before, passing over deleted
// pages and repeats, or the page above when there's nothing behind.
//
//   node scripts/test-back.mjs
//
// Exits 1 if a check failed.

import { createServer } from 'vite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { noteStep, noteGone, stepsBack, parentOf, isHome } = await server.ssrLoadModule('/src/lib/back.js')

let failed = 0
function check(name, cond) {
  console.log(`${cond ? 'ok  ' : 'FAIL'}  ${name}`)
  if (!cond) failed++
}

const walk = (...urls) => urls.reduce((t, u, i) => noteStep(t, i, u), { steps: {}, gone: [], floor: 0 })
// Where Back lands from the last page of a walk.
const back = (trail, idx = Math.max(...Object.keys(trail.steps).map(Number))) => {
  const n = stepsBack(trail, idx, trail.steps[idx])
  return n ? trail.steps[idx - n] : `up:${parentOf(trail.steps[idx])}`
}

check('back to the page before', back(walk('/', '/calendar', '/split/a/day/b')) === '/calendar')
check('the same page from somewhere else goes there instead', back(walk('/', '/exercises/x', '/tools/tdee')) === '/exercises/x')
check('its search comes along', back(walk('/exercises?q=curl', '/exercises/x')) === '/exercises?q=curl')
check('the same page twice is one step', back(walk('/', '/programs', '/programs?start=build')) === '/')
check('/dashboard and / are the same page', back(walk('/tools', '/dashboard', '/')) === '/tools')
check('going back then somewhere new forgets the old way', back(noteStep(walk('/', '/programs', '/split/a'), 1, '/tools')) === '/')

let t = noteGone(walk('/', '/programs', '/split/a', '/split/a/day/b', '/programs'), '/split/a')
check('a deleted split and its days are passed over', back(t) === '/')
t = noteGone(walk('/', '/split/ab', '/programs'), '/split/a')
check('one whose id only starts the same isn’t', back(t) === '/split/ab')
t = noteGone(walk('/coach', '/coach/c', '/coach/c/split/p', '/coach'), '/coach/c')
check('a deleted client takes their pages along', back(t) === 'up:/')

check('opened from a link: the page above', back(walk('/tools/tdee')) === 'up:/tools')
t = { ...walk('/', '/coach', '/', '/tools', '/tools/ffmi'), floor: 2 }
check('back still works after an account change', back(t) === '/tools')
check('but never into the other account’s pages', back(t, 2) === 'up:/')
check('a step from before the trail was kept still counts', stepsBack({ steps: { 3: '/tools' }, gone: [], floor: 0 }, 3, '/tools') === 1)

// Every page in App.jsx has a page above it that's also in App.jsx, ending home.
const app = readFileSync(join(ROOT, 'src/App.jsx'), 'utf8')
const routes = []
const parents = []
for (const line of app.split('\n')) {
  if (/<\/Route>/.test(line)) { parents.pop(); continue }
  const path = line.match(/<Route path="([^"]+)"/)?.[1]
  if (!path) continue
  const full = path.startsWith('/') ? path : `${parents.join('/')}/${path}`
  routes.push(full)
  if (!/\/>\s*$/.test(line.trim()) || /element=\{<\w+ \/>\}>\s*$/.test(line.trim())) parents.push(full)
}
const matches = (url) => routes.some((r) => new RegExp(`^${r.replace(/:\w+/g, '[^/]+')}$`).test(url))
const lost = routes.filter((r) => {
  let url = r.replace(/:(\w+)/g, 'x-$1')
  for (let i = 0; i < 6; i++) {
    if (isHome(url)) return false
    url = parentOf(url)
    if (!matches(url)) return true
  }
  return true
})
check(`all ${routes.length} pages lead home${lost.length ? ` (not: ${lost.join(', ')})` : ''}`, routes.length > 40 && !lost.length)
check('a split day in the coach area goes up to its split', parentOf('/coach/c/split/p/day/d') === '/coach/c/split/p')
check('and that to the client', parentOf('/coach/c/split/p') === '/coach/c')

await server.close()
if (failed) {
  console.error(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log('\nall back checks passed')
process.exit(0)
