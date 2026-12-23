// The PC dashboard's grid and saved layout. Run: node scripts/test-dashboard-grid.mjs
import assert from 'node:assert/strict'
import { DASHBOARD_CARDS, cardSize, defaultLayout, isDefaultLayout, layoutRows, normalizeLayout, reorderCards, resizeCard, shownCards, toggleCard } from '../src/lib/dashboardLayout.js'
import { GRID_COLS, GRID_GAP, dropIndex, moveItem, packCards, settleCards } from '../src/lib/dashboardGrid.js'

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
test('a layout saved before sizes keeps its order, and the session card goes near the top', () => {
  const old = { order: DASHBOARD_CARDS.map((c) => c.id).filter((id) => id !== 'session'), hidden: ['cardio'] }
  assert.deepEqual(normalizeLayout(old).order.slice(0, 2), ['today', 'session'])
  const moved = { ...old, order: ['goals', ...old.order.filter((id) => id !== 'goals')] }
  assert.deepEqual(normalizeLayout(moved).order.slice(0, 3), ['session', 'goals', 'today'])
  assert.deepEqual(normalizeLayout(old).sizes, {})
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
test('moving a card leaves the switched-off ones in place', () => {
  const l = defaultLayout()
  const ids = shownCards(l)
  const next = reorderCards(l, moveItem(ids, 0, 5))
  assert.deepEqual(shownCards(next), moveItem(ids, 0, 5))
  for (const id of l.hidden) assert.equal(next.order.indexOf(id), l.order.indexOf(id))
})
test('phone rows: the session card between two half cards never splits the pair', () => {
  const ids = defaultLayout().order.filter((id) => !['session', 'goals', 'records'].includes(id))
  const l = normalizeLayout({ order: ['goals', 'session', 'records', ...ids], hidden: [] })
  assert.deepEqual(layoutRows(l, (id) => id !== 'session')[0], ['goals', 'records'])
})
console.log(`\n${n} passed`)
