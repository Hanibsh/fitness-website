import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { bodyFatBounds, nearestBodyFatLabel } from '../lib/bodyFat'
import { reducedMotion } from '../lib/glide'

// The body fat slider every calculator uses: the closest photo and the number,
// then a real range input. While it is dragged a bubble with the number rides
// above the handle, trails it a little and leans with its speed, then swings
// upright when the drag stops.
//
// The motion is three springs on one element's transform, run only while
// something is moving. Tune the feel here.
const THUMB = 20 // px, the w-5 handle
const MAX_TILT = 25 // degrees
const TILT_PER_SPEED = 0.05 // degrees per px/s
const FOLLOW = { stiffness: 4000, damping: 110 } // stiffer = trails less
const SWING = { stiffness: 260, damping: 14 } // low damping = more wobble
const POP = { stiffness: 600, damping: 36 }
const KEY_LINGER_MS = 800 // from the keyboard there is no release to hide on

const REST = { x: 0, vx: 0, tilt: 0, vTilt: 0, scale: 0, vScale: 0 }
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

function stepSprings(s, target, scaleTo, dt) {
  s.vx += (FOLLOW.stiffness * (target - s.x) - FOLLOW.damping * s.vx) * dt
  s.x += s.vx * dt
  // It is held at the bottom, so the top falls behind: moving right leans left.
  const lean = clamp(-s.vx * TILT_PER_SPEED, -MAX_TILT, MAX_TILT)
  s.vTilt += (SWING.stiffness * (lean - s.tilt) - SWING.damping * s.vTilt) * dt
  s.tilt += s.vTilt * dt
  s.vScale += (POP.stiffness * (scaleTo - s.scale) - POP.damping * s.vScale) * dt
  s.scale += s.vScale * dt
}

export default function BodyFatSlider({ sex, value, onChange, label = 'Body fat percentage' }) {
  const { min, max } = bodyFatBounds[sex]
  const fraction = clamp((value - min) / (max - min), 0, 1)

  const input = useRef(null)
  const bubble = useRef(null)
  const spring = useRef({ ...REST })
  const frame = useRef(0)
  const shown = useRef(false)
  const held = useRef(false)
  const linger = useRef(0)
  const at = useRef(fraction)
  const width = useRef(0)

  const run = useCallback(() => {
    if (frame.current) return
    let last = performance.now()
    const target = () => THUMB / 2 + at.current * (width.current - THUMB)
    const draw = () => {
      const s = spring.current
      const el = bubble.current
      if (!el) return
      el.style.transform = `translateX(${s.x.toFixed(2)}px) rotate(${s.tilt.toFixed(2)}deg) scale(${Math.max(0, s.scale).toFixed(3)})`
    }
    if (reducedMotion()) {
      spring.current = { ...REST, x: target(), scale: shown.current ? 1 : 0 }
      draw()
      return
    }
    const tick = (now) => {
      const s = spring.current
      const scaleTo = shown.current ? 1 : 0
      // Small fixed-size steps, so a dropped frame can't make a spring jump.
      let left = Math.min(Math.max(now - last, 0), 48) / 1000
      last = now
      while (left > 0) {
        const dt = Math.min(left, 0.004)
        stepSprings(s, target(), scaleTo, dt)
        left -= dt
      }
      const still =
        Math.abs(target() - s.x) < 0.1 && Math.abs(s.vx) < 2 &&
        Math.abs(s.tilt) < 0.1 && Math.abs(s.vTilt) < 2 &&
        Math.abs(scaleTo - s.scale) < 0.005 && Math.abs(s.vScale) < 0.05
      if (still) spring.current = { ...REST, x: target(), scale: scaleTo }
      draw()
      frame.current = still ? 0 : requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }, [])

  const show = useCallback(() => {
    clearTimeout(linger.current)
    if (shown.current) return
    width.current = input.current.offsetWidth
    shown.current = true
    // Fully gone: start over the handle rather than flying in from the last spot.
    if (!frame.current) spring.current = { ...REST, x: THUMB / 2 + at.current * (width.current - THUMB) }
    run()
  }, [run])

  const hide = useCallback(() => {
    clearTimeout(linger.current)
    held.current = false
    if (!shown.current) return
    shown.current = false
    run()
  }, [run])

  // The finger can lift anywhere on the page, and phones report it differently.
  useEffect(() => {
    const ends = ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'blur']
    ends.forEach((e) => window.addEventListener(e, hide))
    return () => {
      ends.forEach((e) => window.removeEventListener(e, hide))
      clearTimeout(linger.current)
      cancelAnimationFrame(frame.current)
      frame.current = 0
    }
  }, [hide])

  useLayoutEffect(() => {
    at.current = fraction
    if (shown.current) run()
  }, [fraction, run])

  const change = (e) => {
    show()
    if (!held.current) linger.current = setTimeout(hide, KEY_LINGER_MS)
    onChange(Number(e.target.value))
  }

  return (
    <div>
      {/* The gap under this row is the bubble's room, so it never covers the number. */}
      <div className="flex items-baseline justify-between mb-10">
        <span className="text-[13px] text-text-muted">≈ {nearestBodyFatLabel(sex, value)}</span>
        <span className="text-2xl font-medium text-text-primary">{value}%</span>
      </div>
      <div className="relative flex items-center h-5">
        <input
          ref={input}
          type="range"
          aria-label={label}
          aria-valuetext={`${value}%`}
          min={min}
          max={max}
          step={1}
          value={value}
          onPointerDown={() => { held.current = true; show() }}
          onChange={change}
          style={{ backgroundImage: `linear-gradient(to right, var(--color-text-primary) ${fraction * 100}%, var(--color-cream) 0%)` }}
          className="w-full h-2 m-0 border border-border appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:box-border [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-text-primary [&::-webkit-slider-thumb]:cursor-pointer [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:box-border [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-[3px] [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-text-primary [&::-moz-range-thumb]:cursor-pointer"
        />
        {/* A zero-width anchor at the track's left end: its bottom middle is
            the bubble's tip, which is what it moves, leans and pops from. */}
        <span
          ref={bubble}
          aria-hidden="true"
          data-bubble
          className="absolute left-0 bottom-full mb-[3px] w-0 h-[35px] pointer-events-none will-change-transform"
          style={{ transform: 'scale(0)', transformOrigin: '50% 100%' }}
        >
          <span className="absolute bottom-0 -left-[5px] w-0 h-0 border-x-[5px] border-x-transparent border-t-[6px] border-t-text-primary" />
          <span className="absolute top-0 -left-6 w-12 h-[30px] rounded-full bg-text-primary text-cream text-[14px] font-medium tabular-nums flex items-center justify-center">
            {value}%
          </span>
        </span>
      </div>
      <div className="flex justify-between text-[11px] text-text-light mt-1">
        <span>{min}%</span>
        <span>{max}%</span>
      </div>
    </div>
  )
}
