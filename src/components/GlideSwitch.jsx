import { useLayoutEffect, useRef, useState, useTransition } from 'react'
import { GLIDE_EASE, GLIDE_MS, SQUASH_MS, reducedMotion, squashFrames } from '../lib/glide'

// A joined switch (Week | Month | 3 Months) whose dark block glides to the
// option you tap. For picking ONE of a few in a single row.
//
//   options    [{ value, label, sub, words }]; `sub` is a small second line,
//              `words` is read out for a short label
//   itemClass  each button's padding and text size
//   className  the box: width, margins
//   tabs       a tablist rather than a group of pressed buttons
//   instant    `onChange` may not change the value (it asks first), so the
//              block waits for the value instead of leaving on the tap
//   clearable  tapping the picked option again unpicks it: onChange('')
//   look       'joined' (square, fills its box), or round ones that squash on
//              the way like a Toggle: 'soft' in the theme's colours, 'pill'
//              the body map's gold
//
// What the pick redraws (a chart, a whole page) can be slow, so it's done as a
// transition: the block leaves first, then the rest catches up. The block is
// drawn in its new button and animated in from the old one's place, by
// transform alone, so it runs off the main thread and always lands exactly.
const LOOKS = {
  joined: { box: 'flex border border-border bg-white', button: 'font-medium', on: 'text-cream', off: 'text-text-muted hover:text-text-primary', block: 'bg-text-primary' },
  soft: { round: true, box: 'inline-flex rounded-full border border-border bg-white p-0.5', button: 'rounded-full font-medium', on: 'text-cream', off: 'text-text-muted hover:text-text-primary', block: 'rounded-full bg-text-primary' },
  // The body map is dark in every theme, so these stay fixed too.
  pill: { round: true, box: 'inline-flex rounded-full border border-[#33353f] p-0.5', button: 'rounded-full', on: 'text-[#101116] font-medium', off: 'text-[#c7c6c0]', block: 'rounded-full bg-[#efc65b]' },
}

export default function GlideSwitch({ options, value, onChange, itemClass = '', className = '', label, tabs = false, instant = false, clearable = false, look = 'joined' }) {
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
    leftFrom.current = block.current?.getBoundingClientRect() ?? null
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
    const from = caught ?? box.current.children[old]?.getBoundingClientRect()
    const to = block.current.getBoundingClientRect()
    if (!from?.width || !to.width) return
    const x = from.left + from.width / 2 - (to.left + to.width / 2)
    const sx = from.width / to.width
    if (cls.round) block.current.animate(squashFrames({ from: { x, sx }, x: 0, stretch: 1.15, push: 1 }), { duration: SQUASH_MS })
    else block.current.animate([{ transform: `translateX(${x}px) scaleX(${sx})` }, { transform: 'none' }], { duration: GLIDE_MS, easing: GLIDE_EASE })
  }, [shown]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      ref={box}
      role={tabs ? 'tablist' : 'group'}
      aria-label={label}
      className={`isolate ${cls.box} ${className}`}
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
            className={`relative bg-transparent border-none cursor-pointer transition-colors ${cls.button} ${itemClass} ${on ? cls.on : cls.off}`}
          >
            {/* Behind every label in the row, not just its own. */}
            {on && <span ref={block} aria-hidden="true" className={`absolute inset-0 -z-10 ${cls.block}`} />}
            {o.label}
            {o.sub && <span className={`block font-normal text-[10px] min-[375px]:text-[11px] leading-snug ${on ? 'text-cream-70' : 'text-text-light'}`}>{o.sub}</span>}
          </button>
        )
      })}
    </div>
  )
}
