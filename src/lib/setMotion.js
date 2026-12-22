import { GLIDE_EASE, GLIDE_MS, reducedMotion } from './glide'

// How a card's sets move in the log: a bilateral row splitting into left and
// right (and folding back), a new set sliding in, a removed one closing up.
// Everything under it on the page slides along instead of jumping. Other lists
// close up over a deleted row the same way (captureRemoval).
//
//   const motion = captureSets(card)   before the change
//   motion?.play()                     once it's drawn, before it's painted
//
// Transform and opacity only, so it stays off the main thread. What it reads:
//   data-set-row   on each row: the set's id, or `id:head|left|right` when split
//   data-sets-end  on whatever comes right after the last set
//   data-slide-page  how far up the page to look for things that slide along
//   data-slide-box   the box around a list, which gets shorter with it
const TIMING = { duration: GLIDE_MS, easing: GLIDE_EASE, fill: 'backwards' }
const REST = { transform: 'none' }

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

const boxOf = (el) => {
  const { left, top, width, bottom } = el.getBoundingClientRect()
  return { left, top, width, bottom }
}
const rowsIn = (card) => [...card.querySelectorAll('[data-set-row]')]
const rowBox = (el) => ({ el, box: boxOf(el), cells: [...el.children].map(boxOf) })
const nearScreen = (a, b) => Math.min(a, b) < window.innerHeight + 200 && Math.max(a, b) > -200

// Everything after an element, level by level up to the page.
function below(start) {
  const list = []
  let el = start
  while (el && !el.hasAttribute('data-slide-page')) {
    for (let next = el.nextElementSibling; next; next = next.nextElementSibling) list.push(next)
    el = el.parentElement
  }
  return list.map((e) => ({ el: e, top: e.getBoundingClientRect().top }))
}

function slideUp(after) {
  for (const { el, top } of after) {
    if (!el.isConnected) continue
    const to = el.getBoundingClientRect().top
    if (Math.abs(top - to) > 0.5 && nearScreen(top, to)) move(el, [{ transform: `translateY(${top - to}px)` }, REST])
  }
}

// The tick keeps its size and only changes place.
const shift = (from, to) => `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top - to.top}px)`

// A row's fields from one place to another. Columns are a little wider on a
// split row, so each field stretches from its old width too.
const between = (from, to) =>
  `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top - to.top}px) scaleX(${to.width ? from.width / to.width : 1})`

export function captureSets(card) {
  if (!card || reducedMotion()) return null
  // Mid-move this reads where things are right now, so a quick second tap
  // carries on from there.
  const old = new Map(rowsIn(card).map((el) => [el.dataset.setRow, rowBox(el)]))
  const end = card.querySelector('[data-sets-end]')
  const after = end ? [{ el: end, top: end.getBoundingClientRect().top }, ...below(end)] : []
  const bottom = card.getBoundingClientRect().bottom

  function play() {
    stop()
    const now = rowsIn(card).map((el) => [el.dataset.setRow, rowBox(el)])
    const keys = new Set(now.map(([k]) => k))
    const ids = new Set(now.map(([k]) => k.split(':')[0]))
    const gone = [...old].filter(([k]) => !ids.has(k.split(':')[0])).map(([, row]) => leaving(row))

    for (const [key, row] of now) {
      const [id, part] = key.split(':')
      const same = old.get(key)
      if (same) {
        const dy = same.box.top - row.box.top
        if (Math.abs(dy) > 0.5 && nearScreen(same.box.top, row.box.top)) move(row.el, [{ transform: `translateY(${dy}px)` }, REST])
        continue
      }
      const from = old.get(part ? id : `${id}:left`)
      if (!from) {
        // A new set.
        move(row.el, [{ transform: 'translateY(-14px)', opacity: 0 }, { transform: 'none', opacity: 1 }])
        continue
      }
      if (!nearScreen(from.box.top, row.box.top)) continue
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
      if (!part) for (const p of ['head', 'right']) if (old.has(`${id}:${p}`) && !keys.has(`${id}:${p}`)) gone.push({ row: old.get(`${id}:${p}`), dy: row.box.top - old.get(`${id}:${p}`).box.top, noTick: p === 'head' })
    }

    slideUp(after)
    fold(card, gone, bottom)
  }

  return { play }
}

// A removed row lifts a little and fades, the way a new one arrives.
const leaving = (row) => ({ row, dy: -14 })

// One row of a list about to be deleted: it fades and the rest closes over it.
export function captureRemoval(el) {
  const box = el?.closest('[data-slide-box]')
  if (!box || reducedMotion()) return null
  const row = rowBox(el)
  const after = below(el)
  const bottom = box.getBoundingClientRect().bottom
  return {
    play() {
      stop()
      // Still there, or the whole list went with it: nothing to close.
      if (el.isConnected || !box.isConnected) return
      slideUp(after)
      fold(box, [leaving(row)], bottom)
    },
  }
}

// Folding makes the card shorter at once. The rows React just removed go back
// in as leftovers for the length of the move, with a strip of card under them,
// so the card closes up instead of losing its bottom half.
function fold(card, gone, oldBottom) {
  const box = card.getBoundingClientRect()
  const lost = oldBottom - box.bottom
  if (!gone.length && lost < 1) return
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.inert = true
  layer.style.cssText = 'position:absolute;inset:0;z-index:-1;pointer-events:none'
  const { position, isolation } = card.style
  card.style.position = 'relative'
  card.style.isolation = 'isolate' // keeps the layer behind the rows but over the card's own colour
  card.append(layer)
  const origin = layer.getBoundingClientRect()
  let slowest = null

  if (lost >= 1) {
    const strip = document.createElement('div')
    const css = getComputedStyle(card)
    strip.style.cssText = `position:absolute;box-sizing:border-box;left:${box.left - origin.left}px;top:${box.bottom - origin.top - 1}px;width:${box.width}px;height:${lost + 1}px;background:${css.backgroundColor};border:solid ${css.borderBottomColor};border-width:0 ${css.borderRightWidth} ${css.borderBottomWidth} ${css.borderLeftWidth};border-left-color:${css.borderLeftColor}`
    layer.append(strip)
    slowest = move(strip, [REST, { transform: `translateY(${-lost}px)` }], { fill: 'both' })
  }
  for (const { row, dy, noTick } of gone) {
    if (!nearScreen(row.box.top, row.box.top + dy)) continue
    const el = row.el
    el.removeAttribute('data-set-row')
    el.querySelectorAll('[role="menu"]').forEach((m) => m.remove()) // the menu it was removed from
    el.style.cssText = `position:absolute;margin:0;left:${row.box.left - origin.left}px;top:${row.box.top - origin.top}px;width:${row.box.width}px`
    layer.append(el)
    if (noTick) el.lastElementChild.style.visibility = 'hidden' // it has moved to the row
    slowest = move(el, [{ transform: 'none', opacity: 1 }, { transform: `translateY(${dy}px)`, opacity: 0 }], { fill: 'both' })
  }

  const tidy = () => {
    layer.remove()
    card.style.position = position
    card.style.isolation = isolation
  }
  running.push(tidy)
  if (slowest) slowest.onfinish = tidy
  else tidy()
}

// The tick's box when a set is marked done. Short: it's tapped between every set.
export function popTick(box) {
  if (!box || reducedMotion()) return
  box.animate(
    [{ transform: 'none' }, { transform: 'scale(0.8)', offset: 0.3 }, { transform: 'scale(1.15)', offset: 0.65 }, { transform: 'none' }],
    { duration: 220, easing: 'ease-out' }
  )
}
