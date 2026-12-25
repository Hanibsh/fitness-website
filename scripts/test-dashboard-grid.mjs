// The PC dashboard's grid and saved layout. Run: node scripts/test-dashboard-grid.mjs
import assert from 'node:assert/strict'
import { DASHBOARD_CARDS, cardSize, defaultLayout, isDefaultLayout, layoutRows, normalizeLayout, addCard, moveInList, placeCards, reorderCards, resizeCard, shownCards, sizeOptions, toggleCard } from '../src/lib/dashboardLayout.js'
import { GRID_COLS, GRID_GAP, dropCard, dropIndex, freeCards, moveItem, packCards, placeAtEnd, placesFrom, resizeFree, settleCards } from '../src/lib/dashboardGrid.js'

let n = 0
const test = (name, fn) => { fn(); n++; console.log(`ok  ${name}`) }

const clean = (spots) => {
  const all = [...spots.values()]
  for (const a of all) {
    assert(a.col >= 0 && a.col + a.w <= GRID_COLS && a.y >= 0, `${a.id} is off the grid`)
    for (const b of all) {
      if (a.id >= b.id) continue
      const sideBySide = a.col + a.w <= b.col || b.col + b.w <= a.col
      const stacked = a.y + a.h + GRID_GAP <= b.y || b.y + b.h + GRID_GAP <= a.y
      assert(sideBySide || stacked, `${a.id} overlaps ${b.id}`)
    }
  }
}
const xy = (spots) => Object.fromEntries([...spots].map(([id, c]) => [id, [c.col, c.y]]))
let seed = 7
const rand = (k) => (seed = (seed * 16807) % 2147483647) % k
const randomItems = () => Array.from({ length: 1 + rand(27) }, (_, i) => ({ id: `c${String(i).padStart(2, '0')}`, w: 1 + rand(3), h: 60 + rand(900) }))

test('cards never overlap or leave the grid, 300 random dashboards', () => {
  for (let i = 0; i < 300; i++) {
    const items = randomItems()
    const spots = packCards(items)
    clean(spots)
    const grown = items.map((it) => (rand(4) ? it : { ...it, h: 60 + rand(1200) }))
    const settled = settleCards(grown, spots)
    clean(settled)
    for (const it of items) assert.equal(settled.get(it.id).col, spots.get(it.id).col)
  }
})
test('a small card sits top right of a medium one, the next tucks under it', () => {
  const s = packCards([{ id: 'a', w: 2, h: 300 }, { id: 'b', w: 1, h: 100 }, { id: 'c', w: 2, h: 200 }, { id: 'd', w: 1, h: 100 }])
  assert.deepEqual([s.get('b').col, s.get('b').y], [2, 0])
  assert.deepEqual([s.get('d').col, s.get('d').y], [2, 124])
})
test('a card held where it already is stays put, and one held over a reachable spot lands there', () => {
  for (let i = 0; i < 60; i++) {
    const items = randomItems()
    const from = rand(items.length)
    const id = items[from].id
    const now = packCards(items).get(id)
    assert.equal(dropIndex(items, id, { x: now.col * 400, y: now.y }, 400), from)
    const goal = packCards(moveItem(items, from, rand(items.length))).get(id)
    const to = dropIndex(items, id, { x: goal.col * 400, y: goal.y }, 400)
    const got = packCards(moveItem(items, from, to)).get(id)
    assert.deepEqual([got.col, got.y], [goal.col, goal.y])
  }
})
const FIRST = ['today', 'session', 'photos', 'calendar']
const label = (id) => DASHBOARD_CARDS.find((c) => c.id === id).label
const byLabel = (ids) => [...ids].sort((a, b) => label(a).localeCompare(label(b), 'en'))
// On first, then the ones that are off, alphabetically; the first ones always on.
const tidy = (l) => {
  assert.equal(l.order.length, DASHBOARD_CARDS.length)
  assert.deepEqual(l.order.slice(-l.hidden.length || l.order.length), l.hidden)
  assert.deepEqual(l.hidden, byLabel(l.hidden))
  for (const id of FIRST) assert(!l.hidden.includes(id))
  assert.deepEqual(normalizeLayout(l), l)
}
test('default: Today, Photos, Calendar, then alphabetical', () => {
  const l = defaultLayout()
  tidy(l)
  const on = shownCards(l)
  assert.deepEqual(on.slice(0, 4), FIRST)
  assert.deepEqual(on.slice(4), byLabel(on.slice(4)))
})
test('a layout from before: the first cards go up once, the others that are on keep their order', () => {
  const others = DASHBOARD_CARDS.map((c) => c.id).filter((id) => id !== 'session')
  const old = { order: ['volume', 'goals', ...others.filter((id) => id !== 'volume' && id !== 'goals')], hidden: others.filter((id) => !['goals', 'volume', 'calendar'].includes(id)) }
  const l = normalizeLayout(old)
  tidy(l)
  assert.deepEqual(shownCards(l), [...FIRST, 'volume', 'goals'])
  assert.deepEqual(l.sizes, {})
  const moved = reorderCards(l, ['volume', 'goals', 'photos', 'calendar', 'today', 'session'])
  tidy(moved)
  assert.deepEqual(shownCards(moved), ['volume', 'goals', 'photos', 'calendar', 'today', 'session'])
})
test('a PC page arranged before: nothing on it moves, and photos that were off go last', () => {
  const places = [{ id: 'goals', col: 0, space: 12 }, { id: 'photos', col: 1, space: 0 }, { id: 'today', col: 1, space: 40 }, { id: 'session', col: 0, space: 0 }, { id: 'calendar', col: 1, space: 0 }]
  const old = { order: ['goals', 'photos', 'today', 'session', 'calendar'], hidden: ['photos', ...DASHBOARD_CARDS.map((c) => c.id).filter((id) => !['goals', ...FIRST].includes(id))], places }
  const l = normalizeLayout(old)
  tidy(l)
  assert.deepEqual(l.places.map((p) => p.id), ['goals', 'today', 'session', 'calendar', 'photos'])
  const items = (ids) => ids.map((id) => ({ id, w: cardSize(l, id), h: 200 }))
  const before = xy(freeCards(items(['goals', 'today', 'session', 'calendar']), places))
  const { photos, ...rest } = xy(freeCards(items(shownCards(l)), l.places))
  assert(photos[1] >= rest.session[1] + 200 + GRID_GAP)
  assert.deepEqual(rest, before)
  // The coach card was a card for an hour: a layout saved then just loses it.
  assert.deepEqual(normalizeLayout({ ...l, order: ['coach', ...l.order], places: [{ id: 'coach', col: 0, space: 0 }, ...l.places] }), l)
})
test('switched on: right after the last one that is on. Off: back to its alphabetical spot', () => {
  let l = reorderCards(defaultLayout(), moveItem(shownCards(defaultLayout()), 0, 6))
  for (let i = 0; i < 300; i++) {
    const { id, locked } = DASHBOARD_CARDS[rand(DASHBOARD_CARDS.length)]
    const was = shownCards(l)
    const next = toggleCard(l, id, !was.includes(id))
    tidy(next)
    assert.deepEqual(shownCards(next), locked ? was : was.includes(id) ? was.filter((o) => o !== id) : [...was, id])
    l = next
  }
})
test('sizes: saved, dropped when back to default, refused when too small, kept by other edits', () => {
  let l = resizeCard(defaultLayout(), 'recovery', 2)
  assert.equal(cardSize(l, 'recovery'), 2)
  assert(!isDefaultLayout(l))
  assert.equal(cardSize(toggleCard(l, 'cardio', true), 'recovery'), 2)
  assert.equal(cardSize(reorderCards(l, [...shownCards(l)].reverse()), 'recovery'), 2)
  assert.equal(cardSize(resizeCard(l, 'calendar', 1), 'calendar'), 2)
  assert.equal(cardSize(normalizeLayout({ ...l, sizes: { recovery: 9, nope: 1, goals: '2' } }), 'recovery'), 1)
  l = resizeCard(l, 'recovery', 1)
  assert(isDefaultLayout(l))
})
test('the Photos card: always on, small or medium, never wide', () => {
  const l = toggleCard(defaultLayout(), 'photos', false)
  assert(!l.hidden.includes('photos'))
  assert.equal(cardSize(l, 'photos'), 1)
  assert.equal(cardSize(resizeCard(l, 'photos', 2), 'photos'), 2)
  assert.equal(cardSize(resizeCard(l, 'photos', 3), 'photos'), 1)
  assert.deepEqual(sizeOptions('photos').map((o) => o.label), ['S', 'M'])
})
test('Split progress folded into Your split: on if either was, in that card\'s spot', () => {
  const order = [...defaultLayout().order, 'splitAge']
  const old = (hidden, more = {}) => normalizeLayout({ order, hidden, ...more })
  const only = old(['split'], { sizes: { splitAge: 2 }, places: [{ id: 'split', col: 0, space: 0 }, { id: 'splitAge', col: 2, space: 40 }] })
  assert(!only.hidden.includes('split') && !only.order.includes('splitAge'))
  assert.equal(shownCards(only).at(-1), 'split')
  assert.equal(cardSize(only, 'split'), 2)
  assert.deepEqual(only.places.filter((p) => p.id === 'split'), [{ id: 'split', col: 2, space: 40 }])
  assert.deepEqual(normalizeLayout(only), only)
  for (const hidden of [[], ['splitAge']]) {
    assert(!old(hidden).hidden.includes('split'))
    assert.equal(old(hidden).order.filter((id) => id === 'split').length, 1)
  }
  assert(old(['split', 'splitAge']).hidden.includes('split'))
})
test('Rest times folded into Training time: on if either was, in that card\'s spot', () => {
  const now = defaultLayout().order.filter((id) => id !== 'time')
  const at = now.indexOf('effort') + 1
  const order = [...now.slice(0, at), 'rest', ...now.slice(at), 'time']
  const old = (hidden, more = {}) => normalizeLayout({ order, hidden, ...more })
  const only = old(['time'], { sizes: { rest: 2 }, places: [{ id: 'time', col: 0, space: 0 }, { id: 'rest', col: 2, space: 40 }] })
  assert(!only.hidden.includes('time') && !only.order.includes('rest'))
  assert.equal(shownCards(only)[shownCards(only).indexOf('effort') + 1], 'time')
  assert.equal(cardSize(only, 'time'), 2)
  assert.deepEqual(only.places.filter((p) => p.id === 'time'), [{ id: 'time', col: 2, space: 40 }])
  assert.deepEqual(normalizeLayout(only), only)
  for (const hidden of [[], ['rest']]) {
    assert(!old(hidden).hidden.includes('time'))
    assert.equal(shownCards(old(hidden)).at(-1), 'time')
  }
  assert(old(['rest', 'time']).hidden.includes('time'))
})
test('Lifetime statistics joined Workouts: on if either was, in that card\'s spot', () => {
  const now = defaultLayout().order.filter((id) => id !== 'activity')
  const order = ['lifetime', ...now, 'activity']
  const old = (hidden, more = {}) => normalizeLayout({ order, hidden, ...more })
  const only = old(['activity'], { sizes: { lifetime: 1 }, places: [{ id: 'activity', col: 1, space: 0 }, { id: 'lifetime', col: 0, space: 40 }] })
  assert(!only.hidden.includes('activity') && !only.order.includes('lifetime'))
  assert.equal(shownCards(only)[FIRST.length], 'activity')
  assert.equal(cardSize(only, 'activity'), 1)
  assert.deepEqual(only.places.filter((p) => p.id === 'activity'), [{ id: 'activity', col: 0, space: 40 }])
  assert.deepEqual(normalizeLayout(only), only)
  for (const hidden of [[], ['lifetime']]) {
    assert(!old(hidden).hidden.includes('activity'))
    assert.equal(shownCards(old(hidden)).at(-1), 'activity')
  }
  assert(old(['lifetime', 'activity']).hidden.includes('activity'))
})
test('moving a card leaves the switched-off ones in place', () => {
  const l = defaultLayout()
  const ids = shownCards(l)
  const next = reorderCards(l, moveItem(ids, 0, 5))
  assert.deepEqual(shownCards(next), moveItem(ids, 0, 5))
  for (const id of l.hidden) assert.equal(next.order.indexOf(id), l.order.indexOf(id))
})
test('phone rows: the session card between two half cards never splits the pair', () => {
  const ids = defaultLayout().order.filter((id) => !['session', 'goals', 'records'].includes(id))
  const l = normalizeLayout({ v: 2, order: ['goals', 'session', 'records', ...ids], hidden: [] })
  assert.deepEqual(layoutRows(l, (id) => id !== 'session')[0], ['goals', 'records'])
})

test('Recent PRs joined Personal records: a saved layout keeps the one that was on', () => {
  const rest = defaultLayout().order.filter((id) => id !== 'records')
  const saved = (hidden, more) => ({ order: ['recentPrs', ...rest, 'records'], hidden, ...more })
  const last = (l) => shownCards(l).at(-1) === 'records' && !l.order.includes('recentPrs')
  const on = (l) => !l.hidden.includes('records')
  const both = normalizeLayout(saved([]))
  assert(last(both) && on(both))
  assert(on(normalizeLayout(saved(['recentPrs']))))
  assert(!on(normalizeLayout(saved(['recentPrs', 'records']))))
  const recent = normalizeLayout(saved(['records'], {
    sizes: { recentPrs: 2 },
    places: [{ id: 'records', col: 0, space: 0 }, { id: 'recentPrs', col: 2, space: 40 }],
  }))
  assert(on(recent) && shownCards(recent)[FIRST.length] === 'records')
  assert.equal(recent.order.filter((id) => id === 'records').length, 1)
  assert.equal(cardSize(recent, 'records'), 2)
  assert.deepEqual(recent.places.filter((p) => p.id === 'records'), [{ id: 'records', col: 2, space: 40 }])
  assert.deepEqual(normalizeLayout(recent), recent)
})

// ---- Gaps ----------------------------------------------------------------------
// One column of three: a 0-200, b 224-724, c 748-848.
const stack = () => packCards([{ id: 'a', w: 1, h: 200 }, { id: 'x', w: 2, h: 2000 }, { id: 'b', w: 1, h: 500 }, { id: 'c', w: 1, h: 100 }])

test('300 random dashboards, 10 random moves and resizes each: never an overlap, and saving changes nothing', () => {
  for (let i = 0; i < 300; i++) {
    let items = randomItems()
    let spots = packCards(items)
    for (let k = 0; k < 10; k++) {
      const { id } = items[rand(items.length)]
      if (rand(4)) spots = dropCard(spots, id, { col: rand(5) - 1, y: rand(6000) - 200 })
      else {
        const w = 1 + rand(3)
        items = items.map((it) => (it.id === id ? { ...it, w } : it))
        spots = resizeFree(spots, id, w)
      }
      clean(spots)
      assert.deepEqual(xy(freeCards(items, placesFrom(spots))), xy(spots))
    }
    clean(freeCards(items.map((it) => ({ ...it, h: 60 + rand(1200) })), placesFrom(spots)))
  }
})
test('picked up and put back: nothing moves', () => {
  for (let i = 0; i < 100; i++) {
    const spots = packCards(randomItems())
    for (const c of spots.values()) assert.deepEqual(xy(dropCard(spots, c.id, { col: c.col, y: c.y + rand(5) - 2 })), xy(spots))
  }
})
test('dropped on empty space: it stays there, and so does the hole it left', () => {
  const s = packCards([{ id: 'a', w: 1, h: 200 }, { id: 'b', w: 1, h: 200 }, { id: 'c', w: 1, h: 200 }, { id: 'd', w: 1, h: 200 }])
  const next = xy(dropCard(s, 'a', { col: 2, y: 600 }))
  assert.deepEqual(next, { ...xy(s), a: [2, 600] })
})
test('a gap keeps its size when the card above it grows', () => {
  const items = [{ id: 'a', w: 1, h: 200 }, { id: 'b', w: 1, h: 100 }]
  const s = dropCard(packCards(items), 'b', { col: 0, y: 408 })
  assert.equal(s.get('b').y, 408)
  const grown = freeCards([{ ...items[0], h: 500 }, items[1]], placesFrom(s))
  assert.equal(grown.get('b').y - 500, 408 - 200)
})
test('nudged down in a full column: opens a gap above it and pushes the rest', () => {
  assert.deepEqual(xy(dropCard(stack(), 'b', { col: 0, y: 324 })), { a: [0, 0], b: [0, 324], c: [0, 848], x: [1, 0] })
})
test('dragged past a neighbour, down or up: the two swap with no hole', () => {
  assert.deepEqual(xy(dropCard(stack(), 'a', { col: 0, y: 450 })), { b: [0, 0], a: [0, 524], c: [0, 748], x: [1, 0] })
  assert.deepEqual(xy(dropCard(stack(), 'b', { col: 0, y: 60 })), { b: [0, 0], a: [0, 524], c: [0, 748], x: [1, 0] })
})
test('close to lining up: it lines up', () => {
  const s = packCards([{ id: 'a', w: 1, h: 200 }, { id: 'b', w: 1, h: 100 }, { id: 'c', w: 1, h: 100 }])
  assert.equal(dropCard(s, 'c', { col: 1, y: 140 }).get('c').y, 124)
})
test('saved places: junk dropped, hidden cards keep theirs, one phone move at a time', () => {
  const base = defaultLayout()
  assert.equal(base.places, undefined)
  const l = normalizeLayout({ ...base, places: [{ id: 'goals', col: 1, space: 96.4 }, { id: 'goals', col: 0, space: 0 }, { id: 'nope', col: 0 }, { id: 'today', col: 7 }, { id: 'month', col: 0, space: -5 }] })
  assert.deepEqual(l.places, [{ id: 'goals', col: 1, space: 96 }, { id: 'month', col: 0, space: 0 }])
  assert(!isDefaultLayout(l))
  const next = placeCards(l, [{ id: 'month', col: 2, space: 0 }], { id: 'month', follows: 'today' })
  assert.deepEqual(next.places.map((p) => p.id), ['goals', 'month'])
  assert.deepEqual(next.order, ['today', 'month', ...base.order.filter((id) => id !== 'today' && id !== 'month')])
  assert.deepEqual(placeCards(l, l.places).order, base.order)
})
test('a card moved in the profile list, or just switched on, lands beside the one it follows', () => {
  const items = ['today', 'session', 'goals'].map((id) => ({ id, w: 1, h: 100 }))
  const l = placeCards(defaultLayout(), placesFrom(dropCard(packCards(items), 'goals', { col: 2, y: 480 })))
  const moved = moveInList(l, ['today', 'session', 'goals'], 2, 0)
  assert.deepEqual(moved.places.map((p) => p.id), ['today', 'session'])
  clean(freeCards([items[2], items[0], items[1]], moved.places))
  clean(freeCards([...items, { id: 'cardio', w: 2, h: 300 }], l.places))
})
test('Add cards: 200 random dashboards, the new card goes last and pushes nothing', () => {
  for (let i = 0; i < 200; i++) {
    const items = randomItems()
    const spots = dropCard(packCards(items), items[0].id, { col: rand(3), y: rand(4000) })
    const it = { id: 'new', w: 1 + rand(3), h: 60 + rand(900) }
    const next = freeCards([...items, it], [...placesFrom(spots), placeAtEnd(spots, it.id, it.w)])
    clean(next)
    const { new: at, ...rest } = xy(next)
    assert(at)
    assert.deepEqual(rest, xy(spots))
  }
  const packed = addCard(defaultLayout(), 'cardio')
  assert.equal(shownCards(packed).at(-1), 'cardio')
  assert(!packed.hidden.includes('cardio') && !packed.places)
  const l = placeCards(defaultLayout(), [{ id: 'today', col: 0, space: 0 }, { id: 'goals', col: 1, space: 50 }])
  const free = addCard(l, 'cardio', [...l.places, { id: 'cardio', col: 2, space: 0 }])
  assert.equal(shownCards(free).at(-1), 'cardio')
  assert.deepEqual(free.places.at(-1), { id: 'cardio', col: 2, space: 0 })
})
console.log(`\n${n} passed`)
