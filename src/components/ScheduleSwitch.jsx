import { useState } from 'react'
import GlideSwitch from './GlideSwitch'
import Modal from './Modal'
import ComingWeeks from './ComingWeeks'
import { shownDays, shownDay, scheduleMode, brokenFixedWeek, toFixedWeek, toTurns, toRotation, turnWeekdays, timesAWeek, WEEKDAY_SHORT } from '../lib/program'
import { DEFAULT_WEEKDAYS } from '../lib/generatorConfig'

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const LINE = {
  weekly: 'Same weekdays every week. A missed day never shifts it.',
  rotating: 'Runs in order. Missed workouts wait for you.',
  turns: 'Same weekdays, workouts take turns. Missed ones wait.',
}

const primaryBtn =
  'rounded-full flex-1 bg-text-primary text-cream font-medium py-3 border-none cursor-pointer text-[14px] hover:bg-accent-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const cancelBtn =
  'rounded-full px-5 text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover cursor-pointer text-[13px] transition-colors'

// Rotation → fixed week: which weekdays you train. As many as there are workouts
// is a week that repeats; any other number and they take turns (toTurns).
function FixedWeekDialog({ program, annotations, onSwitch, onClose }) {
  const training = shownDays(program).filter((d) => d.kind !== 'rest')
  const n = training.length
  const now = turnWeekdays(program)
  const [picked, setPicked] = useState(() => {
    if (now) return now
    // As often as the rotation trains, when that's less than once each a week.
    const aWeek = program.days.reduce((sum, d) => sum + (d.kind === 'rest' ? 0 : timesAWeek(program, d)), 0)
    const often = Math.max(1, Math.min(n, 7, Math.round(aWeek)))
    return [...(DEFAULT_WEEKDAYS[often] || (often === 7 ? [0, 1, 2, 3, 4, 5, 6] : [0]))]
  })
  const [start, setStart] = useState(null) // which workout comes first; null = the one that's up
  const repeats = picked.length === n
  const result = repeats ? toFixedWeek(program, picked) : toTurns(program, picked, { annotations, start })
  const first = !repeats && result ? shownDay(program, result.program.days[result.program.pointer]) : null
  const toggle = (i) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i].sort((a, b) => a - b)))

  return (
    <Modal onClose={onClose} maxWidth="max-w-sm">
      <div className="p-6 sm:p-7">
        <h3 className="font-heading text-xl font-medium text-text-primary mb-1 pr-8">Which days do you train?</h3>
        <p className="text-[13px] text-text-muted mb-5">
          {n} workout{n === 1 ? '' : 's'}, in order. {repeats || !result ? 'Rest fills the gaps.' : 'They take turns, and missed ones wait.'}
        </p>
        <div className="grid grid-cols-7 gap-1">
          {WEEKDAY_SHORT.map((d, i) => (
            <button
              key={d}
              type="button"
              onClick={() => toggle(i)}
              aria-pressed={picked.includes(i)}
              className={`rounded-full py-2.5 text-[12px] font-medium border cursor-pointer transition-colors ${
                picked.includes(i) ? 'bg-text-primary text-cream border-text-primary' : 'bg-white text-text-muted border-border hover:border-border-hover'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
        {!result ? (
          <p className="text-[12px] text-amber-600 mt-3">Pick your days.</p>
        ) : !repeats ? (
          <>
            {n > 1 && (
              <label className="flex items-center gap-3 mt-4 text-[13px] text-text-muted">
                <span className="shrink-0">Start with</span>
                <select
                  value={first.id}
                  onChange={(e) => setStart(e.target.value)}
                  className="rounded-xl flex-1 min-w-0 bg-white border border-border px-3 py-2 text-text-primary text-[13px] outline-none focus:border-text-primary cursor-pointer"
                >
                  {training.map((d) => (
                    <option key={d.id} value={d.id}>{d.name || 'Training day'}</option>
                  ))}
                </select>
              </label>
            )}
            <ComingWeeks program={result.program} annotations={annotations} className="mt-4" />
          </>
        ) : (
          <ul className="list-none p-0 mt-4 mb-0 space-y-1">
            {result.program.days.map((d, i) =>
              d.kind === 'rest' ? null : (
                <li key={d.id} className="text-[12px] text-text-secondary">
                  <span className="text-text-light">{WEEKDAY_NAMES[i]}</span> · {d.name}
                </li>
              )
            )}
          </ul>
        )}
        {result?.droppedCardio > 0 && (
          <p className="text-[12px] text-text-muted mt-3">
            {result.droppedCardio} rest day{result.droppedCardio === 1 ? '' : 's'} with cardio won’t fit.
          </p>
        )}
        <div className="flex gap-3 mt-6">
          <button type="button" disabled={!result} onClick={() => { onSwitch(result.program); onClose() }} className={primaryBtn}>
            {now ? 'Save days' : 'Make it a fixed week'}
          </button>
          <button type="button" onClick={onClose} className={cancelBtn}>
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  )
}

// Fixed week → rotation: the days keep their order, starting from today's.
function RotationDialog({ program, onSwitch, onClose }) {
  const index = (new Date().getDay() + 6) % 7
  const turns = turnWeekdays(program)
  const today = turns ? null : program.days[index]
  return (
    <Modal onClose={onClose} maxWidth="max-w-sm">
      <div className="p-6 sm:p-7">
        <h3 className="font-heading text-xl font-medium text-text-primary mb-2 pr-8">Switch to a rotation?</h3>
        <p className="text-[13px] text-text-muted leading-relaxed">
          {turns ? 'Your workouts and rest days run in order, from where you are' : 'Your 7 days run in order, starting with today’s'}
          {today ? ` (${WEEKDAY_NAMES[index]}: ${today.kind === 'rest' ? 'Rest' : today.name})` : ''}. Missed workouts wait.
        </p>
        <div className="flex gap-3 mt-6">
          <button type="button" onClick={() => { onSwitch(toRotation(program)); onClose() }} className={primaryBtn}>
            Make it a rotation
          </button>
          <button type="button" onClick={onClose} className={cancelBtn}>
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  )
}

// Fixed week | Rotation, in the split editor (SplitOverview — yours, or the
// coach's view of a client's). `onSwitch(program)` saves the converted split
// (lib/program.js toFixedWeek / toTurns / toRotation). A split from your coach is
// `locked`: it says which it is, without the switch.
export default function ScheduleSwitch({ program, onSwitch, annotations = [], locked = false }) {
  const turns = !!turnWeekdays(program)
  const mode = turns ? 'weekly' : scheduleMode(program)
  const line = LINE[turns ? 'turns' : mode]
  const [dialog, setDialog] = useState(null) // 'weekly' | 'rotating'
  const broken = brokenFixedWeek(program)

  return (
    <div className="mt-3">
      {locked ? (
        <p className="text-[12px] text-text-muted">
          {mode === 'weekly' ? 'Fixed week' : 'Rotation'} · {line}
        </p>
      ) : (
        <>
          {/* A tap opens a dialog first; the switch moves once it's done. */}
          <GlideSwitch
            instant
            options={[{ value: 'weekly', label: 'Fixed week' }, { value: 'rotating', label: 'Rotation' }]}
            value={mode}
            onChange={setDialog}
            label="Schedule"
            itemClass="flex-1 px-3 py-2 text-[13px]"
            className="max-w-xs"
          />
          <p className="text-[12px] text-text-muted mt-2">
            {broken ? 'A fixed week needs 7 days — this runs as a rotation until it has 7.' : line}
          </p>
          {turns && (
            <button
              type="button"
              onClick={() => setDialog('weekly')}
              className="rounded-full text-[12px] font-medium text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover px-3 py-1.5 mt-2 cursor-pointer transition-colors"
            >
              Change days
            </button>
          )}
        </>
      )}
      {dialog === 'weekly' && <FixedWeekDialog program={program} annotations={annotations} onSwitch={onSwitch} onClose={() => setDialog(null)} />}
      {dialog === 'rotating' && <RotationDialog program={program} onSwitch={onSwitch} onClose={() => setDialog(null)} />}
    </div>
  )
}
