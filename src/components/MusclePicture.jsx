import { MUSCLE_ART } from '../data/muscleArt'
import { SUBCATEGORIES } from '../data/muscleInfo'
import { asset } from '../lib/assets'
import { SEX_OPTIONS } from '../lib/useFigureSex'
import GlideSwitch from './GlideSwitch'

// A muscle group's own picture, with its parts lit (art: scripts/muscle-art.mjs).
// MusclePicture is the big one on the group's page: tap a part to see its
// exercises. MuscleThumb is the small one on an exercise card.

// Names sit in the space to the right, each with a line to its part, as on the
// body map. `y` is the name's height and `to` where its line ends, in the art's
// own pixels.
const NAMES_W = 196
const NAMES = {
  chest: {
    'upper-chest': { name: 'Upper', y: 232, to: [690, 287] },
    'middle-chest': { name: 'Middle', y: 384, to: [668, 390] },
    'lower-chest': { name: 'Lower', y: 536, to: [690, 505] },
  },
}
// How much of the picture fits on a card: the muscle and little else.
const THUMB_BOX = { chest: '204 236 616 328' }
// The parts' own golds, light to dark, while none is picked.
const TONES = ['#a88b45', '#745e2c', '#4a3c1f']
const PANEL = '#0d0e12'

export const hasPicture = (group) => !!MUSCLE_ART[group]

// `picked`: the lit part's slug, or ''. `onPick(slug)`; tapping the lit part
// again gives ''. `sex`, `onSex`: useFigureSex, held by the page so its cards
// change figure too.
export default function MusclePicture({ group, picked, onPick, sex, onSex, className = '' }) {
  const { box, [sex]: art } = MUSCLE_ART[group]
  const names = NAMES[group]
  const slugs = Object.keys(names)
  const right = box.x + box.w

  const button = (slug) => ({ onClick: () => onPick(slug === picked ? '' : slug) })
  return (
    <div className={`rounded-2xl border border-[#2a2c34] bg-[#0d0e12] p-3 sm:p-4 ${className}`}>
      <div className="flex justify-end">
        <GlideSwitch look="map" options={SEX_OPTIONS} value={sex} onChange={onSex} label="Figure" itemClass="text-[11px] px-2 min-[360px]:px-3 py-1" />
      </div>
      <svg viewBox={`${box.x} ${box.y} ${box.w + NAMES_W} ${box.h}`} className="block w-full h-auto select-none" role="group" aria-label="Parts of the muscle">
        {/* The thin parts are a finger wide with this round them. The widest part
            is drawn after, so it keeps all of its own room. */}
        {slugs.map((slug) => (
          <path key={slug} d={art.parts[slug]} {...button(slug)} fill="transparent" stroke="transparent" strokeWidth="72" className="cursor-pointer" />
        ))}
        {slugs.map((slug, i) => (
          <path
            key={slug}
            d={art.parts[slug]}
            {...button(slug)}
            stroke={PANEL}
            strokeWidth="3"
            className={`muscle-part${slug === picked ? ' is-on' : ''}`}
            style={{ '--part': picked ? '#2b2517' : TONES[i % TONES.length] }}
          />
        ))}
        <image href={asset(art.src)} x={box.x} y={box.y} width={box.w} height={box.h} className="pointer-events-none" />
        {slugs.map((slug) => {
          const { name, y, to } = names[slug]
          const on = slug === picked
          return (
            <g
              key={slug}
              {...button(slug)}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              aria-label={SUBCATEGORIES[slug].name}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return
                e.preventDefault()
                onPick(on ? '' : slug)
              }}
              className={`muscle-name${on ? ' is-on' : ''}`}
            >
              <line x1={right + 4} y1={y} x2={to[0]} y2={to[1]} stroke="#e9dcb4" strokeWidth="3" className="pointer-events-none" />
              <circle cx={to[0]} cy={to[1]} r="7" fill="#e9dcb4" stroke={PANEL} strokeWidth="3" className="pointer-events-none" />
              <rect x={right} y={y - 70} width={NAMES_W} height="140" fill="transparent" />
              <rect x={right + 6} y={y - 31} width={NAMES_W - 14} height="62" rx="31" className="muscle-name-pill" />
              <text x={right + 6 + (NAMES_W - 14) / 2} y={y} dy="0.35em" textAnchor="middle" fontSize="40" fontWeight="500">{name}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

// How much an exercise works each part, from its own numbers: the harder it
// works, the brighter. Only where at least one part is worked.
export function MuscleThumb({ group, sex, muscles, className = '' }) {
  const { box, [sex]: art } = MUSCLE_ART[group]
  const share = (slug) => Math.max(0, ...SUBCATEGORIES[slug].atoms.map((a) => muscles[a] || 0))
  return (
    <svg viewBox={THUMB_BOX[group]} aria-hidden="true" className={`rounded-lg bg-[#0d0e12] ${className}`}>
      {Object.entries(art.parts).map(([slug, d]) => {
        const s = share(slug)
        return <path key={slug} d={d} fill="#efc65b" fillOpacity={s && 0.1 + 0.9 * s * s} stroke={PANEL} strokeWidth="8" />
      })}
      <image href={asset(art.small)} x={box.x} y={box.y} width={box.w} height={box.h} />
    </svg>
  )
}
