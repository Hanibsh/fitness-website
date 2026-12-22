import { useLayoutEffect, useRef, useState, useTransition } from 'react'
import { GLIDE_EASE, GLIDE_MS, reducedMotion } from '../lib/glide'

// A joined switch (Week | Month | 3 Months) whose dark block glides to the
// option you tap. For picking ONE of a few in a single row.
//
//   options    [{ value, label, words }]; `words` is read out for a short label
//   itemClass  each button's padding and text size
//   className  the box: width, margins
//   tabs       a tablist rather than a group of pressed buttons
//   instant    `onChange` may not change the value (it asks first), so the
//              block waits for the value instead of leaving on the tap
//
// What the pick redraws (a chart, a whole page) can be slow, so it's done as a
// transition: the block leaves first, then the rest catches up. The block is
// drawn in its new button and animated in from the old one's place, by
// transform alone, so it runs off the main thread and always lands exactly.
export default function GlideSwitch({ options, value, onChange, itemClass = '', className = '', label, tabs = false, instant = false }) {
  const [picked, setPicked] = useState(value)
  const [pending, startTransition] = useTransition()
  const shown = pending ? picked : value

  const box = useRef(null)
  const block = useRef(null)
  const last = useRef(shown) // the option the block was last drawn in
  const leftFrom = useRef(null) // where a tap caught it, maybe mid-glide

  function pick(v) {
    if (v === shown) return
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
    block.current.animate(
      [{ transform: `translateX(${from.left - to.left}px) scaleX(${from.width / to.width})` }, { transform: 'none' }],
      { duration: GLIDE_MS, easing: GLIDE_EASE },
    )
  }, [shown]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      ref={box}
      role={tabs ? 'tablist' : 'group'}
      aria-label={label}
      className={`isolate flex border border-border bg-white ${className}`}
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
            className={`relative font-medium bg-transparent border-none cursor-pointer transition-colors ${itemClass} ${
              on ? 'text-cream' : 'text-text-muted hover:text-text-primary'
            }`}
          >
            {/* Behind every label in the row, not just its own. */}
            {on && <span ref={block} aria-hidden="true" className="absolute inset-0 -z-10 bg-text-primary origin-left" />}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
