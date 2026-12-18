import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { titleCase, fmtRecovery, fmtRest, tierLabel } from '../lib/exerciseBank'

// The back of a logger exercise card: the exercise library's row, cut down to
// what helps mid-session. No 3D flip, the card body just swaps.
export default function ExerciseCardBack({ exercise, onBack }) {
  const muscles = Object.entries(exercise.muscles || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
  const line = (pairs) => pairs.filter(([, v]) => v && v !== '—').map(([k, v]) => `${k} ${v}`).join(' · ')
  const timing = line([
    ['Rest', fmtRest(exercise.restSeconds)],
    ['Recovery', fmtRecovery(exercise.recoveryWindowHours)],
    ['Fatigue', exercise.fatigueScore ? `${exercise.fatigueScore}/5` : null],
  ])
  const quality = line([
    ['SFR', titleCase(exercise.sfr)],
    ['Stretch', titleCase(exercise.stretchMediated)],
    ['Hypertrophy', titleCase(exercise.hypertrophyPotential)],
  ])

  return (
    <div className="px-3 sm:px-4 py-3 text-[12px] text-text-muted space-y-2">
      {muscles.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {muscles.map(([m, w]) => (
            <li key={m} className="bg-white border border-border px-2 py-1 text-text-primary">
              {m} <span className="text-text-light">· {tierLabel(w).toLowerCase()}</span>
            </li>
          ))}
        </ul>
      )}
      {timing && <p>{timing}</p>}
      {quality && <p>{quality}</p>}
      {exercise.notes && <p className="leading-relaxed">{exercise.notes}</p>}
      <div className="flex items-center justify-between gap-3 pt-1">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1 min-h-[44px] -my-2 bg-transparent border-none cursor-pointer px-0 text-[12px] text-text-primary hover:text-accent-hover"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back
        </button>
        <Link
          to={`/exercises/${exercise.id}`}
          state={{ backTo: '/log', backLabel: 'Back to log' }}
          className="inline-flex items-center gap-1 min-h-[44px] -my-2 text-[12px] text-text-primary no-underline hover:text-accent-hover"
        >
          Full page <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  )
}
