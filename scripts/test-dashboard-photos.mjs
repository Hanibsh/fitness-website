// The dashboard's Photos card (lib/dashboardPhotos.js): whose photos show, the
// crop maths, and how far a photo is shrunk.
//
//   node scripts/test-dashboard-photos.mjs
//
// Loaded through Vite's SSR loader like the audits; reads only, writes nothing.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { cleanPhotos, cropStyle, panCrop, shownPath, shrinkSteps, withShown, zoomCrop, PHOTO_LIMIT, ZOOM_MAX } = await server.ssrLoadModule('/src/lib/dashboardPhotos.js')

let n = 0
const test = (name, fn) => { fn(); n++; console.log(`ok  ${name}`) }
const near = (a, b, why) => assert(Math.abs(a - b) < 0.01, `${why}: ${a} vs ${b}`)
const middle = { x: 0.5, y: 0.5, zoom: 1 }

try {
  test('only the owner’s photos, five at most, no repeats, junk crops put right', () => {
    const p = (path, more) => ({ path, ...more })
    assert.deepEqual(cleanPhotos([p('b/1.jpg'), p('a/1.jpg'), p('a/1.jpg'), p('ab/2.jpg'), null, {}], 'a').map((q) => q.path), ['a/1.jpg'])
    assert.deepEqual(cleanPhotos([p('a/1.jpg')], null), [])
    assert.deepEqual(cleanPhotos('nope', 'a'), [])
    assert.equal(cleanPhotos(Array.from({ length: 9 }, (_, i) => p(`a/${i}.jpg`)), 'a').length, PHOTO_LIMIT)
    assert.deepEqual(cleanPhotos([p('a/1.jpg', { x: -3, y: 'x', zoom: 99 })], 'a')[0], { path: 'a/1.jpg', x: 0, y: 0.5, zoom: ZOOM_MAX })
  })

  // Where the photo's left/top edge is in the frame, px.
  const edge = (c, photo, frame, side, at) => -c[at] * (photo[side] * Math.max(frame.w / photo.w, frame.h / photo.h) * c.zoom - frame[side])
  let seed = 3
  const rand = (k) => (seed = (seed * 16807) % 2147483647) % k

  test('500 random drags: the photo follows the finger exactly, or stops at its edge', () => {
    for (let i = 0; i < 500; i++) {
      const photo = { w: 200 + rand(3000), h: 200 + rand(3000) }
      const frame = { w: 100 + rand(500), h: 100 + rand(500) }
      const from = { x: rand(101) / 100, y: rand(101) / 100, zoom: 1 + rand(200) / 100 }
      const move = { dx: rand(400) - 200, dy: rand(400) - 200 }
      const to = panCrop(from, move, photo, frame)
      for (const [side, at, d] of [['w', 'x', move.dx], ['h', 'y', move.dy]]) {
        assert(to[at] >= 0 && to[at] <= 1)
        if (to[at] > 0 && to[at] < 1 && to[at] !== from[at]) near(edge(to, photo, frame, side, at) - edge(from, photo, frame, side, at), d, 'drag')
      }
    }
  })
  test('zooming keeps what’s in the middle there, and goes back to where it was', () => {
    const photo = { w: 1500, h: 2000 }
    const frame = { w: 300, h: 300 }
    const from = { x: 0.5, y: 0.4, zoom: 1.5 }
    const to = zoomCrop(from, 2.5, photo, frame)
    for (const [side, at] of [['w', 'x'], ['h', 'y']]) {
      near((150 - edge(from, photo, frame, side, at)) / 1.5, (150 - edge(to, photo, frame, side, at)) / 2.5, 'middle')
    }
    const back = zoomCrop(to, 1.5, photo, frame)
    near(back.x, from.x, 'x')
    near(back.y, from.y, 'y')
    assert.equal(zoomCrop(middle, 9, photo, frame).zoom, ZOOM_MAX)
    assert.deepEqual(zoomCrop(middle, 0.2, photo, frame), middle)
  })
  test('a photo the frame’s own shape can’t be dragged until it’s zoomed', () => {
    const photo = { w: 1000, h: 1000 }
    const frame = { w: 200, h: 200 }
    assert.deepEqual(panCrop(middle, { dx: 50, dy: 50 }, photo, frame), middle)
    assert.equal(panCrop({ ...middle, zoom: 2 }, { dx: 50, dy: 0 }, photo, frame).x, 0.25)
    assert.equal(cropStyle(middle).transform, undefined)
  })
  test('shrinking: 2000 px first, never bigger than it was, quality before size', () => {
    const steps = [...shrinkSteps(4000, 3000)]
    assert.deepEqual(steps[0], { width: 2000, height: 1500, quality: 0.85 })
    assert.deepEqual(steps[2], { width: 2000, height: 1500, quality: 0.7 })
    assert.equal(steps[3].width, 1600)
    assert.deepEqual([...shrinkSteps(800, 600)][0], { width: 800, height: 600, quality: 0.85 })
  })
  test('the photo the card is on: one at most, the first when none is', () => {
    const p = (path, more) => ({ path, ...more })
    const list = cleanPhotos([p('a/1.jpg'), p('a/2.jpg', { shown: true }), p('a/3.jpg', { shown: true })], 'a')
    assert.deepEqual(list.map((q) => q.shown), [undefined, true, undefined])
    assert.equal(shownPath(list), 'a/2.jpg')
    assert.equal(shownPath(cleanPhotos(withShown(list, 'a/3.jpg'), 'a')), 'a/3.jpg')
    assert.equal(shownPath(cleanPhotos(withShown(list, 'a/gone.jpg'), 'a')), 'a/1.jpg')
    assert.equal(shownPath([]), undefined)
  })
  console.log(`\n${n} passed`)
} finally {
  await server.close()
}
