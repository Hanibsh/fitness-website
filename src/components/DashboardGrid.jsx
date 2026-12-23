import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { DndContext, KeyboardSensor, MouseSensor, useDraggable, useSensor, useSensors } from '@dnd-kit/core'
import GlideSwitch from './GlideSwitch'
import { DragHandle, HandleContext } from './Sortable'
import { cardSize, dashboardCard, reorderCards, resizeCard, sizeChoices } from '../lib/dashboardLayout'
import { GRID_COLS, GRID_GAP, dropIndex, moveItem, packCards, settleCards } from '../lib/dashboardGrid'
import { reducedMotion } from '../lib/glide'

// The dashboard on a PC: cards of one, two or three columns, packed so short
// ones fill in beside tall ones (lib/dashboardGrid.js decides where). Phones and
// tablets never load this layout (Dashboard.jsx).
//
// `editing` (the Edit page button) works like an iPhone's home screen: the cards
// shake, what's in them stops responding, and a card can be dragged from
// anywhere on it. A small bar on its top edge has S, M and L, and a ⋮⋮ for
// moving it by keyboard. Escape, or the page's Done button, ends it (`onDone`).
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
const ARROWS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi)

export default function DashboardGrid({ ids, cards, layout, save, editing, onDone }) {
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

  // Pack freely while the page loads in. Once someone clicks inside, a card
  // that grows only pushes its own column down, until the next move or resize.
  const last = useRef(null)
  const touched = useRef(false)
  const key = `${Math.round(width)}|${items.map((it) => `${it.id}:${it.w}`).join()}`
  const itemsKey = `${key}|${items.map((it) => it.h).join()}`
  const spots = useMemo(
    () => (touched.current && last.current?.key === key ? settleCards(items, last.current.spots) : packCards(items)),
    [itemsKey] // eslint-disable-line react-hooks/exhaustive-deps
  )
  useLayoutEffect(() => {
    if (last.current?.key !== key) touched.current = false
    last.current = { key, spots }
  }, [key, spots])

  const from = drag ? ids.indexOf(drag.id) : -1
  const to = from < 0 ? -1 : dropIndex(items, drag.id, { x: drag.x + drag.dx, y: drag.y + drag.dy }, colStep)
  const shown = to === from ? spots : packCards(moveItem(items, from, to))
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

  // Arrow keys go to the next place in the order that actually looks different.
  const held = useRef(null)
  useLayoutEffect(() => {
    held.current = drag && { ...drag, items, to, colStep }
  })
  const keyboardMove = useCallback((event, { currentCoordinates }) => {
    const step = ARROWS[event.code]
    const h = held.current
    if (!step || !h) return undefined
    event.preventDefault()
    const at = h.items.findIndex((it) => it.id === h.id)
    const now = { x: h.x + h.dx, y: h.y + h.dy }
    for (let i = h.to + step; i >= 0 && i < h.items.length; i += step) {
      const spot = packCards(moveItem(h.items, at, i)).get(h.id)
      const moved = { x: spot.col * h.colStep - now.x, y: spot.y - now.y }
      if (Math.hypot(moved.x, moved.y) > 1) return { x: currentCoordinates.x + moved.x, y: currentCoordinates.y + moved.y }
    }
    return undefined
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
    if (keep && to !== from) save(reorderCards(layout, moveItem(ids, from, to)))
  }

  // A new size can fit nowhere near the old spot, so the card also takes the
  // place in the order that keeps it closest to where it was clicked.
  function resize(id, size) {
    const spot = spots.get(id)
    const next = items.map((it) => (it.id === id ? { ...it, w: size } : it))
    const x = Math.min(spot.col, GRID_COLS - size) * colStep
    const at = dropIndex(next, id, { x, y: spot.y }, colStep)
    glide()
    save(resizeCard(reorderCards(layout, moveItem(ids, ids.indexOf(id), at)), id, size))
  }

  // Escape while holding a card only puts it back. Caught on the way down, before
  // the drag has seen the key and let go.
  const holdingAny = !!drag
  useEffect(() => {
    if (!editing || holdingAny) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') onDone()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [editing, holdingAny, onDone])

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
              >
                {cards[id]}
              </GridCard>
            )
          })}
      </div>
    </DndContext>
  )
}

// The shake moves a card's far edge about this many px, whatever its size: the
// same angle on every card would swing a tall one wildly.
const SHAKE_PX = 1.6
const shake = (longest, turn) => ({
  '--shake': `${Math.min(0.6, (SHAKE_PX * 2 * 180) / (Math.PI * Math.max(longest, 1))).toFixed(3)}deg`,
  // Out of step with its neighbours.
  animationDuration: `${140 + (turn % 3) * 14}ms`,
  animationDelay: `-${(turn * 67) % 280}ms`,
})

function GridCard({ id, size, height, turn, editing, busy, glide, left, top, width, onHeight, onResize, children }) {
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
      data-card-size={size}
      data-dragging={isDragging ? '' : undefined}
      className={`absolute ${editing ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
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
    </div>
  )
}
