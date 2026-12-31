import { useState, useMemo } from 'react'
import { useStoredState } from '../lib/useStoredState'
import GlideSwitch from '../components/GlideSwitch'
import { motion } from 'framer-motion'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import { Plus, X, Dumbbell, Moon, Trash2, Locate, FileOutput, Copy, TrendingUp } from 'lucide-react'
import SlideClosed from '../components/SlideClosed'
import ConfirmModal from '../components/ConfirmModal'
import ExportModal from '../components/ExportModal'
import DayCard from '../components/DayCard'
import ScheduleSwitch from '../components/ScheduleSwitch'
import { SortableList, SortableItem, DragHandle } from '../components/Sortable'
import { createDay, appendDay, removeDay, moveDayTo, setProgramName, setPointerToDay, splitSetCap, hasPlannedWork, shownDays, shownDay, hasRepeats, splitShapeLabel, turnWeekdays, restWeekday, timesAWeek } from '../lib/program'
import { cardioOf, cardioTargetText } from '../lib/cardio'
import { dayStats, donutRows, splitWeekMuscles, daySources, withSources } from '../lib/planStats'
import MuscleDonut from '../components/MuscleDonut'
import Card from '../components/Card'
import SectionHeading from '../components/SectionHeading'
import MiniStat from '../components/MiniStat'
import SeeAllLink from '../components/SeeAllLink'
import { splitStats, spanLabel } from '../lib/splitStats'
import { getUnit } from '../lib/workoutStore'
import BackButton from '../components/BackButton'
import { useMyCoach } from '../lib/useMyCoach'

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

// Average weeks in a month (365.25 / 12 / 7).
const WEEKS_PER_MONTH = 365.25 / 12 / 7

// The whole split as one picture: planned sets per muscle over a week or a
// month. A rotation is averaged to 7 days and says so — an averaged number must
// never read as a literal one. Month values are whole sets; a tenth of a set a
// month is noise.
function SplitVolumeDonut({ program, isWeekly }) {
  const [range, setRange] = useStoredState('leon_range_split_volume', 'week', ['week', 'month'])
  const week = donutRows(splitWeekMuscles(program, (day) => timesAWeek(program, day)))
  if (!week.length) return null
  const weeks = range === 'week' ? 1 : WEEKS_PER_MONTH
  const items = withSources(
    range === 'week' ? week : week.map((x) => ({ ...x, value: Math.round(x.value * weeks) })).filter((x) => x.value > 0),
    daySources(program.days, (day) => timesAWeek(program, day) * weeks),
    { donut: true }
  )
  const span = range === 'week' ? 'week' : 'month'
  return (
    <div className="rounded-card bg-white border border-border p-5 sm:p-6 mt-6">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mb-4">
        <p className="text-[11px] uppercase tracking-wider text-text-light">
          {isWeekly ? `Every ${span}` : hasRepeats(program) || turnWeekdays(program) ? `Average ${span}` : `Average ${span} · ${program.days.length}-day rotation`}
        </p>
        <GlideSwitch
          options={[{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]}
          value={range}
          onChange={setRange}
          label="Volume over"
          itemClass="px-3 py-1 text-[12px]"
          className="shrink-0"
        />
      </div>
      <MuscleDonut items={items} unitLabel={`sets per ${span}`} />
    </div>
  )
}

// How the split went, at a glance; "See all" opens the full page.
function HowItWentCard({ program, isActive, splitHistory, to }) {
  const { sessions, bySplit, weighIns, loading } = splitHistory
  const unit = getUnit()
  const stats = useMemo(
    () => splitStats(program, bySplit.get(program.id) || [], { allSessions: sessions, weighIns, unit, ongoing: isActive }),
    [program, bySplit, sessions, weighIns, unit, isActive]
  )
  if (loading) return null
  return (
    <Card className="mb-6">
      <SectionHeading icon={TrendingUp} right={stats ? <SeeAllLink to={to} /> : null}>How it went</SectionHeading>
      {!stats ? (
        <p className="text-[13px] text-text-muted">Nothing logged from this split yet.</p>
      ) : (
        <>
          <p className="text-[12px] text-text-muted -mt-2 mb-3">{spanLabel(stats)}</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <MiniStat label={stats.ongoing ? 'Running' : 'Ran'} value={`${stats.weeks} wk${stats.weeks === 1 ? '' : 's'}`} />
            <MiniStat label="Sessions" value={stats.sessions} sub={stats.adherence != null ? `${stats.adherence}% done` : null} />
            <MiniStat label="Typical lift" value={stats.strength != null ? `${stats.strength > 0 ? '+' : ''}${stats.strength}%` : '—'} />
            <MiniStat label="PRs" value={stats.prs} />
          </div>
        </>
      )}
    </Card>
  )
}

// Level 2 of the split: the split's name and its days, one card each.
//
// The days used to be edited inline here, all of them at once, which is what
// squeezed exercise names down to "Barbell Bench Pre…" on a phone. Now a card
// SUMMARISES its day — how much work, how taxing, which muscles — and tapping it
// opens that day on its own page with room to edit. This page edits the split;
// the day page edits the day.
//
// The same page edits a coach's CLIENT split (ClientSplitLayout): `mode` is
// 'client' there, and everything about running a split yourself — Active, Set
// as today, Up next — is left out, since a client's split is never yours to
// follow. `basePath`/`listPath` say where this split and its list live.
//
// `locked` is a split your coach sent (lib/coachSync.js): you follow it, but its
// days are theirs to change — no editing here, just a way to a copy of your own.
export default function SplitOverview() {
  const {
    program, update, isActive, setActiveRoutine, deleteRoutine, isWeekly, todayWeekdayIndex, pointerIndex, upNextToday = false, highlightIndex, trainedToday = false, nextWorkout = null,
    mode = 'own', client = null, basePath = `/split/${program.id}`, listPath = '/programs',
    locked = false, duplicateRoutine = null, liveOnAccount = false, splitHistory = null, dayAnnotations = [],
  } = useOutletContext()
  const own = mode !== 'client'
  const { coach } = useMyCoach()
  const navigate = useNavigate()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [exporting, setExporting] = useState(false)

  // Each workout once, and Up next on the one it's a turn of (lib/program.js).
  const days = shownDays(program)
  const shownIndex = (i) => days.indexOf(shownDay(program, program.days[i]))
  const upNextIndex = shownIndex(pointerIndex)
  const markedIndex = shownIndex(highlightIndex)
  const trainingDays = days.filter((d) => d.kind === 'train').length
  // Workouts taking turns on fixed weekdays: a rest day is a weekday off, not a
  // slot to add or remove.
  const turns = !!turnWeekdays(program)
  // The next workout has its weekday too while a rest day comes before it.
  const waiting = turns && program.days[pointerIndex]?.kind === 'rest' && nextWorkout ? nextWorkout : null
  const isNextWorkout = (day) => !!waiting && shownDay(program, waiting.day).id === day.id
  const weekdayOf = (day, i) =>
    isWeekly ? WEEKDAY_NAMES[i]
    : isNextWorkout(day) ? WEEKDAY_NAMES[(new Date(waiting.date).getDay() + 6) % 7]
    : WEEKDAY_NAMES[restWeekday(program, day)] || null

  // A fresh day is empty and the next thing you want is the exercise picker, so
  // go straight into it rather than back to a card with nothing on it.
  function addDay(kind) {
    const day = createDay(kind)
    update((p) => appendDay(p, day))
    if (kind === 'train') navigate(`${basePath}/day/${day.id}`)
  }

  function handleDelete() {
    deleteRoutine(program.id)
    navigate(listPath, { replace: true })
  }

  function makeOwnCopy() {
    const copy = duplicateRoutine(program)
    navigate(`/split/${copy.id}`)
  }

  return (
    <>
      <BackButton />

      <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }}>
        {/* Split header */}
        <div className="rounded-card bg-white border border-border p-5 sm:p-6 mb-6">
          <div className="flex items-center justify-between gap-3 mb-2">
            <label className="text-[11px] uppercase tracking-wider text-text-light">Split name</label>
            {!own ? (
              client && (
                <span className="rounded-full text-[10px] font-semibold uppercase tracking-wider text-text-muted border border-border px-2 py-0.5 truncate max-w-[50%]">
                  For {client.name}{liveOnAccount ? ' · live' : ''}
                </span>
              )
            ) : isActive ? (
              <span className="rounded-full text-[10px] font-semibold uppercase tracking-wider text-cream bg-text-primary px-2 py-0.5">Active split</span>
            ) : (
              <button
                onClick={() => setActiveRoutine(program.id)}
                className="rounded-full text-[11px] font-medium text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover px-2 py-1 cursor-pointer transition-colors"
              >
                Set as active
              </button>
            )}
          </div>
          {locked ? (
            <p className="font-heading text-[18px] font-medium text-text-primary break-words">{program.name}</p>
          ) : (
            <input
              value={program.name}
              onChange={(e) => update((p) => setProgramName(p, e.target.value))}
              className="rounded-xl w-full bg-cream border border-border px-3 py-2.5 text-text-primary text-[15px] font-heading font-medium outline-none focus:border-text-primary transition-colors"
            />
          )}
          {locked && (
            <div className="rounded-box flex items-center justify-between gap-3 flex-wrap bg-cream border border-border px-3 py-2.5 mt-3">
              <p className="text-[12px] text-text-secondary">From {coach?.coach_name || 'your coach'}, who keeps it up to date.</p>
              <button
                onClick={makeOwnCopy}
                className="rounded-full inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover px-3 py-1.5 cursor-pointer transition-colors"
              >
                <Copy className="w-3.5 h-3.5" /> Make my own copy
              </button>
            </div>
          )}
          <p className="text-[12px] text-text-muted mt-3">
            {turns || hasRepeats(program) ? splitShapeLabel(program) : `${trainingDays} training day${trainingDays !== 1 ? 's' : ''}`}
            {isWeekly ? ' · day 1 is Monday, day 7 is Sunday' : ''}
          </p>
          {program.days.length > 0 && <ScheduleSwitch program={program} annotations={dayAnnotations} locked={locked} onSwitch={(next) => update(() => next)} />}
          {trainingDays > 0 && (
            <button
              onClick={() => setExporting(true)}
              className="rounded-full inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover px-3 py-1.5 mt-4 cursor-pointer transition-colors"
            >
              <FileOutput className="w-3.5 h-3.5" /> Export as text or Excel
            </button>
          )}
        </div>

        {own && splitHistory && <HowItWentCard program={program} isActive={isActive} splitHistory={splitHistory} to={`${basePath}/stats`} />}

        {/* Day cards — drag the ⋮⋮ grip to reorder (components/Sortable.jsx). */}
        <SlideClosed ids={days.map((d) => d.id)} scope={program.id} />
        <SortableList ids={days.map((d) => d.id)} onMove={(from, to) => update((p) => moveDayTo(p, from, to))}>
          {days.map((day, dayIndex) => {
            const rest = day.kind === 'rest'
            const stats = hasPlannedWork(day) ? dayStats(day) : null
            const dayHref = `${basePath}/day/${day.id}`
            return (
              <SortableItem key={day.id} id={day.id} data-slide-item={day.id} className="mb-3">
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <DayCard
                  highlight={dayIndex === markedIndex}
                  to={dayHref}
                  linkLabel={`Open ${day.name || 'this day'}`}
                  stats={stats}
                  setCap={rest ? null : splitSetCap(program)}
                  chips={day.exercises.map((ex) => {
                    const cardio = ex.kind === 'cardio' ? cardioOf(ex) : null
                    return { key: ex.id, label: ex.name, suffix: cardio ? cardioTargetText(cardio.target) : ex.kind === 'cardio' ? null : `${ex.sets}×` }
                  })}
                  cta={rest ? 'Open rest day' : undefined}
                  note={
                    rest
                      ? day.exercises.length
                        ? `${isWeekly || turns ? 'A rest day' : 'A rest slot'} with optional cardio.`
                        : locked
                          ? `${isWeekly || turns ? 'A rest day' : 'A rest slot in the rotation'}.`
                          : `${isWeekly || turns ? 'A rest day' : 'A rest slot in the rotation'} — tap to add optional cardio.`
                      : stats.exercises === 0
                        ? 'No exercises yet — tap to add some.'
                        : null
                  }
                  header={
                    <>
                      {/* The name is a link rather than the whole header being
                          one: the reorder/remove buttons sit in this row. */}
                      <Link to={dayHref} className="flex-1 min-w-0 flex items-center gap-2 no-underline group">
                        {day.kind === 'rest' ? <Moon className="w-4 h-4 text-text-light shrink-0" /> : <Dumbbell className="w-4 h-4 text-text-primary shrink-0" />}
                        {weekdayOf(day, dayIndex) && (
                          <span className={`${isNextWorkout(day) && !trainedToday ? 'hidden sm:inline ' : ''}rounded-full shrink-0 text-[9px] font-medium uppercase tracking-wider text-text-muted border border-border bg-white px-2 py-0.5`}>
                            {/* Short on phones, where Set as today shares the row; none on a
                                workout with both, its name needs the room. */}
                            {turns ? <><span className="sm:hidden">{weekdayOf(day, dayIndex).slice(0, 3)}</span><span className="hidden sm:inline">{weekdayOf(day, dayIndex)}</span></> : weekdayOf(day, dayIndex)}
                          </span>
                        )}
                        <span className="min-w-0 text-[14px] font-medium text-text-primary break-words group-hover:text-accent-hover transition-colors">
                          {day.name}
                        </span>
                      </Link>
                      {isWeekly ? (
                        dayIndex === todayWeekdayIndex && (
                          <span className="rounded-full shrink-0 text-[9px] font-semibold uppercase tracking-wider text-cream bg-text-primary px-2 py-0.5">Today</span>
                        )
                      ) : dayIndex === upNextIndex ? (
                        <span className="rounded-full shrink-0 text-[9px] font-semibold uppercase tracking-wider text-cream bg-text-primary px-2 py-0.5">{upNextToday ? 'Today' : 'Up next'}</span>
                      ) : !own || (trainedToday && turns && (rest || isNextWorkout(day))) ? null : (
                        <button
                          onClick={() => update((p) => setPointerToDay(p, day.id, { trainedToday }))}
                          aria-label={`Set ${day.name || 'this day'} as ${trainedToday ? 'next' : 'today'}`}
                          title={trainedToday ? 'Not right? Set this as the next day.' : "Not right? Set this as today's day."}
                          className="shrink-0 inline-flex items-center gap-1 text-[10px] font-medium text-text-light hover:text-text-primary bg-transparent border-none cursor-pointer px-1 py-0.5 transition-colors"
                        >
                          <Locate className="w-3 h-3" /> {trainedToday ? 'Set as next' : 'Set as today'}
                        </button>
                      )}
                      {!locked && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <DragHandle label={`Reorder ${day.name || 'this day'}`} />
                          {!(turns && rest) ? (
                            <button onClick={() => update((p) => removeDay(p, day.id))} aria-label="Remove day" className="text-text-light hover:text-red-600 bg-transparent border-none cursor-pointer p-1">
                              <X className="w-4 h-4" />
                            </button>
                          ) : null}
                        </div>
                      )}
                    </>
                  }
                />
              </motion.div>
              </SortableItem>
            )
          })}
        </SortableList>

        {locked && <SplitVolumeDonut program={program} isWeekly={isWeekly} />}

        {/* Add day / delete split */}
        {!locked && (
          <>
            <div className="flex flex-wrap gap-3 mt-5">
              <button onClick={() => addDay('train')} className="rounded-full inline-flex items-center gap-1.5 text-[13px] font-medium text-cream bg-text-primary px-4 py-2.5 border-none cursor-pointer hover:bg-accent-hover transition-colors">
                <Plus className="w-4 h-4" /> Training day
              </button>
              {!turns && (
                <button onClick={() => addDay('rest')} className="rounded-full inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover px-4 py-2.5 cursor-pointer transition-colors">
                  <Plus className="w-4 h-4" /> Rest day
                </button>
              )}
            </div>

            <SplitVolumeDonut program={program} isWeekly={isWeekly} />

            <button onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1.5 text-[12px] text-text-light hover:text-red-600 bg-transparent border-none cursor-pointer mt-8 transition-colors">
              <Trash2 className="w-3.5 h-3.5" /> Delete this split
            </button>
          </>
        )}
      </motion.div>

      {exporting && <ExportModal program={program} client={client} onClose={() => setExporting(false)} />}

      {confirmDelete && (
        <ConfirmModal
          title={`Delete "${program.name}"?`}
          message="This removes all its days and exercises. This can't be undone."
          onConfirm={handleDelete}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </>
  )
}
