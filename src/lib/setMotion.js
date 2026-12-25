import { GLIDE_EASE, GLIDE_MS, reducedMotion } from './glide'

// How lists change shape without jumping. Two of them:
//   captureSets(card)   a card's sets in the log: a bilateral row splitting into
//                       left and right (and folding back), a new set sliding in,
//                       a removed one closing up
//   captureItems(item)  any other list: a deleted item fades and everything
//                       closes over it (see components/SlideClosed.jsx)
//
//   const motion = captureSets(card)   before the change
//   motion?.play()                     once it's drawn, before it's painted
//
// Transform and opacity only, so it stays off the main thread. What it reads:
//   data-set-row     on each set's row: its id, or `id:head|left|right` when split
//   data-sets-end    on whatever comes right after the last set
//   data-slide-item  on each item of any other list: its id. Or a name, on
//                    something elsewhere that the change pushes around
//   data-slide-page  on the page's own column: how far up things slide along
//                    (anything fixed to the screen belongs outside it)
const TIMING = { duration: GLIDE_MS, easing: GLIDE_EASE, fill: 'backwards' }
const REST = { transform: 'none' }
const ARRIVE = [{ transform: 'translateY(-14px)', opacity: 0 }, { transform: 'none', opacity: 1 }]

let running = [] // animations and leftovers of the last play, dropped by the next

function stop() {
  running.forEach((end) => end())
  running = []
}

function move(el, frames, timing) {
  const a = el.animate(frames, { ...TIMING, ...timing })
  running.push(() => a.cancel())
  return a
}

// Where something is on screen, or from the corner of `at`.
const boxOf = (el, at = { left: 0, top: 0 }) => {
  const { left, top, width, height } = el.getBoundingClientRect()
  return { left: left - at.left, top: top - at.top, width, height }
}
const nearScreen = (a, b, height = 0) => Math.min(a, b) < window.innerHeight + 200 && Math.max(a, b) + height > -200

// ---- Everything around a list ------------------------------------------------

// Where everything beside `start`, and beside each thing it sits in, is now —
// up to the page. `skip` leaves out what the caller moves itself.
function track(start, skip = () => false) {
  const old = new Map()
  const around = [] // what `start` sits in, inside out
  for (let el = start; el.parentElement && el !== document.body && !el.hasAttribute('data-slide-page'); el = el.parentElement) {
    for (const s of el.parentElement.children) if (!skip(s)) old.set(s, boxOf(s))
    if (el !== start) around.push(el)
  }

  // Call before anything animates: it measures where it all ended up.
  function slide() {
    const by = new Map() // how far each thing has to come from
    for (const [el, box] of old) if (el.isConnected) by.set(el, box.top - boxOf(el).top)
    const carried = (el) => {
      for (let p = el.parentElement; p; p = p.parentElement) if (by.has(p)) return by.get(p)
      return 0
    }
    const shrunk = around
      .filter((el) => el.isConnected && old.has(el))
      .map((el) => ({ el, lost: old.get(el).height - boxOf(el).height }))
      .filter(({ el, lost }) => lost >= 1 && isDrawn(el))
    const moves = [...by].map(([el, dy]) => [el, dy - carried(el)]).filter(([el, dy]) =>
      Math.abs(dy) > 0.5 && (around.includes(el) || nearScreen(old.get(el).top, old.get(el).top - by.get(el), old.get(el).height)))
    return {
      by,
      carried,
      run() {
        moves.forEach(([el, dy]) => move(el, [{ transform: `translateY(${dy}px)` }, REST]))
        shrunk.forEach(({ el, lost }) => closeUp(el, lost))
      },
    }
  }

  return { old, around, slide }
}

const CLEAR = 'rgba(0, 0, 0, 0)'
function isDrawn(el) {
  const css = getComputedStyle(el)
  return css.backgroundColor !== CLEAR || parseFloat(css.borderBottomWidth) > 0
}

// ---- Leftovers ---------------------------------------------------------------

// A layer inside `el`, behind what's in it but over its own colour, for things
// that only exist while the move runs. First child, so the list's last-child
// spacing still lands on the real last row.
function layerIn(el) {
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.inert = true
  layer.style.cssText = 'position:absolute;inset:0;margin:0;border:0;padding:0;z-index:-1;pointer-events:none'
  const { position, isolation } = el.style
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative'
  el.style.isolation = 'isolate'
  el.prepend(layer)
  const tidy = () => {
    layer.remove()
    el.style.position = position
    el.style.isolation = isolation
  }
  running.push(tidy)
  return { layer, tidy }
}

// A box that got shorter does so at once. A strip of it stays below and slides
// up, so it closes instead of losing its bottom. It starts above the box's round
// corners, to cover them, and ends in the same ones.
function closeUp(el, lost) {
  const css = getComputedStyle(el)
  const [t, r, b, l] = ['Top', 'Right', 'Bottom', 'Left'].map((s) => css[`border${s}Width`])
  const colours = `background:${css.backgroundColor};border:solid ${css.borderBottomColor};border-width:0 ${r} ${b} ${l};border-left-color:${css.borderLeftColor}`
  const round = Math.min(parseFloat(css.borderBottomLeftRadius) || 0, 24)
  const height = boxOf(el).height - round
  const { layer, tidy } = layerIn(el)
  const strip = document.createElement('div')
  strip.style.cssText = `position:absolute;box-sizing:border-box;left:-${l};right:-${r};top:calc(${height - 1}px - ${t});height:${lost + 1 + round}px;border-radius:0 0 ${round}px ${round}px;${colours}`
  layer.append(strip)
  move(strip, [REST, { transform: `translateY(${-lost}px)` }], { fill: 'both' }).onfinish = tidy
}

// Rows React has just removed, put back in `host` while they fade. Each row's
// box is measured from the host's own corner.
function fadeOut(host, rows) {
  if (!rows.length) return
  const { clientLeft, clientTop } = host
  const { layer, tidy } = layerIn(host)
  for (const { el, box, dy = -14, noTick } of rows) {
    for (const n of [el, ...el.querySelectorAll('[data-slide-item], [data-card], [data-set-row]')]) {
      for (const a of ['data-slide-item', 'data-card', 'data-set-row']) n.removeAttribute(a)
    }
    el.querySelectorAll('[role="menu"]').forEach((m) => m.remove()) // the menu it was removed from
    el.style.cssText = `position:absolute;margin:0;left:${box.left - clientLeft}px;top:${box.top - clientTop}px;width:${box.width}px`
    layer.append(el)
    if (noTick) el.lastElementChild.style.visibility = 'hidden' // it has moved to the row
    move(el, [{ transform: 'none', opacity: 1 }, { transform: `translateY(${dy}px)`, opacity: 0 }], { fill: 'both' }).onfinish = tidy
  }
}

// ---- Any list ----------------------------------------------------------------

const itemsNow = () => new Map([...document.querySelectorAll('[data-slide-item]')].map((el) => [el.dataset.slideItem, el]))
export const slideItem = (id) => document.querySelector(`[data-slide-item="${CSS.escape(id)}"]`)

// `item` is about to be deleted. (Or put back: then anything beside it.)
export function captureItems(item) {
  if (!item || reducedMotion()) return null
  const page = track(item, (el) => el.hasAttribute('data-slide-item'))
  const old = new Map([...itemsNow()].map(([id, el]) => [id, { el, box: boxOf(el) }]))

  function play() {
    stop()
    const host = page.around.find((el) => el.isConnected)
    if (!host) return // the page itself has changed
    const now = itemsNow()
    const around = page.slide()
    // Found again by id: an item can be drawn anew (a superset losing its first).
    const by = new Map()
    for (const [id, el] of now) if (old.has(id)) by.set(el, old.get(id).box.top - boxOf(el).top)
    const carried = (el) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (by.has(p)) return by.get(p)
        if (around.by.has(p)) return around.by.get(p)
      }
      return 0
    }
    const from = page.old.get(host)
    const left = [...old.values()].filter((o) => !o.el.isConnected && !now.has(o.el.dataset.slideItem))
    const gone = left
      .filter((o) => !left.some((p) => p !== o && p.el.contains(o.el)) && nearScreen(o.box.top, o.box.top, o.box.height))
      .map((o) => ({ el: o.el, box: { ...o.box, left: o.box.left - from.left, top: o.box.top - from.top } }))
    const moves = [...by].map(([el, dy]) => [el, dy - carried(el), dy]).filter(([el, dy, all]) => {
      const { top, height } = old.get(el.dataset.slideItem).box
      return Math.abs(dy) > 0.5 && nearScreen(top, top - all, height)
    })

    around.run()
    moves.forEach(([el, dy]) => move(el, [{ transform: `translateY(${dy}px)` }, REST]))
    for (const [id, el] of now) if (!old.has(id)) move(el, ARRIVE)
    fadeOut(host, gone)
  }

  return { play }
}

// ---- A card's sets -----------------------------------------------------------

// The tick keeps its size and only changes place.
const shift = (from, to) => `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top - to.top}px)`

// A row's fields from one place to another. Columns are a little wider on a
// split row, so each field stretches from its old width too.
const between = (from, to) =>
  `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top - to.top}px) scaleX(${to.width ? from.width / to.width : 1})`

export function captureSets(card) {
  const end = card?.querySelector('[data-sets-end]')
  if (!end || reducedMotion()) return null
  // Rows are measured from the card, which may move itself. Mid-move this reads
  // where things are right now, so a quick second tap carries on from there.
  const rows = () => {
    const at = boxOf(card)
    return [...card.querySelectorAll('[data-set-row]')].map((el) =>
      [el.dataset.setRow, { el, box: boxOf(el, at), cells: [...el.children].map((c) => boxOf(c, at)) }])
  }
  const page = track(end, (el) => card.contains(el) && (el.hasAttribute('data-set-row') || !!el.querySelector('[data-set-row]')))
  const old = new Map(rows())
  const cardTop = boxOf(card).top
  const seen = (a, b) => nearScreen(a.top + cardTop, b.top + cardTop, a.height)

  function play() {
    stop()
    if (!card.isConnected) return
    const around = page.slide()
    const now = rows()
    const keys = new Set(now.map(([k]) => k))
    const ids = new Set(now.map(([k]) => k.split(':')[0]))
    // One slid off by hand (components/SwipeRow.jsx) has nothing left to fade.
    const gone = [...old].filter(([k, { el }]) => !ids.has(k.split(':')[0]) && !el.closest('[data-swiped]')).map(([, { el, box }]) => ({ el, box }))

    around.run()
    for (const [key, row] of now) {
      const [id, part] = key.split(':')
      const same = old.get(key)
      if (same) {
        const dy = same.box.top - row.box.top
        if (Math.abs(dy) > 0.5 && seen(same.box, row.box)) move(row.el, [{ transform: `translateY(${dy}px)` }, REST])
        continue
      }
      const from = old.get(part ? id : `${id}:left`)
      if (!from) {
        move(row.el, ARRIVE) // a new set
        continue
      }
      if (!seen(from.box, row.box)) continue
      // Split: everything leaves from the one row. Folded: the row takes over
      // from the left side, and the right one slides in behind it (below). The
      // tick travels too, so it never blinks; labels wait until they're clear.
      const dy = from.box.top - row.box.top
      const oldTick = (part ? from : old.get(`${id}:head`))?.cells.at(-1)
      const cells = [...row.el.children]
      cells.forEach((cell, i) => {
        const isTick = i === cells.length - 1 && (!part || part === 'head')
        if (isTick && oldTick) move(cell, [{ transform: shift(oldTick, row.cells[i]) }, REST])
        else if (i > 0) move(cell, [{ transform: between(from.cells[i], row.cells[i]) }, REST])
        else move(cell, [{ transform: `translateY(${dy}px)`, opacity: 0 }, { opacity: 0, offset: 0.4 }, { transform: 'none', opacity: 1 }])
      })
      if (part === 'right') move(row.el, [{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 1 }])
      if (!part) {
        for (const p of ['head', 'right']) {
          const side = old.get(`${id}:${p}`)
          if (side && !keys.has(`${id}:${p}`)) gone.push({ el: side.el, box: side.box, dy: row.box.top - side.box.top, noTick: p === 'head' })
        }
      }
    }
    fadeOut(card, gone.filter(({ box }) => seen(box, box)))
  }

  return { play }
}

// The tick's box when a set is marked done. Short: it's tapped between every set.
export function popTick(box) {
  if (!box || reducedMotion()) return
  box.animate(
    [{ transform: 'none' }, { transform: 'scale(0.8)', offset: 0.3 }, { transform: 'scale(1.15)', offset: 0.65 }, { transform: 'none' }],
    { duration: 220, easing: 'ease-out' }
  )
}
