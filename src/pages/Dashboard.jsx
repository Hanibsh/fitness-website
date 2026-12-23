import { Fragment, useState, useEffect, useMemo, useRef, useCallback } from 'react'
import GlideSwitch from '../components/GlideSwitch'
import { motion } from 'framer-motion'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Flame, TrendingUp, Trophy, Target, Activity, History,
  ChevronRight, Award, CalendarDays, Plus, Pencil, MessageCircle, ArrowRight, Crosshair,
  BatteryCharging, Lightbulb, CalendarRange, HelpCircle, Trash2, PlayCircle, Wand2, X, Sparkles, Bandage,
  SlidersHorizontal, ArrowLeftRight, Info, LayoutGrid,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import { readSnapshot, hasDashboardSnapshot } from '../lib/snapshot'
import { useLocalDay } from '../lib/useLocalDay'
import { getHistory, getUnit, getGoals, saveGoals, getProgram, getBlocks, saveBlocks, deleteSession, getDayAnnotations, getDraft, clearDraft, stashDraft, getStashedDraft, getProgramsState, getSplitNudgeDismissed, dismissSplitNudge, getBodyweightLog, saveProgram } from '../lib/workoutStore'
import { fetchRemoteHistory, fetchRemoteProgram, fetchRemoteBlocks, upsertRemoteBlocks, deleteRemoteSession, fetchRemoteDayAnnotations, fetchRemoteBodyweight, pushRemoteProgram } from '../lib/workoutRemote'
import { scheduleMode, plannedDayForDate, todayPlan, nextTrainingDate, nextDayLabel, setPointerToDay, hasPlannedWork } from '../lib/program'
import { liveDraft } from '../lib/draftState'
import { shouldSuggestSplit } from '../lib/splitFromHistory'
import { reasonLabel, annotationForDate } from '../lib/dayLog'
import { activeBlock, sortedBlocks, blockWeek } from '../lib/blocks'
import { cardSize, layoutRows, phoneRows, photosBesideToday, shownCards } from '../lib/dashboardLayout'
import { useDashboardLayout } from '../lib/useDashboardLayout'
import { usePc, usePhone } from '../lib/useMediaQuery'
import DashboardGrid from '../components/DashboardGrid'
import PhotosCard from '../components/PhotosCard'
import { usePlanPerson } from '../lib/profilePrefill'
import {
  AdherenceCard, StalledLiftsCard, StrengthLevelCard, EffortCard, RestTimesCard, CardioCard, ProgressSummaryCard,
  InjuriesCard, DailyTargetsCard, TrainingTimeCard, SplitProgressCard,
} from '../components/DashboardInsightCards'
import BlockModal from '../components/BlockModal'
import NewWorkoutModal from '../components/NewWorkoutModal'
import { saveProfile } from '../lib/profile'
import { loggedExerciseNames, LATERALITY_LABELS } from '../lib/workoutStats'
import {
  heroSummary, monthStats, lifetimeStats, personalRecords, recentPRs,
  splitDistribution, thisDayInHistory, formatDuration, daysAgoLabel,
  exerciseBests, blockSummary, monthMuscleSets,
} from '../lib/dashboard'
import MuscleDonut from '../components/MuscleDonut'
import { effectiveWeeklyVolume, muscleRecovery, formatReadyIn } from '../lib/engine'
import { muscleHref } from '../data/muscleInfo'
import { adviseTraining } from '../lib/advisor'
import WorkoutCalendar from '../components/WorkoutCalendar'
import CalendarDayPanel from '../components/CalendarDayPanel'
import Card from '../components/Card'
import SectionHeading from '../components/SectionHeading'
import MiniStat from '../components/MiniStat'
import { useInjuries } from '../lib/useInjuries'
import { useMyCoach } from '../lib/useMyCoach'
import { useFromCoach, useMyCheckins } from '../lib/useCoachNotes'
import { thisWeeksCheckin, weekStart } from '../lib/checkins'
import { useWeeklyLog } from '../lib/useWeeklyLog'
import { useDailyTargets, pickTargets } from '../lib/useDailyTargets'
import { hasIntake } from '../lib/weeklyLog'
import FromCoachCard from '../components/FromCoachCard'
import GetStarted from '../components/GetStarted'
import { useHasMessaged, useMyUnreadMessages } from '../lib/useChat'
import { DEV_CLIENT_ID } from '../lib/messages'
import CheckinModal from '../components/CheckinModal'
import { openInjuries, injuryTitle, latestPain } from '../lib/injuries'
import SessionSummary from '../components/SessionSummary'
import SplitUpdatedNote from '../components/SplitUpdatedNote'
import { markSplitEdited } from '../lib/rotationSync'
import PreviousWorkouts from '../components/PreviousWorkouts'
import SendToCoachButton from '../components/SendToCoachButton'
import ShareToCommunityButton from '../components/ShareToCommunityButton'
import { workoutCard } from '../lib/chatCards'
import StatusChip from '../components/StatusChip'
import ExerciseProgress from '../components/ExerciseProgress'
import ExerciseSelect from '../components/ExerciseSelect'
import BodyweightTracker from '../components/BodyweightTracker'
import SeeAllLink from '../components/SeeAllLink'
import { useStoredState } from '../lib/useStoredState'
import GoalsModal from '../components/GoalsModal'
import NicknameModal from '../components/NicknameModal'
import ConfirmModal from '../components/ConfirmModal'
import ChangeTodayDay, { SwapDayButton } from '../components/ChangeTodayDay'

function greeting(d = new Date()) {
  const h = d.getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

// Engine muscle labels are already the UI labels (see engineConfig.js
// ENGINE_MUSCLES) — Abs and Obliques are tracked separately now, so the old
// blanket "Abs → Core" rename would have been ambiguous.
function displayMuscle(m) {
  return m
}

// Volume tier → bar colour. Tiers describe a position on the diminishing-returns
// curve, not pass/fail: under-dosed ('under') is amber, past the range is
// light red ('taxing') then full red ('excess'). 'prime' is the ideal.
const TIER_BAR = {
  under: 'bg-amber-400',
  prime: 'bg-green-500',
  solid: 'bg-green-500',
  taxing: 'bg-red-300',
  excess: 'bg-red-500',
}

function fmtNum(n) {
  return (n || 0).toLocaleString()
}

// Weekly-volume window choices — landmarks scale to whichever is picked
// (see effectiveWeeklyVolume).
const VOLUME_RANGES = [
  { days: 7, label: 'Week', windowLabel: 'the last 7 days' },
  { days: 30, label: 'Month', windowLabel: 'the last 30 days' },
  { days: 90, label: '3 Months', windowLabel: 'the last 3 months' },
]

function relativeDay(ts) {
  return daysAgoLabel(ts) || new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function fullDate(ts) {
  return new Date(ts).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
}

// ---- Small presentational pieces ------------------------------------------
// Card, SectionHeading and MiniStat moved to ../components: this file,
// CalendarPage and Injuries each carried byte-identical copies.

// Horizontal bar row used for muscle volume and distribution.
function Bar({ label, value, max, suffix }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <div>
      <div className="flex justify-between text-[12px] mb-1">
        <span className="text-text-secondary">{label}</span>
        <span className="text-text-muted">{value}{suffix}</span>
      </div>
      <div className="w-full h-2 bg-cream border border-border overflow-hidden">
        <div className="h-full bg-text-primary transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

// A card's one-line note, with an × that hides it (remembered on this
// device); NoteButton beside the title brings it back.
function CardNote({ shown, onHide, children }) {
  if (!shown) return null
  return (
    <div className="flex items-start gap-2 mb-3 -mt-2">
      <p className="flex-1 text-[12px] text-text-muted">{children}</p>
      <button onClick={onHide} aria-label="Hide note" className="shrink-0 p-2 -m-2 -mt-2.5 text-text-light hover:text-text-primary bg-transparent border-none cursor-pointer">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}

function NoteButton({ shown, onShow }) {
  if (shown) return null
  return (
    <button onClick={onShow} aria-label="Show note" className="ml-0.5 -my-2 align-middle inline-flex p-2 text-text-light hover:text-text-primary bg-transparent border-none cursor-pointer">
      <Info className="w-3.5 h-3.5" />
    </button>
  )
}

// Two-way sort switch under a card's title.
function SortSwitch({ value, onChange, options }) {
  return (
    <div className="flex flex-wrap gap-1.5 mb-3">
      {options.map(([id, label]) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          className={`px-2.5 py-1 text-[11px] font-medium border cursor-pointer transition-colors ${
            value === id ? 'bg-cream-dark text-text-primary border-border-hover' : 'bg-white text-text-light border-border hover:border-border-hover'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function ProgressGoal({ label, value, target, unit = '' }) {
  const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0
  return (
    <div>
      <div className="flex justify-between items-baseline mb-1.5">
        <span className="text-[13px] text-text-secondary">{label}</span>
        <span className="text-[13px] font-medium text-text-primary">{value} / {target}{unit ? ` ${unit}` : ''}</span>
      </div>
      <div className="w-full h-2.5 bg-cream border border-border overflow-hidden">
        <div className="h-full bg-text-primary transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

// Compact 1:1 coaching banner shown at the top of the dashboard — the first
// thing a logged-in user sees, since coaching is the point of the brand. The
// only coaching card on the page: a second, fuller one at the bottom was
// dropped 2026-10-03 (one is enough — Hani).
function CoachingBanner() {
  return (
    <Link to="/contact" className="block group no-underline">
      <div className="bg-white border border-border p-4 sm:p-5 flex items-center gap-4 hover:border-border-hover transition-colors">
        <div className="w-10 h-10 shrink-0 rounded-full bg-text-primary flex items-center justify-center">
          <MessageCircle className="w-4 h-4 text-cream" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-text-light mb-0.5">1:1 online coaching</p>
          <p className="text-[14px] font-medium text-text-primary">Train with Leon — a plan built around your life.</p>
        </div>
        <span className="hidden sm:inline-flex items-center gap-1.5 bg-text-primary text-cream text-[13px] font-medium px-4 py-2 shrink-0 group-hover:bg-accent-hover transition-colors">
          Book an intro chat <ArrowRight className="w-3.5 h-3.5" />
        </span>
        <ArrowRight className="w-4 h-4 text-text-light shrink-0 sm:hidden group-hover:text-text-primary transition-colors" />
      </div>
    </Link>
  )
}

// The session sitting unfinished in the logger.
//
// The dashboard used to be blind to it: `getDraft` was the logger's private
// business, so the hero could cheerfully say "Start today's session" while a
// half-logged workout waited one tap away. Anyone who trains with the phone in
// their pocket lands here between exercises, so this is the screen that has to
// answer "where was I?".
const SECONDARY_BTN = 'inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover px-4 py-2 cursor-pointer transition-colors'

// `restCardio` (rest days only): { plannedDayId } — the split's own cardio for
// today if it plans some, else null and the button opens the cardio search.
function SessionActions({ live, plannedDay, idle = null, firstTime, onStartNew, onNewWorkout = null, onChangeDay = null, restCardio = null }) {
  // Mid-session: pick up where you left off, or deliberately set it aside and
  // begin a fresh one.
  if (live) {
    const bits = [
      `${live.exerciseCount} exercise${live.exerciseCount !== 1 ? 's' : ''}`,
      live.setCount ? `${live.setCount} set${live.setCount !== 1 ? 's' : ''}` : null,
    ].filter(Boolean)
    return (
      <div className="bg-white border border-border p-4 sm:p-5">
        <div className="flex items-start gap-3 flex-wrap">
          <PlayCircle className="w-4 h-4 text-text-light shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-text-primary break-words">
              {live.isEdit ? 'Editing a past workout' : 'Workout in progress'}
              {live.name ? <span className="text-text-secondary font-normal"> · {live.name}</span> : null}
            </p>
            <p className="text-[11px] text-text-light mt-0.5 break-words">
              {bits.join(' · ')}
              {live.stale ? ' · started on an earlier day' : ''}
            </p>
          </div>
          {/* Wraps to its own line on a narrow phone rather than squeezing the
              two buttons into unreadable slivers. */}
          <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto card-s:w-full">
            <Link
              to="/log"
              className="inline-flex items-center gap-1.5 bg-text-primary text-cream font-medium px-4 py-2 no-underline cursor-pointer text-[13px] hover:bg-accent-hover transition-colors"
            >
              Continue
            </Link>
            {!live.isEdit && (
              <button
                onClick={onStartNew}
                className="text-[13px] font-medium text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover px-4 py-2 cursor-pointer transition-colors"
              >
                Start new
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  // Nothing in progress. There still has to be one obvious way to begin —
  // before this, the only one on the whole screen was a small underlined link
  // inside the hero, which is easy to miss and reads as a caption rather than
  // an action. Starting the planned day goes through the same deep link the
  // calendar's day panel uses, so it opens pre-filled rather than empty.
  const label = plannedDay ? `Start ${plannedDay.name}` : firstTime ? 'Log your first workout' : 'Start a workout'
  // A split with nothing due today (`idle`) says so; the no-split wording is
  // only for people without one.
  const title = plannedDay ? 'Today’s session' : idle ? idle.title : 'No session in progress'
  const sub = plannedDay
    ? `${plannedDay.exercises.length} exercise${plannedDay.exercises.length !== 1 ? 's' : ''} planned · or log something else`
    : idle
      ? idle.next
      : 'Start whenever you like — a split isn’t needed.'
  return (
    <div className="bg-white border border-border p-4 sm:p-5">
      <div className="flex items-center gap-3 flex-wrap">
        <PlayCircle className="w-4 h-4 text-text-light shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-text-primary break-words">{title}</p>
          {sub && <p className="text-[11px] text-text-light mt-0.5 break-words">{sub}</p>}
        </div>
        {/* Following the plan and training something else are both ordinary
            days, so both are one tap. "Something else" opens the New workout
            chooser (another split day, an empty log…) when there's more than
            one way to start; otherwise it's the blank log, which carries no
            nav state at all — the logger pre-fills only from a
            startPlannedDay link. */}
        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto card-s:w-full">
          {/* Rest day: cardio is the likely thing to log, so it leads. */}
          {restCardio && (
            <Link
              to="/log"
              state={restCardio.plannedDayId ? { startPlannedDay: restCardio.plannedDayId } : { logCardio: true }}
              className="inline-flex items-center gap-1.5 bg-text-primary text-cream font-medium px-4 py-2 border border-transparent no-underline cursor-pointer text-[13px] hover:bg-accent-hover transition-colors"
            >
              <Activity className="w-3.5 h-3.5" /> {restCardio.plannedDayId ? 'Start cardio' : 'Log cardio'}
            </Link>
          )}
          {plannedDay || !onNewWorkout ? (
            /* On a rotation split the Start button carries a joined ⇄ box:
               missed a day, so today is really another one — pick it there. */
            <span className="inline-flex items-stretch">
              <Link
                to="/log"
                state={plannedDay ? { startPlannedDay: plannedDay.id } : undefined}
                className={restCardio ? SECONDARY_BTN + ' no-underline' : 'inline-flex items-center gap-1.5 bg-text-primary text-cream font-medium px-4 py-2 no-underline cursor-pointer text-[13px] hover:bg-accent-hover transition-colors'}
              >
                {!plannedDay && <Plus className="w-3.5 h-3.5" />}{label}
              </Link>
              {plannedDay && onChangeDay && <SwapDayButton onClick={onChangeDay} />}
            </span>
          ) : (
            <button
              type="button"
              onClick={onNewWorkout}
              className={restCardio ? SECONDARY_BTN : 'inline-flex items-center gap-1.5 bg-text-primary text-cream font-medium px-4 py-2 border-none cursor-pointer text-[13px] hover:bg-accent-hover transition-colors'}
            >
              <Plus className="w-3.5 h-3.5" /> {label}
            </button>
          )}
          {plannedDay && (onNewWorkout ? (
            <button
              type="button"
              onClick={onNewWorkout}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover px-4 py-2 cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> New workout
            </button>
          ) : (
            <Link
              to="/log"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover px-4 py-2 no-underline cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> New workout
            </Link>
          ))}
          {/* A rest day or a day off has no Start button to hang the ⇄ on,
              and "it says rest but I missed yesterday's" is the very case. */}
          {!plannedDay && onChangeDay && (
            <button
              type="button"
              onClick={onChangeDay}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover px-4 py-2 cursor-pointer transition-colors"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" /> Change day
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// After a week or so of logging with no split saved, offer to build one out of
// what's already there. Dismissible, and it never creates anything itself — it
// hands off to the split tab, which owns the preview and the write.
function BuildSplitNudge({ count, onDismiss }) {
  return (
    <div className="bg-white border border-border p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <Sparkles className="w-4 h-4 text-text-light shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-text-primary break-words">
            You've trained {count} times in the last few weeks
          </p>
          <p className="text-[11px] text-text-light mt-0.5 mb-3 leading-relaxed break-words">
            Turn what you've been doing into a split — the log will then pre-fill your sets and know which day is up.
          </p>
          <Link
            to="/programs"
            state={{ buildFromHistory: true }}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-primary bg-white border border-border hover:border-border-hover px-3 py-1.5 no-underline cursor-pointer transition-colors"
          >
            <Wand2 className="w-3.5 h-3.5" /> Build my split
          </Link>
        </div>
        <button
          onClick={onDismiss}
          aria-label="Dismiss"
          className="text-text-light hover:text-text-primary bg-transparent border-none cursor-pointer p-0 shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  )
}

// "Start new" names what it's about to move out of the way, and promises only
// what it can deliver: the draft is set aside and offered back in the logger,
// unless the stash is already spoken for — then it really is gone, and says so.
function StartNewConfirm({ live, stashOccupied, onConfirm, onClose }) {
  const what = live.name ? `"${live.name}"` : 'your session in progress'
  const detail = `${live.exerciseCount} exercise${live.exerciseCount !== 1 ? 's' : ''}${
    live.setCount ? `, ${live.setCount} set${live.setCount !== 1 ? 's' : ''} logged` : ''
  }`
  return (
    <ConfirmModal
      title="Start a new workout?"
      message={
        stashOccupied
          ? `${what} (${detail}) will be discarded — there's already a session set aside, and this would overwrite it.`
          : `${what} (${detail}) will be set aside. You can bring it back from the log screen.`
      }
      confirmLabel={stashOccupied ? 'Discard and start' : 'Set aside and start'}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  )
}

export default function Dashboard() {
  // Nickname lives in the auth context so other pages reflect edits instantly.
  const { user, profile, nickname, setNickname } = useAuth()
  const navigate = useNavigate()
  // Opens on this device's copy of the account's data (lib/snapshot.js) when
  // there is one, so there's no wait for the server; its answer lands on top.
  const [snap] = useState(() => {
    const s = user ? readSnapshot(user.id) : null
    return hasDashboardSnapshot(s) ? s : null
  })
  const [sessions, setSessions] = useState(() => snap?.sessions || [])
  const [program, setProgram] = useState(() => (snap ? snap.program || getProgram() : null))
  // Just finished a workout that wrote back to the split: the logger hands its
  // "updated — Undo" note over here, since finishing lands on the dashboard.
  const location = useLocation()
  const [splitSynced, setSplitSynced] = useState(() => location.state?.splitSynced || null)
  // Taken out of history once read, so a reload or Back doesn't offer it again.
  useEffect(() => {
    if (location.state?.splitSynced || location.state?.editPage) navigate(location.pathname, { replace: true, state: {} })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  function undoSplitSynced() {
    if (!splitSynced?.snapshot) return
    const restored = markSplitEdited({ ...splitSynced.snapshot, updatedAt: Date.now() })
    setProgram(restored)
    saveProgram(restored)
    if (user) pushRemoteProgram(user.id, restored).catch(() => {})
    setSplitSynced(null)
  }
  const splitSyncedNote = splitSynced && (
    <SplitUpdatedNote
      dayName={splitSynced.dayName}
      count={splitSynced.count}
      onUndo={undoSplitSynced}
      onDismiss={() => setSplitSynced(null)}
    />
  )
  const [blocks, setBlocks] = useState(() => (snap ? snap.blocks || getBlocks() : []))
  const [annotations, setAnnotations] = useState(() => snap?.annotations || [])
  const [loading, setLoading] = useState(() => !snap)
  // Whose copy the first frame already shows, so the load below doesn't redraw it.
  const shownFor = useRef(snap ? user.id : null)
  const [unit, setUnit] = useState(() => getUnit())
  const [selectedDay, setSelectedDay] = useState(null) // { date, sessions }
  const [summarySession, setSummarySession] = useState(null) // the open summary card
  const calendarSectionRef = useRef(null)
  const [goals, setGoals] = useState(() => getGoals())
  const [editingGoals, setEditingGoals] = useState(false)
  const [blockModal, setBlockModal] = useState(null) // { block } | null; block null = new
  const [expandedMuscle, setExpandedMuscle] = useState(null) // weekly-volume drill-down
  const [expandedRecovery, setExpandedRecovery] = useState(null) // recovery drill-down
  const [volumeRangeDays, setVolumeRangeDays] = useState(7) // weekly-volume window: 7/30/90
  // Each card's note can be hidden and its rows sorted; this device remembers both.
  const [volumeNote, setVolumeNote] = useStoredState('leon_note_volume', true)
  const [volumeSort, setVolumeSort] = useStoredState('leon_sort_volume', 'least')
  const [recoveryNote, setRecoveryNote] = useStoredState('leon_note_recovery', true)
  const [recoverySort, setRecoverySort] = useStoredState('leon_sort_recovery', 'least')
  const [editingNick, setEditingNick] = useState(false)
  // The unfinished session, read straight from this device's draft slot (it's
  // local-only, exactly as in the logger — there's nothing to sync).
  const [draft, setDraft] = useState(() => getDraft())
  const [confirmStartNew, setConfirmStartNew] = useState(false)
  const [newWorkoutOpen, setNewWorkoutOpen] = useState(false)
  const [dayPickerOpen, setDayPickerOpen] = useState(false)
  const [nudgeDismissed, setNudgeDismissed] = useState(() => !!getSplitNudgeDismissed())
  // Which cards show and in what order: chosen on the profile page, or on a PC
  // right here, where they sit on a grid and have sizes too.
  const { layout, save: saveLayout, reset: resetLayout } = useDashboardLayout()
  const pc = usePc()
  const phone = usePhone()
  // PC only: the cards shake and can be added, removed, moved and resized until
  // Done. The profile's Edit dashboard button arrives with it already on.
  const [editingPage, setEditingPage] = useState(() => !!location.state?.editPage)
  const doneEditing = useCallback(() => setEditingPage(false), [])
  // Bodyweight for the strength and cardio cards: the profile's, else the latest weigh-in.
  const person = usePlanPerson()
  // Coached by Leon: his card (notes, targets, check-in) replaces the coaching ad.
  const { coach } = useMyCoach()
  const fromCoach = useFromCoach(!!coach)
  const { checkins, saveCheckin } = useMyCheckins(coach?.coach_id || null)
  const thisWeek = thisWeeksCheckin(checkins)
  // The weekly food log: one copy for the weigh-in tile and the check-in.
  const weekly = useWeeklyLog()
  const [checkinOpen, setCheckinOpen] = useState(false)
  // Signed out, only the dev client sample has a coach.
  const chatMe = user?.id || DEV_CLIENT_ID
  const unreadMessages = useMyUnreadMessages(chatMe, !!coach)
  // Before the first workout, the bodyweight card shows only once there's a
  // weigh-in to show.
  const [hasWeighIns, setHasWeighIns] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setUnit(getUnit())
      if (user) {
        // The saved copy is on screen already when there is one: refresh
        // quietly behind it, and keep it if the server can't be reached.
        const saved = readSnapshot(user.id)
        const shown = hasDashboardSnapshot(saved)
        if (shown && shownFor.current !== user.id) {
          setSessions(saved.sessions); setProgram(saved.program || getProgram()); setBlocks(saved.blocks || getBlocks()); setAnnotations(saved.annotations)
          setLoading(false)
        } else if (shown) {
          setLoading(false)
        } else {
          setLoading(true)
        }
        try {
          const [remote, prog, blks, annos] = await Promise.all([
            fetchRemoteHistory(user.id), fetchRemoteProgram(user.id), fetchRemoteBlocks(user.id), fetchRemoteDayAnnotations(user.id),
          ])
          if (!cancelled) { setSessions(remote); setProgram(prog || getProgram()); setBlocks(blks || getBlocks()); setAnnotations(annos) }
        } catch {
          if (!cancelled && !shown) { setSessions(getHistory()); setProgram(getProgram()); setBlocks(getBlocks()); setAnnotations(getDayAnnotations()) }
        }
      } else {
        setLoading(true)
        setSessions(getHistory())
        setProgram(getProgram())
        setBlocks(getBlocks())
        setAnnotations(getDayAnnotations())
      }
      if (!cancelled) setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [user])

  useEffect(() => {
    if (loading || sessions.length) return
    let cancelled = false
    const local = () => getBodyweightLog().length > 0
    const check = user ? fetchRemoteBodyweight(user.id).then((r) => r.length > 0).catch(local) : Promise.resolve(local())
    check.then((has) => { if (!cancelled) setHasWeighIns(has) })
    return () => { cancelled = true }
  }, [user, loading, sessions.length])

  async function saveNickname(value) {
    await saveProfile(user.id, { display_name: value || null })
    setNickname(value)
    setEditingNick(false)
  }

  // Persist the blocks list: locally always, remotely (best-effort) when logged in.
  function persistBlocks(next) {
    setBlocks(next)
    saveBlocks(next)
    if (user) upsertRemoteBlocks(user.id, next).catch(() => {})
  }
  function saveBlock(block) {
    const exists = blocks.some((b) => b.id === block.id)
    persistBlocks(exists ? blocks.map((b) => (b.id === block.id ? block : b)) : [...blocks, block])
    setBlockModal(null)
  }
  function deleteBlock(id) {
    persistBlocks(blocks.filter((b) => b.id !== id))
    setBlockModal(null)
  }

  // Calendar day panel: jump to the logger with this session pre-loaded into
  // the editor (WorkoutTracker reads editSessionId from navigation state).
  function editDaySession(session) {
    navigate('/log', { state: { editSessionId: session.id } })
  }

  // Hero "Today"/"Tomorrow" click target: select that date in the calendar's
  // existing day panel (same one the calendar grid itself uses) and scroll to
  // it, so the whole app has one place that shows "what's on this day."
  function goToDay(date, daySessions) {
    setSelectedDay({ date, sessions: daySessions })
    calendarSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // Start a fresh session with one already in progress.
  //
  // The unfinished one is SET ASIDE rather than deleted — it goes to the same
  // stash slot the logger uses when a planned session is started over a draft,
  // and the logger offers it back. The one case where that promise can't be
  // kept is when the stash is already holding something (an edit left open, or
  // a planned session started over a draft); overwriting it would lose work
  // silently, so there the modal says discard and means it.
  const stashOccupied = !!getStashedDraft()
  function startNewSession() {
    if (draft && !stashOccupied) stashDraft(draft)
    clearDraft()
    setDraft(null)
    navigate('/log')
  }

  function dismissNudge() {
    dismissSplitNudge()
    setNudgeDismissed(true)
  }

  // Delete a session straight from the calendar day panel — no need to
  // navigate away first.
  async function deleteDaySession(session) {
    if (user) {
      try {
        await deleteRemoteSession(session.id)
      } catch {
        return
      }
      setSessions((prev) => prev.filter((s) => s.id !== session.id))
    } else {
      setSessions(deleteSession(session.id))
    }
    setSelectedDay((prev) => (prev ? { ...prev, sessions: prev.sessions.filter((s) => s.id !== session.id) } : prev))
  }

  // Rolls over on its own at midnight. A phone PWA is resumed rather than
  // reloaded, so without this the hero keeps yesterday's answer while the
  // logger — mounted fresh on navigation — already has today's.
  const today = useLocalDay()
  // "Now" for the optional cards' windows: fixed per load so their memos hold,
  // and moved on whenever the log changes or the day rolls over.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const nowTs = useMemo(() => Date.now(), [sessions, today])
  const ownTargets = useDailyTargets(sessions, nowTs)
  const foodTargets = pickTargets(coach ? fromCoach.targets : null, ownTargets.result)
  // The check-in saves the week's food alongside it (same Monday key).
  const saveCheckinWithFood = async (answers, food) => {
    const key = weekStart()
    if (hasIntake(food) || weekly.entryFor(key)) await weekly.save({ weekStart: key, ...food })
    return saveCheckin(answers, food)
  }
  const weightAndFood = (
    <BodyweightTracker to="/weight" user={user} unit={unit} weekly={weekly.enabled ? weekly : null} targets={foodTargets} sex={ownTargets.p.sex} />
  )
  const now = new Date()
  // One shared verdict on the draft (draftState), so the logger and this page
  // can never disagree about whether there's a session to continue.
  const live = useMemo(() => liveDraft(draft), [draft])
  // Offer to build a split only when there's real history and no split at all —
  // shouldSuggestSplit reads the routines list rather than the active routine,
  // so someone with a saved-but-inactive split isn't nudged either.
  const suggestSplit = useMemo(
    () => !nudgeDismissed && !loading && shouldSuggestSplit(sessions, program ? { programs: [program] } : getProgramsState()),
    [nudgeDismissed, loading, sessions, program]
  )
  // Get started's "Message <coach>" step ticks off once they've written.
  const hasMessaged = useHasMessaged(chatMe, !!coach && !loading && sessions.length === 0)
  // The full dashboard takes over once there's a split or a logged workout —
  // a split alone is enough for the Today card (Hani, 2026-11-26).
  const stats = useMemo(() => {
    if (!sessions.length && !program) return null
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    return {
      hero: heroSummary(sessions, unit),
      month: monthStats(sessions, now.getFullYear(), now.getMonth(), unit),
      prevMonthVolume: monthStats(sessions, prev.getFullYear(), prev.getMonth(), unit).volume,
      monthMuscles: monthMuscleSets(sessions, now.getFullYear(), now.getMonth()),
      lifetime: lifetimeStats(sessions, unit),
      records: personalRecords(sessions, unit),
      prs: recentPRs(sessions, unit, 6),
      split: splitDistribution(sessions),
      throwback: thisDayInHistory(sessions, unit),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessions, unit, !!program])

  // Kept separate from `stats` so switching the weekly-volume range doesn't
  // recompute everything else on the page.
  const volume = useMemo(() => effectiveWeeklyVolume(sessions, { days: volumeRangeDays }), [sessions, volumeRangeDays])
  // Engine v2: per-muscle fatigue/recovery snapshot (recomputed per visit; a
  // few minutes of staleness while the page sits open doesn't matter).
  const recovery = useMemo(() => muscleRecovery(sessions), [sessions])
  // Open injuries steer the advisor's warnings, shade the calendar, and get a
  // chip of their own below the greeting.
  const { injuries, checkin: checkinInjury } = useInjuries()
  const openInjuryList = useMemo(() => openInjuries(injuries), [injuries])
  // Engine v3: the advisor's targeted volume-trimming recommendations.
  const advice = useMemo(() => adviseTraining(sessions, { blocks, annotations, injuries }), [sessions, blocks, annotations, injuries])

  // The New workout chooser always has more than the blank log to offer: a
  // generated session, and another day of the split when there is one.
  const canChooseWorkout = true

  const exerciseNames = useMemo(() => loggedExerciseNames(sessions), [sessions])
  // Best working-set weight per exercise (display unit) — the "current" value
  // behind each lift goal.
  const bestsByName = useMemo(() => {
    const map = {}
    for (const b of exerciseBests(sessions, unit)) map[b.name.trim().toLowerCase()] = b
    return map
  }, [sessions, unit])
  const kindFor = (name) => {
    for (const s of [...sessions].sort((a, b) => b.date - a.date)) {
      const ex = s.exercises.find((e) => e.name.trim().toLowerCase() === name.trim().toLowerCase())
      if (ex) return ex.kind === 'cardio' ? 'cardio' : 'strength'
    }
    return 'strength'
  }
  const [selectedExercise, setSelectedExercise] = useState('')
  useEffect(() => {
    if (exerciseNames.length && !exerciseNames.includes(selectedExercise)) setSelectedExercise(exerciseNames[0])
  }, [exerciseNames, selectedExercise])

  const emailName = (user?.email ? user.email.split('@')[0] : 'there').replace(/[.\-_]/g, ' ')
  const displayName = nickname.trim() || emailName
  // Auto-capitalise the email fallback, but leave a chosen nickname's casing.
  const nameClass = nickname.trim() ? '' : 'capitalize'

  // The calendar card is locked on (lib/dashboardLayout.js) and the top bar
  // has no Calendar link (2026-10-06), so this is the way to the full
  // calendar — shown before the first workout too.
  const calendarCard = (
    <div ref={calendarSectionRef}>
    <Card>
      <SectionHeading
        icon={CalendarDays}
        right={
          <SeeAllLink to="/calendar" />
        }
      >
        Calendar
      </SectionHeading>
      <WorkoutCalendar
        sessions={sessions}
        program={program}
        annotations={annotations}
        injuries={injuries}
        selectedDate={selectedDay?.date}
        onSelectDay={(date, daySessions) => setSelectedDay({ date, sessions: daySessions })}
      />
      <CalendarDayPanel
        selectedDay={selectedDay}
        program={program}
        annotations={annotations}
        sessions={sessions}
        injuries={injuries}
        onCheckin={(injury, pain) => checkinInjury(injury, pain, { date: selectedDay.date.getTime() })}
        onOpenSummary={setSummarySession}
      />
    </Card>
    </div>
  )

  if (loading) {
    return (
      <div className="pt-28 pb-24 px-6 max-w-5xl mx-auto">
        <p className="text-[13px] text-text-muted">Loading your dashboard…</p>
      </div>
    )
  }

  // Empty state — no split and no workouts yet: a short "get started" list instead of
  // empty stats. A session in progress still comes first; weigh-ins already
  // logged keep their card.
  if (!stats) {
    return (
      <div className="pt-24 pb-24 px-4 sm:px-6">
        <div className="max-w-2xl mx-auto space-y-6">
          {splitSyncedNote}
          {coach ? (
            <FromCoachCard
              coachName={coach.coach_name}
              notes={fromCoach.notes}
              unread={fromCoach.unread}
              targets={fromCoach.targets}
              sessions={sessions}
              checkin={{ done: !!thisWeek, open: () => setCheckinOpen(true) }}
              unreadMessages={unreadMessages}
            />
          ) : null /* Get started's "Book an intro chat" step says what the coaching banner would */}
          {live && <SessionActions live={live} plannedDay={null} firstTime onStartNew={() => setConfirmStartNew(true)} onNewWorkout={canChooseWorkout ? () => setNewWorkoutOpen(true) : null} />}
          <div>
            <p className="text-[13px] text-text-light uppercase tracking-wider mb-2">{greeting()}</p>
            <div className="flex items-center gap-2">
              <h1 className={`font-heading text-4xl font-medium text-text-primary ${nameClass}`}>{displayName}</h1>
              {user && (
                <button
                  onClick={() => setEditingNick(true)}
                  aria-label="Edit nickname"
                  className="text-text-light hover:text-text-primary bg-transparent border-none cursor-pointer p-1"
                >
                  <Pencil className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
          <GetStarted
            hasProgram={!!program}
            coachName={coach ? coach.coach_name || 'your coach' : null}
            messaged={!!hasMessaged}
            profileDone={!!profile?.sex && profile?.bodyweight != null}
          />
          {calendarCard}
          {(hasWeighIns || weekly.entries.length > 0) && weightAndFood}
        </div>
        {editingNick && user && (
          <NicknameModal current={nickname} onSave={saveNickname} onClose={() => setEditingNick(false)} />
        )}
        {newWorkoutOpen && <NewWorkoutModal program={program} onClose={() => setNewWorkoutOpen(false)} />}
        {confirmStartNew && live && (
          <StartNewConfirm live={live} stashOccupied={stashOccupied} onConfirm={startNewSession} onClose={() => setConfirmStartNew(false)} />
        )}
        {checkinOpen && (
          <CheckinModal
            coachName={coach?.coach_name}
            initial={thisWeek?.answers}
            food={weekly.entryFor(weekStart())}
            onSave={saveCheckinWithFood}
            onClose={() => setCheckinOpen(false)}
          />
        )}
      </div>
    )
  }

  const { hero, month, prevMonthVolume, monthMuscles, lifetime, records, prs, split, throwback } = stats
  // "+12% vs last month" under the Volume tile — only when both months have
  // volume, so a first month or an empty one doesn't show a misleading ±100%.
  const volumeDelta = prevMonthVolume > 0 && month.volume > 0 ? Math.round(((month.volume - prevMonthVolume) / prevMonthVolume) * 100) : null
  // With an active program the hero shows the schedule explicitly: what's
  // planned TODAY (with its logged state) and what's coming TOMORROW.
  // todayPlan is the same canonical source the logger card and the calendar
  // projection use, so the surfaces can't disagree. A day marked off gets its
  // own 'off' state (it used to read as a false "Done for today"). No program
  // falls back to the name-based "Up next" heuristic.
  const weeklyProgram = !!program && scheduleMode(program) === 'weekly'
  const todayStr = new Date(today).toDateString()
  const todaySessions = sessions.filter((s) => new Date(s.date).toDateString() === todayStr)
  const trainedToday = todaySessions.length > 0
  const plan = todayPlan(program, { now: today, annotations, trainedToday })
  // setDate rather than +24h: a DST shift makes the day 23 or 25 hours long,
  // and the raw arithmetic then lands on the wrong calendar date.
  const tomorrowDate = new Date(today)
  tomorrowDate.setDate(tomorrowDate.getDate() + 1)
  const tomorrowSessions = sessions.filter((s) => new Date(s.date).toDateString() === tomorrowDate.toDateString())
  const tomorrowPlanned = plannedDayForDate(program, tomorrowDate.getTime(), { now: today, annotations })
  // A day marked Rest — usually one moved there after training on a rest day —
  // is a rest day, not a "Day off" from training (and not a blank tomorrow).
  const restMark = (date) => annotations.find((a) => a.reason === 'rest' && new Date(a.date).toDateString() === new Date(date).toDateString()) || null
  const restToday = plan.status === 'off' && plan.annotation?.reason === 'rest'
  const restTomorrow = !tomorrowPlanned && !!restMark(tomorrowDate)
  const exerciseCount = (day) => `${day.exercises.length} exercise${day.exercises.length !== 1 ? 's' : ''}`
  const upToday =
    plan.status === 'none'
      ? { label: hero.next, sub: null }
      : plan.status === 'done'
        ? { label: weeklyProgram ? `${plan.day.name} ✓` : 'Done ✓', sub: null, done: true }
        : restToday
          ? { label: 'Rest day', sub: plan.annotation.note || null, rest: true }
          : plan.status === 'off'
          ? { label: 'Day off', sub: reasonLabel(plan.annotation.reason), off: true }
          : plan.status === 'rest'
            ? { label: 'Rest day', sub: null, rest: true }
            : { label: plan.day.name, sub: `${exerciseCount(plan.day)} planned` }
  // Missed a day? Point today at another day of the rotation from here — same
  // correction as the split page's Set as today. Hidden once today's logged
  // (it would undo the session) and while one's underway (it'd strand it).
  // Once today's session is logged, "Last workout" IS today's session — the
  // two merge into one "Today ✓" block instead of saying it twice.
  const doneToday = upToday.done && !!hero.last && new Date(hero.last.date).toDateString() === todayStr
  const canChangeToday = !!program && !weeklyProgram && plan.status !== 'none' && plan.status !== 'done' && !live
  function changeTodayDay(dayId) {
    const next = setPointerToDay(program, dayId)
    setProgram(next)
    saveProgram(next)
    if (user) pushRemoteProgram(user.id, next).catch(() => {})
  }
  const upTomorrow = tomorrowPlanned
    ? tomorrowPlanned.kind === 'rest'
      ? { label: 'Rest day', sub: null }
      : { label: tomorrowPlanned.name, sub: exerciseCount(tomorrowPlanned) }
    : restTomorrow
      ? { label: 'Rest day', sub: null }
      : null
  // The session card on a day with nothing left to do: what today is, and when
  // the next session falls.
  const idleTitle = restToday ? 'Rest day' : { rest: 'Rest day', off: 'Day off', done: 'Done for today' }[plan.status]
  const nextUp = idleTitle ? nextTrainingDate(program, { now: today, annotations }) : null
  const idle = idleTitle
    ? { title: idleTitle, next: nextUp ? `Next: ${nextUp.day.name} ${nextDayLabel(nextUp.date, today)}` : null }
    : null
  // Active specialization block + its per-muscle summary.
  const active = activeBlock(blocks)
  const block = blockSummary(sessions, active, unit)
  const pastBlocks = sortedBlocks(blocks).filter((b) => b.id !== active?.id)
  const maxBlockMuscle = block ? Math.max(1, ...block.perMuscle.map((p) => p.sets)) : 1
  const maxSplit = Math.max(1, ...split.map((s) => s.value))
  const nextMilestone = records.bestE1rm.value ? Math.ceil((records.bestE1rm.value + 1) / 5) * 5 : 0

  // Start, continue or log cardio: a card on a PC, a fixed row above the cards
  // everywhere else.
  const sessionCard = (
    <SessionActions
      live={live}
      plannedDay={plan.status === 'train' ? plan.day : null}
      idle={idle}
      onStartNew={() => setConfirmStartNew(true)}
      onNewWorkout={canChooseWorkout ? () => setNewWorkoutOpen(true) : null}
      onChangeDay={canChangeToday ? () => setDayPickerOpen(true) : null}
      restCardio={
        plan.status === 'rest' || restToday
          ? { plannedDayId: plan.status === 'rest' && hasPlannedWork(plan.day) ? plan.day.id : null }
          : null
      }
    />
  )

  // Today at half width, beside small photos on a phone: today, tomorrow and the
  // streak. The session row above starts the workout and counts its exercises.
  // Always a square, like the photo: long names are cut.
  const todayPair = phone && photosBesideToday(layout)
  const smallToday = todayPair && (
    <div className="absolute inset-0 overflow-hidden bg-text-primary text-cream p-3 min-[360px]:p-3.5 flex flex-col gap-2">
      <button
        type="button"
        onClick={() => goToDay(new Date(), todaySessions)}
        aria-label={`See today's exercises${upToday.label ? `: ${upToday.label}` : ''}`}
        className="block w-full text-left cursor-pointer bg-transparent border-none p-0 text-cream"
      >
        <p className="text-[10px] uppercase tracking-wider text-cream-50 mb-0.5">{doneToday ? 'Today ✓' : program ? 'Today' : 'Up next'}</p>
        <p className="font-heading text-[15px] leading-snug font-medium break-words line-clamp-1 min-[360px]:line-clamp-2">{doneToday ? hero.last.name : upToday.label}</p>
        {(upToday.off || upToday.rest) && upToday.sub && <p className="text-[11px] text-cream-50 truncate">{upToday.sub}</p>}
      </button>
      {upTomorrow && (
        <button
          type="button"
          onClick={() => goToDay(tomorrowDate, tomorrowSessions)}
          aria-label={`See tomorrow's exercises: ${upTomorrow.label}`}
          className="block w-full text-left cursor-pointer bg-transparent border-none p-0 text-cream"
        >
          <p className="text-[10px] uppercase tracking-wider text-cream-50 mb-0.5">Tomorrow</p>
          <p className="text-[13px] leading-snug font-medium truncate">{upTomorrow.label}</p>
        </button>
      )}
      <div className="mt-auto flex items-center gap-3 whitespace-nowrap text-[11px] text-cream-70">
        <span className="inline-flex items-center gap-1">
          <Flame className="w-3.5 h-3.5 text-orange-400" /> {hero.streak}-week streak
        </span>
        {openInjuryList.length > 0 && (
          <Link to="/injuries" aria-label={`${openInjuryList.length} open ${openInjuryList.length === 1 ? 'injury' : 'injuries'}`} className="inline-flex items-center gap-1 text-cream-70 no-underline">
            <Bandage className="w-3.5 h-3.5" /> {openInjuryList.length}
          </Link>
        )}
      </div>
    </div>
  )

  // Every card the layout can show, by id (lib/dashboardLayout.js). The page
  // renders the ones switched on, in the order chosen on the profile page.
  // The body map (components/MuscleBodyMap.jsx) sat after the calendar —
  // pulled from the page 2026-07-17 pending a design rework; see that file.
  const cards = {
    session: pc ? sessionCard : null,
    // SECTION 1 — HERO
    today: (
      <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }}>
        <div className="bg-text-primary text-cream p-6 sm:p-8">
          <p className="text-[12px] text-cream-60 uppercase tracking-wider">{greeting()}</p>
          <div className="flex items-center gap-2 mb-1">
            <h1 className={`font-heading text-2xl sm:text-3xl font-medium ${nameClass}`}>{displayName}</h1>
            {user && (
              <button
                onClick={() => setEditingNick(true)}
                aria-label="Edit nickname"
                className="text-cream-50 hover:text-cream bg-transparent border-none cursor-pointer p-1"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
          </div>
          <p className="text-[12px] text-cream-50 mb-6">{fullDate(now)}</p>

          {/* What's currently hurting, in the header rather than buried below,
              because it changes what today should look like. Cream-on-dark
              here, not the InjuryBadge palette — that one is built for the
              light surfaces. */}
          {openInjuryList.length > 0 && (
            <div className="flex flex-wrap gap-1.5 -mt-3 mb-6">
              {openInjuryList.map((i) => {
                const pain = latestPain(i)
                return (
                  <Link
                    key={i.id}
                    to={`/injuries/${i.id}`}
                    className="inline-flex items-center gap-1.5 text-[11px] text-cream border border-cream-30 hover:border-cream-60 px-2 py-1 no-underline transition-colors"
                  >
                    <Bandage className="w-3 h-3 shrink-0" />
                    {injuryTitle(i)}
                    {pain != null && <span className="text-cream-60 tabular-nums">{pain}/10</span>}
                  </Link>
                )
              })}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 card-s:grid-cols-2 gap-4 sm:gap-6">
            <div className="col-span-2 sm:col-span-1 card-s:col-span-2">
              <p className="text-[10px] uppercase tracking-wider text-cream-50 mb-1">Weekly streak</p>
              <p className="font-heading text-2xl font-medium flex items-center gap-1.5">
                <Flame className="w-5 h-5 text-orange-400" /> {hero.streak}
              </p>
              <p className="text-[11px] text-cream-50">{hero.streak === 1 ? 'week' : 'weeks'} in a row</p>
            </div>
            {hero.last && (
              <>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-cream-50 mb-1">{doneToday ? 'Today ✓' : 'Last workout'}</p>
                  <p className="font-heading text-[15px] font-medium break-words">{hero.last.name}</p>
                  {!doneToday && <p className="text-[11px] text-cream-50">{relativeDay(hero.last.date)}</p>}
                </div>
                {hero.last.sets === 0 && hero.last.cardio > 0 ? (
                  // Cardio only: minutes and sessions, not 0 kg and "sets".
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-cream-50 mb-1">Cardio</p>
                    <p className="font-heading text-[15px] font-medium">{hero.last.cardioMinutes} min</p>
                    <p className="text-[11px] text-cream-50">
                      {hero.last.cardio} {hero.last.cardio === 1 ? 'session' : 'sessions'}
                    </p>
                  </div>
                ) : (
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-cream-50 mb-1">Volume</p>
                    <p className="font-heading text-[15px] font-medium">{fmtNum(hero.last.volume)} {unit}</p>
                    <p className="text-[11px] text-cream-50">
                      {hero.last.sets} {hero.last.sets === 1 ? 'set' : 'sets'}
                      {hero.last.cardio > 0 ? ` · ${hero.last.cardio} cardio` : ''}
                      {hero.last.durationMs ? ` · ${formatDuration(hero.last.durationMs)}` : ''}
                    </p>
                  </div>
                )}
              </>
            )}
            <div className={doneToday && !upTomorrow ? 'hidden' : ''}>
              {!doneToday && (
                <>
                  <p className="text-[10px] uppercase tracking-wider text-cream-50 mb-1">{program ? 'Today' : 'Up next'}</p>
                  <button
                    type="button"
                    onClick={() => goToDay(new Date(), todaySessions)}
                    aria-label={`See today's exercises${upToday.label ? `: ${upToday.label}` : ''}`}
                    className="block w-full text-left cursor-pointer group bg-transparent border-none p-0"
                  >
                    <p className="font-heading text-[15px] font-medium break-words group-hover:underline">{upToday.label}</p>
                    {upToday.sub && <p className="text-[11px] text-cream-50">{upToday.sub}</p>}
                  </button>
                </>
              )}
              {/* The action row above owns starting and continuing; this
                  stays a plain shortcut for the day it's describing, and
                  steps aside entirely while a session is underway. */}
              {!live && !upToday.done && !upToday.rest && !upToday.off && (
                <Link
                  to="/log"
                  onClick={(e) => e.stopPropagation()}
                  className="text-[11px] text-cream-70 underline hover:text-cream no-underline"
                >
                  {program ? 'Start today’s session →' : 'Start logging →'}
                </Link>
              )}
              {upTomorrow && (
                <button
                  type="button"
                  onClick={() => goToDay(tomorrowDate, tomorrowSessions)}
                  aria-label={`See tomorrow's exercises: ${upTomorrow.label}`}
                  className={`block w-full text-left cursor-pointer group bg-transparent border-none p-0 ${doneToday ? '' : 'mt-3'}`}
                >
                  <p className={`text-[10px] uppercase tracking-wider text-cream-50 ${doneToday ? 'mb-1' : 'mb-0.5'}`}>Tomorrow</p>
                  <p className="text-[13px] font-medium break-words group-hover:underline">
                    {upTomorrow.label}
                    {upTomorrow.sub && <span className="text-[11px] font-normal text-cream-50"> · {upTomorrow.sub}</span>}
                  </p>
                </button>
              )}
            </div>
          </div>
        </div>
      </motion.div>
    ),
    // SECTION 2 — WORKOUT CALENDAR (calendarCard, above: always on, and on
    // the get-started screen too — it's the way to the full calendar)
    calendar: calendarCard,
    // SECTION 2b — THIS MONTH (the calendar card's old second page)
    month: (
      <Card>
        <SectionHeading icon={CalendarRange}>This month</SectionHeading>
        <div className="grid grid-cols-2 sm:grid-cols-3 card-s:grid-cols-2 gap-2.5">
          <MiniStat label="Workouts" value={month.workouts} />
          <MiniStat
            label="Volume"
            value={`${fmtNum(month.volume)} ${unit}`}
            sub={volumeDelta !== null ? `${volumeDelta >= 0 ? '+' : ''}${volumeDelta}% vs last month` : null}
          />
          <MiniStat label="Avg RIR" value={month.avgRir ?? '—'} />
          <MiniStat label="PRs" value={month.prs} />
          <MiniStat label="Exercises" value={month.exercises} />
        </div>
        <div className="mt-4 pt-4 border-t border-border">
          <p className="text-[10px] uppercase tracking-wider text-text-light mb-3">Muscle focus · hard sets this month</p>
          {monthMuscles.length === 0 ? (
            <p className="text-[13px] text-text-muted">No sets logged this month yet.</p>
          ) : (
            <MuscleDonut items={monthMuscles.map((x) => ({ muscle: x.muscle, label: displayMuscle(x.muscle), value: x.sets }))} />
          )}
        </div>
      </Card>
    ),
    // SECTION 5 — MUSCLE VOLUME (effective sets, range-selectable)
    volume: (
      <Card>
        <SectionHeading
          icon={Activity}
          right={
            <GlideSwitch
              options={VOLUME_RANGES.map((r) => ({ value: r.days, label: r.label }))}
              value={volumeRangeDays}
              onChange={setVolumeRangeDays}
              label="Volume over"
              itemClass="px-3 py-1.5 text-[12px]"
              className="shrink-0"
            />
          }
        >
          Muscle volume
          <NoteButton shown={volumeNote} onShow={() => setVolumeNote(true)} />
        </SectionHeading>
        <CardNote shown={volumeNote} onHide={() => setVolumeNote(false)}>
          Effective sets per muscle. Green is the sweet spot.
        </CardNote>
        {volume.some((v) => v.sets > 0) && (
          <SortSwitch value={volumeSort} onChange={setVolumeSort} options={[['least', 'Least trained'], ['most', 'Most trained']]} />
        )}
        {volume.every((v) => v.sets === 0) ? (
          <p className="text-[13px] text-text-muted">No sets logged in this range.</p>
        ) : (
          <div className="space-y-2">
            {/* Sorted by the bar — sets against each muscle's own range — not raw
                sets, since muscles need different amounts. Uncapped, so two
                muscles over their range still rank by how far over. */}
            {[...volume]
              .map((v) => ({ v, fill: v.landmarks.high > 0 ? v.sets / v.landmarks.high : 0 }))
              .sort((a, b) => (volumeSort === 'most' ? b.fill - a.fill : a.fill - b.fill))
              .map(({ v }) => v)
              .map((v) => {
              const barColor = TIER_BAR[v.status] || 'bg-amber-400'
              const pct = Math.min(100, Math.round((v.sets / v.landmarks.high) * 100))
              const expandable = v.atoms.length > 0
              const open = expandedMuscle === v.muscle
              const href = muscleHref(v.muscle)
              return (
                <div key={v.muscle}>
                  <div className="flex items-center gap-1.5">
                    {href && (
                      <Link
                        to={href}
                        aria-label={`What is ${displayMuscle(v.muscle)}?`}
                        title={`What is ${displayMuscle(v.muscle)}?`}
                        className="shrink-0 text-text-light hover:text-text-primary"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                      </Link>
                    )}
                    <button
                      onClick={() => expandable && setExpandedMuscle(open ? null : v.muscle)}
                      className={`flex-1 min-w-0 text-left bg-transparent border-none p-0 ${expandable ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      <div className="flex justify-between items-center text-[12px] mb-1">
                        <span className="text-text-secondary flex items-center gap-1">
                          {displayMuscle(v.muscle)}
                          {expandable && <ChevronRight className={`w-3 h-3 text-text-light transition-transform ${open ? 'rotate-90' : ''}`} />}
                        </span>
                        <span className="text-text-muted tabular-nums" title={v.tier?.hint}>
                          {v.sets}<span className="text-text-light"> sets · {v.tier?.label}</span>
                        </span>
                      </div>
                      <div className="w-full h-2 bg-cream border border-border overflow-hidden">
                        <div className={`h-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                      </div>
                    </button>
                  </div>
                  {open && (
                    <div className="mt-1.5 ml-3 pl-3 border-l border-border space-y-1.5">
                      {v.atoms.map((a) => (
                        <div key={a.atom} className="flex justify-between items-center text-[11px]">
                          <span className="text-text-muted">{a.atom}</span>
                          <span className="text-text-light tabular-nums">{a.sets} sets</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
            <p className="text-[11px] text-text-light pt-2">
              {/* Each swatch stays on the same line as its word. */}
              {[['bg-amber-400', 'below range'], ['bg-green-500', 'productive'], ['bg-red-300', 'over'], ['bg-red-500', 'far over']].map(([c, label], i) => (
                <Fragment key={label}>
                  {i > 0 && ' · '}
                  <span className="whitespace-nowrap">
                    <span className={`inline-block w-2 h-2 ${c} align-middle mr-1`} />
                    {label}
                  </span>
                </Fragment>
              ))}
            </p>
          </div>
        )}
      </Card>
    ),
    // SECTION 5c — RECOVERY (engine v2: per-muscle fatigue model)
    recovery: (
      <Card>
        <SectionHeading icon={BatteryCharging}>
          Recovery
          <NoteButton shown={recoveryNote} onShow={() => setRecoveryNote(true)} />
        </SectionHeading>
        <CardNote shown={recoveryNote} onHide={() => setRecoveryNote(false)}>
          How fresh each muscle is now. An estimate.
        </CardNote>
        {(() => {
          const trained = recovery.muscles
            .filter((m) => m.lastTrained)
            .sort((a, b) => (recoverySort === 'most' ? b.recoveryPct - a.recoveryPct : a.recoveryPct - b.recoveryPct))
          if (!trained.length) return <p className="text-[13px] text-text-muted">Nothing logged in the last two weeks — everything's fully recovered.</p>
          const strainTone = recovery.systemic.level === 'high' ? 'red' : recovery.systemic.level === 'moderate' ? 'amber' : 'green'
          // The engine's level names the STRAIN; the chip reads as freshness, so the word flips with the number.
          const freshWord = recovery.systemic.level === 'high' ? 'low' : recovery.systemic.level === 'moderate' ? 'moderate' : 'high'
          return (
            <div className="space-y-2">
              <SortSwitch value={recoverySort} onChange={setRecoverySort} options={[['least', 'Least fresh'], ['most', 'Most fresh']]} />
              <div className="flex justify-between items-center gap-2 flex-wrap text-[12px] border-b border-border pb-3 mb-3">
                <span className="text-text-secondary">Systemic freshness <span className="text-text-light">· whole-body</span></span>
                {/* Engine tracks strain (100 = wrecked); shown flipped so higher = better, like the muscle rows. */}
                <StatusChip tone={strainTone}>{freshWord} · {100 - recovery.systemic.pct}%</StatusChip>
              </div>
              {trained.map((m) => {
                const expandable = m.atoms?.length > 0
                const open = expandedRecovery === m.muscle
                const href = muscleHref(m.muscle)
                return (
                  <div key={m.muscle} title={m.lastTrained ? `Last trained: ${relativeDay(m.lastTrained)}` : undefined}>
                    <div className="flex items-center gap-1.5">
                      {href && (
                        <Link
                          to={href}
                          aria-label={`What is ${displayMuscle(m.muscle)}?`}
                          title={`What is ${displayMuscle(m.muscle)}?`}
                          className="shrink-0 text-text-light hover:text-text-primary"
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                        </Link>
                      )}
                      <button
                        onClick={() => expandable && setExpandedRecovery(open ? null : m.muscle)}
                        className={`flex-1 min-w-0 text-left bg-transparent border-none p-0 ${expandable ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        <div className="flex justify-between items-center gap-2 flex-wrap text-[12px] mb-1">
                          <span className="text-text-secondary flex items-center gap-2">
                            {displayMuscle(m.muscle)}
                            {expandable && <ChevronRight className={`w-3 h-3 text-text-light transition-transform ${open ? 'rotate-90' : ''}`} />}
                            <StatusChip tone={m.status === 'ready' ? 'green' : 'amber'}>
                              {m.status === 'ready' ? 'Ready' : 'Recovering'}
                            </StatusChip>
                          </span>
                          <span className="text-text-muted tabular-nums">
                            {m.recoveryPct}%
                            {m.status === 'recovering' && m.readyAt && (
                              <span className="text-text-light"> · ready {formatReadyIn(m.readyAt)}</span>
                            )}
                          </span>
                        </div>
                        <div className="w-full h-2 bg-cream border border-border overflow-hidden">
                          <div
                            className={`h-full transition-all ${m.status === 'ready' ? 'bg-green-500' : 'bg-amber-400'}`}
                            style={{ width: `${m.recoveryPct}%` }}
                          />
                        </div>
                      </button>
                    </div>
                    {open && (
                      <div className="mt-1.5 ml-3 pl-3 border-l border-border space-y-1.5">
                        {m.atoms.map((a) => (
                          <div key={a.atom}>
                            <div className="flex justify-between items-center text-[11px] mb-0.5">
                              <span className="text-text-muted">{a.atom}</span>
                              <span className="text-text-light tabular-nums">{a.recoveryPct}%</span>
                            </div>
                            <div className="w-full h-1.5 bg-cream border border-border overflow-hidden">
                              <div
                                className={`h-full transition-all ${a.status === 'ready' ? 'bg-green-500' : 'bg-amber-400'}`}
                                style={{ width: `${a.recoveryPct}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )
        })()}
      </Card>
    ),
    // SECTION 5d — ADVISOR (engine v3: targeted volume trimming)
    advisor: (
      <Card>
        <SectionHeading icon={Lightbulb}>Advisor</SectionHeading>
        <p className="text-[12px] text-text-muted mb-4 -mt-2">
          Sets to trim this week.
        </p>
        {advice.length === 0 ? (
          <p className="text-[13px] text-text-muted">Not enough logged yet.</p>
        ) : (
          <div className="space-y-4">
            {advice.map((a) => (
              <div key={a.id} className="flex items-start gap-3">
                <div className="shrink-0 mt-0.5">
                  <StatusChip tone={a.severity === 'red' ? 'red' : a.severity === 'amber' ? 'amber' : 'green'}>
                    {a.severity === 'red' ? 'Act' : a.severity === 'amber' ? 'Watch' : 'Good'}
                  </StatusChip>
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-text-primary">{a.title}</p>
                  <p className="text-[12px] text-text-muted mt-0.5 leading-relaxed">{a.detail}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    ),
    // SECTION 5b — SPECIALIZATION BLOCK
    block: (
      <Card>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-text-primary" />
            <h2 className="font-heading text-lg font-medium text-text-primary">Specialization block</h2>
          </div>
          {active ? (
            <button onClick={() => setBlockModal({ block: active })} className="inline-flex items-center gap-1 text-[12px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer">
              <Pencil className="w-3.5 h-3.5" /> Edit
            </button>
          ) : (
            <button onClick={() => setBlockModal({ block: null })} className="inline-flex items-center gap-1 text-[12px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> New block
            </button>
          )}
        </div>

        {!active ? (
          <p className="text-[13px] text-text-muted">
            No active block. Start one to emphasize a muscle group and track whether you’re giving it the extra volume.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <p className="text-[15px] font-medium text-text-primary break-words">{active.name}</p>
              {active.focusMuscles.map((m) => (
                <span key={m} className="text-[10px] font-semibold uppercase tracking-wider text-cream bg-text-primary px-1.5 py-0.5">{m}</span>
              ))}
            </div>
            <p className="text-[12px] text-text-muted mb-4">
              Week {blockWeek(active)} · {block.sessions} session{block.sessions !== 1 ? 's' : ''}
              {block.totalSets > 0 && ` · ${block.focusSets} of ${block.totalSets} hard sets on your focus`}
            </p>
            <div className="grid sm:grid-cols-2 card-s:grid-cols-1 gap-x-6 gap-y-3">
              {block.perMuscle.filter((p) => p.sets > 0 || p.focus).map((p) => (
                <div key={p.muscle}>
                  <div className="flex justify-between text-[12px] mb-1">
                    <span className={p.focus ? 'text-text-primary font-medium' : 'text-text-secondary'}>
                      {p.muscle}
                      {p.focus && <span className="ml-1.5 text-[10px] uppercase tracking-wider text-text-primary">focus</span>}
                    </span>
                    <span className="text-text-muted">{p.sets} · {p.weeklyAvg}/wk</span>
                  </div>
                  <div className="w-full h-2 bg-cream border border-border overflow-hidden">
                    <div className={`h-full transition-all ${p.focus ? 'bg-text-primary' : 'bg-text-light'}`} style={{ width: `${Math.round((p.sets / maxBlockMuscle) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {pastBlocks.length > 0 && (
          <div className="mt-5 pt-4 border-t border-border">
            <p className="text-[10px] uppercase tracking-wider text-text-light mb-2">Past blocks</p>
            <div className="space-y-1.5">
              {pastBlocks.map((b) => (
                <button
                  key={b.id}
                  onClick={() => setBlockModal({ block: b })}
                  className="w-full flex items-center justify-between gap-2 text-left bg-transparent border-none cursor-pointer text-[12px] hover:text-text-primary text-text-muted p-0"
                >
                  <span className="truncate">{b.name}</span>
                  <span className="shrink-0 text-text-light">{b.focusMuscles.join(', ')}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>
    ),
    // SECTION 6 — EXERCISE PROGRESS
    progress: (
      <Card>
        <SectionHeading icon={TrendingUp}>Exercise progress</SectionHeading>
        <div className="flex flex-wrap items-center gap-3 mb-2">
          <ExerciseSelect
            value={selectedExercise}
            options={exerciseNames}
            onChange={setSelectedExercise}
            className="w-full sm:w-80"
          />
        </div>
        {!exerciseNames.length && <p className="text-[13px] text-text-muted">Log a workout to see progress.</p>}
        {selectedExercise && (
          <div className="-mx-1">
            <ExerciseProgress exerciseName={selectedExercise} kind={kindFor(selectedExercise)} sessions={sessions} unit={unit} />
          </div>
        )}
      </Card>
    ),
    // SECTION 7 — GOALS (half: shares a row with a half card beside it)
    goals: (
      <Card>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-text-primary" />
            <h2 className="font-heading text-lg font-medium text-text-primary">Goals</h2>
          </div>
          <button
            onClick={() => setEditingGoals(true)}
            className="inline-flex items-center gap-1 text-[12px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" /> Edit
          </button>
        </div>
        <div className="space-y-5">
          <ProgressGoal label="Monthly workouts" value={month.workouts} target={goals.monthlyWorkouts} />
          {goals.lifts.map((g) => {
            const metric = g.metric || 'weight'
            const best = bestsByName[g.exercise.trim().toLowerCase()]
            const value = metric === 'reps' ? best?.reps || 0 : Math.round((metric === 'e1rm' ? best?.e1rm : best?.weight) || 0)
            const suffix = metric === 'e1rm' ? ' — est. 1RM' : metric === 'reps' ? ' — reps' : ''
            return (
              <ProgressGoal
                key={g.id}
                label={`${g.exercise}${suffix}`}
                value={value}
                target={g.target}
                unit={metric === 'reps' ? '' : unit}
              />
            )
          })}
          {goals.lifts.length === 0 && records.bestE1rm.name && (
            <ProgressGoal
              label={`${records.bestE1rm.name} — next milestone`}
              value={records.bestE1rm.value}
              target={nextMilestone}
              unit={unit}
            />
          )}
        </div>
      </Card>
    ),
    // SECTION 8 — PERSONAL RECORDS (half)
    records: (
      <Card>
        <SectionHeading icon={Trophy}>Personal records</SectionHeading>
        <div className="grid grid-cols-2 gap-2.5">
          <MiniStat label="Best weight" value={records.bestWeight.value ? `${fmtNum(records.bestWeight.value)} ${unit}` : '—'} />
          <MiniStat label="Best est. 1RM" value={records.bestE1rm.value ? `${fmtNum(records.bestE1rm.value)} ${unit}` : '—'} />
          <MiniStat label="Best reps" value={records.bestReps.value || '—'} />
          <MiniStat label="Sessions" value={fmtNum(records.sessions)} />
          <div className="col-span-2">
            <MiniStat label="Lifetime volume" value={`${fmtNum(records.lifetimeVolume)} ${unit}`} />
          </div>
        </div>
      </Card>
    ),
    // SECTION 9 — RECENT PRs
    recentPrs: prs.length > 0 ? (
      <Card>
        <SectionHeading icon={Award}>Recent personal records</SectionHeading>
        <div className="space-y-2.5">
          {prs.map((pr, i) => (
            <div key={i} className="flex items-center justify-between border border-border bg-cream px-4 py-2.5">
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-text-primary break-words">{pr.name}</p>
                <p className="text-[11px] text-text-muted">
                  {relativeDay(pr.date)} · est. 1RM{pr.laterality ? ` · ${LATERALITY_LABELS[pr.laterality]}` : ''}
                </p>
              </div>
              <p className="text-[13px] font-medium text-text-primary shrink-0 ml-3">
                {fmtNum(pr.from)} <span className="text-text-light">→</span> {fmtNum(pr.to)} {unit}
              </p>
            </div>
          ))}
        </div>
      </Card>
    ) : null,
    // SECTION 10 — SPLIT DISTRIBUTION
    split: (
      <Card>
        <SectionHeading icon={Activity}>Split distribution</SectionHeading>
        {split.length === 0 ? (
          <p className="text-[13px] text-text-muted">Name your sessions (Push, Pull, Legs…) to see this.</p>
        ) : (
          <div className="space-y-3">
            {split.map((s) => (
              <Bar key={s.label} label={s.label} value={s.value} max={maxSplit} suffix="" />
            ))}
          </div>
        )}
      </Card>
    ),
    // SECTION 11 — LIFETIME STATISTICS
    lifetime: (
      <Card>
        <SectionHeading icon={Trophy}>Lifetime statistics</SectionHeading>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 card-s:grid-cols-2 card-m:grid-cols-3 gap-2.5">
          <MiniStat label="Workouts" value={fmtNum(lifetime.workouts)} />
          <MiniStat label="Exercises" value={fmtNum(lifetime.exercises)} />
          <MiniStat label="Sets" value={fmtNum(lifetime.sets)} />
          <MiniStat label="Reps" value={fmtNum(lifetime.reps)} />
          <MiniStat label="Volume" value={`${fmtNum(lifetime.volume)} ${unit}`} />
          <MiniStat label="Time" value={formatDuration(lifetime.durationMs) || '—'} />
        </div>
      </Card>
    ),
    // SECTION 12 — PREVIOUS WORKOUTS. Id stays 'activity', the old Recent
    // activity card's, so saved layouts keep its place and on/off state.
    activity: (
      <Card>
        <SectionHeading icon={History}>Previous workouts</SectionHeading>
        {sessions.length ? (
          <PreviousWorkouts sessions={sessions} onOpen={setSummarySession} inCard />
        ) : (
          <p className="text-[13px] text-text-muted">No workouts yet.</p>
        )}
      </Card>
    ),
    // SECTION 13 — THIS DAY IN HISTORY
    throwback: throwback ? (
      <Card>
        <SectionHeading icon={History}>This day in history</SectionHeading>
        <p className="text-[12px] text-text-muted mb-3 -mt-2">
          {throwback.yearsAgo} year{throwback.yearsAgo !== 1 ? 's' : ''} ago today you trained
          {throwback.session.name ? ` ${throwback.session.name}` : ''}.
        </p>
        <div className="flex flex-wrap gap-2 mb-3">
          <span className="text-[12px] text-text-secondary bg-cream border border-border px-2.5 py-1">{fmtNum(throwback.volume)} {unit} volume</span>
          <span className="text-[12px] text-text-secondary bg-cream border border-border px-2.5 py-1">{throwback.sets} set{throwback.sets !== 1 ? 's' : ''}</span>
          <span className="text-[12px] text-text-secondary bg-cream border border-border px-2.5 py-1">{throwback.session.exercises.length} exercise{throwback.session.exercises.length !== 1 ? 's' : ''}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {throwback.session.exercises.slice(0, 8).map((ex) => (
            <span key={ex.id} className="text-[11px] text-text-muted">{ex.name}</span>
          )).reduce((acc, el, i) => (i === 0 ? [el] : [...acc, <span key={`sep${i}`} className="text-text-light text-[11px]">·</span>, el]), [])}
        </div>
      </Card>
    ) : null,
    // SECTION 14 — BODYWEIGHT (compact; tap to open the full panel)
    bodyweight: weightAndFood,
    // The optional cards (components/DashboardInsightCards.jsx), off until
    // switched on in the profile.
    progressSummary: <ProgressSummaryCard sessions={sessions} weekly={weekly.entries} unit={unit} now={nowTs} />,
    adherence: <AdherenceCard sessions={sessions} annotations={annotations} program={program} now={nowTs} />,
    stalled: <StalledLiftsCard sessions={sessions} unit={unit} now={nowTs} />,
    strength: <StrengthLevelCard sessions={sessions} sex={profile?.sex} bodyweightKg={person.weightKg} unit={unit} now={nowTs} signedIn={!!user} />,
    effort: <EffortCard sessions={sessions} now={nowTs} />,
    rest: <RestTimesCard sessions={sessions} now={nowTs} />,
    cardio: <CardioCard sessions={sessions} program={program} unit={unit} weightKg={person.weightKg} now={nowTs} />,
    injuries: <InjuriesCard injuries={injuries} now={nowTs} />,
    targets: <DailyTargetsCard sessions={sessions} now={nowTs} />,
    time: <TrainingTimeCard sessions={sessions} now={nowTs} />,
    splitAge: <SplitProgressCard program={program} now={nowTs} />,
    photos: <PhotosCard size={cardSize(layout, 'photos')} pc={pc} fill={todayPair} />,
  }

  return (
    <div className="pt-24 pb-24 px-4 sm:px-6" style={{ paddingBottom: 'max(6rem, env(safe-area-inset-bottom))' }}>
      <div data-slide-page className={`${pc ? 'max-w-7xl' : 'max-w-5xl'} mx-auto space-y-6`}>
        {splitSyncedNote}
        {/* SECTION 0 — COACHING BANNER (coaching-first: the point of the brand).
            Someone already coached gets their coach's card instead. */}
        {coach ? (
          <FromCoachCard
            coachName={coach.coach_name}
            notes={fromCoach.notes}
            unread={fromCoach.unread}
            targets={fromCoach.targets}
            sessions={sessions}
            checkin={{ done: !!thisWeek, open: () => setCheckinOpen(true) }}
            unreadMessages={unreadMessages}
          />
        ) : (
          <CoachingBanner />
        )}

        {/* Anything unfinished comes before the stats: "where was I?" is the
            question someone opening this mid-workout is actually asking. */}
        {!pc && sessionCard}
        {dayPickerOpen && canChangeToday && (
          <ChangeTodayDay program={program} currentDayId={plan.day.id} onPick={changeTodayDay} onClose={() => setDayPickerOpen(false)} />
        )}
        {suggestSplit && <BuildSplitNudge count={sessions.length} onDismiss={dismissNudge} />}
        {/* Split made but nothing logged yet: whatever's left of Get started. */}
        {!sessions.length && (
          <GetStarted
            remainingOnly
            hasProgram
            coachName={coach ? coach.coach_name || 'your coach' : null}
            messaged={!!hasMessaged}
            profileDone={!!profile?.sex && profile?.bodyweight != null}
          />
        )}

        {/* The cards, in the order chosen on the profile page. A PC gets the
            grid; elsewhere it's one column, and two half cards next to each
            other share a row on a wide screen. On a phone, small photos and a
            smaller Today are two squares side by side. */}
        {pc ? (
          <DashboardGrid ids={shownCards(layout, (id) => cards[id] != null)} cards={cards} layout={layout} save={saveLayout} reset={resetLayout} editing={editingPage} onDone={doneEditing} />
        ) : (
          (phone ? phoneRows : layoutRows)(layout, (id) => cards[id] != null).map((row) =>
            row.includes('today') && row.length === 2 ? (
              <div key="today" className="grid grid-cols-2 gap-3">
                {row.map((id) => (
                  <div key={id} className="relative aspect-square min-w-0">{id === 'today' ? smallToday : cards[id]}</div>
                ))}
              </div>
            ) : row.length === 2 ? (
              <div key={row.join('+')} className="grid lg:grid-cols-2 gap-6">
                {cards[row[0]]}
                {cards[row[1]]}
              </div>
            ) : (
              <Fragment key={row[0]}>{cards[row[0]]}</Fragment>
            )
          )
        )}

        {/* Editing leaves room under the last card for the floating bar. */}
        <div className={`flex justify-center ${pc && editingPage ? 'h-20' : ''}`}>
          {!pc ? (
            <Link
              to="/account#dashboard"
              className="inline-flex items-center gap-1.5 text-[12px] text-text-muted hover:text-text-primary no-underline transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" /> Customize dashboard
            </Link>
          ) : !editingPage && (
            <button type="button" onClick={() => setEditingPage(true)} className={SECONDARY_BTN}>
              <LayoutGrid className="w-3.5 h-3.5" /> Edit page
            </button>
          )}
        </div>

      </div>

      {editingGoals && (
        <GoalsModal
          goals={goals}
          exerciseNames={exerciseNames}
          unit={unit}
          onSave={(g) => { saveGoals(g); setGoals(g); setEditingGoals(false) }}
          onClose={() => setEditingGoals(false)}
        />
      )}

      {editingNick && user && (
        <NicknameModal current={nickname} onSave={saveNickname} onClose={() => setEditingNick(false)} />
      )}

      {newWorkoutOpen && (
        <NewWorkoutModal program={program} todayId={plan.status === 'train' ? plan.day.id : null} onClose={() => setNewWorkoutOpen(false)} />
      )}
      {confirmStartNew && live && (

        <StartNewConfirm live={live} stashOccupied={stashOccupied} onConfirm={startNewSession} onClose={() => setConfirmStartNew(false)} />

      )}

      {blockModal && (
        <BlockModal
          block={blockModal.block}
          onSave={saveBlock}
          onDelete={blockModal.block ? deleteBlock : undefined}
          onClose={() => setBlockModal(null)}
        />
      )}

      {/* Opened from the calendar's day panel. Editing lives in the log, so
          Edit navigates there — the card is the way in, not a second editor. */}
      {checkinOpen && (
        <CheckinModal
          coachName={coach?.coach_name}
          initial={thisWeek?.answers}
          food={weekly.entryFor(weekStart())}
          onSave={saveCheckinWithFood}
          onClose={() => setCheckinOpen(false)}
        />
      )}

      {summarySession && (
        <SessionSummary
          session={summarySession}
          history={sessions}
          unit={unit}
          annotation={annotationForDate(annotations, summarySession.date)}
          onClose={() => setSummarySession(null)}
          coachNotes={fromCoach.notes.filter((n) => n.kind === 'session' && n.target_id === summarySession.id)}
          coachName={coach?.coach_name}
          actions={
            <div className="flex flex-wrap items-center gap-4">
              <SendToCoachButton
                makeCard={() => workoutCard(summarySession, sessions, unit)}
                coachId={coach?.coach_id}
                coachName={coach?.coach_name}
              />
              <ShareToCommunityButton
                makeCard={() => workoutCard(summarySession, sessions, unit)}
              />
              <button
                onClick={() => editDaySession(summarySession)}
                className="inline-flex items-center gap-1.5 text-[12px] text-text-light hover:text-text-primary bg-transparent border-none cursor-pointer transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" /> Edit in the log
              </button>
              <button
                onClick={() => { deleteDaySession(summarySession); setSummarySession(null) }}
                className="inline-flex items-center gap-1.5 text-[12px] text-text-light hover:text-red-600 bg-transparent border-none cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete session
              </button>
            </div>
          }
        />
      )}
    </div>
  )
}
