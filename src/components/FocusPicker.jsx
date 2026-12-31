import { useState } from 'react'
import { MAX_FOCUS_PICKS, focusAreaMuscles, focusAreaOf, focusNames, focusPicks } from '../lib/generatorConfig'
import { FOCUS_OPTIONS } from '../lib/profileFields'
import { zoneMuscles, zoneSlugForEngineMuscle } from '../data/anatomyRegions'
import InteractiveAnatomy from './InteractiveAnatomy'

// The muscles someone wants brought up: up to MAX_FOCUS_PICKS picks. Shared by
// the split wizard, which opens with none picked, and the profile page, which
// stores the pick (`profiles.focus_muscles`, as the muscles themselves).
//
// A pick is an AREA, the way people think of it (FOCUS_AREAS): Shoulders is one
// pick and brings up all three delts. Same for Back and Core. A picked area
// shows its muscles under the figure, all lit; tapping one takes it off, so
// "only side delts" is two taps away and is still one pick.
//
// Picked on the anatomy map by its labels, or from the plain list underneath,
// which is the whole picker if the art fails to load. The art has no label for
// Upper Back: it comes with Lats, as Back.
const zoneOf = (muscle) => zoneSlugForEngineMuscle(muscle) || (muscle === 'Upper Back' ? 'lats' : null)

export default function FocusPicker({ value, onChange }) {
  const [note, setNote] = useState('')
  const picks = focusPicks(value)
  const full = picks.length >= MAX_FOCUS_PICKS
  // One name per pick: an area narrowed to two of its muscles reads as one.
  const said = picks.map((area) => focusNames(value.filter((m) => focusAreaOf(m) === area)).join(' + ')).join(' · ')

  function toggleArea(area) {
    if (picks.includes(area)) onChange(value.filter((m) => focusAreaOf(m) !== area))
    else if (full) return setNote(`Up to ${MAX_FOCUS_PICKS} — take one off to add ${area}.`)
    else onChange([...value, ...focusAreaMuscles(area)])
    setNote('')
  }

  // One muscle of an area that's already picked. Put back in the area's own
  // order, so what's stored doesn't depend on the order of the taps.
  function toggleMuscle(area, m) {
    const kept = focusAreaMuscles(area).filter((x) => (x === m ? !value.includes(x) : value.includes(x)))
    onChange(picks.flatMap((p) => (p === area ? kept : value.filter((x) => focusAreaOf(x) === p))))
    setNote('')
  }

  return (
    <div>
      <InteractiveAnatomy
        onSelect={(zone) => toggleArea(focusAreaOf(zoneMuscles(zone.slug)[0]))}
        selected={value.map(zoneOf).filter(Boolean)}
        viewToggle
        hint={`Pick up to ${MAX_FOCUS_PICKS}`}
        className="mb-4 max-sm:-mx-3"
      >
        <div className="mt-3 min-h-[2.5rem] text-center">
          {picks.filter((area) => focusAreaMuscles(area).length > 1).map((area) => (
            <div key={area} role="group" aria-label={area} className="flex flex-wrap items-center justify-center gap-1.5 mb-2">
              {focusAreaMuscles(area).map((m) => {
                const on = value.includes(m)
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleMuscle(area, m)}
                    aria-pressed={on}
                    className={`text-[12px] px-2.5 min-[360px]:px-3 py-1.5 rounded-full cursor-pointer border transition-colors ${
                      on
                        ? 'bg-[var(--map-pill)] text-[var(--map-ink)] border-[var(--map-pill)] font-medium'
                        : 'bg-transparent text-[#c7c6c0] border-[#33353f] hover:border-[var(--map-text)]'
                    }`}
                  >
                    {m}
                  </button>
                )
              })}
            </div>
          ))}
          <p className="text-[12px] text-[var(--map-text)]" aria-live="polite">
            {note || (value.length > 0 && `${said} — ${picks.length} of ${MAX_FOCUS_PICKS}`)}
          </p>
        </div>
      </InteractiveAnatomy>

      <p className="text-[11px] uppercase tracking-wider text-text-light mb-2">Or from the list</p>
      <div className="flex flex-wrap gap-1.5">
        {FOCUS_OPTIONS.map((area) => {
          const on = picks.includes(area)
          return (
            <button
              key={area}
              type="button"
              onClick={() => toggleArea(area)}
              disabled={!on && full}
              aria-pressed={on}
              className={`rounded-full px-2.5 py-1.5 text-[12px] font-medium border cursor-pointer transition-colors ${
                on
                  ? 'bg-text-primary text-cream border-text-primary'
                  : 'bg-white text-text-muted border-border hover:border-border-hover disabled:opacity-40 disabled:cursor-not-allowed'
              }`}
            >
              {area}
            </button>
          )
        })}
      </div>
    </div>
  )
}
