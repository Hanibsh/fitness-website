import { useId } from 'react'
import { MUSCLE_ART } from '../data/muscleArt'
import { SUBCATEGORIES } from '../data/muscleInfo'
import { slugOf, workedIn } from '../data/muscleParts'
import { asset } from '../lib/assets'

// A muscle group's own picture, with its parts lit (art: scripts/muscle-art.mjs).
// MusclePicture is the big one on the group's page: tap a part to see its
// exercises. MuscleBody, MuscleLit and MuscleThumb are lit by what one exercise
// works: the whole body and a group with names on the exercise's own page, and the
// small one beside those and on an exercise card. All of them are the theme's ink
// on the card they're in, so none has a background of its own.
const INK = 'var(--color-text-primary)'
const CARD = 'var(--color-white)'
const LEAD = 'var(--color-text-secondary)' // a name's line to its part

// How solid the parts are while none is picked. Neighbours differ.
const STRONG = 0.38
const MID = 0.22
const FAINT = 0.1

// Names sit beside the picture, each with a line to its part, as on the body
// map. `y` is the name's height and `to` where its lines end, in the picture's
// own pixels. `right` is the room they take on that side; `middle` [x, width] is
// a gap in the picture that holds them instead.
const LAYOUT = {
  chest: {
    right: 196,
    names: {
      'upper-chest': { name: 'Upper', tone: STRONG, y: 82, to: [[560, 137]] },
      'middle-chest': { name: 'Middle', tone: MID, y: 234, to: [[538, 240]] },
      'lower-chest': { name: 'Lower', tone: FAINT, y: 386, to: [[560, 355]] },
    },
  },
  back: {
    right: 220,
    names: {
      'mid-back': { name: 'Mid back', tone: STRONG, y: 110, to: [[450, 150]] },
      lats: { name: 'Lats', tone: MID, y: 400, to: [[540, 400]] },
      'spinal-erectors': { name: 'Erectors', tone: FAINT, y: 660, to: [[430, 610]] },
    },
  },
  shoulders: {
    right: 150,
    names: {
      'front-delts': { name: 'Front', tone: MID, y: 62, to: [[466, 92]] },
      'side-delts': { name: 'Side', tone: STRONG, y: 230, to: [[528, 105], [530, 333]] },
      'rear-delts': { name: 'Rear', tone: FAINT, y: 398, to: [[462, 330]] },
    },
  },
  arms: {
    right: 190,
    names: {
      biceps: { name: 'Biceps', tone: STRONG, y: 70, to: [[412, 83]] },
      forearms: { name: 'Forearms', tone: FAINT, y: 225, to: [[462, 200]] },
      triceps: { name: 'Triceps', tone: MID, y: 385, to: [[402, 390]] },
    },
  },
  legs: {
    middle: [252, 186],
    names: {
      glutes: { name: 'Glutes', tone: STRONG, y: 45, to: [[520, 55]] },
      adductors: { name: 'Adductors', tone: STRONG, y: 109, to: [[143, 110]] },
      abductors: { name: 'Abductors', tone: FAINT, y: 173, to: [[473, 150]] },
      quads: { name: 'Quads', tone: MID, y: 237, to: [[200, 180]] },
      hamstrings: { name: 'Hamstrings', tone: MID, y: 301, to: [[502, 200]] },
      calves: { name: 'Calves', tone: STRONG, y: 365, to: [[482, 305]] },
      tibialis: { name: 'Tibialis', tone: FAINT, y: 429, to: [[208, 345]] },
    },
  },
  core: {
    right: 226,
    names: {
      abs: { name: 'Abs', tone: STRONG, y: 150, to: [[486, 192]] },
      obliques: { name: 'Obliques', tone: FAINT, y: 420, to: [[628, 402]] },
    },
  },
  traps: {
    right: 170,
    names: {
      'upper-traps': { name: 'Upper', tone: STRONG, y: 110, to: [[538, 128]] },
      'mid-traps': { name: 'Mid', tone: MID, y: 270, to: [[480, 260]] },
      'lower-traps': { name: 'Lower', tone: FAINT, y: 430, to: [[448, 418]] },
    },
  },
}

// How much an exercise works a part, 0 to 1: the most any of its muscles gets.
const share = (part, muscles) => workedIn(part, muscles)[0]?.[1] || 0

// On the whole body the traps lie over the mid back, so they show it too, as
// the back's own picture does.
const bodyShare = (part, muscles) =>
  Math.max(share(part, muscles), part === 'mid-traps' || part === 'lower-traps' ? share('mid-back', muscles) : 0)

export const hasPicture = (group) => !!MUSCLE_ART[group]

// The art's lines in the theme's colour. The picture is only their stencil.
function Lines({ art }) {
  const id = `lines${useId().replace(/\W/g, '')}`
  const all = { width: art.w, height: art.h }
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" {...all}>
        <image href={asset(art.src)} {...all} />
      </mask>
      <rect {...all} mask={`url(#${id})`} className="pointer-events-none" style={{ fill: 'var(--art-line)' }} />
    </>
  )
}

// `picked`: the lit part's slug, or ''. `onPick(slug)`; tapping the lit part
// again gives ''.
export default function MusclePicture({ group, picked, onPick, className = '' }) {
  const art = MUSCLE_ART[group]
  const { right = 0, middle, names } = LAYOUT[group]
  const [x, room] = middle || [art.w, right]
  const slugs = Object.keys(names)
  const shapeOf = (slug) => Object.keys(art.parts).filter((part) => slugOf(part) === slug).map((part) => art.parts[part]).join('')
  const wide = art.w + right
  const size = wide / 24 // the names read the same size on every picture
  const tall = size * 1.55
  // Each name is a finger tall to tap, without reaching into the next one.
  const ys = slugs.map((slug) => names[slug].y).sort((a, b) => a - b)
  const tap = Math.min(size * 3.4, ...ys.slice(1).map((y, i) => y - ys[i]))

  const button = (slug) => ({ onClick: () => onPick(slug === picked ? '' : slug) })
  return (
    <div className={`rounded-card border border-border bg-white p-3 sm:p-4 ${className}`}>
      <svg viewBox={`0 0 ${wide} ${art.h}`} className="block w-full h-auto select-none" role="group" aria-label="Parts of the muscle">
        {/* The thin parts are a finger wide with this round them. The parts
            themselves are drawn after, so each keeps all of its own room. */}
        {slugs.map((slug) => (
          <path key={slug} d={shapeOf(slug)} {...button(slug)} fill="transparent" stroke="transparent" strokeWidth={size * 1.8} className="cursor-pointer" />
        ))}
        {slugs.map((slug) => (
          <path
            key={slug}
            d={shapeOf(slug)}
            {...button(slug)}
            stroke={CARD}
            strokeWidth={size * 0.075}
            className={`muscle-part${slug === picked ? ' is-on' : ''}`}
            style={{ '--part': picked ? 0.05 : names[slug].tone }}
          />
        ))}
        <Lines art={art} />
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
                  <line x1={px < x ? x + 2 : x + room - 2} y1={y} x2={px} y2={py} stroke={LEAD} strokeWidth={size * 0.075} />
                  <circle cx={px} cy={py} r={size * 0.18} fill={CARD} stroke={LEAD} strokeWidth={size * 0.075} />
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
// works, the stronger the ink. The steps are far enough apart to tell 0.25x, 0.5x,
// 0.75x and 1x from each other in all nine themes.
function Lit({ art, muscles, gap, shareOf = share }) {
  return (
    <>
      {Object.entries(art.parts).map(([slug, d]) => {
        const s = shareOf(slug, muscles)
        return <path key={slug} d={d} fill={INK} fillOpacity={s && 0.12 + 0.88 * s ** 1.35} stroke={CARD} strokeWidth={gap} />
      })}
      <Lines art={art} />
    </>
  )
}

// Everything an exercise works, front and back.
export function MuscleBody({ muscles, className = '' }) {
  const art = MUSCLE_ART.body
  return (
    <svg viewBox={`0 0 ${art.w} ${art.h}`} role="img" aria-label="Whole body, front and back" className={`block ${className}`}>
      <Lit art={art} muscles={muscles} gap="1.5" shareOf={bodyShare} />
    </svg>
  )
}

// What MuscleLit shows of a picture, [x, y, w, h] in its own pixels. Two of them
// have the names in between, without an entry it's all of it with the names
// beside it. The arms are cut out of the figure, so their inner side fades out
// over what's left of the body.
const VIEWS = {
  legs: [[0, 0, 252, 505], [438, 0, 252, 505]],
  arms: [[371, 5, 142, 292], [370, 330, 142, 292]],
}
// Where a name's line ends, for the parts the group's page has no name for.
const POINTS = {
  brachialis: [[448, 90]],
  brachioradialis: [[466, 185]],
  'wrist-flexors': [[440, 215]],
  'wrist-extensors': [[464, 535]],
  gastrocnemius: [[482, 305]],
  soleus: [[498, 385]],
}
// The picture is under its group's name, so "Chest" isn't said again.
const SHORT = {
  'Upper Chest': 'Upper', 'Middle Chest': 'Middle', 'Lower Chest': 'Lower',
  'Upper Traps': 'Upper', 'Mid Traps': 'Mid', 'Lower Traps': 'Lower',
  'Rectus Abdominis': 'Abs', 'Transverse Abdominis': 'Deep abs', 'Spinal Erectors': 'Erectors',
  'Glute Max': 'Glutes', Quadriceps: 'Quads', Gastrocnemius: 'Gastroc', 'Tibialis Anterior': 'Tibialis',
  'Deep Finger Flexors': 'Finger flexors',
}
const ACROSS = 22 // how many letters high the picture is wide, names included

// Each part an exercise works has its name and how much one set counts for it.
export function MuscleLit({ group, muscles, label, className = '' }) {
  const art = MUSCLE_ART[group]
  const views = VIEWS[group] || [[0, 0, art.w, art.h]]
  const fade = useId()

  const labels = Object.keys(art.parts)
    .map((part) => ({
      part,
      rows: workedIn(part, muscles).map(([m, w]) => [SHORT[m] || m, `${w}x`]),
      to: POINTS[part] || LAYOUT[group].names[part].to,
    }))
    .filter((l) => l.rows.length)
  const letters = Math.max(0, ...labels.flatMap((l) => l.rows.flat().map((t) => t.length)))
  const drawn = views.reduce((sum, [, , w]) => sum + w, 0)
  const wide = drawn / (1 - (letters * 0.56 + 1.6) / ACROSS)
  const size = wide / ACROSS
  const room = wide - drawn
  const left = views[0][2] // where the names start
  const high = views[0][3]

  // From the art's own pixels to where that bit is drawn.
  const startOf = (i) => (i ? left + room : 0)
  const place = ([px, py]) => {
    const i = views.findIndex(([x, y, w, h]) => px >= x && px <= x + w && py >= y && py <= y + h)
    return [px - views[i][0] + startOf(i), py - views[i][1]]
  }
  // Each name level with its part, then apart from each other and inside the picture.
  for (const l of labels) {
    l.to = l.to.map(place)
    l.y = l.to.reduce((sum, [, y]) => sum + y, 0) / l.to.length
    l.tall = l.rows.length * size * 2.3 + size * 0.5
  }
  labels.sort((a, b) => a.y - b.y)
  const apart = size * 0.4
  let edge = 0
  for (const l of labels) {
    l.y = Math.max(l.y, edge + l.tall / 2)
    edge = l.y + l.tall / 2 + apart
  }
  const tall = Math.max(high, labels.reduce((sum, l) => sum + l.tall + apart, -apart))
  edge = tall
  for (const l of [...labels].reverse()) {
    l.y = Math.min(l.y, edge - l.tall / 2)
    edge = l.y - l.tall / 2 - apart
  }

  return (
    <svg viewBox={`0 0 ${wide} ${tall}`} role="img" aria-label={label} className={`block ${className}`}>
      {views.map((view, i) => (
        <svg key={i} x={startOf(i)} width={view[2]} height={high} viewBox={view.join(' ')}>
          <Lit art={art} muscles={muscles} gap={high / 250} />
          {group === 'arms' && <rect x={view[0] - 2} y={view[1]} width="16" height={high} fill={`url(#${fade})`} />}
        </svg>
      ))}
      <linearGradient id={fade}>
        <stop offset="0.7" style={{ stopColor: CARD }} />
        <stop offset="1" style={{ stopColor: CARD }} stopOpacity="0" />
      </linearGradient>
      {labels.map(({ part, rows, to, y, tall: h }) => (
        <g key={part}>
          {to.map(([px, py]) => (
            <g key={py}>
              <line x1={px < left + room / 2 ? left + size * 0.3 : left + room - size * 0.3} y1={y} x2={px} y2={py} stroke={LEAD} strokeWidth={size * 0.075} />
              <circle cx={px} cy={py} r={size * 0.18} fill={CARD} stroke={LEAD} strokeWidth={size * 0.075} />
            </g>
          ))}
          <rect x={left + size * 0.25} y={y - h / 2} width={room - size * 0.5} height={h} rx={size * 0.6} fill="var(--color-cream)" stroke="var(--color-border)" strokeWidth={size * 0.06} />
          {rows.map(([name, sets], i) => {
            const top = y - h / 2 + size * (0.25 + 2.3 * i)
            return (
              <text key={name} x={left + room / 2} y={top + size * 0.95} textAnchor="middle" fontSize={size} fill={LEAD}>
                {name}
                <tspan x={left + room / 2} y={top + size * 2.05} fill={INK} fontWeight="600">{sets}</tspan>
              </text>
            )
          })}
        </g>
      ))}
    </svg>
  )
}

// `max`: the most room it takes, [wide, tall] in px.
export function MuscleThumb({ group, muscles, max = [72, 48], className = '' }) {
  const { card } = MUSCLE_ART[group]
  const width = Math.min(max[0], (max[1] * card.w) / card.h)
  return (
    <svg viewBox={`0 0 ${card.w} ${card.h}`} aria-hidden="true" width={width} height={(width * card.h) / card.w} className={className}>
      <Lit art={card} muscles={muscles} gap={card.h / 41} />
    </svg>
  )
}
