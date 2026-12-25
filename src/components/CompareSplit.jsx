import { useMemo, useState } from 'react'
import { ChevronDown, X } from 'lucide-react'
import GlideSwitch from './GlideSwitch'
import CompareLines, { MAX_LINES, Swatch } from './CompareLines'
import { compareLines } from '../lib/progress'
import { splitLifts, spanLabel, splitSummaryLine } from '../lib/splitStats'
import { buildSeries, lateralityHistory, metricById, LATERALITY_LABELS } from '../lib/workoutStats'
import { bodyMetrics } from '../lib/useProgressLines'

// Compare, for one split: the lifts done on it — all of them, one day's, one
// muscle group's, or both at once — as est. 1RM or volume, over the time it was
// run. The page's range doesn't apply.
//
// Every lift is drawn on its own scale (compareLines `perLine`): they share a
// unit, but a lateral raise next to a squat would be a flat line.
//
// Another day or muscle starts from its most-trained lifts again; body and food
// lines you added stay.

const MEASURES = [{ value: 'e1rm', label: 'Est. 1RM' }, { value: 'volume', label: 'Volume' }]
const MEASURE_WORDS = { e1rm: 'est. 1RM', volume: 'volume' }
// A whole split can hold thirty lifts; the ones past the first screenful wait
// behind a tap, so a phone still shows the graph.
const CHIPS_SHOWN = MAX_LINES
const DAY = 86400000

const CHIP = 'rounded-full inline-flex items-center gap-1.5 max-w-full px-2.5 py-1 text-[12px] border cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const CHIP_ON = 'bg-white border-text-primary text-text-primary'
const CHIP_OFF = 'bg-cream border-border text-text-muted hover:text-text-primary'
const TEXT_CHIP = 'rounded-full px-2 py-1 text-[12px] bg-transparent border border-transparent text-text-muted underline underline-offset-2 hover:text-text-primary cursor-pointer transition-colors'

const startOfDay = (ts) => new Date(ts).setHours(0, 0, 0, 0)

// The splits to pick from (splitStats comparableSplits).
export function SplitList({ splits, current = null, onPick }) {
  return (
    <ul aria-label="Splits" className="rounded-box list-none m-0 mb-3 p-0 border border-border divide-y divide-border max-h-64 overflow-y-auto">
      {splits.map(({ program, sessions, ongoing }) => (
        <li key={program.id}>
          <button
            type="button"
            onClick={() => onPick(program.id)}
            aria-pressed={program.id === current}
            className={`block w-full px-3 py-2.5 text-left border-none cursor-pointer transition-colors ${program.id === current ? 'bg-cream' : 'bg-white hover:bg-cream'}`}
          >
            <span className="block text-[13px] text-text-primary truncate">{program.name || 'Split'}</span>
            <span className="block text-[11px] text-text-muted">{splitSummaryLine(sessions, { ongoing })}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

// One row of choices, "All" first. Nothing to choose, no row.
function Choices({ label, options, value, onChange }) {
  if (options.length < 2) return null
  return (
    <div role="group" aria-label={label} className="flex items-baseline gap-2 mb-2">
      <span className="shrink-0 w-11 text-[11px] text-text-light">{label}</span>
      <div className="flex flex-wrap gap-1.5 min-w-0">
        {[{ value: null, label: 'All' }, ...options].map((o) => (
          <button key={o.value ?? 'all'} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} className={`${CHIP} ${o.value === value ? CHIP_ON : CHIP_OFF}`}>
            <span className="truncate">{o.label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

// The most-trained lifts with a line to draw, then the body lines already on:
// one id per colour slot. One-off lifts only when there's nothing else.
function startingSlots(lines, bodyIds) {
  const repeated = lines.filter((l) => l.points.length > 1)
  const ids = (repeated.length ? repeated : lines).slice(0, MAX_LINES - bodyIds.length).map((l) => l.id)
  return Array.from({ length: MAX_LINES }, (_, i) => [...ids, ...bodyIds][i] || null)
}

// `run`: the split on show, one of `splits`. `view`: { day, muscle, measure,
// picks }, changed through `onView` and remembered by CompareChart. `picks`: the
// lines switched on by hand, { filter, slots }, for one day and muscle. `overlay`: one graph, or a strip per line.
export default function CompareSplit({ run, splits, view, onView, onPick, onClose, bodyweight, weekly, unit, overlay }) {
  const [switching, setSwitching] = useState(false)
  const [allChips, setAllChips] = useState(false)
  const { program, ongoing, first, last } = run
  const now = useMemo(() => Date.now(), [])
  const span = useMemo(() => ({ from: first, to: ongoing ? Math.max(now, last) : last }), [first, last, ongoing, now])
  const measure = view.measure === 'volume' ? 'volume' : 'e1rm'

  const found = useMemo(() => splitLifts(program, run.sessions, { dayId: view.day, muscle: view.muscle }), [program, run.sessions, view.day, view.muscle])
  const lifts = useMemo(
    () =>
      found.lifts
        .map((l) => {
          const target = { id: l.id, name: l.name }
          // Strength follows the type of set done last, and says so when there
          // are both; volume adds them up.
          const { logged, latest } = lateralityHistory(found.sessions, target)
          const oneType = measure === 'e1rm'
          return {
            id: `lift:${l.key}`,
            label: oneType && logged.length > 1 ? `${l.name} (${LATERALITY_LABELS[latest].toLowerCase()})` : l.name,
            unit,
            measure: MEASURE_WORDS[measure],
            points: buildSeries(found.sessions, target, metricById(measure), 'all', unit, false, oneType ? latest : null),
          }
        })
        .filter((l) => l.points.length),
    [found, measure, unit]
  )
  const body = useMemo(
    () => bodyMetrics({ bodyweight, weekly, unit, from: startOfDay(span.from), to: startOfDay(span.to) + DAY - 1 }).filter((m) => m.ever),
    [bodyweight, weekly, unit, span]
  )
  const known = useMemo(() => new Map([...lifts, ...body].map((l) => [l.id, l])), [lifts, body])

  const filter = `${found.dayId}|${found.muscle}`
  // Another day or muscle starts over with its own lifts; body lines stay on.
  const stored = useMemo(() => {
    const slots = Array.isArray(view.picks?.slots) ? view.picks.slots : []
    if (slots.length === MAX_LINES && view.picks.filter === filter) return slots
    return startingSlots(lifts, slots.filter((id) => id && body.some((m) => m.id === id)))
  }, [view.picks, filter, lifts, body])
  // A lift with no number for this measure steps aside until it has one.
  const slots = useMemo(() => stored.map((id) => (known.has(id) ? id : null)), [stored, known])
  const setSlots = (next) => onView({ picks: { filter, slots: next } })
  const show = (patch) => {
    setAllChips(false)
    onView(patch)
  }

  const picked = useMemo(() => slots.map((id, slot) => id && { ...known.get(id), slot }).filter(Boolean), [slots, known])
  const chart = useMemo(() => compareLines(picked, { overlay, perLine: true }), [picked, overlay])

  const full = picked.length >= MAX_LINES
  function toggle(id) {
    const next = [...slots]
    const at = next.indexOf(id)
    const free = next.indexOf(null)
    if (at !== -1) next[at] = null
    else if (free !== -1) next[free] = id
    setSlots(next)
  }

  const shownLifts = allChips ? lifts : lifts.filter((l, i) => i < CHIPS_SHOWN || slots.includes(l.id))
  const hidden = lifts.length - shownLifts.length
  const canFold = allChips && lifts.some((l, i) => i >= CHIPS_SHOWN && !slots.includes(l.id))
  const title = (
    <span className="min-w-0 text-left">
      <span className="block text-[14px] font-medium text-text-primary truncate">{program.name || 'Split'}</span>
      <span className="block text-[12px] text-text-muted">{spanLabel(run)}</span>
    </span>
  )

  return (
    <>
      <div className="flex items-center justify-between gap-3 mb-3">
        {splits.length > 1 ? (
          <button
            type="button"
            onClick={() => setSwitching((v) => !v)}
            aria-expanded={switching}
            className="inline-flex items-center gap-2 min-w-0 p-0 bg-transparent border-none cursor-pointer text-text-muted hover:text-text-primary transition-colors"
          >
            {title}
            <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${switching ? 'rotate-180' : ''}`} />
          </button>
        ) : (
          title
        )}
        <button type="button" onClick={onClose} aria-label="Close split" className="shrink-0 inline-flex items-center justify-center w-11 h-11 -mr-3 bg-transparent border-none cursor-pointer text-text-muted hover:text-text-primary transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>
      {switching && (
        <SplitList
          splits={splits}
          current={program.id}
          onPick={(id) => {
            setSwitching(false)
            onPick(id)
          }}
        />
      )}

      <Choices label="Day" options={found.days.map((d) => ({ value: d.id, label: d.name }))} value={found.dayId} onChange={(day) => show({ day })} />
      <Choices label="Muscle" options={found.muscles.map((m) => ({ value: m, label: m }))} value={found.muscle} onChange={(muscle) => show({ muscle })} />
      <GlideSwitch options={MEASURES} value={measure} onChange={(m) => onView({ measure: m })} label="Measure" itemClass="flex-1 px-3 py-1.5 text-[12px]" className="mt-3 mb-3 max-w-[220px]" />

      <div className="flex flex-wrap gap-1.5 mb-3">
        {[...shownLifts, ...body].map((l) => {
          const slot = slots.indexOf(l.id)
          const on = slot !== -1
          return (
            <button key={l.id} type="button" onClick={() => toggle(l.id)} disabled={!on && full} aria-pressed={on} className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}>
              {on && <Swatch slot={slot} />}
              <span className="truncate">{l.label}</span>
            </button>
          )
        })}
        {hidden > 0 && (
          <button type="button" onClick={() => setAllChips(true)} className={TEXT_CHIP}>{hidden} more</button>
        )}
        {canFold && (
          <button type="button" onClick={() => setAllChips(false)} className={TEXT_CHIP}>Show less</button>
        )}
        {picked.length > 0 ? (
          <button type="button" onClick={() => setSlots(Array(MAX_LINES).fill(null))} className={TEXT_CHIP}>Clear</button>
        ) : (
          <button type="button" onClick={() => setSlots(startingSlots(lifts, []))} className={TEXT_CHIP}>Reset</button>
        )}
      </div>
      {full && <p className="text-[11px] text-text-light -mt-1.5 mb-3">Up to {MAX_LINES} lines.</p>}

      <CompareLines picked={picked} chart={chart} span={span} over="this split" showStart />
    </>
  )
}
