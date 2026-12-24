import { useState } from 'react'
import { weekStart } from '../lib/dashboardInsights'
import { W, niceScale, useChartAxis, labelWidth } from '../lib/chartAxis'

// Bars over a chosen range on a round-number grid — a bar per day, week, month
// or year (lib/rangeBuckets.js bucketRange). Hovering or tapping a bar reads it
// out; a day or week bar also opens its week, on a page that shows one
// (`onSelect`, `selected`: Mondays).
// Axis labels stay 11px at any width (lib/chartAxis.js), as on the progress
// charts. The Cardio, Training time & rest and Workouts pages.
//
//   value(bucket)    the bar's number, in the axis' unit; null when there's none
//   format(value)    the same, for the read-out: "45 min", "2:10"
//   lineFor(bucket)  a weekly bar's dashed line (a goal, a plan), or null;
//                    `lineLabel` names it in the read-out
//   whole            the numbers are counts: no 0.5 on the axis
const day = (ts) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const weekday = (ts) => new Date(ts).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

const CHART_PX = 176
const BAR_GAP_PX = 2
const BAR_RADIUS_PX = 4

// A rect with only its top corners rounded, anchored to the baseline.
function barPath(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h)
  return `M ${x} ${y + h} V ${y + rr} Q ${x} ${y} ${x + rr} ${y} H ${x + w - rr} Q ${x + w} ${y} ${x + w} ${y + rr} V ${y + h} Z`
}

// What a bar is called under the chart, and in the read-out above it.
function barLabel(start, kind, dayBars) {
  const d = new Date(start)
  if (kind === 'day') return dayBars <= 7 ? d.toLocaleDateString('en-GB', { weekday: 'short' }) : day(start)
  if (kind === 'week') return day(start)
  if (kind === 'month') return d.getMonth() === 0 ? String(d.getFullYear()) : d.toLocaleDateString('en-GB', { month: 'short' })
  return String(d.getFullYear())
}
function barTitle(start, kind) {
  const d = new Date(start)
  if (kind === 'day') return weekday(start)
  if (kind === 'week') return `Week of ${day(start)}`
  if (kind === 'month') return d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  return String(d.getFullYear())
}

export default function RangeBars({ range, value: valueOf, format, lineFor: lineOf = null, lineLabel = '', whole = false, selected, onSelect }) {
  const { kind, buckets } = range
  const [hover, setHover] = useState(null)
  const [picked, setPicked] = useState(null)
  const value = (b) => valueOf(b) || 0
  const text = (b) => (valueOf(b) == null ? '—' : format(valueOf(b)))
  const lineFor = (b) => (kind === 'week' && lineOf?.(b)) || null
  const lines = buckets.map(lineFor)
  const top = Math.max(...lines.map((v) => v || 0), ...buckets.map(value))
  const hi = top > 0 ? top : 1
  const scale = whole && hi <= 4 ? niceScale(0, hi, hi, { pad: false }) : niceScale(0, hi, 4)
  const axis = useChartAxis(scale.labels, { heightPx: CHART_PX })
  const { ref, k, h, fontSize, pad, plotW, plotH, yLabelX, yLabelDy, dateY } = axis
  const yFor = (v) => pad.t + plotH * (1 - (v - scale.min) / (scale.max - scale.min))
  const band = plotW / buckets.length
  const gap = Math.min(BAR_GAP_PX * k, band / 3)
  const barW = band - gap
  const labels = buckets.map((b) => barLabel(b.start, kind, buckets.length))
  // Labels from the newest back, as many as fit without touching.
  const labelW = Math.max(...labels.map((l) => labelWidth(l, fontSize))) + 14 * k
  const every = Math.max(1, Math.ceil(labelW / band))
  // A day bar belongs to the week shown above; a week bar is it.
  const inSelected = (b) => (kind === 'day' ? weekStart(b.start) === selected : kind === 'week' ? b.start === selected : false)
  const readout = buckets.find((b) => b.start === hover) || buckets.find((b) => b.start === picked) || buckets[buckets.length - 1]
  const pick = (b) => {
    setPicked(b.start)
    if (kind === 'day' || kind === 'week') onSelect?.(weekStart(b.start))
  }
  return (
    <div>
      <p className="text-[12px] text-text-muted mb-2 min-h-[18px]">
        {readout ? `${barTitle(readout.start, kind)}: ${text(readout)}` : ''}
        {readout && lineFor(readout) ? ` · ${lineLabel} ${format(lineFor(readout))}` : ''}
      </p>
      <svg ref={ref} viewBox={`0 0 ${W} ${h}`} className="w-full h-auto select-none" onMouseLeave={() => setHover(null)}>
        {scale.values.map((v, i) => (
          <g key={v}>
            <line x1={pad.l} y1={yFor(v)} x2={W - pad.r} y2={yFor(v)} stroke="currentColor" className="text-border" strokeWidth={k} />
            <text x={yLabelX} y={yFor(v) + yLabelDy} textAnchor="end" fontSize={fontSize} fill="currentColor" className="text-text-light">
              {scale.labels[i]}
            </text>
          </g>
        ))}
        {buckets.map((b, i) => {
          const v = value(b)
          const x = pad.l + i * band + gap / 2
          const y = yFor(v)
          const bh = pad.t + plotH - y
          const on = inSelected(b) || b.start === picked
          const lit = on || b.start === hover
          const labelled = (buckets.length - 1 - i) % every === 0
          return (
            <g key={b.start}>
              {v > 0 && (
                <path
                  d={barPath(x, y, barW, Math.max(bh, k), BAR_RADIUS_PX * k)}
                  fill="currentColor"
                  className={lit ? 'text-text-primary' : 'text-text-light'}
                />
              )}
              {labelled && (() => {
                // Centred under its bar, unless that would run off the chart's edge.
                const half = labelWidth(labels[i], fontSize) / 2
                const mid = x + barW / 2
                const [tx, anchor] = mid + half > W ? [x + barW, 'end'] : mid - half < 0 ? [x, 'start'] : [mid, 'middle']
                return (
                  <text x={tx} y={dateY} textAnchor={anchor} fontSize={fontSize} fill="currentColor" className={on ? 'text-text-primary' : 'text-text-light'}>
                    {labels[i]}
                  </text>
                )
              })()}
              {/* The whole column is the target, not just the bar. */}
              <rect
                x={pad.l + i * band}
                y={pad.t}
                width={band}
                height={plotH}
                fill="transparent"
                role="button"
                tabIndex={0}
                aria-label={`${barTitle(b.start, kind)}: ${text(b)}`}
                aria-pressed={on}
                style={{ cursor: 'pointer', outline: 'none' }}
                onMouseEnter={() => setHover(b.start)}
                onFocus={() => setHover(b.start)}
                onBlur={() => setHover(null)}
                onClick={() => pick(b)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    pick(b)
                  }
                }}
              />
            </g>
          )
        })}
        {lines.some(Boolean) && (
          <path
            d={lines.map((v, i) => (v ? `${lines[i - 1] ? 'L' : 'M'} ${pad.l + i * band} ${yFor(v)} H ${pad.l + (i + 1) * band}` : '')).join(' ')}
            fill="none"
            stroke="currentColor"
            className="text-text-muted pointer-events-none"
            strokeWidth={1.25 * k}
            strokeDasharray={`${5 * k} ${4 * k}`}
          />
        )}
      </svg>
    </div>
  )
}
