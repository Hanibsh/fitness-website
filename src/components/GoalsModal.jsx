import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import Modal from './Modal'
import { newGoalId } from '../lib/workoutStore'
import NumberField from './NumberField'
import SlideClosed from './SlideClosed'
import NumberWheel from './NumberWheel'
import ExerciseSelect from './ExerciseSelect'

// Editor for the dashboard's goals: a monthly workout target plus any number of
// per-exercise weight goals. Fully controlled locally; commits on Save.
export default function GoalsModal({ goals, exerciseNames, unit, onSave, onClose }) {
  const [monthly, setMonthly] = useState(String(goals.monthlyWorkouts || 12))
  const [lifts, setLifts] = useState(
    goals.lifts.length ? goals.lifts.map((l) => ({ ...l })) : []
  )

  function addLift() {
    setLifts((ls) => [...ls, { id: newGoalId(), exercise: exerciseNames[0] || '', metric: 'weight', target: '' }])
  }
  function updateLift(id, patch) {
    setLifts((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  }
  function removeLift(id) {
    setLifts((ls) => ls.filter((l) => l.id !== id))
  }

  function save() {
    const monthlyWorkouts = Math.max(1, Math.min(60, Math.round(Number(monthly) || 12)))
    const cleaned = lifts
      .filter((l) => l.exercise && Number(l.target) > 0)
      .map((l) => ({ id: l.id, exercise: l.exercise, metric: l.metric || 'weight', target: Math.round(Number(l.target) * 10) / 10 }))
    onSave({ monthlyWorkouts, lifts: cleaned })
  }

  // Base input styling with NO width utility — width is set per call site.
  // (Previously a shared `w-full` base was overridden with `w-20` at the call
  // site, but Tailwind resolves same-property utility conflicts by stylesheet
  // order, not class-string order, so `w-full` silently won and the target
  // input ballooned to fill the row while the exercise picker got squeezed to
  // almost nothing.)
  const inputBase =
    'rounded-xl min-w-0 bg-cream border border-border px-3 py-2 text-text-primary text-[13px] outline-none focus:border-text-primary transition-colors'
  const METRICS = [
    { id: 'weight', label: 'Weight', unitLabel: (u) => u },
    { id: 'e1rm', label: 'Est. 1RM', unitLabel: (u) => u },
    { id: 'reps', label: 'Reps', unitLabel: () => 'reps' },
  ]

  return (
    <Modal onClose={onClose} maxWidth="max-w-md">
      <div className="p-7">
        <h3 className="font-heading text-xl font-medium text-text-primary mb-5">Edit goals</h3>

        <div className="mb-6">
          <label className="text-[11px] text-text-muted uppercase tracking-wider block mb-2">Monthly workout goal</label>
          <NumberWheel
            min={1} max={31} start={12} clearable={false} title="Workouts a month"
            value={monthly}
            onValueChange={setMonthly}
            className={`${inputBase} w-full max-w-[120px]`}
            aria-label="Monthly workout goal"
          />
        </div>

        <div className="mb-2 flex items-center justify-between">
          <label className="text-[11px] text-text-muted uppercase tracking-wider">Lift goals ({unit})</label>
          <button
            type="button"
            onClick={addLift}
            disabled={!exerciseNames.length}
            className="inline-flex items-center gap-1 text-[12px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </div>

        <SlideClosed ids={lifts.map((l) => l.id)} />
        {lifts.length === 0 ? (
          <p className="text-[12px] text-text-light mb-6">
            {exerciseNames.length ? 'No lift goals yet — add one to track it here.' : 'Log some workouts first to set lift goals.'}
          </p>
        ) : (
          <div className="space-y-3 mb-6">
            {lifts.map((l) => {
              const metric = METRICS.find((m) => m.id === l.metric) || METRICS[0]
              return (
                <div key={l.id} data-slide-item={l.id} className="rounded-box bg-cream border border-border p-2.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <ExerciseSelect
                      value={l.exercise}
                      options={exerciseNames}
                      onChange={(name) => updateLift(l.id, { exercise: name })}
                      ariaLabel="Goal exercise"
                      tone="white"
                      className="flex-1 min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() => removeLift(l.id)}
                      aria-label="Remove goal"
                      className="shrink-0 text-text-light hover:text-red-600 bg-transparent border-none cursor-pointer p-1"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={metric.id}
                      onChange={(e) => updateLift(l.id, { metric: e.target.value })}
                      aria-label="Goal stat"
                      className="rounded-xl bg-white border border-border px-2 py-2 text-text-primary text-[13px] outline-none focus:border-text-primary cursor-pointer shrink-0"
                    >
                      {METRICS.map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </select>
                    {/* A rep goal spins; a weight goal stays typed. */}
                    {metric.id === 'reps' ? (
                      <NumberWheel
                        min={1} max={50} start={10} suffix=" reps" title="Target reps"
                        value={l.target}
                        onValueChange={(v) => updateLift(l.id, { target: v })}
                        placeholder={metric.unitLabel(unit)}
                        aria-label="Target value"
                        className={`${inputBase} w-24 shrink-0 ml-auto`}
                      />
                    ) : (
                      <NumberField
                        value={l.target}
                        onValueChange={(v) => updateLift(l.id, { target: v })}
                        placeholder={metric.unitLabel(unit)}
                        aria-label="Target value"
                        className={`${inputBase} w-24 shrink-0 ml-auto`}
                      />
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={save}
            className="rounded-full flex-1 bg-text-primary text-cream font-medium py-3 border-none cursor-pointer text-[14px] hover:bg-accent-hover transition-colors"
          >
            Save goals
          </button>
          <button
            onClick={onClose}
            className="rounded-full px-5 text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover cursor-pointer text-[13px] transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  )
}
