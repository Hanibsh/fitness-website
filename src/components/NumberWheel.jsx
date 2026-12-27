import WheelField, { range } from './WheelPicker'

// Any bounded number on a wheel: a drop-in for NumberField where the number
// has a clear range (incline, sets, RIR, birth year…). Weights, calories and
// distances stay typed — too many exact values to spin through.
//
// The value in and out is a string, '' while empty, the same as NumberField.
//
//   min, max, step  the wheel's numbers
//   placeholder     the grey suggestion shown while empty; a number here is
//                   also where the wheel opens (Done takes it)
//   start           where it opens when empty and there's no numeric
//                   suggestion (default: min)
//   suffix          shown beside each number in the wheel ("%", " km/h")
//   format          how a number is written in the box and the wheel
//   title           the wheel's heading (falls back to aria-label)
//   clearable       offer Clear (default true)
//   onDone          Done (or Enter) calls this with the number instead of
//                   onValueChange, for a box where Done saves
//
// Fine decimal steps (0.1 on speed or a wrist) would make a wheel of
// a hundred-plus rows, so past 100 rows it splits in two: whole | fraction,
// like height's ft | in. The pick is clamped back into min–max.

const SPLIT_OVER = 100
const decimalsOf = (step) => (String(step).split('.')[1] || '').length
const isNum = (v) => v !== '' && v != null && Number.isFinite(Number(v))

export default function NumberWheel({
  value,
  onValueChange,
  min,
  max,
  step = 1,
  placeholder = '',
  start,
  suffix = '',
  format,
  title,
  clearable = true,
  onDone,
  ...rest
}) {
  const dp = decimalsOf(step)
  const round = (n) => Number(Math.min(max, Math.max(min, n)).toFixed(dp))
  const fmt = format || ((n) => String(Number(Number(n).toFixed(Math.max(dp, 0)))))
  const blank = !isNum(value)
  const opensOn = blank ? (isNum(placeholder) ? Number(placeholder) : start ?? min) : Number(value)
  const heading = title || rest['aria-label'] || ''
  const split = step < 1 && (max - min) / step > SPLIT_OVER

  let columns
  let toValue
  if (split) {
    const fracs = range(0, 1 - step, step).map((f) => Number(f.toFixed(dp)))
    const whole = Math.floor(opensOn + 1e-9)
    columns = [
      { values: range(Math.floor(min), Math.floor(max)), current: whole, label: `${heading} (whole)` },
      {
        values: fracs,
        current: opensOn - whole,
        label: `${heading} (decimal)`,
        decimals: true,
        format: (f) => `.${f.toFixed(dp).split('.')[1]}`,
        suffix,
      },
    ]
    toValue = ([w, f]) => round(w + f)
  } else {
    // In the wheel every row keeps its decimals (5.9, 6.0, 6.1) so the column
    // reads evenly; the box itself shows the trimmed number.
    const rowFmt = format || ((n) => Number(n).toFixed(dp))
    columns = [{ values: range(min, max, step), current: opensOn, label: heading, format: rowFmt, suffix }]
    toValue = ([v]) => round(v)
  }

  return (
    <WheelField
      title={heading}
      columns={columns}
      blank={blank}
      display={blank ? '' : fmt(value)}
      placeholder={placeholder}
      onPick={(picks) => onValueChange(String(toValue(picks)))}
      onDone={onDone ? (picks) => onDone(picks ? String(toValue(picks)) : value) : undefined}
      onClear={clearable ? () => onValueChange('') : undefined}
      {...rest}
    />
  )
}
