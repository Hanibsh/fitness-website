import { useLayoutEffect, useRef } from 'react'
import { SQUASH_MS, reducedMotion, squashFrames } from '../lib/glide'

// An on/off setting. A real checkbox underneath, so it drops in where one was:
// same `checked` and `onChange(e)`, works inside a <label>, and from the
// keyboard. The knob stretches as it slides and squashes at the far side.
//
// Off is an outline with a grey knob, on is filled: the state reads by shape
// and place, not only by colour. The two looks are stacked and crossfaded
// rather than colour-transitioned, which would hold on to the old palette when
// the theme changes under it.
const SIZES = {
  md: { w: 36, h: 20, knob: 14 },
  sm: { w: 28, h: 16, knob: 10 }, // beside small print
}

export default function Toggle({ size = 'md', className = '', checked, ...input }) {
  const { w, h, knob: k } = SIZES[size]
  const inset = (h - k) / 2
  const travel = w - k - inset * 2
  const x = checked ? travel : 0

  const knob = useRef(null)
  const last = useRef(checked)

  useLayoutEffect(() => {
    const el = knob.current
    if (!el || last.current === checked) return
    last.current = checked
    // Tapped again mid-slide: turn round from where it is.
    const running = el.getAnimations()
    const transform = running.length ? getComputedStyle(el).transform : undefined
    const fromX = transform ? new DOMMatrixReadOnly(transform).e : travel - x
    running.forEach((a) => a.cancel())
    if (reducedMotion()) return
    el.animate(squashFrames({ from: { transform, x: fromX }, x, stretch: 1.5, push: 1 }), { duration: SQUASH_MS })
  }, [checked, travel, x])

  const fade = 'absolute inset-0 rounded-full transition-opacity duration-200 motion-reduce:transition-none'
  return (
    <span className={`relative inline-block shrink-0 ${className}`} style={{ width: w, height: h }}>
      <input type="checkbox" role="switch" checked={checked} {...input} className="peer absolute inset-0 z-10 w-full h-full m-0 opacity-0 cursor-pointer" />
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-full border border-text-light pointer-events-none peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-text-primary"
      />
      <span aria-hidden="true" className={`${fade} bg-text-primary pointer-events-none ${checked ? 'opacity-100' : 'opacity-0'}`} />
      <span
        ref={knob}
        aria-hidden="true"
        className="absolute rounded-full pointer-events-none"
        style={{ width: k, height: k, top: inset, left: inset, transform: `translateX(${x}px)` }}
      >
        <span className={`${fade} bg-text-light ${checked ? 'opacity-0' : 'opacity-100'}`} />
        <span className={`${fade} bg-cream ${checked ? 'opacity-100' : 'opacity-0'}`} />
      </span>
    </span>
  )
}
