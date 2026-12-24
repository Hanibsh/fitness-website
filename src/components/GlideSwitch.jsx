import { useLayoutEffect, useRef, useState, useTransition } from 'react'
import { SQUASH_MS, SWITCH_BOX, SWITCH_PILL, reducedMotion, squashFrames } from '../lib/glide'

// A joined switch (Week | Month | 3 Months) whose dark pill glides to the
// option you tap, squashing a little as it lands. For picking ONE of a few. One row, unless
// `className` says flex-wrap: then what doesn't fit starts a new row, and the
// pill glides between rows too.
//
//   options    [{ value, label, count, sub, words, itemClass }]; `count` is a quieter
//              number after the label, `sub` a small second line, `words` is
//              read out for a short label, `itemClass` its own padding and size
//   itemClass  each button's padding and text size
//   className  the box: width, margins
//   tabs       a tablist rather than a group of pressed buttons
//   instant    `onChange` may not change the value (it asks first), so the
//              block waits for the value instead of leaving on the tap
//   clearable  tapping the picked option again unpicks it: onChange('')
//   look       colours only, the shape is the same everywhere (lib/glide.js):
//              'theme', or 'map' on the body map's black
//
// What the pick redraws (a chart, a whole page) can be slow, so it's done as a
// transition: the block leaves first, then the rest catches up. The block is
// drawn in its new button and animated in from the old one's place, by
// transform alone, so it runs off the main thread and always lands exactly.
// Small pills squash fully; past this width (px) the squash eases off.
const FULL_SQUASH = 70

// Where `el` is inside the switch, so the page moving under it doesn't count.
function spotIn(box, el) {
  if (!box || !el) return null
  const b = box.getBoundingClientRect()
  const r = el.getBoundingClientRect()
  return { x: r.left - b.left + r.width / 2, y: r.top - b.top + r.height / 2, width: r.width }
}

const LOOKS = {
  theme: { box: 'border-border bg-white', on: 'text-cream', off: 'text-text-muted hover:text-text-primary', block: 'bg-text-primary' },
  // The body map is near-black in every theme; its --map-* colours are in index.css.
  map: { box: 'border-[#33353f]', on: 'text-[var(--map-ink)]', off: 'text-[#c7c6c0]', block: 'bg-[var(--map-pill)]' },
}

export default function GlideSwitch({ options, value, onChange, itemClass = '', className = '', label, tabs = false, instant = false, clearable = false, look = 'theme' }) {
  const cls = LOOKS[look]
  const [picked, setPicked] = useState(value)
  const [pending, startTransition] = useTransition()
  const shown = pending ? picked : value

  const box = useRef(null)
  const block = useRef(null)
  const last = useRef(shown) // the option the block was last drawn in
  const leftFrom = useRef(null) // where a tap caught it, maybe mid-glide

  function pick(v) {
    if (v === shown) {
      if (!clearable) return
      v = ''
    }
    if (instant) {
      onChange(v)
      return
    }
    leftFrom.current = spotIn(box.current, block.current)
    setPicked(v)
    startTransition(() => onChange(v))
  }

  useLayoutEffect(() => {
    const was = last.current
    last.current = shown
    const caught = leftFrom.current
    leftFrom.current = null
    if (was === shown || !block.current || reducedMotion()) return
    const old = options.findIndex((o) => o.value === was)
    const from = caught ?? spotIn(box.current, box.current.children[old])
    const to = spotIn(box.current, block.current)
    if (!from?.width || !to.width) return
    const x = from.x - to.x
    const y = Math.abs(from.y - to.y) > 1 ? from.y - to.y : 0
    const sx = from.width / to.width
    const soft = Math.min(1, FULL_SQUASH / to.width)
    block.current.animate(squashFrames({ from: { x, y, sx }, x: 0, stretch: 1.15, push: 1, soft }), { duration: SQUASH_MS })
  }, [shown]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      ref={box}
      role={tabs ? 'tablist' : 'group'}
      aria-label={label}
      className={`isolate flex ${SWITCH_BOX} ${cls.box} ${className}`}
    >
      {options.map((o) => {
        const on = o.value === shown
        return (
          <button
            key={o.value}
            type="button"
            role={tabs ? 'tab' : undefined}
            aria-selected={tabs ? on : undefined}
            aria-pressed={tabs ? undefined : on}
            aria-label={o.words}
            onClick={() => pick(o.value)}
            className={`relative bg-transparent border-none cursor-pointer font-medium transition-colors ${SWITCH_PILL} ${o.itemClass ?? itemClass} ${on ? cls.on : cls.off}`}
          >
            {/* Behind every label in the row, not just its own. */}
            {on && <span ref={block} aria-hidden="true" className={`absolute inset-0 -z-10 ${SWITCH_PILL} ${cls.block}`} />}
            {o.label}
            {o.count != null && <span className={`ml-1 font-normal text-[0.85em] ${on ? 'text-cream-70' : 'text-text-light'}`}>{o.count}</span>}
            {o.sub && <span className={`block font-normal text-[10px] min-[375px]:text-[11px] leading-snug ${on ? 'text-cream-70' : 'text-text-light'}`}>{o.sub}</span>}
          </button>
        )
      })}
    </div>
  )
}
