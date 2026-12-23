import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { DndContext, KeyboardSensor, MouseSensor, useDraggable, useSensor, useSensors } from '@dnd-kit/core'
import { Minus } from 'lucide-react'
import DashboardEditBar from './DashboardEditBar'
import GlideSwitch from './GlideSwitch'
import { DragHandle, HandleContext } from './Sortable'
import {
  addCard, cardSize, dashboardCard, normalizeLayout, placeCards, reorderCards, resizeCard, sizeChoices, toggleCard,
} from '../lib/dashboardLayout'
import {
  GRID_COLS, GRID_GAP, dropCard, dropIndex, freeCards, moveItem, packCards, placeAtEnd, placesFrom, readingOrder, resizeFree,
  settleCards,
} from '../lib/dashboardGrid'
import { reducedMotion } from '../lib/glide'

// The dashboard on a PC: cards of one, two or three columns, packed so short
// ones fill in beside tall ones (lib/dashboardGrid.js decides where). Phones and
// tablets never load this layout (Dashboard.jsx).
//
// `editing` (the Edit page button) works like an iPhone's home screen: the cards
// shake, what's in them stops responding, and a card can be dragged from
// anywhere on it to anywhere on the grid, empty space around it included. A
// small bar on its top edge has S, M and L, and a ⋮⋮ for moving it by keyboard; a
// − in its corner takes it off the page. The floating bar (DashboardEditBar.jsx)
// adds cards, resets, and ends it (`onDone`), as does Escape.
//
// Cards are placed with left/top, never a transform: some open pop-ups, and a
// fixed pop-up inside a transformed box is trapped in it. The shake is a
// transform, but nothing in a card can open while it runs.

const GLIDE_MS = 220
const SIZE_OPTIONS = {
  1: { value: 1, label: 'S', words: 'Small' },
  2: { value: 2, label: 'M', words: 'Medium' },
  3: { value: 3, label: 'L', words: 'Wide' },
}
// Moving by keyboard: [columns, px] an arrow key goes.
const ARROWS = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 48], ArrowUp: [0, -48] }
const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi)

export default function DashboardGrid({ ids, cards, layout, save, reset, editing, onDone }) {
  const box = useRef(null)
  const [width, setWidth] = useState(0)
  const [heights, setHeights] = useState({})
  // { id, x, y, dx, dy }: the card being held, where it was, how far it's moved.
  const [drag, setDrag] = useState(null)
  const [gliding, setGliding] = useState(false)

  useLayoutEffect(() => {
    const measure = () => setWidth(box.current.clientWidth)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [])
  const setHeight = useCallback((id, h) => setHeights((was) => (was[id] === h ? was : { ...was, [id]: h })), [])

  const colWidth = (width - GRID_GAP * (GRID_COLS - 1)) / GRID_COLS
  const colStep = colWidth + GRID_GAP
  const items = ids.map((id) => ({ id, w: cardSize(layout, id), h: heights[id] || 0 }))

  // Moved anything: the cards stay in their places. Never moved: they're packed,
  // freely while the page loads in. Once someone clicks inside, a card that
  // grows only pushes its own column down, until the next resize.
  const { places } = layout
  const last = useRef(null)
  const touched = useRef(false)
  const key = `${Math.round(width)}|${items.map((it) => `${it.id}:${it.w}`).join()}`
  const itemsKey = `${key}|${items.map((it) => it.h).join()}`
  const spots = useMemo(() => {
    if (places) return freeCards(items, places)
    return touched.current && last.current?.key === key ? settleCards(items, last.current.spots) : packCards(items)
  }, [itemsKey, places]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (last.current?.key !== key) touched.current = false
    last.current = { key, spots }
  }, [key, spots])

  const shown = drag ? dropCard(spots, drag.id, { col: Math.round((drag.x + drag.dx) / colStep), y: drag.y + drag.dy }) : spots
  const height = Math.max(0, ...[...shown.values()].map((p) => p.y + p.h))

  // Cards slide only for a move or a resize, not when one opens and pushes the
  // rest down: there the slide would lag behind the card that grew.
  const glideTimer = useRef(null)
  useEffect(() => () => clearTimeout(glideTimer.current), [])
  function glide(hold = false) {
    clearTimeout(glideTimer.current)
    setGliding(!reducedMotion())
    if (!hold) glideTimer.current = setTimeout(() => setGliding(false), GLIDE_MS + 60)
  }

  const step = useRef(colStep)
  useLayoutEffect(() => {
    step.current = colStep
  })
  const keyboardMove = useCallback((event, { currentCoordinates }) => {
    const arrow = ARROWS[event.code]
    if (!arrow) return undefined
    event.preventDefault()
    return { x: currentCoordinates.x + arrow[0] * step.current, y: currentCoordinates.y + arrow[1] }
  }, [])

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardMove })
  )
  function start({ active }) {
    const spot = spots.get(active.id)
    glide(true)
    setDrag({ id: active.id, x: spot.col * colStep, y: spot.y, dx: 0, dy: 0 })
  }
  function end(keep) {
    glide()
    setDrag(null)
    if (!keep || !drag) return
    const { id } = drag
    const was = spots.get(id)
    const now = shown.get(id)
    if (was.col === now.col && was.y === now.y) return
    const follows = (order) => order[order.indexOf(id) - 1] || null
    const next = follows(readingOrder(shown))
    save(placeCards(layout, placesFrom(shown), next === follows(readingOrder(spots)) ? {} : { id, follows: next }))
  }

  // Trying sizes on one card always starts from how things stood before the
  // first try, so going back to the old size puts everything it pushed back.
  const tried = useRef(null)
  function resize(id, size) {
    glide()
    const same = tried.current?.id === id && tried.current.after === asText(layout)
    const before = same ? tried.current.before : { layout, spots, size: spots.get(id).w }
    const next = size === before.size ? before.layout : resized(before, id, size)
    tried.current = { id, before, after: asText(next) }
    save(next)
  }

  function resized({ layout: was, spots: at }, id, size) {
    if (was.places) return placeCards(resizeCard(was, id, size), placesFrom(resizeFree(at, id, size)))
    // Packed, the new size can fit nowhere near the old spot, so the card also
    // takes the place in the order that keeps it closest to where it was clicked.
    const spot = at.get(id)
    const order = was.order.filter((o) => at.has(o))
    const next = order.map((o) => ({ ...at.get(o), w: o === id ? size : at.get(o).w }))
    const x = Math.min(spot.col, GRID_COLS - size) * colStep
    const to = dropIndex(next, id, { x, y: spot.y }, colStep)
    return resizeCard(reorderCards(was, moveItem(order, order.indexOf(id), to)), id, size)
  }

  // What the floating bar has open: 'add', 'reset' or null.
  const [panel, setPanel] = useState(null)
  const addButton = useRef(null)
  function remove(id) {
    glide()
    save(toggleCard(layout, id, false))
    // Its − is gone: the keyboard goes on from where the card went.
    addButton.current?.focus({ preventScroll: true })
  }

  // A card just added is brought into view, once it's drawn and has a height.
  const [added, setAdded] = useState(null)
  function add(id) {
    save(addCard(layout, id, layout.places && [...placesFrom(spots), placeAtEnd(spots, id, cardSize(layout, id))]))
    if (cards[id] == null) return
    setPanel(null)
    setAdded(id)
  }
  const addedReady = !!added && !!heights[added] && spots.has(added)
  useEffect(() => {
    if (!addedReady) return
    const el = box.current.querySelector(`[data-card="${added}"]`)
    const tall = el.offsetHeight > window.innerHeight * 0.6
    el.scrollIntoView({ block: tall ? 'start' : 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
    el.querySelector('[data-card-bar] button')?.focus({ preventScroll: true })
    setAdded(null)
  }, [addedReady, added])

  // Escape while holding a card only puts it back, and with something open only
  // closes that. Caught on the way down, before the drag has seen the key and let go.
  const holdingAny = !!drag
  useEffect(() => {
    if (!editing || holdingAny) return undefined
    const onKey = (e) => {
      if (e.key !== 'Escape' || panel === 'reset') return // its own pop-up closes itself
      if (panel) setPanel(null)
      else onDone()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [editing, holdingAny, onDone, panel])

  const touch = () => {
    touched.current = true
  }
  const target = drag && shown.get(drag.id)

  return (
    <DndContext
      sensors={sensors}
      onDragStart={start}
      onDragMove={({ delta }) => setDrag((d) => d && { ...d, dx: delta.x, dy: delta.y })}
      onDragEnd={() => end(true)}
      onDragCancel={() => end(false)}
    >
      <div ref={box} className="relative" style={{ height }} onPointerDownCapture={touch} onKeyDownCapture={touch}>
        {target && (
          <div
            aria-hidden="true"
            className="absolute border border-dashed border-text-light"
            style={{ left: target.col * colStep, top: target.y, width: target.w * colStep - GRID_GAP, height: target.h }}
          />
        )}
        {width > 0 &&
          ids.map((id, i) => {
            const spot = shown.get(id)
            const w = spot.w * colStep - GRID_GAP
            const holding = drag?.id === id
            return (
              <GridCard
                key={id}
                id={id}
                size={spot.w}
                height={spot.h}
                turn={i}
                editing={editing}
                busy={!!drag}
                glide={gliding && !holding}
                // Held inside the grid, so a card can't stretch the page.
                left={holding ? clamp(drag.x + drag.dx, -GRID_GAP, width - w + GRID_GAP) : spot.col * colStep}
                top={holding ? clamp(drag.y + drag.dy, -GRID_GAP, height) : spot.y}
                width={w}
                onHeight={setHeight}
                onResize={(size) => resize(id, size)}
                onRemove={dashboardCard(id).locked ? null : () => remove(id)}
              >
                {cards[id]}
              </GridCard>
            )
          })}
      </div>
      {editing && (
        <DashboardEditBar
          layout={layout}
          isEmpty={(id) => cards[id] == null}
          open={panel}
          setOpen={setPanel}
          onAdd={add}
          onRemove={remove}
          onReset={() => {
            glide()
            reset()
          }}
          onDone={onDone}
          addRef={addButton}
        />
      )}
    </DndContext>
  )
}

const asText = (layout) => JSON.stringify(normalizeLayout(layout))

// The shake moves a card's far edge about this many px, whatever its size: the
// same angle on every card would swing a tall one wildly.
const SHAKE_PX = 1.6
const shake = (longest, turn) => ({
  '--shake': `${Math.min(0.6, (SHAKE_PX * 2 * 180) / (Math.PI * Math.max(longest, 1))).toFixed(3)}deg`,
  // Out of step with its neighbours.
  animationDuration: `${140 + (turn % 3) * 14}ms`,
  animationDelay: `-${(turn * 67) % 280}ms`,
})

function GridCard({ id, size, height, turn, editing, busy, glide, left, top, width, onHeight, onResize, onRemove, children }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id, disabled: !editing })
  const node = useRef(null)
  const { label } = dashboardCard(id)
  const choices = sizeChoices(id)
  const shaking = editing && !isDragging

  useLayoutEffect(() => {
    const el = node.current
    const measure = () => onHeight(id, el.offsetHeight)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [id, width, onHeight])

  return (
    <div
      ref={(el) => {
        node.current = el
        setNodeRef(el)
      }}
      {...(editing ? listeners : null)}
      // The card's own columns follow this, not the window (index.css card-s/card-m).
      data-card={id}
      data-card-size={size}
      data-dragging={isDragging ? '' : undefined}
      className={`absolute scroll-mt-28 ${editing ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
      style={{
        left,
        top,
        width,
        zIndex: isDragging ? 20 : undefined,
        transition: glide ? `left ${GLIDE_MS}ms ease, top ${GLIDE_MS}ms ease` : undefined,
      }}
    >
      <div inert={editing} className={shaking ? 'card-shake' : undefined} style={shaking ? shake(Math.max(width, height), turn) : undefined}>
        {children}
      </div>
      {editing && (
        // Outside the shake, so the buttons hold still.
        <div
          data-card-bar=""
          className={`absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 flex items-center gap-1 bg-white border border-border-hover rounded-md pl-1 pr-0.5 py-0.5 ${
            busy && !isDragging ? 'pointer-events-none' : ''
          }`}
        >
          <HandleContext.Provider value={{ attributes, listeners, setActivatorNodeRef, isDragging }}>
            <DragHandle label={`Move ${label}`} />
          </HandleContext.Provider>
          <GlideSwitch
            options={choices.map((s) => SIZE_OPTIONS[s])}
            value={size}
            onChange={onResize}
            label={`${label} size`}
            itemClass="px-2 py-0.5 text-[11px]"
          />
        </div>
      )}
      {editing && onRemove && !isDragging && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${label}`}
          title="Remove"
          className="absolute -top-3 -left-3 z-10 w-7 h-7 flex items-center justify-center rounded-full bg-white text-text-primary border border-border-hover hover:bg-text-primary hover:text-cream cursor-pointer p-0 transition-colors"
        >
          <Minus className="w-4 h-4" />
        </button>
      )}
    </div>
  )
}
