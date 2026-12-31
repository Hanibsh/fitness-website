import { motion } from 'framer-motion'
import { useParams, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { getFullExercise, titleCase, fmtRecovery, fmtRest } from '../lib/exerciseBank'
import MusclesWorked from '../components/MusclesWorked'
import ExercisePerformance from '../components/ExercisePerformance'
import FavouriteButton from '../components/FavouriteButton'
import InjuryBadge from '../components/InjuryBadge'
import SendToCoachButton from '../components/SendToCoachButton'
import { useInjuryRisk } from '../lib/useInjuries'
import { useFavourites } from '../lib/useFavourites'
import { useMyCoach } from '../lib/useMyCoach'
import { exerciseCard } from '../lib/chatCards'
import BackButton from '../components/BackButton'

// Detail page for one exercise.
export default function ExerciseDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const ex = getFullExercise(id)
  // Before the early return below, so the hook order never changes between the
  // found and not-found renders.
  const injuryRisk = useInjuryRisk()
  const injuryHit = ex ? injuryRisk.get(ex.id) : null
  const { coach } = useMyCoach()
  const { favourites, toggle } = useFavourites()

  if (!ex) {
    return (
      <div className="pt-24 pb-16 px-6 max-w-2xl mx-auto text-center">
        <BackButton />
        <p className="text-text-muted text-[15px]">Exercise not found.</p>
      </div>
    )
  }

  const stats = [
    ['Fatigue', `${ex.fatigueScore}/5`],
    ['Recovery', fmtRecovery(ex.recoveryWindowHours)],
    ['Rest', fmtRest(ex.restSeconds)],
    ['SFR', titleCase(ex.sfr)],
    ['Hypertrophy', titleCase(ex.hypertrophyPotential)],
    ['Stretch', titleCase(ex.stretchMediated)],
    ['Resistance', titleCase(ex.resistanceProfile)],
    ['Skill', titleCase(ex.skill)],
    ['Axial load', ex.axialLoading ? 'Yes' : 'No'],
  ]

  return (
    <div className="pt-24 pb-16 px-6">
      <div className="max-w-3xl mx-auto">
        <BackButton />

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <p className="text-[11px] uppercase tracking-[3px] text-text-light mb-2">{ex.category}</p>
          <h1 className="font-heading text-3xl md:text-4xl font-medium text-text-primary tracking-tight mb-2">
            {ex.name}
          </h1>
          <p className="text-text-muted text-[13px]">
            {titleCase(ex.equipment)} · {titleCase(ex.type)} · {ex.laterality === 'both' ? 'Bi- & unilateral' : titleCase(ex.laterality)}
          </p>

          {/* An open injury this movement loads. Full (not compact) here: the
              page has the room, and this is the one screen where someone is
              deciding whether to do the exercise at all rather than mid-set. */}
          {injuryHit && (
            <div className="mt-4 flex items-center gap-2 flex-wrap">
              <InjuryBadge hit={injuryHit} />
              <span className="text-[12px] text-text-muted">
                Open it to mark this movement fine or painful.
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-2.5 mt-5">
            <button
              onClick={() => navigate('/log', { state: { addExerciseId: ex.id, addExerciseName: ex.name } })}
              className="inline-flex items-center gap-1.5 bg-text-primary text-cream text-[13px] font-medium px-4 py-2 rounded-lg border-none cursor-pointer hover:bg-accent-hover transition-colors"
            >
              <Plus className="w-4 h-4" /> Log this exercise
            </button>
            <FavouriteButton words on={favourites.has(ex.id)} onToggle={() => toggle(ex.id)} name={ex.name} />
            <SendToCoachButton
              variant="button"
              card={exerciseCard({ id: ex.id, name: ex.name, category: ex.category })}
              coachId={coach?.coach_id}
              coachName={coach?.coach_name}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mt-8">
            {stats.map(([label, val]) => (
              <div key={label} className="bg-white border border-border rounded-lg p-3">
                <p className="text-[10px] uppercase tracking-wide text-text-light">{label}</p>
                <p className="text-[15px] font-medium text-text-primary mt-0.5">{val}</p>
              </div>
            ))}
          </div>

          <h2 className="font-heading text-base font-medium text-text-primary mt-10 mb-3">Muscles worked</h2>
          <MusclesWorked muscles={ex.muscles || {}} />

          {ex.notes && <p className="text-text-muted text-[13px] mt-6 leading-relaxed">{ex.notes}</p>}

          <ExercisePerformance exercise={ex} />
        </motion.div>
      </div>
    </div>
  )
}
