import { useRef, useState } from 'react'
import { nearestDate, nearestLine, valueAt } from '../lib/progress'
import { W, niceScale, labelWidth, useChartAxis } from '../lib/chartAxis'
import DateGrid from './DateGrid'

// The drawing half of Compare: the graph (or the stacked strips), what's
// pointed at or selected, and the rows under it. CompareChart and CompareSplit
// pick the lines.
//
// Eight hues can't all be told apart where lines cross, so slots that look
// alike also differ in dash.

export const MAX_LINES = 8
const SLOT_CLASS = ['text-series-1', 'text-series-2', 'text-series-3', 'text-series-4', 'text-series-5', 'text-series-6', 'text-series-7', 'text-series-8']
// In screen pixels, for a 2px line with round caps. null = solid.
const SLOT_DASH = [null, null, null, [7, 5], [9, 4, 0.5, 4], [0.5, 4], [0.5, 4], [7, 5]]
const dashFor = (slot, k = 1) => SLOT_DASH[slot]?.map((n) => n * k).join(' ')
// Lines this dense are drawn without their dots — a year of weigh-ins would
// otherwise be a smear.
const DOTS_UP_TO = 30
// More lines than this and their end values would pile up.
const END_LABELS_UP_TO = 4
// How close, in screen pixels, counts as on a line.
const REACH = { mouse: 20, touch: 30 }
// Heights on screen, at any width: one chart, or each stacked strip (the
// last adds its date row).
const SINGLE_PX = 260
const STRIP_PX = 150
// More strips than this and they're drawn shorter, to keep them on one screen or two.
const TALL_STRIPS_UP_TO = 3
const SHORT_STRIP_PX = 100
const DATE_ROW_PX = 20

const round1 = (v) => Math.round(v * 10) / 10
const signed = (v) => `${v > 0 ? '+' : ''}${v.toLocaleString('en-US')}`
const withUnit = (v, unit) => `${round1(v).toLocaleString('en-US')}${unit === '%' ? '%' : ` ${unit}`}`
const changeText = (v, unit) => `${signed(v)}${unit === '%' ? '%' : ` ${unit}`}`
const shortDate = (ts) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' })

// The bit of line that stands for a slot in chips, rows and the bubble.
export function Swatch({ slot }) {
  return (
    <svg viewBox="0 0 18 4" width="18" height="4" aria-hidden="true" className={`shrink-0 self-center ${SLOT_CLASS[slot]}`}>
      <line x1="1" y1="2" x2="17" y2="2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray={dashFor(slot)} />
    </svg>
  )
}

// `chart`: compareLines' answer for `picked` (each { id, label, unit, slot }, and
// `measure`, what a lift's number is). `span`: { from, to } the time axis covers
// at least that; left out, it runs from the first point to the last. `over`:
// what the changes are over ("this range"). `showStart`: rows also say where
// each line started.
export default function CompareLines({ picked, chart, span = null, over = 'this range', showStart = false }) {
  const [hover, setHover] = useState(null) // { date, id }: pointed at; id null off every line
  const [pin, setPin] = useState(null) // { date, id }: the selected line
  // Another range or other lines: what was pointed at may be gone, and a
  // selected line falls back to its latest point.
  const [drawn, setDrawn] = useState(chart)
  if (drawn !== chart) {
    setDrawn(chart)
    setHover(null)
    if (pin) {
      const line = chart.lines.find((l) => l.id === pin.id)
      setPin(line ? { id: line.id, date: line.plot[line.plot.length - 1].date } : null)
    }
  }
  const stacked = chart.mode === 'strips'
  // Stacked has no selected line; it only reads dates.
  const selected = stacked ? null : pin
  const readDate = hover?.date ?? selected?.date ?? null

  // A row's tap selects its line, at its latest point, or lets it go.
  function toggleRow(line) {
    setPin(pin?.id === line.id ? null : { id: line.id, date: line.plot[line.plot.length - 1].date })
  }

  return (
    <>
      {!picked.length ? (
        <p className="rounded-box text-[13px] text-text-muted py-8 text-center border border-dashed border-border">Pick a line.</p>
      ) : !chart.lines.length ? (
        <p className="rounded-box text-[13px] text-text-muted py-8 text-center border border-dashed border-border">Nothing logged in {over}.</p>
      ) : stacked ? (
        <Strips chart={chart} span={span} hovered={hover?.date ?? null} onHover={(date) => setHover(date == null ? null : { date, id: null })} />
      ) : (
        <OneGraph chart={chart} span={span} over={over} hover={hover} onHover={setHover} pin={selected} onPin={setPin} />
      )}

      {picked.length > 0 && chart.lines.length > 0 && (
        <>
          <p className="mt-3 mb-1 text-[11px] text-text-light tabular-nums">{readDate != null ? shortDate(readDate) : `Latest, and change over ${over}`}</p>
          <ul className="list-none m-0 p-0">
            {picked.map((p) => {
              const line = chart.lines.find((l) => l.id === p.id)
              const at = line && (readDate != null ? valueAt(line.plot, readDate) : line.plot[line.plot.length - 1])
              // The change over the range — not while reading one date.
              const delta = !line || readDate != null ? null : line.change
              const row = (
                <>
                  <Swatch slot={p.slot} />
                  <span className="shrink-0 font-medium text-text-primary tabular-nums">{at ? withUnit(at.value, p.unit) : '—'}</span>
                  <span className={`min-w-0 truncate ${selected?.id === p.id ? 'font-medium text-text-primary' : 'text-text-muted'}`}>{p.label}</span>
                  {line ? (
                    delta != null && (delta !== 0 || showStart) && (
                      <span className="ml-auto shrink-0 text-text-muted tabular-nums">
                        {/* A phone has no room for it beside a long lift name. */}
                        {showStart && <span className="hidden sm:inline">{round1(line.plot[0].value).toLocaleString('en-US')} → {round1(line.plot[line.plot.length - 1].value).toLocaleString('en-US')}{delta !== 0 && ' · '}</span>}
                        {delta !== 0 && changeText(delta, p.unit)}
                      </span>
                    )
                  ) : (
                    <span className="ml-auto shrink-0 text-text-light">None in {over}</span>
                  )}
                </>
              )
              const cls = 'flex items-baseline gap-2 w-full py-1 text-[12px] min-w-0 text-left'
              return (
                <li key={p.id}>
                  {line && !stacked ? (
                    <button type="button" aria-pressed={selected?.id === p.id} onClick={() => toggleRow(line)} className={`${cls} px-0 bg-transparent border-none cursor-pointer`}>
                      {row}
                    </button>
                  ) : (
                    <div className={cls}>{row}</div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </>
  )
}

// Every line on one plot. With one unit they share a normal axis; with several,
// each fills the height on its own scale and the axis carries the selected
// line's numbers, or none.
//
// Pointing at a line shows its bubble and fades the rest; a click or tap keeps
// it, and again lets it go. ←/→ step through dates, ↑/↓ through lines, Esc lets
// go.
function OneGraph({ chart, span: covers, over, hover, onHover, pin, onPin }) {
  const { lines, mode } = chart
  const shared = mode === 'value'
  const pointer = useRef('mouse')
  const allDates = [...new Set(lines.flatMap((l) => l.plot.map((p) => p.date)))].sort((a, b) => a - b)
  const minDate = Math.min(allDates[0], covers?.from ?? Infinity)
  const span = Math.max(allDates[allDates.length - 1], covers?.to ?? 0) - minDate

  // Snapped out to round numbers, so a selected line's gridlines read well.
  const sharedScale = shared ? niceScale(...extent(lines)) : null
  const scales = new Map(lines.map((l) => [l.id, sharedScale || niceScale(l.lo, l.hi)]))
  // The margin fits the widest label of any line, so selecting one never
  // shifts the plot under the pointer.
  const axis = useChartAxis([...scales.values()].flatMap((s) => s.labels), { heightPx: SINGLE_PX })
  const { ref, k, h, fontSize, pad, plotW, plotH } = axis
  const xFor = (d) => (span === 0 ? pad.l + plotW / 2 : pad.l + (plotW * (d - minDate)) / span)
  const yFor = (id, v) => {
    const { min, max } = scales.get(id)
    return pad.t + plotH * (1 - (v - min) / (max - min))
  }
  const drawn = lines.map((l) => ({ ...l, coords: l.plot.map((p) => ({ x: xFor(p.date), y: yFor(l.id, p.value) })) }))

  const activeId = hover?.id ?? pin?.id ?? null
  const active = drawn.find((l) => l.id === activeId)
  const date = hover?.date ?? pin?.date ?? null
  const at = active && date != null ? active.plot.find((p) => p.date === date) || valueAt(active.plot, date) || active.plot[0] : null
  const axisScale = sharedScale || (pin && scales.get(pin.id))

  // What's under the pointer: the line, if one is in reach, and the nearest
  // date — that line's own, so the bubble always sits on a real point.
  function read(e) {
    const box = ref.current.getBoundingClientRect()
    const x = ((e.clientX - box.left) / box.width) * W
    const y = ((e.clientY - box.top) / box.height) * h
    const id = nearestLine(drawn, x, y, REACH[pointer.current === 'mouse' ? 'mouse' : 'touch'] * k)
    const line = lines.find((l) => l.id === (id ?? pin?.id))
    const d = span === 0 ? minDate : minDate + ((x - pad.l) / plotW) * span
    return { id, date: nearestDate(line ? line.plot.map((p) => p.date) : allDates, d) }
  }

  function onClick(e) {
    const hit = read(e)
    if (pointer.current !== 'mouse') {
      // A finger has no hover: a tap off the lines reads that date, and one
      // further along the selected line moves its bubble there.
      if (hit.id && !(pin?.id === hit.id && pin.date === hit.date)) onPin(hit)
      else if (hit.id) onPin(null)
      else if (pin) onPin({ id: pin.id, date: hit.date })
      onHover(hit.id || pin ? null : hit)
      return
    }
    if (hit.id) onPin(pin?.id === hit.id ? null : hit)
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      if (!pin && !hover) return
      e.stopPropagation() // not the panel around it
      onPin(null)
      onHover(null)
      return
    }
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!step) return
    e.preventDefault()
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const i = lines.findIndex((l) => l.id === pin?.id)
      const next = lines[i === -1 ? (step > 0 ? 0 : lines.length - 1) : (i + step + lines.length) % lines.length]
      const dates = next.plot.map((p) => p.date)
      onHover(null)
      onPin({ id: next.id, date: date == null ? dates[dates.length - 1] : nearestDate(dates, date) })
      return
    }
    const line = lines.find((l) => l.id === pin?.id)
    const dates = line ? line.plot.map((p) => p.date) : allDates
    const i = date == null ? (step > 0 ? -1 : dates.length) : dates.indexOf(nearestDate(dates, date))
    const to = dates[Math.min(dates.length - 1, Math.max(0, i + step))]
    onHover(line ? null : { id: null, date: to })
    if (line) onPin({ id: line.id, date: to })
  }

  const dim = (id) => (activeId && id !== activeId && id !== pin?.id ? 0.2 : 1)
  // The active line last, so nothing is drawn over it.
  const order = [...drawn].sort((a, b) => (a.id === activeId) - (b.id === activeId))
  const ends = active ? [active] : drawn.length <= END_LABELS_UP_TO ? drawn : []

  return (
    <div
      role="group"
      tabIndex={0}
      aria-label="Compare chart. Left and right step through dates, up and down through lines."
      className="relative select-none outline-none focus-visible:ring-2 focus-visible:ring-text-primary"
      style={{ touchAction: 'pan-y', cursor: hover?.id ? 'pointer' : undefined }}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => { pointer.current = e.pointerType }}
      onPointerMove={(e) => {
        pointer.current = e.pointerType
        if (e.pointerType !== 'mouse') return
        const next = read(e)
        if (next.id !== hover?.id || next.date !== hover?.date) onHover(next)
      }}
      onPointerLeave={(e) => e.pointerType === 'mouse' && onHover(null)}
      onClick={onClick}
    >
      <svg ref={ref} viewBox={`0 0 ${W} ${h}`} className="block w-full h-auto" aria-hidden="true">
        {axisScale ? (
          <Gridlines scale={axisScale} yFor={(v) => yFor(pin?.id ?? lines[0].id, v)} axis={axis} />
        ) : (
          <line x1={pad.l} y1={pad.t + plotH} x2={W - pad.r} y2={pad.t + plotH} stroke="currentColor" className="text-border" strokeWidth="1" />
        )}
        <DateGrid minDate={minDate} maxDate={minDate + span} xFor={xFor} axis={axis} />

        {date != null && (
          <line x1={xFor(at?.date ?? date)} y1={pad.t} x2={xFor(at?.date ?? date)} y2={pad.t + plotH} stroke="currentColor" className="text-border-hover" strokeWidth="1" strokeDasharray="3 3" />
        )}

        {order.map((l) => (
          <g key={l.id} opacity={dim(l.id)}>
            <Line line={l} coords={l.coords} k={k} dots={shared && lines.length <= END_LABELS_UP_TO ? undefined : l.id === activeId} bold={l.id === activeId} />
          </g>
        ))}
        {at && (
          <circle cx={xFor(at.date)} cy={yFor(active.id, at.value)} r={5 * k} fill="currentColor" stroke="var(--color-white)" strokeWidth={1.5 * k} className={SLOT_CLASS[active.slot]} />
        )}

        {!at && <EndLabels lines={ends} at={{ xFor, yFor: (v, l) => yFor(l.id, v), k, fontSize, h }} />}
      </svg>
      {at && <Bubble over={over} line={active} point={at} x={xFor(at.date) / W} y={yFor(active.id, at.value) / k} />}
    </div>
  )
}

// What the pointed-at line is and reads there. `x` is a fraction of the width,
// `y` pixels down. Shifting it left by the same fraction of its own width
// centres it mid-chart and keeps it inside at either edge.
function Bubble({ over, line, point, x, y }) {
  const below = y < 84
  return (
    <div
      role="status"
      className="rounded-box absolute z-10 pointer-events-none w-max max-w-[210px] bg-white border border-border-hover shadow-lg px-3 py-2 text-[12px] leading-snug"
      style={{ left: `${x * 100}%`, top: y, transform: `translate(${-x * 100}%, ${below ? '14px' : 'calc(-100% - 14px)'})` }}
    >
      <p className="flex items-center gap-1.5 text-text-muted">
        <Swatch slot={line.slot} />
        <span className="min-w-0 truncate">{line.label}{line.measure ? ` · ${line.measure}` : ''}</span>
      </p>
      <p className="tabular-nums text-text-primary">
        <span className="text-[14px] font-medium">{withUnit(point.value, line.unit)}</span>
        <span className="text-text-muted"> · {shortDate(point.date)}</span>
      </p>
      {line.change != null && line.change !== 0 && <p className="tabular-nums text-text-muted">{changeText(line.change, line.unit)} over {over}</p>}
    </div>
  )
}

function extent(lines) {
  const values = lines.flatMap((l) => l.plot.map((p) => p.value))
  return [Math.min(...values), Math.max(...values)]
}

// Horizontal gridlines with their numbers.
function Gridlines({ scale, yFor, axis }) {
  const { pad, fontSize, yLabelX, yLabelDy } = axis
  return scale.values.map((v, i) => {
    const y = yFor(v)
    return (
      <g key={i}>
        <line x1={pad.l} y1={y} x2={W - pad.r} y2={y} stroke="currentColor" className="text-border" strokeWidth="1" />
        <text x={yLabelX} y={y + yLabelDy} textAnchor="end" fontSize={fontSize} fill="currentColor" className="text-text-light">
          {scale.labels[i]}
        </text>
      </g>
    )
  })
}

// One line in its slot's colour and dash. `dots`: on or off, or left out to
// show them while they're sparse enough. A lone point is always a dot.
function Line({ line, coords, k, dots = true, bold = false }) {
  const path = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ')
  return (
    <g className={SLOT_CLASS[line.slot]}>
      {coords.length > 1 && (
        <path d={path} fill="none" stroke="currentColor" strokeWidth={(bold ? 2.75 : 2) * k} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={dashFor(line.slot, k)} />
      )}
      {(coords.length === 1 || (dots && coords.length <= DOTS_UP_TO)) &&
        coords.map((c, i) => <circle key={i} cx={c.x} cy={c.y} r={3 * k} fill="currentColor" stroke="var(--color-white)" strokeWidth={k} />)}
    </g>
  )
}

// Stacked: a strip per unit (or per line), all on one timeline, and a crosshair
// that snaps to the nearest date any line has and runs through every strip. Tap or hover to read a date; ←/→ step through
// them.
function Strips({ chart, span: covers, hovered, onHover }) {
  const { strips, lines } = chart
  const dates = [...new Set(lines.flatMap((l) => l.plot.map((p) => p.date)))].sort((a, b) => a - b)
  const minDate = Math.min(dates[0], covers?.from ?? Infinity)
  const time = { dates, minDate, span: Math.max(dates[dates.length - 1], covers?.to ?? 0) - minDate }
  const stripPx = strips.length > TALL_STRIPS_UP_TO ? SHORT_STRIP_PX : STRIP_PX

  // Each strip's own scale, snapped out to round numbers.
  const scales = strips.map((s) => niceScale(...extent(s.lines)))
  // One left margin for every strip, so a date sits at the same x in each.
  const allLabels = scales.flatMap((s) => s.labels)

  function onKeyDown(e) {
    if (e.key === 'Escape') return onHover(null)
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const step = e.key === 'ArrowRight' ? 1 : -1
    const i = hovered == null ? (step > 0 ? -1 : dates.length) : dates.indexOf(hovered)
    onHover(dates[Math.min(dates.length - 1, Math.max(0, i + step))])
  }

  return (
    <div
      role="group"
      tabIndex={0}
      aria-label="Compare chart — arrow keys step through the dates"
      className="select-none outline-none focus-visible:ring-2 focus-visible:ring-text-primary"
      style={{ touchAction: 'pan-y' }}
      onKeyDown={onKeyDown}
      onPointerLeave={(e) => e.pointerType === 'mouse' && onHover(null)}
    >
      {strips.map((s, i) => {
        const last = i === strips.length - 1
        return (
          <div key={s.lines[0].id} className={i ? 'mt-2' : ''}>
            <p className="flex items-center gap-x-2.5 flex-wrap text-[11px] text-text-light mb-0.5">
              {s.lines.map((l) => (
                <span key={l.id} className="inline-flex items-center gap-1 min-w-0">
                  <Swatch slot={l.slot} />
                  <span className="truncate">{l.label}</span>
                </span>
              ))}
              <span>· {s.unit}</span>
            </p>
            <Strip
              strip={s}
              scale={scales[i]}
              allLabels={allLabels}
              heightPx={stripPx + (last ? DATE_ROW_PX : 0)}
              showDates={last}
              time={time}
              hovered={hovered}
              onHover={onHover}
            />
          </div>
        )
      })}
    </div>
  )
}

// One unit's lines on their own scale, each with its latest value written at
// its end.
function Strip({ strip, scale, allLabels, heightPx, showDates, time, hovered, onHover }) {
  const axis = useChartAxis(allLabels, { heightPx, dates: showDates })
  const { ref, k, h, fontSize, pad, plotW, plotH } = axis
  const { dates, minDate, span } = time
  const { min, max } = scale
  const xFor = (d) => (span === 0 ? pad.l + plotW / 2 : pad.l + (plotW * (d - minDate)) / span)
  const yFor = (v) => pad.t + plotH * (1 - (v - min) / (max - min))

  function pick(e) {
    const box = e.currentTarget.getBoundingClientRect()
    const vx = ((e.clientX - box.left) / box.width) * W
    const d = span === 0 ? minDate : minDate + ((vx - pad.l) / plotW) * span
    onHover(nearestDate(dates, d))
  }

  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${W} ${h}`}
      className="block w-full h-auto"
      aria-hidden="true"
      onPointerDown={pick}
      onPointerMove={(e) => e.pointerType === 'mouse' && pick(e)}
    >
      <Gridlines scale={scale} yFor={yFor} axis={axis} />
      <DateGrid minDate={minDate} maxDate={minDate + span} xFor={xFor} axis={axis} labels={showDates} />

      {hovered != null && (
        <line x1={xFor(hovered)} y1={pad.t} x2={xFor(hovered)} y2={pad.t + plotH} stroke="currentColor" className="text-border-hover" strokeWidth="1" strokeDasharray="3 3" />
      )}

      {strip.lines.map((l) => {
        const at = hovered != null ? valueAt(l.plot, hovered) : null
        return (
          <g key={l.id}>
            <Line line={l} coords={l.plot.map((p) => ({ x: xFor(p.date), y: yFor(p.value) }))} k={k} />
            {at && <circle cx={xFor(at.date)} cy={yFor(at.value)} r={4.5 * k} fill="currentColor" stroke="var(--color-white)" strokeWidth={1.5 * k} className={SLOT_CLASS[l.slot]} />}
          </g>
        )
      })}

      <EndLabels lines={strip.lines} at={{ xFor, yFor, k, fontSize, h }} />
    </svg>
  )
}

function EndLabels({ lines, at }) {
  return endLabels(lines, at).map((e) => (
    <text
      key={e.id}
      x={e.x}
      y={e.y}
      textAnchor="end"
      fontSize={at.fontSize}
      fontWeight="600"
      fill="currentColor"
      stroke="var(--color-white)"
      strokeWidth={3 * at.k}
      strokeLinejoin="round"
      paintOrder="stroke"
      className="text-text-primary"
    >
      {e.text}
    </text>
  ))
}

// Where each line's latest value is written: right-aligned on its last point,
// above it when the line came up to it, below when it came down (so it sits
// off the line), nudged apart when two would overlap, kept inside the strip.
function endLabels(lines, { xFor, yFor, k, fontSize, h }) {
  const gap = 7 * k
  const rowH = fontSize * 1.15
  const out = lines
    .filter((l) => l.plot.length)
    .map((l) => {
      const last = l.plot[l.plot.length - 1]
      const prev = l.plot[l.plot.length - 2]
      const fell = prev && last.value < prev.value
      const y0 = yFor(last.value, l)
      const text = withUnit(last.value, l.unit)
      // Baselines: above, the text's bottom sits `gap` over the point.
      return { id: l.id, text, x: Math.min(W - 2 * k, xFor(last.date) + 3 * k), y: fell ? y0 + gap + fontSize * 0.75 : y0 - gap, w: labelWidth(text, fontSize) }
    })
    .sort((a, b) => a.y - b.y)
  for (let i = 1; i < out.length; i++) {
    const overlapX = Math.abs(out[i].x - out[i - 1].x) < Math.max(out[i].w, out[i - 1].w)
    if (overlapX && out[i].y - out[i - 1].y < rowH) out[i].y = out[i - 1].y + rowH
  }
  for (const e of out) e.y = Math.min(h - 2 * k, Math.max(fontSize * 0.8, e.y))
  return out
}
