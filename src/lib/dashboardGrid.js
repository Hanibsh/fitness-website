// Where each dashboard card sits on a PC (components/DashboardGrid.jsx draws
// it). Cards come in order as { id, w, h }: `w` columns wide, `h` px tall.
//
// Two ways to lay them out:
//   packCards  until you've moved anything: each card takes the highest free
//              spot it fits in, then the leftmost, so there are no gaps
//   freeCards  from your first move on: every card stays where you put it,
//              with whatever empty space you left around it

export const GRID_COLS = 3
export const GRID_GAP = 24

const overlaps = (a, col, w) => a.col < col + w && col < a.col + a.w

export function packCards(items) {
  const placed = []
  for (const { id, w, h } of items) {
    const tops = [0, ...placed.map((p) => p.y + p.h + GRID_GAP)].sort((a, b) => a - b)
    let spot = null
    for (const y of tops) {
      for (let col = 0; col + w <= GRID_COLS && !spot; col++) {
        const free = placed.every((p) => !overlaps(p, col, w) || y >= p.y + p.h + GRID_GAP || y + h + GRID_GAP <= p.y)
        if (free) spot = { col, y }
      }
      if (spot) break
    }
    placed.push({ id, w, h, ...spot })
  }
  return new Map(placed.map((p) => [p.id, p]))
}

// The same arrangement after a card grew or shrank (a muscle opened, a chart
// switched): every card keeps its column and its turn, and only slides up or
// down. Packing again could throw a card across the page under the cursor.
export function settleCards(items, before) {
  const placed = []
  const turn = [...items].sort((a, b) => before.get(a.id).y - before.get(b.id).y || before.get(a.id).col - before.get(b.id).col)
  for (const { id, w, h } of turn) {
    const { col } = before.get(id)
    const y = placed.reduce((low, p) => (overlaps(p, col, w) ? Math.max(low, p.y + p.h + GRID_GAP) : low), 0)
    placed.push({ id, w, h, col, y })
  }
  return new Map(placed.map((p) => [p.id, p]))
}

export function moveItem(list, from, to) {
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

// Resizing a packed card: of every place `id` could take in the order, the one
// that lands it closest to `x`, `y` (its top left corner). Ties keep the order
// as close to what it was as possible.
export function dropIndex(items, id, { x, y }, colStep) {
  const from = items.findIndex((it) => it.id === id)
  let best = null
  items.forEach((_, to) => {
    const at = packCards(moveItem(items, from, to)).get(id)
    const far = Math.hypot(at.col * colStep - x, at.y - y)
    const shift = Math.abs(to - from)
    if (!best || far < best.far - 0.5 || (far < best.far + 0.5 && shift < best.shift)) best = { to, far, shift }
  })
  return best ? best.to : from
}

// ---- Cards left where you put them -------------------------------------------
// A place is { id, col, space }: the card's column, and the empty px you left
// between it and whatever is above it. Never a fixed height on the page: cards
// grow and shrink with your training and the window, and a gap has to survive
// that without cards running into each other. Places are listed top to bottom.

const bottom = (c) => c.y + c.h
const byTop = (a, b) => a.y - b.y || a.col - b.col
// The first y clear of everything already placed in these columns.
const clearBelow = (placed, col, w) => placed.reduce((low, p) => (overlaps(p, col, w) ? Math.max(low, bottom(p) + GRID_GAP) : low), 0)
const toMap = (placed) => new Map(placed.map((p) => [p.id, p]))

export function readingOrder(spots) {
  return [...spots.values()].sort(byTop).map((p) => p.id)
}

export function placesFrom(spots) {
  const placed = []
  return [...spots.values()].sort(byTop).map((spot) => {
    const space = Math.round(spot.y - clearBelow(placed, spot.col, spot.w))
    placed.push(spot)
    return { id: spot.id, col: spot.col, space }
  })
}

// `items` come in the shared order. One without a place yet (just switched on,
// or moved in the profile's list) follows the card before it in that order, in
// whichever column is shortest there.
export function freeCards(items, places) {
  const byId = new Map(items.map((it) => [it.id, it]))
  const turn = places.filter((p) => byId.has(p.id))
  items.forEach((it, i) => {
    if (turn.some((p) => p.id === it.id)) return
    turn.splice(i ? turn.findIndex((p) => p.id === items[i - 1].id) + 1 : 0, 0, { id: it.id, col: null, space: 0 })
  })
  const placed = []
  for (const { id, col: saved, space } of turn) {
    const { w, h } = byId.get(id)
    let col = saved == null ? 0 : Math.min(saved, GRID_COLS - w)
    if (saved == null) {
      for (let c = 1; c + w <= GRID_COLS; c++) if (clearBelow(placed, c, w) < clearBelow(placed, col, w)) col = c
    }
    placed.push({ id, w, h, col, y: clearBelow(placed, col, w) + space })
  }
  return toMap(placed)
}

// `me` goes exactly where it says; anything in its way moves down just enough,
// and so on down. `above` stay as they are: `me` is already clear of them.
function makeRoom(me, others, above = []) {
  const placed = [me, ...above]
  for (const c of others.filter((o) => !above.includes(o)).sort(byTop)) {
    let y = c.y
    for (let hit = true; hit; ) {
      hit = placed.find((p) => overlaps(p, c.col, c.w) && y < bottom(p) + GRID_GAP && p.y < y + c.h + GRID_GAP)
      if (hit) y = bottom(hit) + GRID_GAP
    }
    placed.push({ ...c, y })
  }
  return toMap(placed)
}

const SNAP = 36 // px: this close to lining up with another card, it lines up
const ROOM = 400 // px of empty space you can leave under the last card

// Dropping `id` with its top left corner at `col`, `y`. Over empty space it just
// stays there and nothing else moves, the space it left included. Over other
// cards it goes between them: they make room below it, and passing a card in
// its own column swaps the two rather than leaving a hole behind.
export function dropCard(spots, id, { col: wantCol, y: wantY }) {
  const old = spots.get(id)
  const { w, h } = old
  const others = [...spots.values()].filter((c) => c.id !== id)
  const col = Math.min(Math.max(wantCol, 0), GRID_COLS - w)
  const lowest = Math.max(0, ...others.map((c) => bottom(c) + GRID_GAP))
  const y = Math.min(Math.max(Math.round(wantY / 12) * 12, 0), lowest + ROOM)
  const near = others.filter((c) => overlaps(c, col, w))
  const hits = (at) => near.some((c) => at < bottom(c) + GRID_GAP && c.y < at + h + GRID_GAP)

  const stops = [0, ...near.flatMap((c) => [bottom(c) + GRID_GAP, c.y - GRID_GAP - h]), ...others.map((c) => c.y)]
  if (col === old.col) stops.push(old.y)
  const snap = stops
    .filter((at) => at >= 0 && Math.abs(at - wantY) <= SNAP && !hits(at))
    .sort((a, b) => Math.abs(a - wantY) - Math.abs(b - wantY))[0]
  if (snap !== undefined) return makeRoom({ ...old, col, y: snap }, others)
  if (!hits(y)) return makeRoom({ ...old, col, y }, others)

  // Which of the cards here end up above it. Moving down its own column, its
  // middle has to pass theirs; otherwise its top edge does.
  const own = overlaps(old, col, w)
  const passed = (c) => (own && c.y > old.y ? y + h / 2 > c.y + c.h / 2 : y >= c.y + c.h / 2)
  const cut = Math.max(-1, ...near.filter(passed).map((c) => c.y))
  const isAbove = (c) => c.y <= cut
  const wentDown = own && near.some((c) => isAbove(c) && c.y > old.y)
  const wentUp = own && near.some((c) => !isAbove(c) && c.y < old.y)
  const aboveIds = new Set(near.filter(isAbove).map((c) => c.id))
  // Going down past a card closes the hole it leaves, so the two swap.
  const base = wentDown ? [...freeCards(others, placesFrom(spots)).values()] : others
  const above = base.filter((c) => aboveIds.has(c.id))
  const below = base.filter((c) => overlaps(c, col, w) && !aboveIds.has(c.id))
  const floor = clearBelow(above, col, w)
  const fits = Math.min(Infinity, ...below.map((c) => c.y)) - GRID_GAP - h
  let at = floor
  if (own && !wentDown && !wentUp) at = Math.max(y, floor) // nudged down: that's how you open a gap in a full column
  else if (!wentDown && fits >= floor) at = Math.min(Math.max(y, floor), fits)
  return makeRoom({ ...old, col, y: at }, base, above)
}

// Where a card just switched on goes: under everything in the columns that end
// highest, so it never pushes another card.
export function placeAtEnd(spots, id, w) {
  const all = [...spots.values()]
  let col = 0
  for (let c = 1; c + w <= GRID_COLS; c++) if (clearBelow(all, c, w) < clearBelow(all, col, w)) col = c
  return { id, col, space: 0 }
}

// A new size where it stands; whatever it now covers moves down.
export function resizeFree(spots, id, w) {
  const old = spots.get(id)
  const others = [...spots.values()].filter((c) => c.id !== id)
  return makeRoom({ ...old, w, col: Math.min(old.col, GRID_COLS - w) }, others)
}
