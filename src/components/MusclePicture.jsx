import { useId } from 'react'
import { MUSCLE_ART } from '../data/muscleArt'
import { SUBCATEGORIES } from '../data/muscleInfo'
import { asset } from '../lib/assets'
import { ATOM_TO_GROUP } from '../lib/engineConfig'

// A muscle group's own picture, with its parts lit (art: scripts/muscle-art.mjs).
// MusclePicture is the big one on the group's page: tap a part to see its
// exercises. MuscleLit and MuscleThumb are lit by what one exercise works: big
// on its own page, small beside that and on an exercise card.

// The parts' own golds, light to dark, while none is picked. Neighbours differ.
const LIGHT = '#a88b45'
const MID = '#745e2c'
const DEEP = '#4a3c1f'
const PANEL = '#0d0e12'

// Names sit beside the picture, each with a line to its part, as on the body
// map. `y` is the name's height and `to` where its lines end, in the picture's
// own pixels. `right` is the room they take on that side; `middle` [x, width] is
// a gap in the picture that holds them instead.
const LAYOUT = {
  chest: {
    right: 196,
    names: {
      'upper-chest': { name: 'Upper', tone: LIGHT, y: 82, to: [[560, 137]] },
      'middle-chest': { name: 'Middle', tone: MID, y: 234, to: [[538, 240]] },
      'lower-chest': { name: 'Lower', tone: DEEP, y: 386, to: [[560, 355]] },
    },
  },
  back: {
    right: 220,
    names: {
      'mid-back': { name: 'Mid back', tone: LIGHT, y: 110, to: [[450, 150]] },
      lats: { name: 'Lats', tone: MID, y: 400, to: [[540, 400]] },
      'spinal-erectors': { name: 'Erectors', tone: DEEP, y: 660, to: [[430, 610]] },
    },
  },
  shoulders: {
    right: 150,
    names: {
      'front-delts': { name: 'Front', tone: MID, y: 62, to: [[466, 92]] },
      'side-delts': { name: 'Side', tone: LIGHT, y: 230, to: [[528, 105], [530, 333]] },
      'rear-delts': { name: 'Rear', tone: DEEP, y: 398, to: [[462, 330]] },
    },
  },
  arms: {
    right: 190,
    names: {
      biceps: { name: 'Biceps', tone: LIGHT, y: 70, to: [[412, 83]] },
      forearms: { name: 'Forearms', tone: DEEP, y: 225, to: [[462, 200]] },
      triceps: { name: 'Triceps', tone: MID, y: 385, to: [[402, 390]] },
    },
  },
  legs: {
    middle: [252, 186],
    names: {
      glutes: { name: 'Glutes', tone: LIGHT, y: 45, to: [[520, 55]] },
      adductors: { name: 'Adductors', tone: LIGHT, y: 109, to: [[143, 110]] },
      abductors: { name: 'Abductors', tone: DEEP, y: 173, to: [[473, 150]] },
      quads: { name: 'Quads', tone: MID, y: 237, to: [[200, 180]] },
      hamstrings: { name: 'Hamstrings', tone: MID, y: 301, to: [[502, 200]] },
      calves: { name: 'Calves', tone: LIGHT, y: 365, to: [[482, 305]] },
      tibialis: { name: 'Tibialis', tone: DEEP, y: 429, to: [[208, 345]] },
    },
  },
  core: {
    right: 226,
    names: {
      abs: { name: 'Abs', tone: LIGHT, y: 150, to: [[486, 192]] },
      obliques: { name: 'Obliques', tone: DEEP, y: 420, to: [[628, 402]] },
    },
  },
  traps: {
    right: 170,
    names: {
      'upper-traps': { name: 'Upper', tone: LIGHT, y: 110, to: [[538, 128]] },
      'mid-traps': { name: 'Mid', tone: MID, y: 270, to: [[480, 260]] },
      'lower-traps': { name: 'Lower', tone: DEEP, y: 430, to: [[448, 418]] },
    },
  },
}

// How much an exercise works a part, 0 to 1: the most any of its muscles gets.
function share(slug, muscles) {
  const { atoms, value } = SUBCATEGORIES[slug]
  const mine = Object.keys(muscles).filter((m) => (atoms ? atoms.includes(m) : ATOM_TO_GROUP[m] === value))
  return Math.max(0, ...mine.map((m) => muscles[m]))
}

export const hasPicture = (group) => !!MUSCLE_ART[group]

// `picked`: the lit part's slug, or ''. `onPick(slug)`; tapping the lit part
// again gives ''.
export default function MusclePicture({ group, picked, onPick, className = '' }) {
  const art = MUSCLE_ART[group]
  const { right = 0, middle, names } = LAYOUT[group]
  const [x, room] = middle || [art.w, right]
  const slugs = Object.keys(names)
  const wide = art.w + right
  const size = wide / 24 // the names read the same size on every picture
  const tall = size * 1.55
  // Each name is a finger tall to tap, without reaching into the next one.
  const ys = slugs.map((slug) => names[slug].y).sort((a, b) => a - b)
  const tap = Math.min(size * 3.4, ...ys.slice(1).map((y, i) => y - ys[i]))

  const button = (slug) => ({ onClick: () => onPick(slug === picked ? '' : slug) })
  return (
    <div className={`rounded-2xl border border-[#2a2c34] bg-[#0d0e12] p-3 sm:p-4 ${className}`}>
      <svg viewBox={`0 0 ${wide} ${art.h}`} className="block w-full h-auto select-none" role="group" aria-label="Parts of the muscle">
        {/* The thin parts are a finger wide with this round them. The parts
            themselves are drawn after, so each keeps all of its own room. */}
        {slugs.map((slug) => (
          <path key={slug} d={art.parts[slug]} {...button(slug)} fill="transparent" stroke="transparent" strokeWidth={size * 1.8} className="cursor-pointer" />
        ))}
        {slugs.map((slug) => (
          <path
            key={slug}
            d={art.parts[slug]}
            {...button(slug)}
            stroke={PANEL}
            strokeWidth={size * 0.075}
            className={`muscle-part${slug === picked ? ' is-on' : ''}`}
            style={{ '--part': picked ? '#2b2517' : names[slug].tone }}
          />
        ))}
        <image href={asset(art.src)} width={art.w} height={art.h} className="pointer-events-none" />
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
              style={{ '--ring': size * 0.075 }}
            >
              {to.map(([px, py]) => (
                <g key={py} className="pointer-events-none">
                  <line x1={px < x ? x + 2 : x + room - 2} y1={y} x2={px} y2={py} stroke="#e9dcb4" strokeWidth={size * 0.075} />
                  <circle cx={px} cy={py} r={size * 0.18} fill="#e9dcb4" stroke={PANEL} strokeWidth={size * 0.075} />
                </g>
              ))}
              <rect x={x} y={y - tap / 2} width={room} height={tap} fill="transparent" />
              <rect x={x + 4} y={y - tall / 2} width={room - 8} height={tall} rx={tall / 2} className="muscle-name-pill" />
              <text x={x + room / 2} y={y} dy="0.35em" textAnchor="middle" fontSize={size} fontWeight="500">{name}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

// How much an exercise works each part, from its own numbers: the harder it
// works, the brighter. The lines are dimmed, so what's lit stands out from them.
function Lit({ art, muscles, gap, lines }) {
  return (
    <>
      {Object.entries(art.parts).map(([slug, d]) => {
        const s = share(slug, muscles)
        return <path key={slug} d={d} fill="#efc65b" fillOpacity={s && 0.1 + 0.9 * s * s} stroke={PANEL} strokeWidth={gap} />
      })}
      <image href={asset(art.src)} width={art.w} height={art.h} opacity={lines} />
    </>
  )
}

// What the big one shows of a picture, [x, y, w, h] in its own pixels, side by
// side. Without an entry it's all of it. The arms are cut out of the figure, so
// their inner side fades out over what's left of the body.
const VIEWS = {
  legs: [[0, 0, 252, 505], [438, 0, 252, 505]],
  arms: [[371, 5, 142, 292], [370, 330, 142, 292]],
}

export function MuscleLit({ group, muscles, className = '' }) {
  const art = MUSCLE_ART[group]
  const views = VIEWS[group] || [[0, 0, art.w, art.h]]
  const [, , w, h] = views[0]
  const between = w * 0.15
  const fade = useId()
  return (
    <svg viewBox={`0 0 ${views.length * (w + between) - between} ${h}`} aria-hidden="true" className={`block bg-[#0d0e12] ${className}`}>
      {views.map((view, i) => (
        <svg key={i} x={i * (w + between)} width={w} height={h} viewBox={view.join(' ')}>
          <Lit art={art} muscles={muscles} gap={h / 250} lines="0.7" />
          {group === 'arms' && <rect x={view[0]} y={view[1]} width="14" height={h} fill={`url(#${fade})`} />}
        </svg>
      ))}
      <linearGradient id={fade}>
        <stop offset="0.7" stopColor={PANEL} />
        <stop offset="1" stopColor={PANEL} stopOpacity="0" />
      </linearGradient>
    </svg>
  )
}

// `max`: the most room it takes, [wide, tall] in px.
export function MuscleThumb({ group, muscles, max = [72, 48], className = '' }) {
  const { card } = MUSCLE_ART[group]
  const width = Math.min(max[0], (max[1] * card.w) / card.h)
  return (
    <svg viewBox={`0 0 ${card.w} ${card.h}`} aria-hidden="true" width={width} height={(width * card.h) / card.w} className={`rounded-lg bg-[#0d0e12] ${className}`}>
      <Lit art={card} muscles={muscles} gap={card.h / 41} lines="0.55" />
    </svg>
  )
}
