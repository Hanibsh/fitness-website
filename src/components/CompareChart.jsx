import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import ExerciseSelect from './ExerciseSelect'
import GlideSwitch from './GlideSwitch'
import CompareLines, { MAX_LINES, Swatch } from './CompareLines'
import CompareSplit, { SplitList } from './CompareSplit'
import { compareLines, compareStoreKey, mainLift } from '../lib/progress'
import { comparableSplits } from '../lib/splitStats'
import { useStoredState } from '../lib/useStoredState'

// Any of the Progress lines on one chart: a lift's est. 1RM next to bodyweight,
// calories next to body fat. Chips pick the lines; the rows under the chart
// read them out (latest, or on the pointed-at date) and select a line on a tap.
//
// Two ways to draw mixed units, remembered on this device:
//   One graph  every line on one plot, each on its own scale. Hover a line for
//              its bubble; click it to keep it, which puts its real numbers on
//              the axis. Never two axes at once: they'd invent a connection.
//   Stacked    a strip per unit, one shared crosshair.
// Lines that all share a unit get one normal axis either way (lib/progress.js
// compareLines).
//
// Up to eight lines, in the chart-series colours every theme re-picks
// (index.css --color-series-*, drawn by CompareLines). A line keeps its colour
// until it's switched off, so removing one never repaints the others. The picks
// are remembered on this device, under `storeKey` (lib/progress.js
// compareStoreKey).
//
// Every body, food and time line has a chip, logged or not: one with nothing logged
// is greyed and, tapped, says where it gets logged — so nobody wonders why
// body fat isn't there.
//
// "+ Split" swaps all of it for one split's lifts over the time it was run
// (CompareSplit); its X brings these lines back as they were.

const MODES = [{ value: 'one', label: 'One graph' }, { value: 'stacked', label: 'Stacked' }]
const MODE_KEY = 'leon_progress_compare_mode'

// Where a line nobody has logged yet comes from — yours, or a client's.
const WHERE = {
  self: {
    bw: 'Log a weigh-in in the Bodyweight card on your dashboard.',
    food: 'Add it under Food in the Bodyweight card on your dashboard.',
    time: 'Tick off sets as you train to measure it.',
  },
  client: {
    bw: 'They log weigh-ins on their dashboard.',
    food: 'They add it in their weekly check-in or on their dashboard.',
    time: 'Measured when they tick off sets as they train.',
  },
}
const TIME_LINES = ['hours', 'length', 'rest']
const LEAN_HINT = 'Needs body fat and a weigh-in in the same week.'

const TEXT_CHIP = 'px-2 py-1 text-[12px] bg-transparent border border-transparent text-text-muted underline underline-offset-2 hover:text-text-primary cursor-pointer transition-colors'
const ADD_CHIP = 'inline-flex items-center gap-1 px-2.5 py-1 text-[12px] bg-cream border border-dashed border-border text-text-muted hover:text-text-primary cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const liftId = (name) => `lift:${name}`

// One entry per colour slot: an id or null. null = never picked here.
function readPicks(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key))
    if (!Array.isArray(v)) return null
    return Array.from({ length: MAX_LINES }, (_, i) => (typeof v[i] === 'string' ? v[i] : null))
  } catch {
    return null
  }
}

function readMode() {
  try {
    return localStorage.getItem(MODE_KEY) === 'stacked' ? 'stacked' : 'one'
  } catch {
    return 'one'
  }
}

// `metrics`: the body, food and time lines, [{ id, label, unit, points, ever }] for
// the chosen range — `ever`: logged at all, in or out of it. `lifts`: logged
// lift names, the picker's order; `idle`: those with nothing in this range. `liftSeries(name)`: that lift's est. 1RM
// points. `forClient`: a coach looking at a client (the hints say "they").
//
// `log`: { sessions, bodyweight, weekly, programs, activeId }, whose splits
// "+ Split" offers. No splits with logged lifts, no chip. `openSplitId`: open
// that split, all its lifts, and scroll to it, then call `onSplitOpened`.
export default function CompareChart({ storeKey = compareStoreKey(), ...props }) {
  // Another client's page reuses this chart: their own picks, not the last one's.
  return <Compare key={storeKey} storeKey={storeKey} {...props} />
}

const NONE = []

function Compare({ metrics, lifts, idle = [], liftSeries, unit, log = {}, storeKey, forClient = false, openSplitId = null, onSplitOpened }) {
  const [stored, setStored] = useState(() => readPicks(storeKey))
  const [adding, setAdding] = useState(null) // 'lift' | 'split': the open picker
  const [mode, setMode] = useState(readMode)
  const [hint, setHint] = useState(null) // the id of a greyed chip that was tapped

  // The split on show: { open, id, day, muscle, measure }, kept after it's
  // closed so opening it again finds the same day and muscle.
  const { sessions = NONE, bodyweight = NONE, weekly = NONE, programs = NONE, activeId = null } = log
  const [split, setSplit] = useStoredState(`${storeKey}:split`, null)
  const splits = useMemo(() => comparableSplits(sessions, programs, activeId), [sessions, programs, activeId])
  const run = (split?.open && splits.find((s) => s.program.id === split.id)) || null
  function openSplit(id) {
    setAdding(null)
    setSplit({ day: null, muscle: null, ...(split?.id === id ? split : {}), measure: split?.measure || 'e1rm', id, open: true })
  }

  // Asked for from outside. The splits can load after the page does.
  const box = useRef(null)
  const asked = !!openSplitId && splits.some((s) => s.program.id === openSplitId)
  useEffect(() => {
    if (!asked) return
    setSplit({ day: null, muscle: null, measure: 'e1rm', id: openSplitId, open: true })
    box.current?.scrollIntoView({ block: 'start' })
    onSplitOpened?.()
  }, [asked]) // eslint-disable-line react-hooks/exhaustive-deps

  const known = useMemo(
    () => new Map([...metrics.map((m) => [m.id, m]), ...lifts.map((n) => [liftId(n), { id: liftId(n), label: n, unit, lift: n }])]),
    [metrics, lifts, unit]
  )

  // The picks, one per colour slot. Anything this person hasn't logged drops
  // out (a coach moving between clients); if that leaves nothing, the
  // defaults — the main lift, bodyweight, calories and protein, else the next
  // lines with data.
  // Switching every line off is respected.
  const slots = useMemo(() => {
    const logged = (id) => !!id && known.has(id) && known.get(id).ever !== false
    const valid = (stored || []).map((id) => (logged(id) ? id : null))
    if (stored && (stored.every((id) => id === null) || valid.some(Boolean))) return valid
    const main = mainLift(lifts)
    const defaults = [main && liftId(main), 'bw', 'cal', 'protein', 'fat', 'lean', 'carbs', 'fatIntake'].filter(logged).slice(0, 4)
    return Array.from({ length: MAX_LINES }, (_, i) => defaults[i] || null)
  }, [stored, known, lifts])

  const picked = useMemo(
    () => slots.map((id, slot) => id && { ...known.get(id), slot }).filter(Boolean).map((p) => (p.lift ? { ...p, measure: 'est. 1RM' } : p)),
    [slots, known]
  )
  const chart = useMemo(
    () => compareLines(picked.map((p) => ({ ...p, points: p.lift ? liftSeries(p.lift) : p.points })), { overlay: mode === 'one' }),
    [picked, liftSeries, mode]
  )

  const full = picked.length >= MAX_LINES
  const unpickedLifts = lifts.filter((n) => !slots.includes(liftId(n)))

  function store(next) {
    setStored(next)
    try {
      localStorage.setItem(storeKey, JSON.stringify(next))
    } catch {
      // no storage — the picks just aren't remembered
    }
  }

  function toggle(id) {
    const next = [...slots]
    const at = next.indexOf(id)
    if (at !== -1) next[at] = null
    else {
      const free = next.indexOf(null)
      if (free === -1) return
      next[free] = id
    }
    store(next)
  }

  // Every body, food and time line that's logged, beside the lifts already picked.
  const missing = metrics.filter((m) => m.ever !== false && !slots.includes(m.id))
  function addAll() {
    const next = [...slots]
    for (const m of missing) {
      const free = next.indexOf(null)
      if (free !== -1) next[free] = m.id
    }
    store(next)
  }

  function changeMode(m) {
    setMode(m)
    try {
      localStorage.setItem(MODE_KEY, m)
    } catch {
      // no storage — back to One graph next time
    }
  }

  const chips = [...picked.filter((p) => p.lift), ...metrics]

  const header = (
    <div className="flex items-center justify-between gap-3 mb-3">
      <h3 className="text-[11px] font-medium uppercase tracking-wider text-text-light">Compare</h3>
      <GlideSwitch options={MODES} value={mode} onChange={changeMode} label="Compare layout" itemClass="px-2.5 py-1 text-[11px]" />
    </div>
  )

  if (run) {
    return (
      <div ref={box} className="scroll-mt-20">
        {header}
        <CompareSplit
          key={run.program.id}
          run={run}
          splits={splits}
          view={split}
          onView={(patch) => setSplit({ ...split, ...patch })}
          onPick={openSplit}
          onClose={() => setSplit({ ...split, open: false })}
          bodyweight={bodyweight}
          weekly={weekly}
          unit={unit}
          overlay={mode === 'one'}
        />
      </div>
    )
  }

  return (
    <div ref={box} className="scroll-mt-20">
      {header}

      <div className="flex flex-wrap gap-1.5 mb-3">
        {chips.map((c) => {
          const slot = slots.indexOf(c.id)
          const on = slot !== -1
          if (c.ever === false) {
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setHint((h) => (h === c.id ? null : c.id))}
                aria-expanded={hint === c.id}
                className="inline-flex items-center max-w-full px-2.5 py-1 text-[12px] bg-transparent border border-dashed border-border text-text-light cursor-pointer transition-colors hover:text-text-muted"
              >
                <span className="truncate">{c.label}</span>
              </button>
            )
          }
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => toggle(c.id)}
              disabled={!on && full}
              aria-pressed={on}
              className={`inline-flex items-center gap-1.5 max-w-full px-2.5 py-1 text-[12px] border cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                on ? 'bg-white border-text-primary text-text-primary' : 'bg-cream border-border text-text-muted hover:text-text-primary'
              }`}
            >
              {on && <Swatch slot={slot} />}
              <span className="truncate">{c.label}</span>
            </button>
          )
        })}
        {lifts.length > 0 && (
          <button
            type="button"
            onClick={() => setAdding((a) => (a === 'lift' ? null : 'lift'))}
            disabled={full || !unpickedLifts.length}
            aria-expanded={adding === 'lift'}
            className={ADD_CHIP}
          >
            <Plus className="w-3 h-3" /> Lift
          </button>
        )}
        {splits.length > 0 && (
          <button
            type="button"
            onClick={() => (splits.length === 1 ? openSplit(splits[0].program.id) : setAdding((a) => (a === 'split' ? null : 'split')))}
            aria-expanded={splits.length > 1 ? adding === 'split' : undefined}
            className={ADD_CHIP}
          >
            <Plus className="w-3 h-3" /> Split
          </button>
        )}
        {missing.length > 0 && !full && (
          <button type="button" onClick={addAll} className={TEXT_CHIP}>All</button>
        )}
        {picked.length > 0 && (
          <button type="button" onClick={() => store(Array(MAX_LINES).fill(null))} className={TEXT_CHIP}>Clear</button>
        )}
      </div>
      {adding === 'split' && <SplitList splits={splits} onPick={openSplit} />}
      {adding === 'lift' && !full && (
        <ExerciseSelect
          value=""
          options={unpickedLifts}
          idle={idle}
          onChange={(name) => {
            toggle(liftId(name))
            setAdding(null)
          }}
          placeholder="Pick a lift"
          ariaLabel="Lift to compare"
          className="w-full mb-3"
        />
      )}
      {full && <p className="text-[11px] text-text-light -mt-1.5 mb-3">Up to {MAX_LINES} lines.</p>}
      {hint && known.get(hint)?.ever === false && (
        <p className="text-[12px] text-text-muted -mt-1 mb-3">
          <span className="font-medium text-text-primary">{known.get(hint).label}:</span> nothing logged yet.{' '}
          {hint === 'lean' ? LEAN_HINT : WHERE[forClient ? 'client' : 'self'][hint === 'bw' ? 'bw' : TIME_LINES.includes(hint) ? 'time' : 'food']}
        </p>
      )}

      <CompareLines picked={picked} chart={chart} />
    </div>
  )
}
