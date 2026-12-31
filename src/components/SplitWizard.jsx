import { useState, useMemo, useEffect, useRef } from 'react'
import { ArrowRight, Check, ChevronDown, Dumbbell, FileOutput, Moon, Pencil, Plus, RefreshCw, Repeat, RotateCcw, Undo2, Wand2 } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useProgramsState } from '../lib/useProgramsState'
import { fetchProfile, saveProfile } from '../lib/profile'
import FocusPicker from './FocusPicker'
import MuscleDonut from './MuscleDonut'
import ExportModal from './ExportModal'
import SlotSwapPanel from './SlotSwapPanel'
import DayEditor from './DayEditor'
import CardioFields from './CardioFields'
import Toggle from './Toggle'
import ToolSwitch from './ToolSwitch'
import GlideSwitch from './GlideSwitch'
import { SortableList, SortableItem, DragHandle } from './Sortable'
import { generateProgram, swapProposedRow, summarizeProposal } from '../lib/generator'
import { useInjuries } from '../lib/useInjuries'
import ComingWeeks from './ComingWeeks'
import { setProgramName, setDayName, isOpenSlot, rirLabel, warmupLabel, effortLine, setsText, frequencyText, splitRefresh, syncTwins, moveDayTo, shownDays, toTurns, splitShapeLabel } from '../lib/program'
import { getHistory, saveExerciseNote, getExerciseNotesMap } from '../lib/workoutStore'
import { fetchRemoteHistory, upsertRemoteExerciseNotes } from '../lib/workoutRemote'
import { donutRows, daySources, withSources } from '../lib/planStats'
import SourceRow from './MuscleSources'
import { readWizardDraft, saveWizardDraft, clearWizardDraft } from '../lib/wizardDraft'
import { supersetLabels, exerciseNumbers } from '../lib/workoutStats'
import { usePlanPerson } from '../lib/profilePrefill'
import { applyCardioPlan, cardioPlanFrom, cardioPlanOn, DEFAULT_CARDIO_PLAN } from '../lib/cardioPlan'
import { cardioTargetText, cardioSettingsText, cardioCounterpartText } from '../lib/cardio'
import {
  DAYS_PER_WEEK_OPTIONS, DEFAULT_DAYS_PER_WEEK, DEFAULT_WEEKDAYS, MAX_DAYS_IN_A_ROW, daysInARow, defaultSchedule,
  DEFAULT_EXPERIENCE, shapesFor,
  VOLUME_PREFERENCES, DEFAULT_VOLUME_PREFERENCE, volumeNote,
  rotationVersionsApply, isEveryOther, shapeById, focusNames, focusPicks, CORE_MUSCLES } from '../lib/generatorConfig'
import { EXPERIENCE_LEVELS, EQUIPMENT_PRESETS, cleanFocus } from '../lib/profileFields'
import { useBlockSlide } from '../lib/swipeLayers'
import { useLeaveFlow } from '../lib/back'
import { useSplitMode, SPLIT_MODES } from '../lib/useSplitMode'
import { useStoredState } from '../lib/useStoredState'

// The split generator's questions and its preview, with no page around them.
//
// Lives as a component rather than a page because it has two homes: Build me a
// split (/split/generate) and the coach's client area
// (/coach/:clientId/generate). Those want different framing around it — your
// own split, or someone else's — but neither should own a second copy of the
// wizard.
//
// It comes in two versions (lib/useSplitMode.js): everyone gets the short one,
// a few questions a beginner can answer and the app deciding the rest; the
// coach gets every question.
//
// One card at a time (STEPS), each with an address of its own under `base`, so
// Back, the slide and the phone's own back all go to the card before. The
// answers live here, above the cards, and every one has a default, so any card
// can be opened or skipped in any order.
//
// It owns no training logic at all. It collects answers, hands them to
// generateProgram (src/lib/generator.js) and renders what comes back. Nothing is
// written until "Create this split", the same promise BuildSplitModal makes: a
// routine the user never asked for is not a feature.

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

// Volume tier → bar colour. Same mapping the dashboard uses, so a muscle that
// reads green here reads green there once the split is being trained.
const TIER_BAR = {
  under: 'bg-amber-400',
  prime: 'bg-green-500',
  solid: 'bg-green-500',
  taxing: 'bg-red-300',
  excess: 'bg-red-500',
}

const LOAD_DOT = { fresh: 'bg-green-500', moderate: 'bg-amber-400', high: 'bg-red-500' }

// A client with no profile yet still plans with THEIR (unknown) weight, never yours.
const NO_PROFILE = {}


const COACH_STEPS = [
  { id: 'days', label: 'Days' },
  { id: 'shape', label: 'Shape' },
  { id: 'focus', label: 'Focus' },
  { id: 'you', label: 'Experience & gym' },
  { id: 'style', label: 'Volume & style' },
  { id: 'cardio', label: 'Cardio' },
  { id: 'split', label: 'The split' },
]
const USER_STEPS = [
  { id: 'days', label: 'Days' },
  { id: 'you', label: 'Experience & gym' },
  { id: 'focus', label: 'Focus' },
  { id: 'split', label: 'The split' },
]
const LAST_STEP = 'split'
// The coach's switch between the two, small: just the names.
const MODE_OPTIONS = SPLIT_MODES.map(({ value, label }) => ({ value, label }))

const DAY_OPTIONS = DAYS_PER_WEEK_OPTIONS.map((n) => ({ value: n, label: n, sub: 'days' }))
const SCHEDULE_OPTIONS = [
  { value: 'weekly', label: 'Fixed week', sub: 'Same weekdays, always' },
  { value: 'rotation', label: 'Rotation', sub: 'Days wait if you miss one' },
]
const VERSION_OPTIONS = [
  { value: null, label: 'Pick for me', sub: 'From the muscles' },
  { value: 2, label: '2', sub: 'A and B' },
  { value: 3, label: '3', sub: 'A, B and C' },
]
// On fixed weekdays A and B are each their own day of the week; A, B and C take
// turns on them.
const WEEK_VERSION_OPTIONS = VERSION_OPTIONS.filter((v) => v.value)
const SLOT_OPTIONS = [
  { value: false, label: 'Pick for me', sub: 'A movement in every slot' },
  { value: true, label: 'Leave open', sub: 'Choose in the gym' },
]

//
// It also writes programs for the coach's clients (`client` + `onCreate`, from
// the coach area). Then the client is the person: their profile seeds the
// answers, there's no log history to read (theirs isn't here) and no injuries
// of yours (the page scopes them away — InjuryScope), your active split never
// reopens anything, and Create hands the program to `onCreate` instead of
// adding it to your own splits; `onCreate` returns the page to go to next.
export default function SplitWizard(props) {
  // "Start over" clears the saved draft and mounts a fresh wizard: every
  // answer back to its default and seeded from the profile again.
  const [round, setRound] = useState(0)
  // Which cards there are depends on who's asking, so nothing opens before
  // that's known. Once open it stays open, whatever is checked again under it.
  const { checking, isCoach, mode, setMode } = useSplitMode()
  const [ready, setReady] = useState(!checking)
  if (!checking && !ready) setReady(true)
  if (!ready) return <p className="text-[13px] text-text-muted">Loading…</p>
  return <Wizard key={round} {...props} short={mode === 'user'} onMode={isCoach ? setMode : null} onStartOver={() => setRound((r) => r + 1)} />
}

// `short`: the user version. The questions it leaves out keep their answers in
// state (a draft may hold them, and the coach can switch back), but none of
// them reach the split: see `answers` and `cardio`.
//
// `onMode`: the coach's way to flip between the two right here. A card only the
// coach has opens the first one for a user, and is back when they flip again.
function Wizard({ base, short, onMode = null, client = null, onCreate = null, onStartOver }) {
  const navigate = useNavigate()
  const leave = useLeaveFlow(base)
  const params = useParams()
  const STEPS = short ? USER_STEPS : COACH_STEPS
  // The first card is `base` itself; an address nobody knows opens it too.
  const at = Math.max(0, STEPS.findIndex((s) => s.id === params.step))
  const step = STEPS[at].id
  const next = STEPS[at + 1] || null
  const goTo = (id) => { if (id !== step) navigate(id === STEPS[0].id ? base : `${base}/${id}`) }
  const heading = useRef(null)
  const shownStep = useRef(step)
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    heading.current?.focus({ preventScroll: true })
  }, [step])
  const { user, loading: authLoading } = useAuth()
  const { addRoutine, programsState, loading: programsLoading } = useProgramsState()

  const [history, setHistory] = useState([])
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  // Anything picked or edited by hand yet? Only then is there a draft worth
  // keeping (lib/wizardDraft.js) — saving the untouched defaults would pin
  // them over the profile's seeds next time.
  const dirty = useRef(false)
  const touch = () => {
    dirty.current = true
    // From here on the draft is what's on screen, not what was restored.
    pendingEdit.current = null
  }
  // A restored draft's edits, waiting for their week to be built (see `built`).
  const pendingEdit = useRef(null)

  const [daysPerWeek, setDaysPerWeek] = useState(DEFAULT_DAYS_PER_WEEK)
  const [schedule, setSchedule] = useState(defaultSchedule(DEFAULT_DAYS_PER_WEEK))
  // Until it's picked here, the schedule follows the day count (chooseDays).
  const scheduleTouched = useRef(false)
  function chooseSchedule(v) {
    touch()
    scheduleTouched.current = true
    setSchedule(v)
  }
  const [weekdays, setWeekdays] = useState(DEFAULT_WEEKDAYS[DEFAULT_DAYS_PER_WEEK])
  const [focus, setFocus] = useState([])
  // Your own split opens with none picked, whatever the last one brought up. A
  // client's starts from their profile, until it's changed here.
  const focusTouched = useRef(false)
  function chooseFocus(next) {
    touch()
    focusTouched.current = true
    setFocus(next)
  }
  const [experience, setExperience] = useState('')
  // Same rule for training age and equipment: the profile seeds them, a pick
  // here wins — even if the profile loads again under it.
  const experienceTouched = useRef(false)
  // Nobody has said yet: a user starts as a beginner, the easier splits; the
  // coach on the generator's own default.
  const level = experience || (short ? 'beginner' : DEFAULT_EXPERIENCE)
  function chooseExperience(v) {
    touch()
    experienceTouched.current = true
    setExperience(v)
  }
  const [volume, setVolume] = useState(DEFAULT_VOLUME_PREFERENCE)
  // Picked by hand this visit? Then the active split's setting never overrides it.
  const volumeTouched = useRef(false)
  function chooseVolume(v) {
    touch()
    volumeTouched.current = true
    setVolume(v)
  }
  // Cardio on lifting days and on rest days, each its own amount. Laid over
  // the generated week rather than fed into it (applyCardioPlan): it changes no
  // lifting, so changing it never plans a new week. Same reopen rule as volume.
  const [pickedCardio, setCardio] = useState(DEFAULT_CARDIO_PLAN)
  // Users aren't asked: the split has none, and they add it to a day or log it
  // whenever they do some.
  const cardio = short ? DEFAULT_CARDIO_PLAN : pickedCardio
  const cardioTouched = useRef(false)
  function chooseCardio(kind, patch) {
    touch()
    cardioTouched.current = true
    setCardio((c) => ({ ...c, [kind]: { ...c[kind], ...patch } }))
  }
  const [equipment, setEquipment] = useState('')
  const equipmentTouched = useRef(false)
  function chooseEquipment(v) {
    touch()
    equipmentTouched.current = true
    setEquipment(v)
  }
  const [openSlots, setOpenSlots] = useState(false)
  function chooseOpenSlots(v) {
    touch()
    setOpenSlots(v)
  }
  // null = "pick for me": pickTemplate takes the recommended shape for the count.
  const [shape, setShape] = useState(null)
  function chooseShape(v) {
    touch()
    setShape(v)
  }
  // How many versions of each day an Upper/Lower rotation takes turns through
  // (ROTATION_RHYTHM in generatorConfig): null = pick for me, 2 or 3.
  const [versions, setVersions] = useState(null)
  function chooseVersions(v) {
    touch()
    setVersions(v)
  }
  const versionsApply = !short && rotationVersionsApply({ schedule: 'rotation', daysPerWeek, shape })
  // A, B and C on fixed weekdays: planned as the rotation it is, then put on the
  // weekdays (lib/program.js toTurns).
  const takesTurns = versionsApply && schedule === 'weekly' && versions === 3
  // Full body every other day is its own schedule: the answer on the Days card
  // stands aside, and is still there if another shape is picked.
  const everyOther = !short && isEveryOther({ daysPerWeek, shape })
  const [name, setNameState] = useState('')
  function setName(v) {
    touch()
    setNameState(v)
  }
  // Open injuries steer the picks — a bad shoulder pushes overhead pressing down
  // the ranking without removing it (PENALTIES.injury in generatorConfig).
  const { injuries } = useInjuries()

  // History and profile, loaded the way every other surface loads them: remote
  // when signed in, this device's copy otherwise. A client brings their own
  // profile and has no history here.
  //
  // Keyed on the account and on what's IN the client's profile, never on the
  // objects: the coach area hands down a fresh client object whenever its list
  // reloads, and reading that as a new profile threw away every week planned
  // so far — and the edits made on it.
  const userId = user?.id || null
  const clientKey = client ? `${client.id}:${JSON.stringify(client.profile || null)}` : null
  const clientProfile = useMemo(() => (client ? client.profile || null : null), [clientKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let cancelled = false
    if (clientKey) {
      setHistory([])
      setProfile(clientProfile)
      if (clientProfile?.experience_level && !experienceTouched.current) setExperience(clientProfile.experience_level)
      if (clientProfile?.equipment && !equipmentTouched.current) setEquipment(clientProfile.equipment)
      setLoading(false)
      return
    }
    async function load() {
      let sessions = getHistory()
      let p = null
      if (userId) {
        try {
          sessions = await fetchRemoteHistory(userId)
        } catch {
          /* keep the local copy */
        }
        try {
          p = await fetchProfile(userId)
        } catch {
          /* profile is a prefill, never a requirement */
        }
      }
      if (cancelled) return
      setHistory(sessions)
      setProfile(p)
      if (p?.experience_level && !experienceTouched.current) setExperience(p.experience_level)
      if (p?.equipment && !equipmentTouched.current) setEquipment(p.equipment)
      setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [userId, clientKey, clientProfile])

  // The split the log follows now, and — once it has run the months it was
  // built for — how long it's been going and what it brought up.
  const active = useMemo(
    () => (client ? null : programsState?.programs?.find((p) => p.id === programsState.activeId) || null),
    [client, programsState]
  )
  const refresh = useMemo(() => splitRefresh(active), [active])

  // Reopen on what the ACTIVE split was generated with — volume
  // always (the profile has no such field), training age only when the
  // profile didn't say. Focus and shape never reopen from the split: they're
  // its emphasis, and a new split is the moment to choose that again.
  //
  // Nor from the profile, which holds the last pick — except a client's, whose
  // card is where the coach set it.
  useEffect(() => {
    if (programsLoading || loading) return
    if (client && profile?.focus_muscles && !focusTouched.current) setFocus(cleanFocus(profile.focus_muscles))
    const settings = active?.settings
    if (!settings) return
    if (settings.volume && !volumeTouched.current) setVolume(settings.volume)
    if (settings.cardio && !cardioTouched.current) setCardio(cardioPlanFrom(settings.cardio))
    if (settings.experience && !profile?.experience_level && !experienceTouched.current) setExperience((e) => e || settings.experience)
  }, [programsLoading, loading, active, client, profile])

  // Changing the frequency re-spreads the training days, unless the user has
  // already placed exactly that many themselves.
  function chooseDays(n) {
    touch()
    // A shape id belongs to one day count ('bro-5' means nothing at 4 days), so
    // changing the count hands the choice back to "pick for me" rather than
    // silently falling through to whatever pickTemplate defaults to.
    setShape(null)
    setDaysPerWeek(n)
    if (weekdays.length !== n) setWeekdays([...DEFAULT_WEEKDAYS[n]])
    if (!scheduleTouched.current) setSchedule(defaultSchedule(n))
  }

  function toggleWeekday(d) {
    touch()
    setWeekdays((prev) => {
      if (prev.includes(d)) return prev.length > 2 ? prev.filter((x) => x !== d) : prev
      return [...prev, d].sort((a, b) => a - b)
    })
  }

  // The proposal. Recomputed on every answer — the generator is pure and cheap,
  // so the preview below is always the split the button would create.
  //
  // Each week is kept by the answers that produced it, so switching an answer
  // back hands back the SAME week — same row ids — and the edits made on it
  // (below) come back with it rather than being thrown away by a tap spent
  // looking at "Higher". Profile, history and injuries settle once, at load;
  // when they change, every kept week is stale and goes.
  //
  // The short version fixes what it doesn't ask: a rotation, the shape and the
  // versions the generator picks, Standard volume whatever the experience (the
  // focus decides which muscles get more), a movement in every slot.
  const answers = short ? {
    daysPerWeek,
    schedule: 'rotation',
    focus,
    experience: level,
    volume: DEFAULT_VOLUME_PREFERENCE,
    equipment: equipment || undefined,
  } : {
    daysPerWeek,
    schedule: everyOther || takesTurns ? 'rotation' : schedule,
    weekdays: weekdays.length === daysPerWeek ? weekdays : null,
    focus,
    experience: experience || undefined,
    volume,
    equipment: equipment || undefined,
    shape: shape || undefined,
    versions: versionsApply && (takesTurns || schedule !== 'weekly') ? versions : null,
    openSlots,
  }
  const answersKey = JSON.stringify(answers)
  const weeks = useRef({ inputs: null, byAnswers: new Map() })
  const built = useMemo(() => {
    if (loading) return null
    const kept = weeks.current
    if (!kept.inputs || kept.inputs.profile !== profile || kept.inputs.history !== history || kept.inputs.injuries !== injuries) {
      weeks.current = { inputs: { profile, history, injuries }, byAnswers: new Map() }
    }
    const hit = weeks.current.byAnswers.get(answersKey)
    if (hit) return hit
    let week = generateProgram({ answers: JSON.parse(answersKey), profile, sessions: history, injuries })
    // A restored draft's edits were made on the week as it was proposed THEN;
    // that week comes back with it (ids and all), measured on today's terms,
    // so its swapped / added marks still line up.
    const pending = pendingEdit.current
    if (pending?.key === answersKey && pending.base) {
      week = { ...week, program: pending.base, summary: summarizeProposal(week, pending.base) }
    }
    weeks.current.byAnswers.set(answersKey, week)
    return week
  }, [loading, answersKey, profile, history, injuries])

  // Everything edited in the preview — swaps, added and removed movements,
  // sets, supersets, notes — on top of the proposal, per week. Tied to the
  // week it was made on, so a week planned again from scratch never inherits
  // edits made to rows that are no longer the same rows.
  //
  // The cardio plan is laid over both: the week as proposed, and any edits. A
  // draft remembers the plan it was last laid with, and a changed plan swaps in
  // its own rows (applyCardioPlan) — so changing the cardio never throws away a
  // swap or a set made below it.
  const [edits, setEdits] = useState({})
  const draft = edits[answersKey]
  const edited = !!built && draft?.base === built
  useBlockSlide(edited && step === LAST_STEP) // no stray slide away mid-edit
  const proposedProgram = useMemo(() => (built ? applyCardioPlan(built.program, cardio) : null), [built, cardio])
  const program = useMemo(
    () => (edited ? (draft.cardio === cardio ? draft.program : applyCardioPlan(draft.program, cardio)) : proposedProgram),
    [edited, draft, cardio, proposedProgram]
  )
  const summary = useMemo(() => (built ? summarizeProposal(built, program) : null), [built, program])
  // Every edit keeps a day that comes round twice (a 3-version rotation) the
  // same on both turns (syncTwins).
  function update(fn) {
    touch()
    setEdits((prev) => {
      const kept = prev[answersKey]?.base === built ? prev[answersKey] : null
      const current = kept ? (kept.cardio === cardio ? kept.program : applyCardioPlan(kept.program, cardio)) : applyCardioPlan(built.program, cardio)
      return { ...prev, [answersKey]: { base: built, program: syncTwins(current, fn(current)), cardio } }
    })
  }
  // Whose weight turns minutes into calories: the client's, or yours.
  const person = usePlanPerson(client ? client.profile || NO_PROFILE : null)
  const swap = (dayId, rowId, choice) => update((p) => swapProposedRow(built, p, dayId, rowId, choice))
  function undoEdits() {
    touch()
    setEdits((prev) => {
      const next = { ...prev }
      delete next[answersKey]
      return next
    })
  }

  const weekdayMismatch = schedule === 'weekly' && weekdays.length !== daysPerWeek
  const onWeekdays = useMemo(
    () => (takesTurns && program ? toTurns(program, weekdays.length === daysPerWeek ? weekdays : DEFAULT_WEEKDAYS[daysPerWeek]).program : null),
    [takesTurns, program, weekdays, daysPerWeek]
  )
  // More lifting days in a row than the generator would write itself. Fine on
  // the lowest volume, so it isn't said there.
  const inARow = daysInARow({ length: 7, offsets: weekdays })
  const tooManyInARow = !weekdayMismatch && inARow > MAX_DAYS_IN_A_ROW && volume !== 'lower'

  // ---- The draft (lib/wizardDraft.js) -------------------------------------
  // Every answer and the edits on the week on screen, saved as they change
  // and put back on the way in — a reload no longer loses a half-built split.
  // Your own split waits for the account, so one account never opens
  // another's draft.
  const who = client ? `client:${client.id}` : authLoading ? null : `own:${userId || 'guest'}`
  // Your focus only comes back on a reload partway through. Opened from the
  // start it's picked afresh, and edits made on the old focus's week go with it.
  const fromStart = useRef(at === 0)
  const [restored, setRestored] = useState(false)
  const restoredFor = useRef(null)
  useEffect(() => {
    if (!who || restoredFor.current === who) return
    restoredFor.current = who
    const d = readWizardDraft(who)
    if (!d?.answers) return
    const a = d.answers
    // Everything comes back as it was left, and counts as picked: the profile
    // and the active split seed only what nobody has chosen.
    focusTouched.current = volumeTouched.current = cardioTouched.current = true
    experienceTouched.current = equipmentTouched.current = true
    dirty.current = true
    if (DAYS_PER_WEEK_OPTIONS.includes(a.daysPerWeek)) setDaysPerWeek(a.daysPerWeek)
    if (a.schedule === 'weekly' || a.schedule === 'rotation') {
      setSchedule(a.schedule)
      // The draft doesn't say whether it was picked: only one that isn't its
      // day count's own default must have been.
      scheduleTouched.current = a.schedule !== defaultSchedule(a.daysPerWeek)
    }
    if (Array.isArray(a.weekdays)) setWeekdays(a.weekdays)
    const oldFocus = cleanFocus(a.focus)
    const dropFocus = !client && fromStart.current && oldFocus.length > 0
    if (!dropFocus) setFocus(oldFocus)
    setExperience(a.experience || '')
    if (a.volume) setVolume(a.volume)
    if (d.cardio) setCardio(cardioPlanFrom(d.cardio))
    setEquipment(a.equipment || '')
    setOpenSlots(a.openSlots === true)
    setShape(a.shape || null)
    setVersions(a.versions === 2 || a.versions === 3 ? a.versions : null)
    setNameState(typeof d.name === 'string' ? d.name : '')
    pendingEdit.current = dropFocus ? null : d.edit || null
    setRestored(true)
  }, [who])
  // The restored edits go on once their week is built (see `built`) — and
  // again if that week is planned afresh before anything is touched (a
  // client's injuries arriving just after it was first built).
  useEffect(() => {
    const pending = pendingEdit.current
    if (!pending || !built || pending.key !== answersKey || built.program !== pending.base) return
    setEdits((prev) =>
      prev[answersKey]?.base === built ? prev : { ...prev, [answersKey]: { base: built, program: pending.program, cardio: pending.cardio } }
    )
  }, [built, answersKey])
  useEffect(() => {
    if (!who || !dirty.current || pendingEdit.current) return
    const draft = edits[answersKey]
    saveWizardDraft(who, {
      answers: { daysPerWeek, schedule, weekdays, focus, experience, volume, equipment, openSlots, shape, versions },
      cardio: pickedCardio,
      name,
      edit: built && draft?.base === built ? { key: answersKey, base: built.program, program: draft.program, cardio: draft.cardio } : null,
    })
  }, [who, answersKey, built, edits, pickedCardio, name, daysPerWeek, schedule, weekdays, focus, experience, volume, equipment, openSlots, shape, versions])
  function startOver() {
    if (who) clearWizardDraft(who)
    onStartOver?.()
    goTo(STEPS[0].id)
  }

  function create() {
    if (!built) return
    const planned = onWeekdays || program
    const named = name.trim() ? setProgramName(planned, name.trim()) : planned
    if (who) clearWizardDraft(who)
    dirty.current = false
    if (onCreate) return leave(onCreate(named, { focus }))
    addRoutine(named)
    fileDraftNotes(named)
    // The muscles they're bringing up show on the profile; a split without any
    // leaves what's there. Best effort: the split is what they asked for, and a
    // failed profile write must never stand between them and it.
    const saved = cleanFocus(profile?.focus_muscles)
    if (user && focus.length && (saved.length !== focus.length || saved.some((m, i) => m !== focus[i]))) {
      saveProfile(user.id, { focus_muscles: focus }).catch(() => {})
    }
    // To "Your splits", where the new one is now in the list, in place of the
    // cards: Back shouldn't reopen a split that's been made.
    leave('/programs')
  }

  // Notes typed in the preview stayed on their rows, so nothing was written
  // before Create. On your own split a note belongs to the movement — what the
  // split editor and the logger read — so that's where they go now, exactly as
  // if they'd been typed in the editor. A client's split keeps them on its rows.
  function fileDraftNotes(created) {
    let filed = false
    for (const day of created.days) {
      for (const row of day.exercises || []) {
        if (!row.note?.trim() || isOpenSlot(row)) continue
        saveExerciseNote(row, row.note)
        filed = true
      }
    }
    if (filed && user) upsertRemoteExerciseNotes(user.id, getExerciseNotesMap()).catch(() => {})
  }

  const labelCls = 'text-[11px] text-text-muted uppercase tracking-wider block mb-2'
  const cardCls = 'rounded-card bg-white border border-border p-6 sm:p-8'
  // The open card's heading: where a screen reader lands on a new card.
  const head = { ref: heading, tabIndex: -1, className: 'font-heading text-xl font-medium text-text-primary mb-1 outline-none' }
  // The same with nothing under it but the answers.
  const headAlone = { ...head, className: head.className.replace('mb-1', 'mb-5') }

  const shapeNote = (shapesFor(daysPerWeek).find((sh) => sh.id === shape) || shapesFor(daysPerWeek)[0]).note

  const choice = (active, onClick, label, sub) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-box px-2 py-2.5 text-[13px] font-medium border cursor-pointer transition-colors text-center leading-tight ${
        active ? 'bg-text-primary text-cream border-text-primary' : 'bg-white text-text-muted border-border hover:border-border-hover'
      }`}
    >
      {label}
      {sub && <span className={`block text-[10px] font-normal mt-0.5 ${active ? 'text-cream-60' : 'text-text-light'}`}>{sub}</span>}
    </button>
  )

  return (
    <>
      {loading ? (
        <p className="text-[13px] text-text-muted">Loading…</p>
      ) : (
        <div className="space-y-6">
          {onMode && (
            <GlideSwitch
              options={MODE_OPTIONS}
              value={short ? 'user' : 'coach'}
              onChange={onMode}
              label="Version"
              itemClass="px-4 py-2 text-[12px]"
              className="w-max mb-1"
            />
          )}
          <StepBar steps={STEPS} step={step} onStep={goTo} />
          {restored && (
            <div className="flex items-center gap-3 -mt-3 mb-2">
              <p className="min-w-0 flex-1 text-[12px] text-text-light">Picked up where you left off.</p>
              <button
                type="button"
                onClick={startOver}
                className="shrink-0 inline-flex items-center gap-1 min-h-8 bg-transparent border-none cursor-pointer p-0 text-[12px] text-text-muted hover:text-text-primary transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Start over
              </button>
            </div>
          )}
          {step === 'days' && refresh && <RefreshNote refresh={refresh} short={short} />}

          {step === 'days' && (
            <section className={cardCls}>
              <h2 {...head}>How often do you train?</h2>
              <p className="text-[12px] text-text-light mb-5">Days a week you can reliably get to a session.</p>
              <ToolSwitch options={DAY_OPTIONS} value={daysPerWeek} onChange={chooseDays} label="Days a week" itemClass="py-2.5" />

              {!short && <label className={`${labelCls} mt-6`}>Schedule</label>}
              {short ? null : everyOther ? (
                <p className="text-[12px] text-text-light leading-relaxed">
                  Every other day, from the {shapeById(shape).name} shape you picked.
                </p>
              ) : (
                <>
                  <ToolSwitch options={SCHEDULE_OPTIONS} value={schedule} onChange={chooseSchedule} label="Schedule" itemClass="py-2.5" />
                  {schedule === 'weekly' && (
                    <div className="mt-5">
                      <label className={labelCls}>Which days</label>
                      <div className="grid grid-cols-7 gap-1 min-[375px]:gap-1.5 [&>button]:px-0 [&>button]:text-[12px] min-[375px]:[&>button]:text-[13px]">
                        {WEEKDAYS.map((d, i) => choice(weekdays.includes(i), () => toggleWeekday(i), d))}
                      </div>
                      {weekdayMismatch && (
                        <p className="text-[12px] mt-2 text-amber-600">
                          Pick {daysPerWeek} day{daysPerWeek !== 1 ? 's' : ''} — using a sensible spread until you do.
                        </p>
                      )}
                      {tooManyInARow && (
                        <p className="text-[12px] mt-2 text-amber-600">{inARow} days in a row. Best on Lower volume.</p>
                      )}
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {step === 'shape' && (
            <section className={cardCls}>
              <h2 {...headAlone}>Which shape?</h2>
              <div className="grid grid-cols-2 gap-2">
                {choice(shape === null, () => chooseShape(null), 'Pick for me', 'The one that trains you best')}
                {shapesFor(daysPerWeek).map((sh) => choice(shape === sh.id, () => chooseShape(sh.id), sh.name, sh.sub))}
              </div>
              {/* Only where a shape costs something: each muscle once a week means
                  less weekly volume, to be read before choosing it. */}
              {shapeNote && <p className="text-[12px] text-text-light mt-3 leading-relaxed">{shapeNote}</p>}
              {/* Upper/Lower with two or three versions of each day taking turns:
                  on a rotation 2 on, 1 off, 2 on, 2 off, or on your weekdays. */}
              {versionsApply && (
                <>
                  <label className={`${labelCls} mt-5`}>Versions</label>
                  <ToolSwitch options={schedule === 'weekly' ? WEEK_VERSION_OPTIONS : VERSION_OPTIONS} value={schedule === 'weekly' ? (takesTurns ? 3 : 2) : versions} onChange={chooseVersions} label="Versions" itemClass="py-2.5" />
                </>
              )}
            </section>
          )}

          {step === 'focus' && (
            <section className={cardCls}>
              <h2 {...headAlone}>Anything you want to bring up?</h2>
              <FocusPicker value={focus} onChange={chooseFocus} />
            </section>
          )}

          {step === 'you' && (
            <section className={cardCls}>
              <h2 {...headAlone}>{client ? 'Them and their gym' : 'You and your gym'}</h2>
              <label className={labelCls}>Training age</label>
              <ToolSwitch snug options={EXPERIENCE_LEVELS} value={level} onChange={chooseExperience} label="Training age" itemClass="py-2.5" className="mb-6" />

              <label className={labelCls}>Equipment</label>
              <ToolSwitch options={EQUIPMENT_PRESETS} value={equipment || 'gym'} onChange={chooseEquipment} label="Equipment" itemClass="py-2.5" />
            </section>
          )}

          {step === 'style' && (
            <section className={cardCls}>
              <h2 {...head}>How should it feel?</h2>
              <p className="text-[12px] text-text-light mb-5">How much work, and how much is decided for you.</p>
              {/* Separate from training age on purpose: fewer, harder sets is a
                  valid way to train at any experience level, so it's a choice
                  rather than something experience decides for you. */}
              <label className={labelCls}>Volume</label>
              <ToolSwitch snug options={VOLUME_PREFERENCES} value={volume} onChange={chooseVolume} label="Volume" itemClass="py-2.5" className="mb-2" />
              <p className="text-[12px] text-text-light mb-6 leading-relaxed">{volumeNote(volume, level)}</p>

              {/* Whether the split names a movement or names the JOB. Either way
                  every row keeps its movement path and can be reopened later —
                  this only decides what the split says on the day it's created. */}
              <label className={labelCls}>Movements</label>
              <ToolSwitch options={SLOT_OPTIONS} value={openSlots} onChange={chooseOpenSlots} label="Movements" itemClass="py-2.5" className="mb-3" />
              <p className="text-[12px] text-text-light leading-relaxed">
                {openSlots
                  ? 'Each row names the job — “any vertical pull, 3 × 6–10” — and you pick the machine at the gym.'
                  : 'Swap any movement before you save, or later.'}
              </p>
            </section>
          )}

          {step === 'cardio' && built && (
            <CardioSection
              head={headAlone}
              plan={cardio}
              onChange={chooseCardio}
              program={program}
              person={person}
              client={client}
              signedIn={!!user}
            />
          )}

          {step === 'split' && built && (
            <Preview
              head={head}
              base={proposedProgram}
              program={program}
              onWeekdays={onWeekdays}
              summary={summary}
              history={history}
              edited={edited}
              update={update}
              onSwap={swap}
              onUndoEdits={undoEdits}
              name={name}
              setName={setName}
              onCreate={create}
              client={client}
              person={person}
              short={short}
            />
          )}

          {next && (
            <div>
              <button
                type="button"
                onClick={() => goTo(next.id)}
                className="rounded-full w-full inline-flex items-center justify-center gap-2 min-h-12 bg-text-primary text-cream font-medium px-7 py-3 border-none cursor-pointer hover:bg-accent-hover transition-colors text-[14px]"
              >
                {next.id === LAST_STEP ? `See ${client ? 'the' : 'my'} split` : `Next: ${next.label}`}
                <ArrowRight className="w-4 h-4" />
              </button>
              {next.id !== LAST_STEP && (
                <button
                  type="button"
                  onClick={() => goTo(LAST_STEP)}
                  className="block mx-auto mt-2 min-h-11 px-4 bg-transparent border-none cursor-pointer text-[13px] text-text-muted hover:text-text-primary transition-colors"
                >
                  Skip to {client ? 'the' : 'my'} split
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  )
}

// Where you are: one segment per card, filled up to the open one. Tap any to go
// straight there.
function StepBar({ steps, step, onStep }) {
  const at = steps.findIndex((s) => s.id === step)
  return (
    <nav aria-label="Steps">
      <div className="flex gap-1.5">
        {steps.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onStep(s.id)}
            aria-label={`${s.label}, step ${i + 1} of ${steps.length}`}
            aria-current={i === at ? 'step' : undefined}
            className="flex-1 min-w-0 h-10 flex items-center p-0 bg-transparent border-none cursor-pointer"
          >
            <span className={`block w-full h-1.5 rounded-full transition-colors ${i <= at ? 'bg-text-primary' : 'bg-border'}`} />
          </button>
        ))}
      </div>
      <div className="flex items-baseline justify-between text-[12px]" aria-hidden="true">
        <span className="font-medium text-text-primary">{steps[at].label}</span>
        <span className="text-text-light tabular-nums">{at + 1} of {steps.length}</span>
      </div>
    </nav>
  )
}

// The active split has run the three to four months it was built for. Said
// once, at the top, in the shape of the dashboard's nudges — and that's all it
// does. It names no new muscle and picks nothing below: what to bring up next is
// theirs to choose, and choosing the same emphasis again is one tap away.
// Users aren't asked for a shape, so theirs doesn't mention one.
function RefreshNote({ refresh, short }) {
  const { weeks, focus, shape } = refresh
  // What it brought up, on what shape — each half only when the split recorded
  // it. A split from before focus was stored says nothing about focus at all.
  const emphasis = focus == null ? null : focus.length ? `${focusNames(focus).join(' + ')} focus` : 'balanced'
  const last = [emphasis, !short && shape?.name].filter(Boolean).join(', on ')
  return (
    <div className="rounded-card bg-white border border-border p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <RefreshCw className="w-4 h-4 text-text-light shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-text-primary break-words">Your split has run {weeks} weeks</p>
          <p className="text-[12px] text-text-light mt-0.5 leading-relaxed break-words">
            Programs like this are built for three to four months, so this is a good time to
            {short ? ' bring up something new.' : ' switch the emphasis: bring up something new, or try a different shape.'}
            {last && ` Last time: ${last}.`}
          </p>
        </div>
      </div>
    </div>
  )
}

// The Cardio question: two independent halves, after lifting and on rest days,
// each with its own activity, settings and amount per session. On is every day
// of that kind.
const CARDIO_HALVES = [
  {
    kind: 'lifting',
    title: 'On lifting days',
  },
  {
    kind: 'rest',
    title: 'On rest days',
  },
]

function CardioSection({ head, plan, onChange, program, person, client, signedIn }) {
  const hasDays = { lifting: program.days.some((d) => d.kind !== 'rest'), rest: program.days.some((d) => d.kind === 'rest') }

  return (
    <section className="rounded-card bg-white border border-border p-6 sm:p-8">
      <h2 {...head}>Cardio</h2>
      <div className="space-y-3">
        {CARDIO_HALVES.map(({ kind, title }) => {
          const half = plan[kind]
          return (
            <div key={kind} className="rounded-box border border-border p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[13px] font-medium text-text-primary">{title}</p>
                {hasDays[kind] && (
                  <label className="flex p-3 -m-3 cursor-pointer"><Toggle checked={half.on} onChange={(e) => onChange(kind, { on: e.target.checked })} aria-label={`Cardio ${title.toLowerCase()}`} /></label>
                )}
              </div>
              {!hasDays[kind] ? (
                <p className="text-[12px] text-text-light mt-1">This week has no rest days.</p>
              ) : (
                half.on && (
                  <div className="mt-4 space-y-4">
                    <CardioFields
                      value={half}
                      onChange={(next) => onChange(kind, { activity: next.activity, params: next.params, target: next.target })}
                      unit={person.unit}
                      weightKg={person.weightKg}
                      chooseActivity
                      label={title}
                    />
                  </div>
                )
              )}
            </div>
          )
        })}
      </div>
      {cardioPlanOn(plan) && !person.weightKg && (
        <p className="text-[12px] text-text-light mt-4 leading-relaxed">
          {client
            ? `Add ${client.name ? `${client.name}'s` : 'their'} bodyweight to their profile to see calories beside minutes.`
            : signedIn
              ? 'Add your bodyweight to your profile to see calories beside minutes.'
              : 'Log your bodyweight to see calories beside minutes.'}
        </p>
      )}
    </section>
  )
}


// The split as it will be created: every day, every movement, and what the week
// adds up to per muscle. Shown in full before anything is written — a plan you
// can't see the consequences of isn't a plan, it's a surprise.
const signed = (n) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`)

function FocusTrade({ trade }) {
  const grew = trade.totalSets - trade.totalSetsBefore
  const flat = trade.raised.filter((r) => r.sets <= r.setsBefore).map((r) => r.muscle)
  const lead = trade.raised.length > 1 ? 'taking turns to open the day' : 'first in the day'
  return (
    <div className="mb-4 text-[12px] leading-relaxed">
      <p className="text-[11px] uppercase tracking-wider text-text-light mb-1.5">Bringing up</p>
      {trade.raised.map((r) => (
        <span key={r.muscle} className="block text-text-secondary">
          <span className="text-text-primary font-medium">{r.muscle}</span>: {r.sessions} session
          {r.sessions === 1 ? '' : 's'} a week{r.sessions > r.sessionsBefore ? ` (was ${r.sessionsBefore})` : ''}, {lead},{' '}
          <span className="tabular-nums">
            {r.setsBefore} → {r.sets} sets
          </span>
          .
        </span>
      ))}
      {flat.length > 0 && (
        <span className="block text-amber-600 mt-1">
          No room to add sets for {flat.join(', ')}. Pick fewer muscles, more days or a higher volume.
        </span>
      )}
      {/* Credit, not sets: swapping a press for a raise also moves what the
          press gave the chest and front delts, so these can add up to more than
          the focus gained. The week's own total is the line below. */}
      {trade.paid.length > 0 && (
        <span className="block text-text-light mt-1">
          Elsewhere in the week:{' '}
          <span className="tabular-nums">
            {trade.paid.slice(0, 4).map((p) => `${p.muscle} ${signed(p.change)}`).join(' · ')}
          </span>
          .
        </span>
      )}
      {grew > 0 ? (
        <span className="block text-amber-600 mt-1">
          This week holds {grew} more set{grew === 1 ? '' : 's'} than it would without the focus: the other
          muscles are already at their minimum, so none could give any up.
        </span>
      ) : (
        <span className="block text-text-light tabular-nums">
          Week total: {trade.totalSetsBefore} → {trade.totalSets} sets.
        </span>
      )}
    </div>
  )
}

// What the user version says under the days, in place of the volume bars, the
// movement paths and the focus trade: how often each focus muscle comes round,
// and only the gaps they can do something about.
function UserSummary({ summary, donut }) {
  const [open, setOpen] = useStoredState('leon_split_muscles', false, [true, false])
  const raised = summary.focusTrade?.raised || []
  const flat = raised.filter((r) => r.sets <= r.setsBefore).map((r) => r.muscle)
  // One line per frequency, so three delts don't take three lines. The abs come
  // last in a day whatever the focus, so theirs doesn't say first.
  const lines = [false, true].flatMap((core) => {
    const some = raised.filter((r) => CORE_MUSCLES.includes(r.muscle) === core)
    const first = core ? '' : focusPicks(some.map((r) => r.muscle)).length > 1 ? ', taking turns to go first' : ', first in the day'
    return [...new Set(some.map((r) => r.sessions))].filter(Boolean).map((n) => ({
      who: focusNames(some.filter((r) => r.sessions === n).map((r) => r.muscle)).join(', '),
      what: `${n === 1 ? 'once' : `${n} times`} a week${first}`,
    }))
  })
  const missing = summary.volume.filter((v) => v.target != null && v.sets === 0)
  const unavailable = missing.filter((v) => !v.available).map((v) => v.muscle)
  const squeezed = missing.filter((v) => v.available).map((v) => v.muscle)
  const warnings = [
    flat.length > 0 && `No room to add sets for ${flat.join(', ')}. Pick fewer muscles or more days.`,
    unavailable.length > 0 && `No ${unavailable.join(' or ')} exercise for your equipment.`,
    squeezed.length > 0 && `No room for ${squeezed.join(', ')}. Add a day to fit ${squeezed.length === 1 ? 'it' : 'them'}.`,
  ].filter(Boolean)
  return (
    <div className="mb-6 text-[13px] leading-relaxed">
      {lines.map((l) => (
        <p key={l.who} className="text-text-secondary">
          <span className="font-medium text-text-primary">{l.who}</span>: {l.what}.
        </p>
      ))}
      {warnings.map((w) => <p key={w} className="text-amber-600 mt-1">{w}</p>)}
      {donut.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="w-full flex items-center justify-between min-h-11 mt-2 bg-transparent border-none cursor-pointer p-0 text-[13px] font-medium text-text-primary"
          >
            Muscles this week
            <ChevronDown className={`w-4 h-4 text-text-light transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
          {open && <div className="mt-3"><MuscleDonut items={donut} unitLabel="sets per week" /></div>}
        </>
      )}
    </div>
  )
}

function Preview({ head, base, program, onWeekdays, summary, history, edited, update, onSwap, onUndoEdits, name, setName, onCreate, client, person, short }) {
  const [exporting, setExporting] = useState(false)
  // The row whose swap panel is open — one at a time, as in the split editor.
  const [swapOpenFor, setSwapOpenFor] = useState(null)
  // The days open in the full editor. A set, not one at a time: comparing two
  // days while moving work between them is the point of editing a week.
  const [editing, setEditing] = useState(() => new Set())
  const toggleEditing = (id) =>
    setEditing((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  // The real plan rows behind the summary's, for the editor and the swap panel
  // to work on, and what the generator first put in each, to mark what's changed.
  const days = new Map(program.days.map((d) => [d.id, d]))
  const rows = new Map(program.days.flatMap((d) => d.exercises.map((e) => [e.id, e])))
  const proposed = new Map(base.days.flatMap((d) => d.exercises.map((e) => [e.id, e.exerciseId])))
  const cardCls = 'rounded-card bg-white border border-border p-6 sm:p-8'
  const weekSources = daySources(program.days, () => summary.perWeek)
  const trained = withSources(summary.volume.filter((v) => v.sets > 0), weekSources)
  const maxSets = Math.max(1, ...trained.map((v) => v.sets))
  // Two different reasons a planned muscle can end up with nothing, and they
  // deserve different sentences: the library has no movement for it at this
  // equipment level, or it simply didn't fit in the time available.
  // The same rows the bars below are drawn from, rolled up to the chart's twelve
  // groups — so the donut and the bars are one dataset drawn twice, already
  // normalised to a week by summarize.
  const weekDonut = withSources(donutRows(summary.volume), weekSources, { donut: true })
  const unavailable = summary.volume.filter((v) => v.target != null && v.sets === 0 && !v.available)
  const squeezed = summary.volume.filter((v) => v.target != null && v.sets === 0 && v.available)
  // Each day's superset labels (A1/A2), by day id.
  // Each workout once: a second turn isn't listed (lib/program.js shownDays).
  const listed = summary.days.slice(0, shownDays(program).length)
  const pairs = new Map(summary.days.map((d) => [d.id, supersetLabels(d.exercises)]))
  const numbers = new Map(summary.days.map((d) => [d.id, exerciseNumbers(d.exercises)]))

  return (
    <section className={cardCls}>
      <h2 {...head}>{client?.name ? `${client.name}'s split` : 'Your split'}</h2>
      {short ? (
        <>
          <p className="text-[13px] text-text-muted">
            {frequencyText(program)}
            {summary.focus.length ? ` · ${focusNames(summary.focus).join(' + ')} focus` : ''}
          </p>
          {summary.fromHistory && (
            <p className="text-[12px] text-text-light">
              Based on your last {summary.historySessions === 1 ? 'workout' : `${summary.historySessions} workouts`}.
            </p>
          )}
          <p className="text-[13px] text-text-secondary leading-relaxed mt-4 mb-5">
            {['Warm up first.', effortLine(program)].filter(Boolean).join(' ')}
          </p>
        </>
      ) : (
      <p className="text-[12px] text-text-light mb-6">
        {summary.shape ? `${summary.shape.name} · ` : ''}
        {summary.versions && !summary.repeats ? `${summary.versions} versions · ` : ''}
        {onWeekdays ? splitShapeLabel(onWeekdays) : summary.shapeLabel}
        {summary.focus.length ? ` · ${focusNames(summary.focus).join(' + ')} focus` : ''}
        {summary.fromHistory
          ? ` · volume and rep ranges taken from your last ${summary.historySessions} session${summary.historySessions !== 1 ? 's' : ''}`
          : ''}
      </p>
      )}

      {onWeekdays && <ComingWeeks program={onWeekdays} className="mb-6" />}

      {/* Days and rest days move by holding the ⋮⋮ grip (components/
          Sortable.jsx), as on the split page. On a fixed week the weekday
          follows the slot. */}
      <div className="rounded-box overflow-hidden border border-border divide-y divide-border mb-7">
        <SortableList ids={listed.map((d) => d.id)} onMove={(from, to) => update((p) => moveDayTo(p, from, to))}>
        {listed.map((d, i) => {
          // A user's empty rest day is one line: its Add cardio sits beside it.
          const restLine = short && d.kind === 'rest' && !d.exercises.length
          const lifts = d.exercises.filter((e) => e.kind !== 'cardio').length
          const editButton = (
            <button
              type="button"
              onClick={() => toggleEditing(d.id)}
              className={`inline-flex items-center gap-1.5 min-h-8 bg-transparent border-none cursor-pointer p-0 text-[12px] text-text-muted hover:text-text-primary transition-colors ${restLine ? 'ml-auto -my-1.5' : 'mt-1'}`}
            >
              {d.kind === 'rest' && !d.exercises.length ? (
                <><Plus className="w-3.5 h-3.5" /> Add cardio</>
              ) : (
                <><Pencil className="w-3.5 h-3.5" /> Edit day</>
              )}
            </button>
          )
          return (
          <SortableItem key={d.id} id={d.id} className="px-3 py-3 bg-white">
            <div className="flex items-start gap-3">
              {d.kind === 'rest' ? (
                <Moon className="w-3.5 h-3.5 text-text-light shrink-0 mt-0.5" />
              ) : (
                <Dumbbell className="w-3.5 h-3.5 text-text-light shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2 flex-wrap pr-7">
                  <span className="text-[13px] font-medium text-text-primary break-words">
                    {d.weekday || (!onWeekdays ? `Day ${i + 1}` : d.kind === 'rest' ? 'Rest' : `Workout ${listed.slice(0, i + 1).filter((x) => x.kind !== 'rest').length}`)}
                  </span>
                  {d.kind !== 'rest' && <span className="text-[12px] text-text-secondary break-words">{d.name}</span>}
                  {restLine && <span className="text-[12px] text-text-light">Rest</span>}
                  {restLine && !editing.has(d.id) && editButton}
                  {short && d.kind !== 'rest' && (
                    <span className="text-[11px] text-text-light ml-auto shrink-0">{lifts} exercise{lifts === 1 ? '' : 's'}</span>
                  )}
                  {!short && d.kind !== 'rest' && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-text-light ml-auto shrink-0">
                      <span className={`w-1.5 h-1.5 rounded-full ${LOAD_DOT[d.load.level]}`} />
                      {d.sets} sets{d.coreSets > 0 ? ` + ${d.coreSets} abs` : ''} · {d.load.label.toLowerCase()}
                    </span>
                  )}
                </div>
                {d.kind === 'rest' && !restLine && (!onWeekdays || d.exercises.length > 0) && (
                  <p className="text-[11px] text-text-light mt-0.5">{onWeekdays ? 'Optional cardio' : d.exercises.length ? 'Rest · optional cardio' : 'Rest'}</p>
                )}
                  {/* What this day is FOR, at a glance. The exercise list below
                      says what you will do; this says what it adds up to — which
                      is the question a day name like "Lower A" only half
                      answers. */}
                  {!short && d.kind !== 'rest' && d.donut?.length > 0 && (
                    <div className="mt-2">
                      <MuscleDonut items={withSources(d.donut, daySources([days.get(d.id)]), { donut: true })} unitLabel="sets" compact />
                    </div>
                  )}
                  {!editing.has(d.id) && (
                  <>
                  {d.exercises.length > 0 && (
                  <ul className={`mt-2 list-none p-0 m-0 ${short ? 'space-y-2' : 'space-y-1'}`}>
                    {d.exercises.map((e) => {
                      const row = rows.get(e.id)
                      const added = !proposed.has(e.id)
                      const changed = added || proposed.get(e.id) !== row?.exerciseId
                      // What the small caps line says: the path a committed
                      // row fills, so the shape of the day is readable even
                      // when every line names a machine (an open row already
                      // says its path as its name), and whether it's still the
                      // generator's pick.
                      const tag = [
                        !short && e.pattern && !e.open && e.pattern.replace(/-/g, ' '),
                        changed && (added ? 'added' : proposed.get(e.id) ? 'swapped' : 'chosen'),
                      ].filter(Boolean).join(' · ')
                      return (
                        <li key={e.id} className={short ? 'text-[13px]' : 'text-[12px]'}>
                          <div className="flex items-baseline gap-2">
                            {/* In the day's icon column, so the names keep their width. */}
                            {numbers.get(d.id).size > 0 && (
                              <span className="shrink-0 w-4 -ml-6 text-text-light tabular-nums">
                                {numbers.get(d.id).has(e.id) && `${numbers.get(d.id).get(e.id)}.`}
                              </span>
                            )}
                            {/* A1/A2: movements paired by hand in Edit day —
                                the same badge the split page shows. */}
                            {pairs.get(d.id)?.get(e.id) && (
                              <span className="rounded-full shrink-0 text-[9px] font-semibold text-cream bg-text-primary px-1 py-0.5">
                                {pairs.get(d.id).get(e.id).label}
                              </span>
                            )}
                            <span className="text-text-secondary break-words min-w-0">
                              {e.name}
                              {tag && (
                                <span className={`block text-[10px] uppercase tracking-wider ${changed ? 'text-text-secondary' : 'text-text-light'}`}>
                                  {tag}
                                </span>
                              )}
                              {/* The effort target, on its own line — "1–2 RIR,
                                  last set to failure" is too long to share the
                                  narrow sets column on a phone. */}
                              {short && e.kind !== 'cardio' && (
                                <span className="block text-[12px] text-text-light tabular-nums">
                                  {setsText(e)}
                                  {e.rirTarget?.lastSetFailure && <span className="block">Last set: as many as you can</span>}
                                </span>
                              )}
                              {!short && (rirLabel(e.rirTarget) || warmupLabel(e)) && (
                                <span className={`block text-[11px] ${e.rirTarget?.lastSetFailure ? 'text-text-secondary' : 'text-text-light'}`}>
                                  {[warmupLabel(e), rirLabel(e.rirTarget)].filter(Boolean).join(' · ')}
                                </span>
                              )}
                              {/* A cardio row's settings and the other half of
                                  its target — "5 km/h, 10% incline · about
                                  185 cal" — under its name, like the effort
                                  line under a lift. */}
                              {e.cardio && (
                                <span className="block text-[11px] text-text-light">
                                  {[cardioSettingsText(e.cardio, person.unit), cardioCounterpartText(e.cardio, person.weightKg)].filter(Boolean).join(' · ')}
                                </span>
                              )}
                            </span>
                            <span className="text-text-light shrink-0 ml-auto tabular-nums">
                              {e.kind === 'cardio'
                                ? e.cardio ? cardioTargetText(e.cardio.target) : null
                                : !short && `${e.sets} × ${e.repRange?.low ?? ''}–${e.repRange?.high ?? ''}`}
                            </span>
                            {/* A full-size tap target that takes up only a line
                                of height: the negative margins hand the rest
                                back to the row. */}
                            {row && (
                              <button
                                type="button"
                                onClick={() => setSwapOpenFor(swapOpenFor === e.id ? null : e.id)}
                                aria-label={e.open ? `Choose a movement for ${e.name}` : `Swap ${e.name}`}
                                aria-pressed={swapOpenFor === e.id}
                                title={e.open ? 'Choose a movement' : 'Swap for a similar movement'}
                                className={`shrink-0 self-start w-8 h-8 -my-[7px] inline-flex items-center justify-center bg-transparent border-none cursor-pointer p-0 transition-colors ${
                                  swapOpenFor === e.id ? 'text-text-primary' : 'text-text-light hover:text-text-primary'
                                }`}
                              >
                                <Repeat className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {/* Out over the day's icon column (w-3.5 + gap-3): on
                              a phone the list needs every pixel it can get. */}
                          {swapOpenFor === e.id && row && (
                            <div className="mt-2 mb-2 -ml-[26px]">
                              <SlotSwapPanel
                                planned={row}
                                program={program}
                                dayId={d.id}
                                sessions={history}
                                initialLimit={5}
                                onPick={(o) => {
                                  onSwap(d.id, e.id, o)
                                  setSwapOpenFor(null)
                                }}
                                onCancel={() => setSwapOpenFor(null)}
                              />
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                  )}
                  {!restLine && editButton}
                  </>
                  )}
              </div>
            </div>
            {/* In the row's corner rather than a column of its own: on a phone
                the exercise lines below need every pixel of the width. */}
            <div className="absolute top-1.5 right-1">
              <DragHandle label={`Move ${d.kind === 'rest' ? 'this rest day' : d.name || 'this day'}`} />
            </div>
            {/* The split editor's own day editor, on the draft: add, remove,
                reorder, sets and reps, supersets, notes. Everything above and
                below — this day's sets and donut, the week's volume and paths —
                is measured from the same draft, so it moves as you type. Full
                width of the card: the inputs need it on a phone. Notes stay on
                their rows until Create, and "Learn more" is left out — leaving
                the page would lose the split. */}
            {editing.has(d.id) && days.get(d.id) && (
              <div className="mt-3">
                {d.kind !== 'rest' && (
                  <>
                    <label className="block text-[10px] uppercase tracking-wider text-text-light mb-1" htmlFor={`day-name-${d.id}`}>
                      Day name
                    </label>
                    <input
                      id={`day-name-${d.id}`}
                      value={days.get(d.id).name}
                      onChange={(ev) => update((p) => setDayName(p, d.id, ev.target.value))}
                      className="rounded-xl w-full bg-cream border border-border px-3 py-2 text-text-primary text-[14px] outline-none focus:border-text-primary transition-colors mb-3"
                    />
                  </>
                )}
                <DayEditor
                  program={program}
                  day={days.get(d.id)}
                  update={update}
                  notes="row"
                  sessions={history}
                  onSubstitute={onSwap}
                  learnMore={false}
                  unit={person.unit}
                  weightKg={person.weightKg}
                  cardioOnly={d.kind === 'rest'}
                  forSomeoneElse={!!client}
                />
                <button
                  type="button"
                  onClick={() => toggleEditing(d.id)}
                  className="inline-flex items-center gap-1.5 min-h-8 mt-2 bg-transparent border-none cursor-pointer p-0 text-[12px] text-text-muted hover:text-text-primary transition-colors"
                >
                  <Check className="w-3.5 h-3.5" /> Done
                </button>
              </div>
            )}
          </SortableItem>
          )
        })}
        </SortableList>
      </div>

      {/* Edits are the user's, on a proposal still being shaped by the answers
          on the other cards — said once, beside the way back. */}
      {edited && (
        <div className="flex items-start gap-3 -mt-4 mb-7">
          <p className="min-w-0 flex-1 text-[12px] text-text-light leading-relaxed">
            Edited. Changing an answer shows a new week; change it back to get your edits.
          </p>
          <button
            type="button"
            onClick={onUndoEdits}
            className="shrink-0 inline-flex items-center gap-1 min-h-8 -mt-1.5 bg-transparent border-none cursor-pointer p-0 text-[12px] text-text-muted hover:text-text-primary transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" /> Undo all edits
          </button>
        </div>
      )}

      {short ? <UserSummary summary={summary} donut={weekDonut} /> : (
      <>
      {/* The week as one picture, before the per-muscle detail below it. A
          rotation whose cycle is not 7 days long is an AVERAGE, and it says so:
          the volume landmarks are all weekly, so weekly is the only form that
          can be graded — but an averaged number must never read as a literal
          one. */}
      {weekDonut.length > 0 && (
        <>
          <p className="text-[11px] uppercase tracking-wider text-text-light mb-3">
            {summary.schedule === 'weekly' ? 'Every week' : summary.repeats ? 'Average week' : `Average week · ${summary.cycleLength}-day rotation`}
          </p>
          <div className="mb-7">
            <MuscleDonut items={weekDonut} unitLabel="sets per week" />
          </div>
        </>
      )}

      {/* Weekly volume per muscle, graded on the same curve the dashboard uses.
          Everything the week produces is listed, including what the compounds
          pick up along the way — a plan that only reports what it aimed at is
          hiding half of what it did. */}
      <p className="text-[11px] uppercase tracking-wider text-text-light mb-3">Weekly volume</p>
      {/* Label and numbers on one line, bar underneath — a fixed label column
          plus a fixed number column leaves a 320px screen no room at all for
          the bar between them. */}
      <div className="space-y-2 mb-3">
        {trained.map((v) => (
          <div key={v.muscle}>
            <SourceRow sources={v.sources} label={`${v.muscle}, ${v.sets} sets`}>
              {(arrow) => (
                <>
                  <div className="flex items-baseline gap-2">
                    <span className={`text-[12px] truncate min-w-0 ${v.focus ? 'text-text-primary font-medium' : 'text-text-secondary'}`}>
                      {v.muscle}
                      {v.focus && <span className="text-text-light font-normal"> · focus</span>}
                      {arrow}
                    </span>
                    <span className="text-[11px] text-text-light shrink-0 ml-auto tabular-nums">
                      {v.sets} set{v.sets === 1 ? '' : 's'} · {v.sessions}×
                    </span>
                  </div>
                  <span className="block h-1.5 bg-border mt-1">
                    <span className={`block h-full ${TIER_BAR[v.status] || 'bg-green-500'}`} style={{ width: `${(100 * v.sets) / maxSets}%` }} />
                  </span>
                </>
              )}
            </SourceRow>
          </div>
        ))}
      </div>
      {/* What the week trains is one question; HOW it trains it is another, and
          the bars above cannot answer the second. A chest number that adds up
          entirely out of flat presses is a week with no incline path in it —
          which reads as fine on the muscle chart and is not fine. */}
      {summary.patterns?.length > 0 && (
        <>
          <p className="text-[11px] uppercase tracking-wider text-text-light mb-2 mt-6">Movement paths</p>
          <ul className="flex flex-wrap gap-x-3 gap-y-1 list-none p-0 m-0 mb-3">
            {summary.patterns.map((pt) => (
              <li key={pt.id} className="text-[12px] text-text-secondary">
                {pt.label}
                <span className="text-text-light tabular-nums"> {pt.sets}</span>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-text-light mb-6 leading-relaxed">Weekly sets per movement path.</p>
        </>
      )}

      {/* What bringing a muscle up did, measured against the same week built
          without it — the macro tool's trade, for muscles: what it gained, who
          paid, and the week's total, which stays put. */}
      {summary.focusTrade && <FocusTrade trade={summary.focusTrade} />}

      {/* Asked for a muscle to be brought up and the shape couldn't do it. Said
          here, beside the volume it did get, rather than left for the reader to
          work out by counting the day cards. */}
      {summary.focusShortfall?.length > 0 && (
        <p className="text-[12px] text-amber-600 mb-3 leading-relaxed">
          {summary.focusShortfall.map((f) => (
            <span key={f.muscle} className="block">
              {f.muscle} stays at {f.sessions} session{f.sessions === 1 ? '' : 's'} a week
              {f.reason === 'days'
                ? ` — you train ${summary.daysPerWeek} days.`
                : f.reason === 'room'
                ? ' — the other days are full.'
                : ' — no other day in this split trains that half of the body. It still leads on the days it has.'}
            </span>
          ))}
        </p>
      )}

      <p className="text-[11px] text-text-light mb-6 leading-relaxed">
        Green is a productive dose; amber is too little or too much.
        {unavailable.length > 0 && (
          <>
            {' '}
            <span className="text-amber-600">
              The library has no {unavailable.map((m) => m.muscle.toLowerCase()).join(' or ')} movement for the
              equipment you picked, so there&apos;s none in the split.
            </span>
          </>
        )}
        {squeezed.length > 0 && (
          <>
            {' '}
            <span className="text-amber-600">
              {squeezed.map((m) => m.muscle).join(', ')} didn&apos;t make the cut — another training day would
              make room for {squeezed.length === 1 ? 'it' : 'them'}.
            </span>
          </>
        )}
      </p>
      </>
      )}

      <label className="block text-[11px] uppercase tracking-wider text-text-light mb-1.5" htmlFor="gen-name">
        Name
      </label>
      <input
        id="gen-name"
        value={name}
        placeholder={summary.focus.length ? `${focusNames(summary.focus).slice(0, 2).join(' + ')} focus` : `${summary.daysPerWeek}-day split`}
        onChange={(e) => setName(e.target.value.slice(0, 60))}
        className="rounded-xl w-full bg-cream border border-border px-3 py-2 text-text-primary text-[14px] outline-none focus:border-text-primary transition-colors mb-5"
      />

      <button
        onClick={onCreate}
        className="rounded-full w-full inline-flex items-center justify-center gap-2 bg-text-primary text-cream font-medium py-3 border-none cursor-pointer text-[14px] hover:bg-accent-hover transition-colors"
      >
        <Wand2 className="w-4 h-4" /> {client ? `Save to ${client.name || 'this client'}` : 'Create this split'}
      </button>
      {/* The proposal exports as it stands, name and all — no need to save a
          split just to send it to someone. */}
      <button
        onClick={() => setExporting(true)}
        className="rounded-full w-full inline-flex items-center justify-center gap-2 bg-white text-text-muted hover:text-text-primary font-medium py-2.5 mt-2 border border-border hover:border-border-hover cursor-pointer text-[13px] transition-colors"
      >
        <FileOutput className="w-4 h-4" /> Export as text or Excel
      </button>
      <p className="text-[11px] text-text-light mt-3 leading-relaxed">
        {short
          ? 'You can change everything later.'
          : `Nothing is saved until you tap ${client ? 'Save' : 'Create'}, and everything stays editable afterwards.`}
      </p>
      {exporting && (
        <ExportModal
          program={name.trim() ? setProgramName(onWeekdays || program, name.trim()) : onWeekdays || program}
          client={client}
          onClose={() => setExporting(false)}
        />
      )}
    </section>
  )
}
