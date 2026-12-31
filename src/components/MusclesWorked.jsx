import { ENGINE_MUSCLE_TO_SLUG, SUBCATEGORIES, categoryBySlug } from '../data/muscleInfo'
import { ATOM_TO_GROUP } from '../lib/engineConfig'
import { tierLabel } from '../lib/exerciseBank'
import { MuscleBody, MuscleLit, MuscleThumb } from './MusclePicture'

// The pictures have no hip flexors. They count as abs, but on an exercise that
// doesn't work the abs (a sissy squat) they go by name with the legs instead of
// lighting them.
const hipsAlone = (muscle, muscles) => muscle === 'Hip Flexors' && !muscles['Rectus Abdominis'] && !muscles['Transverse Abdominis']

const hasPart = (muscle, muscles) => !hipsAlone(muscle, muscles) && Object.values(SUBCATEGORIES).some((s) => (s.atoms ? s.atoms.includes(muscle) : s.value === ATOM_TO_GROUP[muscle]))

// The muscle groups an exercise works, hardest first, each with its own muscles.
function groupsOf(muscles) {
  const groups = {}
  for (const [muscle, weight] of Object.entries(muscles).sort((a, b) => b[1] - a[1])) {
    const slug = ENGINE_MUSCLE_TO_SLUG[ATOM_TO_GROUP[muscle]]
    const group = hipsAlone(muscle, muscles) ? 'legs' : SUBCATEGORIES[slug]?.parent || slug
    ;(groups[group] ||= []).push([muscle, weight])
  }
  const total = (rows) => rows.reduce((sum, [, w]) => sum + w, 0)
  return Object.entries(groups).sort(([, a], [, b]) => b[0][1] - a[0][1] || total(b) - total(a))
}

const CARD = 'bg-white border border-border rounded-card p-2.5'

function Names({ group, rows, className = '' }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="text-[11px] text-text-muted">{categoryBySlug(group).name}</p>
      {rows.map(([muscle, weight]) => (
        <p key={muscle} className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-[13px] text-text-primary">{muscle}</span>
          <span className="shrink-0 text-[11px] text-text-muted">
            {tierLabel(weight)} · <span className="font-semibold text-text-primary">{weight}x</span>
          </span>
        </p>
      ))}
    </div>
  )
}

const PANEL = 'grow w-full h-auto rounded-box p-2.5'

// An exercise's muscles: the whole body, the main group big with names and
// numbers on it, and the others small underneath. With only one group the body
// would show the same thing twice, so it's left out. None of them is a link:
// people often come here from the group's page (Hani, 2026-12-31).
export default function MusclesWorked({ muscles }) {
  const [main, ...rest] = groupsOf(muscles)
  if (!main) return null
  const [group, rows] = main
  return (
    <>
      <p className="-mt-2 mb-3 text-[12px] text-text-muted">How much each hard set counts</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-4">
        {rest.length > 0 && (
          <div className={`${CARD} flex flex-col`}>
            <MuscleBody muscles={muscles} className={PANEL} />
          </div>
        )}
        <div className={`${CARD} flex flex-col`}>
          <MuscleLit group={group} muscles={muscles} label={rows.map(([m, w]) => `${m} ${w}x`).join(', ')} className={PANEL} />
          {/* The names are on the picture, but for a muscle it doesn't have. */}
          <Names group={group} rows={rows.filter(([muscle]) => !hasPart(muscle, muscles))} className="px-1.5 pt-2.5 pb-0.5" />
        </div>
        {rest.map(([slug, its]) => (
          <div key={slug} className={`${CARD} flex items-center gap-4`}>
            {its.some(([muscle]) => hasPart(muscle, muscles)) && (
              <span className="shrink-0 w-[104px] h-[92px] rounded-box bg-[#0d0e12] flex items-center justify-center">
                <MuscleThumb group={slug} muscles={muscles} max={[92, 78]} />
              </span>
            )}
            <Names group={slug} rows={its} className="flex-1 pr-1.5" />
          </div>
        ))}
      </div>
    </>
  )
}
