import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import GlideSwitch from './GlideSwitch'
import Modal from './Modal'
import NumberField from './NumberField'
import NumberWheel from './NumberWheel'
import Toggle from './Toggle'
import { fatLossKcal } from '../lib/calorieTargets'
import { useDailyTargets } from '../lib/useDailyTargets'
import { CARD_GOALS, GOAL_BYS, GOAL_TYPES, USUAL_MINUTES, cardioNames, cleanStep, fmtAmount, goalPicks } from '../lib/cardioGoal'

const QUIET = 'text-[12px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer py-2 px-0 transition-colors'
const FIELD = 'w-full bg-white border border-border px-3 py-2.5 text-[16px] sm:text-[14px] text-text-primary outline-none focus:border-text-primary transition-colors'
const CHIP = 'max-w-full px-2.5 py-1.5 text-[12px] text-left border cursor-pointer transition-colors break-words'
const CHIP_ON = 'bg-white border-text-primary text-text-primary'
const CHIP_OFF = 'bg-cream border-border text-text-muted hover:text-text-primary'
const LABEL = 'block text-[12px] text-text-muted mb-1.5'
const BY_OPTIONS = GOAL_BYS.map((by) => ({ value: by, label: GOAL_TYPES[by].label }))

// Set, change or remove one weekly cardio goal. `view` is the goal being
// changed (lib/cardioGoal.js goalViews), null for a new one.
export default function CardioGoalModal({ view, saved, sessions, program, plan, dist, now, onClose }) {
  const current = view?.now
  const [by, setBy] = useState(current?.by || 'minutes')
  // Each type keeps its own numbers, so looking at another one loses nothing.
  const [amounts, setAmounts] = useState(() => {
    const blank = { value: '', add: '', to: '' }
    const all = Object.fromEntries(GOAL_BYS.map((b) => [b, { ...blank, add: String(GOAL_TYPES[b].add) }]))
    all.minutes.value = String(plan?.minutes > 0 ? cleanStep({ by: 'minutes', value: Math.round(plan.minutes / 5) * 5 })?.value ?? USUAL_MINUTES : USUAL_MINUTES)
    all.sessions.value = String(plan?.sessions > 0 ? plan.sessions : 3)
    if (current) {
      all[current.by] = {
        value: String(current.value),
        add: String(current.build?.add ?? GOAL_TYPES[current.by].add),
        to: String(current.build?.to ?? ''),
      }
    }
    return all
  })
  const [only, setOnly] = useState(current?.only || [])
  const [building, setBuilding] = useState(!!current?.build)
  const others = saved.goals.filter((g) => g.id !== view?.goal.id && g.onCard).length
  const cardFull = others >= CARD_GOALS
  const [onCard, setOnCard] = useState(view ? view.goal.onCard : !cardFull)
  const [more, setMore] = useState(!!(current?.only || current?.build))

  const { value, add, to } = amounts[by]
  const put = (patch) => setAmounts((a) => ({ ...a, [by]: { ...a[by], ...patch } }))
  // Switched on, it starts with an end in sight: five rises from here.
  function toggleBuild(on) {
    setBuilding(on)
    if (on && !to && Number(value) > 0) put({ to: String(cleanStep({ by, value: Number(value) + 5 * GOAL_TYPES[by].add }).value) })
  }
  const names = useMemo(() => {
    const known = cardioNames(sessions, program)
    return [...known, ...(current?.only || []).filter((n) => !known.some((k) => k.toLowerCase() === n.toLowerCase()))]
  }, [sessions, program, current])
  const isOnly = (name) => only.some((o) => o.toLowerCase() === name.toLowerCase())
  // Losing fat: what the TDEE calculator would have you burn on top, once it
  // knows enough about you to say.
  const { p: person, result } = useDailyTargets(sessions, now)
  const fatLoss = by === 'kcal' && person.goal === 'lose_fat' && result ? fatLossKcal(result.target) : null
  const picks = useMemo(
    () => goalPicks(by, { sessions, dist, only, plan, now, extra: fatLoss ? [{ label: 'Fat loss', value: fatLoss }] : [] }),
    [by, sessions, dist, only, plan, now, fatLoss]
  )

  const step = cleanStep({ by, value, unit: dist, only, build: building ? { add, to } : null })
  const badBuild = building && !!step && !step.build // the end is missing or too low
  const unit = by === 'distance' ? dist : GOAL_TYPES[by].unit

  return (
    <Modal onClose={onClose} maxWidth="max-w-sm">
      <form
        className="p-6 sm:p-7"
        onSubmit={(e) => {
          e.preventDefault()
          if (!step || badBuild) return
          saved.set({ ...step, id: view?.goal.id, onCard })
          onClose()
        }}
      >
        <h3 className="font-heading text-xl font-medium text-text-primary mb-5 pr-8">Weekly cardio goal</h3>
        <GlideSwitch options={BY_OPTIONS} value={by} onChange={setBy} label="Count" itemClass="flex-1 py-2 text-[12px] sm:text-[13px]" className="mb-4" />
        <Amount by={by} unit={unit} value={value} onChange={(v) => put({ value: v })} label={`${GOAL_TYPES[by].label} a week`} />

        {picks.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2.5">
            {picks.map((p) => (
              <button key={p.label} type="button" aria-pressed={Number(value) === p.value} onClick={() => put({ value: String(p.value) })} className={`${CHIP} ${Number(value) === p.value ? CHIP_ON : CHIP_OFF}`}>
                {p.label} {fmtAmount(p.value)}
              </button>
            ))}
          </div>
        )}

        {picks.some((p) => p.label === 'Fat loss') && (
          <p className="text-[12px] text-text-muted mt-2">For fat loss, walks already in your daily steps aren’t extra.</p>
        )}

        <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className={`${QUIET} inline-flex items-center gap-1 mt-3`}>
          More options <ChevronDown className={`w-3.5 h-3.5 ${more ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {more && (
          <div className="mt-2 pt-4 border-t border-border space-y-5">
            {names.length > 0 && (
              <div role="group" aria-label="Only count">
                <span className={LABEL}>Only count</span>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" aria-pressed={!only.length} onClick={() => setOnly([])} className={`${CHIP} ${only.length ? CHIP_OFF : CHIP_ON}`}>All cardio</button>
                  {names.map((name) => (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={isOnly(name)}
                      onClick={() => setOnly(isOnly(name) ? only.filter((o) => o.toLowerCase() !== name.toLowerCase()) : [...only, name])}
                      className={`${CHIP} ${isOnly(name) ? CHIP_ON : CHIP_OFF}`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-[13px] text-text-primary">
                  Build up slowly
                  <span className="block text-[12px] text-text-muted">Goes up after each week you reach it</span>
                </span>
                <Toggle checked={building} onChange={(e) => toggleBuild(e.target.checked)} />
              </label>
              {building && (
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <div className="min-w-0">
                    <span className={LABEL}>Add a week</span>
                    <Amount by={by} unit={unit} small value={add} onChange={(v) => put({ add: v })} label="Add a week" />
                  </div>
                  <div className="min-w-0">
                    <span className={LABEL}>Until</span>
                    <Amount by={by} unit={unit} value={to} start={Number(value) || undefined} onChange={(v) => put({ to: v })} label="Until" />
                  </div>
                  {badBuild && <p className="col-span-2 text-[12px] text-text-muted">“Until” has to be higher than your goal.</p>}
                </div>
              )}
            </div>
            <label className={`flex items-center justify-between gap-3 ${cardFull ? '' : 'cursor-pointer'}`}>
              <span className="text-[13px] text-text-primary">
                Show on card
                {cardFull && <span className="block text-[12px] text-text-muted">{CARD_GOALS} goals are on it already</span>}
              </span>
              <Toggle checked={onCard} disabled={cardFull} onChange={(e) => setOnCard(e.target.checked)} />
            </label>
          </div>
        )}

        <div className="flex items-center gap-5 mt-5">
          <button
            type="submit"
            disabled={!step || badBuild}
            className="bg-text-primary text-cream text-[13px] font-medium px-5 py-2.5 border border-text-primary cursor-pointer hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-default"
          >
            Save
          </button>
          {view && <button type="button" onClick={() => { saved.remove(view.goal.id); onClose() }} className={QUIET}>Remove goal</button>}
        </div>
      </form>
    </Modal>
  )
}

// Minutes and sessions spin; calories and distance are typed, like everywhere.
// `small`: an amount to add, not a whole week's.
function Amount({ by, unit, value, onChange, label, small = false, start }) {
  const t = GOAL_TYPES[by]
  if (by === 'minutes' || by === 'sessions') {
    return (
      <NumberWheel
        min={t.min} max={small ? (by === 'minutes' ? 60 : 3) : t.max} step={t.step} clearable={false}
        value={value} start={start} onValueChange={onChange}
        format={(n) => (by === 'minutes' ? `${n} min` : String(n))}
        placeholder=""
        title={label} aria-label={label}
        className={FIELD}
      />
    )
  }
  return (
    <div className="relative">
      <NumberField decimal={by === 'distance'} maxLength={5} value={value} onValueChange={onChange} aria-label={label} className={`${FIELD} pr-11`} />
      <span aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-text-light pointer-events-none">{unit}</span>
    </div>
  )
}
