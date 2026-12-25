// Which dashboard cards show, and in what order — chosen on the profile page.
//
// A layout is { v, order, hidden, sizes }: `order` lists EVERY card id, the ones
// switched on first, in your order, then the ones that are off, alphabetically.
// So a card switched on lands right after the last one that was on (2026-12-25).
// `sizes` holds only the cards resized away from their own default. `v` is
// missing in a layout saved before the first cards were set (FIRST below).
//
// `places` is there once you've moved a card on a PC: where each one sits on the
// grid, gaps included (lib/dashboardGrid.js). Phones and tablets only use
// `order`; without `places` the PC packs the cards in that order too.
//
// Stored on the device always, and on the account (profiles.dashboard_layout)
// when signed in, so it follows you between devices.

// `half` cards share a row on a wide screen whenever two sit next to each
// other. `defaultOn: false` cards start switched off. `locked` cards can move
// but never switch off: the first three, the coach card, and starting a workout.
// `splitFrom` marks a card carved out of another: a saved layout that
// predates it takes on that card's on/off state.
//
// On a PC the cards sit on a three-column grid (components/DashboardGrid.jsx)
// and `size` is how many columns one takes: 1 small, 2 medium, 3 wide. `sizes`
// limits the choice where a card can't be read any smaller. `pcOnly` marks the
// session card: a card you can move on a PC, a fixed row above them elsewhere.
// `tabletSizes` cards also change with their size on a tablet, so the profile's
// list offers it there. On a phone no card has a size to pick.
export const DASHBOARD_CARDS = [
  { id: 'today', label: 'Today', sub: 'Streak, last workout, today and tomorrow', locked: true, size: 2 },
  { id: 'session', label: 'Today’s session', sub: 'Start, continue or log cardio', locked: true, pcOnly: true },
  { id: 'photos', label: 'Photos', sub: 'Up to 5 pictures', locked: true, sizes: [1, 2], tabletSizes: true },
  { id: 'calendar', label: 'Workout calendar', sub: 'Your training days, month by month', locked: true, size: 2, sizes: [2, 3] },
  { id: 'coach', label: 'Coach', sub: '1:1 coaching with Leon', locked: true, size: 3, sizes: [2, 3] },
  // From here on: alphabetical by label.
  { id: 'advisor', label: 'Advisor', sub: 'What to change this week' },
  { id: 'cardio', label: 'Cardio', sub: 'This week and your goal', defaultOn: false },
  { id: 'targets', label: 'Daily targets', sub: 'Calories and protein for your goal', defaultOn: false },
  { id: 'effort', label: 'Effort', sub: 'How close to failure you train', defaultOn: false },
  { id: 'friends', label: 'Friends', sub: 'How they’re doing, and your weekly goals', defaultOn: false, sizes: [1, 2] },
  { id: 'progressSummary', label: 'General progress', sub: 'Strength, body fat and food over time', size: 2 },
  { id: 'goals', label: 'Goals', sub: 'Your targets', half: true },
  { id: 'injuries', label: 'Injuries', sub: 'Pain trend from your check-ins', defaultOn: false },
  { id: 'progress', label: 'Lift progress', sub: 'Up to 3 lifts over time', size: 2, sizes: [2, 3] },
  { id: 'volume', label: 'Muscle volume', sub: 'Effective sets per muscle' },
  { id: 'records', label: 'Personal records', sub: 'Your bests and latest records', half: true },
  { id: 'adherence', label: 'Plan adherence', sub: 'Sessions done vs planned', defaultOn: false },
  { id: 'recovery', label: 'Recovery', sub: 'How fresh each muscle is' },
  { id: 'block', label: 'Specialization block', sub: 'A muscle you’re bringing up', size: 2 },
  { id: 'stalled', label: 'Stalled lifts', sub: 'Which lifts are moving and which aren’t', defaultOn: false, size: 2 },
  { id: 'strength', label: 'Strength level', sub: 'Your lifts, Beginner to Elite', defaultOn: false, size: 2 },
  { id: 'month', label: 'This month', sub: 'Workouts, volume, PRs and muscle focus', splitFrom: 'calendar', size: 2 },
  { id: 'time', label: 'Training time & rest', sub: 'Hours a week, session length and rest', defaultOn: false },
  { id: 'bodyweight', label: 'Weight & food', sub: 'Weigh-ins and weekly food' },
  { id: 'activity', label: 'Workouts', sub: 'Your latest, and lifetime totals', size: 2 },
  { id: 'split', label: 'Your split', sub: 'Weeks on it, and how often you’ve done each day' },
]

// Where everyone starts. A layout from before this (no `v`) gets them at the top
// once; after that they can be dragged anywhere, like any other card.
const VERSION = 2
const FIRST = ['today', 'session', 'photos', 'calendar', 'coach']

const CARD_BY_ID = new Map(DASHBOARD_CARDS.map((c) => [c.id, c]))

export function dashboardCard(id) {
  return CARD_BY_ID.get(id) || null
}

// Cards that became part of another one (2026-12-24): [the old card, the one it
// joined]. In a layout saved before that, the merged card is on if either was. It
// keeps its own place, unless only the old card was on: then it takes over that
// card's place and size.
const JOINED = [
  ['recentPrs', 'records'],
  ['rest', 'time'],
  ['splitAge', 'split'],
  ['lifetime', 'activity'],
]
function foldCard(saved, [from, to]) {
  const { order, hidden, sizes, places } = saved || {}
  if (!Array.isArray(order) || !order.includes(from)) return saved
  const off = Array.isArray(hidden) ? hidden : []
  if (off.includes(from) || (order.includes(to) && !off.includes(to))) return saved
  const rename = (id) => (id === from ? to : id)
  return {
    ...saved,
    order: order.filter((id) => id !== to).map(rename),
    hidden: off.filter((id) => id !== to),
    sizes: { ...sizes, [to]: sizes?.[from] },
    places: Array.isArray(places) ? places.filter((p) => p?.id !== to).map((p) => (p ? { ...p, id: rename(p.id) } : p)) : places,
  }
}

// The first cards at the top, for a layout saved before they were set. Cards left
// where you put them on a PC stay there: the coach card goes above them all, where
// it always was, and one that used to be off goes under them.
function withFirstCards(saved) {
  if (!Array.isArray(saved?.order) || saved.v >= VERSION) return saved
  const { order, places } = saved
  const off = (id) => !order.includes(id) || !!saved.hidden?.includes?.(id)
  const next = { ...saved, order: [...FIRST, ...order.filter((id) => !FIRST.includes(id))] }
  if (Array.isArray(places) && places.length) {
    const added = FIRST.filter((id) => id !== 'coach' && off(id))
    next.places = [
      { id: 'coach', col: 0, space: 0 },
      ...places.filter((p) => p?.id !== 'coach' && !added.includes(p?.id)),
      ...added.map((id) => ({ id, col: 0, space: 0 })),
    ]
  }
  return next
}

// Any stored value in, a complete layout out: unknown ids dropped, duplicates
// removed, and cards it has never seen (new in an update) slotted in right
// after the card they follow in DASHBOARD_CARDS, switched on or off as the card
// itself defaults, or as the card it was split from was.
export function normalizeLayout(stored) {
  const saved = withFirstCards(JOINED.reduce(foldCard, stored))
  const order = []
  for (const id of Array.isArray(saved?.order) ? saved.order : []) {
    if (CARD_BY_ID.has(id) && !order.includes(id)) order.push(id)
  }
  const hidden = new Set(Array.isArray(saved?.hidden) ? saved.hidden.filter((id) => CARD_BY_ID.has(id)) : [])
  DASHBOARD_CARDS.forEach((card, i) => {
    if (order.includes(card.id)) return
    const before = DASHBOARD_CARDS.slice(0, i).reverse().find((c) => order.includes(c.id))
    order.splice(before ? order.indexOf(before.id) + 1 : 0, 0, card.id)
    if (card.splitFrom && order.includes(card.splitFrom) && saved?.order) {
      if (hidden.has(card.splitFrom)) hidden.add(card.id)
    } else if (card.defaultOn === false) {
      hidden.add(card.id)
    }
  })
  const sizes = {}
  for (const id of order) {
    const size = saved?.sizes?.[id]
    if (size !== defaultSize(id) && sizeChoices(id).includes(size)) sizes[id] = size
  }
  const off = DASHBOARD_CARDS.filter((c) => hidden.has(c.id) && !c.locked).map((c) => c.id)
  const layout = { v: VERSION, order: [...order.filter((id) => !off.includes(id)), ...off], hidden: off, sizes }
  const places = cleanPlaces(saved?.places)
  if (places.length) layout.places = places
  return layout
}

const MAX_SPACE = 30000
function cleanPlaces(saved) {
  const places = []
  for (const p of Array.isArray(saved) ? saved : []) {
    if (!CARD_BY_ID.has(p?.id) || places.some((q) => q.id === p.id) || ![0, 1, 2].includes(p.col)) continue
    places.push({ id: p.id, col: p.col, space: Math.min(Math.max(Math.round(p.space) || 0, 0), MAX_SPACE) })
  }
  return places
}

const ALL_SIZES = [1, 2, 3]
const defaultSize = (id) => CARD_BY_ID.get(id)?.size || 1

// The sizes a card can be, and the one it is.
export function sizeChoices(id) {
  return CARD_BY_ID.get(id)?.sizes || ALL_SIZES
}

// The same, for a switch (components/GlideSwitch.jsx).
const SIZE_OPTIONS = {
  1: { value: 1, label: 'S', words: 'Small' },
  2: { value: 2, label: 'M', words: 'Medium' },
  3: { value: 3, label: 'L', words: 'Wide' },
}
export const sizeOptions = (id) => sizeChoices(id).map((s) => SIZE_OPTIONS[s])

export function cardSize(layout, id) {
  return layout.sizes?.[id] || defaultSize(id)
}

export function resizeCard(layout, id, size) {
  return normalizeLayout({ ...layout, sizes: { ...layout.sizes, [id]: size } })
}

export function defaultLayout() {
  return normalizeLayout(null)
}

export function isDefaultLayout(layout) {
  const d = defaultLayout()
  return JSON.stringify(normalizeLayout(layout)) === JSON.stringify(d)
}

export function toggleCard(layout, id, on) {
  const hidden = layout.hidden.filter((h) => h !== id)
  return normalizeLayout({ ...layout, hidden: on ? hidden : [...hidden, id] })
}

// Switched on from a PC's Add cards: last on the grid too, once cards have
// places (`places`: the ones on screen, it included).
export function addCard(layout, id, places) {
  const on = toggleCard(layout, id, true)
  return layout.places ? placeCards(on, places) : on
}

// Put `ids` — the cards on screen, or the ones the profile page lists — in this
// new order. Every card left out keeps its own place in the full list.
export function reorderCards(layout, ids) {
  const moving = new Set(ids)
  const next = [...ids]
  return normalizeLayout({ ...layout, order: layout.order.map((id) => (moving.has(id) ? next.shift() : id)) })
}

// A card dragged in the profile's list. On a PC it gives up its place on the grid
// and goes beside the card it now follows.
export function moveInList(layout, ids, from, to) {
  const next = [...ids]
  next.splice(to, 0, ...next.splice(from, 1))
  return reorderCards({ ...layout, places: layout.places?.filter((p) => p.id !== ids[from]) }, next)
}

// New places for the cards on screen, after moving `id` on the grid so that it
// now comes after `follows` (null: first). In the shared order, which phones use,
// only that card moves; leave `id` out when nothing changed for them. Cards
// switched off keep their place beside the one they used to follow.
export function placeCards(layout, places, { id = null, follows = null } = {}) {
  const next = [...places]
  const old = layout.places || []
  old.forEach((p, i) => {
    if (next.some((q) => q.id === p.id)) return
    next.splice(i ? next.findIndex((q) => q.id === old[i - 1].id) + 1 : 0, 0, p)
  })
  let { order } = layout
  if (id) {
    order = order.filter((o) => o !== id)
    order.splice(follows ? order.indexOf(follows) + 1 : 0, 0, id)
  }
  return normalizeLayout({ ...layout, order, places: next })
}

// The cards switched on, in order. `present` drops the ones with nothing to
// show right now.
export function shownCards(layout, present = () => true) {
  const hidden = new Set(layout.hidden)
  return layout.order.filter((id) => !hidden.has(id) && present(id))
}

// Phone and tablet: the shown cards, grouped into rows: two `half` cards side by side become one
// row, everything else is a row of its own. `present` filters out cards with
// nothing to show right now, so a half card never pairs with an empty slot.
export function layoutRows(layout, present = () => true) {
  const shown = shownCards(layout, present)
  const rows = []
  for (let i = 0; i < shown.length; i++) {
    const id = shown[i]
    const next = shown[i + 1]
    if (CARD_BY_ID.get(id)?.half && next && CARD_BY_ID.get(next)?.half) {
      rows.push([id, next])
      i++
    } else {
      rows.push([id])
    }
  }
  return rows
}

const LOCAL_KEY = 'leon_dashboard_layout'

export function getLocalLayout() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function saveLocalLayout(layout) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(layout))
  } catch {
    // Storage full or unavailable — the layout just won't survive a reload.
  }
}
