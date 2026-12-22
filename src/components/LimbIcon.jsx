import { HandFist, Footprints } from 'lucide-react'
import { getExercise, exerciseIdForName } from '../lib/exerciseLibrary'

// The bilateral / unilateral toggle shows the limb it's about: fists for upper
// body, feet for lower body. Lower body = the bank's Legs category; core,
// custom and unknown movements read as upper body.
export function isLowerBody(ex) {
  const id = ex?.exerciseId || (ex?.name ? exerciseIdForName(ex.name) : null)
  return getExercise(id)?.category === 'Legs'
}

// One print of lucide's Footprints, centred — lucide has no single foot.
function OneFoot({ className }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M9.5 18v-2.38c0-2.12-1.03-3.12-1-5.62.03-2.72 1.49-6 4.5-6 1.87 0 2.5 1.8 2.5 3.5 0 3.11-2 5.66-2 8.68V18a2 2 0 1 1-4 0Z" />
      <path d="M9.5 15h4" />
    </svg>
  )
}

// `unilateral` picks one limb or two. Two fists are a mirrored left/right pair.
export default function LimbIcon({ lower, unilateral, className = 'w-4 h-4' }) {
  if (lower) return unilateral ? <OneFoot className={className} /> : <Footprints className={className} aria-hidden="true" />
  if (unilateral) return <HandFist className={className} aria-hidden="true" />
  return (
    <span className="inline-flex items-center" aria-hidden="true">
      <HandFist className={`${className} -scale-x-100`} />
      <HandFist className={`${className} -ml-0.5`} />
    </span>
  )
}

// The same picture for a button you flip: both limbs stay drawn, and going to one
// side slides them together until one is left.
const FLIP = 'transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none'
export function LimbSwitchIcon({ lower, unilateral }) {
  const show = (on, moved) => ({ opacity: on ? 1 : 0, transform: on ? 'none' : moved })
  if (lower) {
    return (
      <span className="relative inline-flex w-4 h-4" aria-hidden="true">
        <span className={`absolute inset-0 ${FLIP}`} style={show(!unilateral, 'scale(0.6)')}><Footprints className="w-4 h-4" /></span>
        <span className={`absolute inset-0 ${FLIP}`} style={show(unilateral, 'scale(0.6)')}><OneFoot className="w-4 h-4" /></span>
      </span>
    )
  }
  return (
    <span className="inline-flex items-center" aria-hidden="true">
      <span className={`inline-flex ${FLIP}`} style={show(!unilateral, 'translateX(7px) scale(0.7)')}><HandFist className="w-4 h-4 -scale-x-100" /></span>
      <span className={`inline-flex -ml-0.5 ${FLIP}`} style={{ transform: unilateral ? 'translateX(-7px)' : 'none' }}><HandFist className="w-4 h-4" /></span>
    </span>
  )
}

// The icon already says arm or leg, so the words name the type of set.
// `lower` is kept so callers stay the same if that ever changes.
export function limbWords(lower, unilateral) {
  return unilateral ? 'Unilateral' : 'Bilateral'
}
