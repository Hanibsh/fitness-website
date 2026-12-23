// Where each dashboard card sits on a PC (components/DashboardGrid.jsx draws
// it). Cards come in order as { id, w, h }: `w` columns wide, `h` px tall. Each
// one takes the highest free spot it fits in, then the leftmost, so a short
// card tucks in under another instead of leaving a gap beside a tall one.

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

// Dragging: of every place `id` could take in the order, the one that lands it
// closest to where it's being held (`x`, `y`: its top left corner). Judging by
// where it would really end up means it drops where it looks like it will.
// Ties keep the order as close to what it was as possible.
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
