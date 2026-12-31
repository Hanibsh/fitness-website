import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Heart } from 'lucide-react'
import { dayStatusesForRange } from '../lib/program'
import { reasonLabel } from '../lib/dayLog'
import {
  REASON_COLOR, STATUS_MARKER, splitColor, splitBorderColor,
  INJURY_BAND, INJURY_BAND_MAX, INJURY_BAND_MANAGING,
  SPLIT_COLOR, SPLIT_FALLBACK, splitLabel,
  isCardioSession, sessionHasCardio, planHasCardio,
} from '../lib/calendarMarkers'
import { injuriesOnDay, injuryTitle, injurySpansDay } from '../lib/injuries'

// Month grid that highlights workout days by split colour, marks today, lets
// you page between months, and calls onSelectDay when a day is tapped. The first
// and last week are whole: their days from the months around it are drawn the
// same, only fainter, and open the same way.
//
// Every day the schedule can speak about gets a marker, so no month is ever
// blank: a logged workout is a filled dot in its split colour, a planned
// training day an outlined one, a rest day a quiet dot, and a day you skipped a
// hollow square. When `annotations` is passed, a day you marked off
// (sick/injury/travel/rest/other) gets its reason colour, shown alongside the
// workout dots since a day can be both trained and annotated.
//
// `injuries` draw differently from everything else here: as a BAND along the
// bottom of every cell they cover, joined across the grid gaps so a three-week
// injury reads as one continuous run rather than twenty-one unrelated dots. The
// grid is a single flat `grid-cols-7` with no per-week wrappers, so rather than
// overlay a spanning element (which would need week rows to span), each cell
// draws its own segment and bleeds sideways into the gap. Week and month
// wrapping then works for free.
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

// The full calendar writes words instead of dots, so it needs no legend:
//   done     — the split's name, dark, underlined in its split colour
//   planned  — the name in grey with a dotted underline
//   skipped  — the name in grey, struck through
//   marked   — the reason ("Sick", "Travel") in grey
//   rest/off — nothing
// Split colours are only ever the underline, never the text: several of them
// (the yellow especially) are far too light to read as text on cream.
// Cardio you did is the heart behind the number (CardioHeart, both sizes);
// cardio still planned is only a small grey outline next to the word.
function splitStyleOf(name) {
  const n = (name || '').toLowerCase()
  return SPLIT_COLOR.find((s) => n.includes(s.match)) || SPLIT_FALLBACK
}

function PlannedCardioMark() {
  return <Heart aria-hidden="true" className="w-2.5 h-2.5 shrink-0 text-text-light" />
}

// The heart behind the number of a day you did cardio on: a flat tint, no
// outline (Hani, 2026-12-23). Sized in em off the number, and never more
// than 85% of the day's box, so hearts on neighbouring days stay apart on a
// small phone. The word's margin in DayWords follows this size.
// The number sits in its wide upper half: on the full calendar `top` is the
// number's middle, with the split's word below the heart's point (DayWords). The
// viewBox is cropped to lucide's heart so the width here is its real width; its
// tip ends at exactly 21, and `overflow-visible` keeps rounding from shaving it.
// The tint is SVG fill-opacity, not a /opacity class (iOS 15.8 floor).
function CardioHeart({ lg }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="2 4 20 17"
      className={`absolute left-1/2 -translate-x-1/2 w-[3.15em] max-w-[85%] overflow-visible pointer-events-none text-heart ${lg ? 'top-5 md:top-6 -translate-y-[44%]' : 'top-1/2 -translate-y-1/2'}`}
    >
      <path
        d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"
        fill="currentColor"
        fillOpacity="0.2"
      />
    </svg>
  )
}

// The split's word, short on phones and full from md up (md, not sm: between
// 640 and 768 the summary column squeezes the grid back to phone-sized cells).
function Label({ name }) {
  return (
    <>
      <span className="md:hidden">{splitLabel(name, { short: true })}</span>
      <span className="hidden md:inline">{splitLabel(name)}</span>
    </>
  )
}

function DayWords({ sessions, plannedTrain, skippedDay, annotation, underHeart = false }) {
  let word = null
  if (sessions.length) {
    // Lifting sessions name the day. Cardio is the heart behind it, so a day of
    // nothing but cardio needs no word.
    const lifts = sessions.filter((s) => !isCardioSession(s))
    const lead = lifts[0]
    word = lead ? (
      <span className={`truncate max-w-full border-b-2 leading-tight text-text-primary font-medium ${splitStyleOf(lead.name).border}`}>
        <Label name={lead.name} />
        {lifts.length > 1 && <span className="text-text-light font-normal"> +{lifts.length - 1}</span>}
      </span>
    ) : null
  } else if (plannedTrain) {
    word = (
      <>
        <span className={`truncate max-w-full border-b-2 border-dotted leading-tight text-text-light ${splitStyleOf(plannedTrain.name).border}`}>
          <Label name={plannedTrain.name} />
        </span>
        {planHasCardio(plannedTrain) && <PlannedCardioMark />}
      </>
    )
  } else if (skippedDay) {
    word = <span className="truncate max-w-full leading-tight text-text-light line-through"><Label name={skippedDay.name} /></span>
  }

  return (
    <span className={`relative flex flex-col items-center gap-0.5 w-full min-h-[14px] text-[10px] sm:text-[11px] font-normal ${underHeart ? 'mt-[min(41%-12px,8px)]' : ''}`}>
      {word && <span className="flex flex-wrap items-center justify-center gap-0.5 max-w-full">{word}</span>}
      {annotation && (
        <span className="truncate max-w-full leading-tight text-text-muted">
          {annotation.reason === 'travel' ? (
            <><span className="md:hidden">Trip</span><span className="hidden md:inline">Travel</span></>
          ) : reasonLabel(annotation.reason)}
        </span>
      )}
    </span>
  )
}

function sameDay(a, b) {
  const da = new Date(a)
  const db = new Date(b)
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate()
}

export default function WorkoutCalendar({ sessions, onSelectDay, selectedDate, program = null, annotations = [], injuries = [], size = 'sm' }) {
  const today = new Date()
  const [view, setView] = useState({ year: today.getFullYear(), month: today.getMonth() })
  const lg = size === 'lg'

  // Every day on the grid (midnights): the viewed month, filled out to whole weeks.
  const days = useMemo(() => {
    const firstDow = new Date(view.year, view.month, 1).getDay()
    const daysInMonth = new Date(view.year, view.month + 1, 0).getDate()
    const count = Math.ceil((firstDow + daysInMonth) / 7) * 7
    return Array.from({ length: count }, (_, i) => new Date(view.year, view.month, 1 - firstDow + i))
  }, [view])
  const gridStart = days[0].getTime()
  const gridEnd = days[days.length - 1].getTime()

  // Midnight -> sessions on that day.
  const byDay = useMemo(() => {
    const map = new Map()
    for (const s of sessions) {
      const key = new Date(s.date).setHours(0, 0, 0, 0)
      if (key < gridStart || key > gridEnd) continue
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(s)
    }
    return map
  }, [sessions, gridStart, gridEnd])

  // What the schedule says about each day on the grid — resolved once for all of
  // them rather than per cell, and by the same function the day
  // panel and the summary card use, so the three can't disagree.
  const statusByDay = useMemo(() => {
    if (!program) return null
    return dayStatusesForRange(program, {
      start: gridStart,
      end: gridEnd,
      sessions,
      annotations,
    })
  }, [program, sessions, annotations, gridStart, gridEnd])

  // Injury → band colour, fixed for the whole grid by onset order so a band
  // doesn't change hue halfway through when another injury opens beside it.
  // Only injuries that actually touch the grid get a slot, so a month with one
  // injury always draws it in the first colour.
  const bandColors = useMemo(() => {
    const present = injuries
      .filter((i) => injurySpansDay(i, gridStart) || injurySpansDay(i, gridEnd) ||
        (i.startedAt >= gridStart && i.startedAt <= gridEnd))
      .sort((a, b) => a.startedAt - b.startedAt)
    return new Map(present.map((i, idx) => [i.id, INJURY_BAND[idx % INJURY_BAND.length]]))
  }, [injuries, gridStart, gridEnd])

  const monthLabel = new Date(view.year, view.month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const onThisMonth = view.year === today.getFullYear() && view.month === today.getMonth()

  function shift(delta) {
    setView((v) => {
      const m = v.month + delta
      return { year: v.year + Math.floor(m / 12), month: ((m % 12) + 12) % 12 }
    })
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={() => shift(-1)}
          aria-label="Previous month"
          className="text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer p-1"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        {/* "Back to today" only once you've paged away. It sits in the gap
            under the month name (absolute), so the grid never jumps. */}
        <span className="relative flex flex-col items-center">
          <span className={`font-medium text-text-primary ${lg ? 'text-[15px]' : 'text-[13px]'}`}>{monthLabel}</span>
          {!onThisMonth && (
            <button
              onClick={() => setView({ year: today.getFullYear(), month: today.getMonth() })}
              className="tap-44 absolute top-full whitespace-nowrap text-[11px] leading-tight text-text-muted hover:text-text-primary underline underline-offset-2 bg-transparent border-none cursor-pointer p-0"
            >
              Back to today
            </button>
          )}
        </span>
        <button
          onClick={() => shift(1)}
          aria-label="Next month"
          className="text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer p-1"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className={`grid grid-cols-7 mb-1 ${lg ? 'gap-1.5' : 'gap-1'}`}>
        {WEEKDAYS.map((d, i) => (
          <span key={i} className={`text-center uppercase tracking-wider text-text-light py-1 ${lg ? 'text-[11px]' : 'text-[10px]'}`}>
            {d}
          </span>
        ))}
      </div>

      <div className={`grid grid-cols-7 ${lg ? 'gap-1.5' : 'gap-1'}`}>
        {days.map((date) => {
          const outside = date.getMonth() !== view.month
          const daySessions = byDay.get(date.getTime()) || []
          const isToday = sameDay(date, today)
          const isSelected = selectedDate && sameDay(date, selectedDate)
          const hasWorkout = daySessions.length > 0
          const lifts = daySessions.filter((s) => !isCardioSession(s))
          const didCardio = daySessions.some(sessionHasCardio)
          const state = statusByDay?.get(date.getTime()) || null
          const annotation = state?.annotation || null
          // One marker per schedule state, and only when the day isn't already
          // showing workout dots — a logged session outranks whatever was planned.
          const plannedTrain = !hasWorkout && (state?.status === 'upcoming' || state?.status === 'today') ? state.day : null
          const quiet = !hasWorkout && !annotation && (state?.status === 'rest' ? 'rest' : state?.status === 'missed' ? 'skipped' : state?.status === 'unlogged' ? 'unlogged' : null)
          const dayInjuries = injuries.length ? injuriesOnDay(injuries, date.getTime()) : []
          const bands = dayInjuries.slice(0, INJURY_BAND_MAX)
          const extraInjuries = dayInjuries.length - bands.length
          return (
            <button
              key={date.getTime()}
              onClick={() => onSelectDay(date, daySessions)}
              aria-label={`${date.toLocaleDateString()}${hasWorkout ? `, ${daySessions.length} workout${daySessions.length > 1 ? 's' : ''}` : ''}${didCardio ? (lifts.length ? ', with cardio' : ', cardio') : ''}${annotation ? `, ${annotation.reason}` : ''}${plannedTrain ? `, planned: ${plannedTrain.name}` : ''}${quiet === 'rest' ? ', rest day' : quiet === 'skipped' ? ', skipped' : quiet === 'unlogged' ? ', no workout' : ''}${dayInjuries.length ? `, injury: ${dayInjuries.map(injuryTitle).join(', ')}` : ''}`}
              className={`relative flex flex-col items-center gap-0.5 rounded-lg cursor-pointer border transition-colors ${lg ? 'justify-start min-h-16 md:min-h-[78px] pt-[11px] md:pt-[15px] pb-1 text-[13px]' : 'justify-center aspect-square text-[12px]'} ${
                isSelected
                  ? 'border-text-primary bg-cream-dark'
                  : isToday
                    ? 'border-accent-soft bg-white'
                    : 'border-transparent hover:border-border'
              } ${hasWorkout ? 'text-text-primary font-medium' : 'text-text-muted'} ${outside && !isSelected ? 'opacity-50' : ''}`}
            >
              {didCardio && <CardioHeart lg={lg} />}
              <span className="relative">{date.getDate()}</span>
              {lg ? (
                <DayWords
                  sessions={daySessions}
                  plannedTrain={annotation ? null : plannedTrain}
                  skippedDay={quiet === 'skipped' ? state?.day : null}
                  annotation={annotation}
                  underHeart={didCardio}
                />
              ) : (
                <span className={`relative flex items-center gap-0.5 h-1.5 ${didCardio ? '-top-0.5' : ''}`}>
                  {/* Lifting only: cardio is the heart, never a dot. */}
                  {lifts.slice(0, 3).map((s, j) => (
                    <span key={j} className={`rounded-full w-1.5 h-1.5 ${splitColor(s.name)}`} />
                  ))}
                  {!annotation && plannedTrain && (
                    <span className={`rounded-full border w-1.5 h-1.5 ${splitBorderColor(plannedTrain.name)}`} />
                  )}
                  {quiet && <span className={`w-1 h-1 ${STATUS_MARKER[quiet]}`} />}
                  {annotation && <span className={`w-1 h-1 ${REASON_COLOR[annotation.reason] || REASON_COLOR.other}`} />}
                </span>
              )}

              {/* Injury bands. Each segment bleeds into the grid gap on the sides
                  where the injury continues, so adjacent cells read as one bar;
                  the first and last day keep their edge and get a rounded cap
                  instead. Purely decorative — the cell's aria-label already names
                  every injury covering the day. */}
              {bands.length > 0 && (
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 flex flex-col gap-px">
                  {bands.map((injury) => {
                    const isStart = sameDay(date, injury.startedAt)
                    const isEnd = injury.resolvedAt ? sameDay(date, injury.resolvedAt) : sameDay(date, today)
                    const fill = injury.status === 'managing'
                      ? INJURY_BAND_MANAGING
                      : bandColors.get(injury.id) || INJURY_BAND[0]
                    return (
                      <span
                        key={injury.id}
                        className={`${lg ? 'h-[3px]' : 'h-[2px]'} ${fill} ${
                          isStart ? 'rounded-l-full' : lg ? '-ml-1.5' : '-ml-1'
                        } ${isEnd ? 'rounded-r-full' : lg ? '-mr-1.5' : '-mr-1'}`}
                      />
                    )
                  })}
                  {extraInjuries > 0 && (
                    <span className={`${lg ? 'h-[3px]' : 'h-[2px]'} bg-text-light rounded-full`} />
                  )}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
