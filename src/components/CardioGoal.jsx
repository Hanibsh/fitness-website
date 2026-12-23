import { useState } from 'react'
import { Link } from 'react-router-dom'
import GlideSwitch from './GlideSwitch'
import Modal from './Modal'
import NumberField from './NumberField'
import NumberWheel from './NumberWheel'
import { GOAL_MINUTES, cleanCardioGoal, goalProgress, suggestedMinutes } from '../lib/cardioGoal'

const fmt = (n) => Math.round(n).toLocaleString('en-US')
const QUIET = 'text-[12px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer py-2 px-0 transition-colors'
const FIELD = 'w-full bg-white border border-border px-3 py-2.5 text-[16px] sm:text-[14px] text-text-primary outline-none focus:border-text-primary transition-colors'
const BY_OPTIONS = [
  { value: 'minutes', label: 'Minutes' },
  { value: 'kcal', label: 'Calories' },
]

// The weekly cardio goal: a bar that fills, and the pop-up that sets it. On the
// dashboard's Cardio card and the Cardio page's week.
//
//   goal, onSave  from useCardioGoal
//   totals        the week's { minutes, kcal }
//   plan          the split's planned week ({ minutes, kcal }) or null: what
//                 the pop-up suggests
//   past          an older week: what's missing is "short", not "to go"
export default function CardioGoal({ goal, onSave, totals, plan = null, weightKg = null, past = false, className = '' }) {
  const [editing, setEditing] = useState(false)
  const progress = goalProgress(goal, totals)
  return (
    <div className={className}>
      {progress ? (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 mb-1.5">
            <span className="text-[13px] text-text-secondary">Weekly goal</span>
            <span className="text-[13px] font-medium text-text-primary">{fmt(progress.done)} / {fmt(progress.target)} {progress.unit}</span>
          </div>
          <div
            role="progressbar"
            aria-label="Weekly cardio goal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.pct}
            className="w-full h-2.5 bg-cream border border-border overflow-hidden"
          >
            <div className="h-full bg-text-primary transition-all" style={{ width: `${progress.pct}%` }} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] text-text-muted">
              {progress.reached ? 'Goal reached' : `${fmt(progress.left)} ${progress.unit} ${past ? 'short' : 'to go'}`}
            </span>
            <button type="button" aria-label="Edit weekly goal" onClick={() => setEditing(true)} className={QUIET}>Edit</button>
          </div>
          {goal.by === 'kcal' && !weightKg && (
            <p className="text-[12px] text-text-muted">
              <Link to="/account" className="text-text-secondary underline hover:text-text-primary">Add your bodyweight</Link> to count calories.
            </p>
          )}
        </>
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="bg-white text-text-muted hover:text-text-primary text-[13px] px-4 py-2 border border-border hover:border-border-hover cursor-pointer transition-colors"
        >
          Set weekly goal
        </button>
      )}
      {editing && <GoalModal goal={goal} plan={plan} onSave={onSave} onClose={() => setEditing(false)} />}
    </div>
  )
}

function GoalModal({ goal, plan, onSave, onClose }) {
  const [by, setBy] = useState(goal.by || 'minutes')
  // One number each, so switching back and forth loses neither.
  const [minutes, setMinutes] = useState(String(goal.by === 'minutes' ? goal.value : suggestedMinutes(plan?.minutes)))
  const [kcal, setKcal] = useState(goal.by === 'kcal' ? String(goal.value) : '')
  const next = cleanCardioGoal({ by, value: by === 'minutes' ? minutes : kcal })

  const save = (g) => {
    onSave(g)
    onClose()
  }

  return (
    <Modal onClose={onClose} maxWidth="max-w-sm">
      <form
        className="p-6 sm:p-7"
        onSubmit={(e) => {
          e.preventDefault()
          if (next.by) save(next)
        }}
      >
        <h3 className="font-heading text-xl font-medium text-text-primary mb-5 pr-8">Weekly cardio goal</h3>
        <GlideSwitch options={BY_OPTIONS} value={by} onChange={setBy} label="Count" itemClass="flex-1 py-2 text-[13px]" className="mb-4" />
        {by === 'minutes' ? (
          <NumberWheel
            min={GOAL_MINUTES.min} max={GOAL_MINUTES.max} step={GOAL_MINUTES.step} clearable={false}
            value={minutes} onValueChange={setMinutes}
            format={(n) => `${n} min`}
            title="Minutes a week"
            aria-label="Minutes a week"
            className={FIELD}
          />
        ) : (
          <NumberField
            decimal={false} maxLength={5}
            value={kcal} onValueChange={setKcal}
            placeholder={plan?.kcal > 0 ? `${Math.round(plan.kcal)} planned` : 'Calories a week'}
            aria-label="Calories a week"
            className={FIELD}
          />
        )}
        <div className="flex items-center gap-5 mt-6">
          <button
            type="submit"
            disabled={!next.by}
            className="bg-text-primary text-cream text-[13px] font-medium px-5 py-2.5 border border-text-primary cursor-pointer hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-default"
          >
            Save
          </button>
          {goal.by && <button type="button" onClick={() => save({})} className={QUIET}>Remove goal</button>}
        </div>
      </form>
    </Modal>
  )
}
