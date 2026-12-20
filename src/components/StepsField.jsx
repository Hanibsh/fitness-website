import WheelField, { range } from './WheelPicker'

// Daily steps on a wheel, 0–40,000 in 500s. 500 steps is about 20 kcal, so
// the calculators lose nothing to the rounding. An exact number already in
// the box (8,432 from before) stays as it is unless you spin the wheel. The
// value in and out is a plain string of digits, as the typed box gave.

const STEPS = range(0, 40000, 500)
const fmt = (n) => Number(n).toLocaleString('en-US')

export default function StepsField({ value, onValueChange, start = 8000, title = 'Daily steps', className = '', ...rest }) {
  const blank = value === '' || value == null || !Number.isFinite(Number(value))
  return (
    <WheelField
      title={title}
      aria-label={title}
      columns={[{ values: STEPS, current: blank ? start : Number(value), label: 'Steps', format: fmt }]}
      blank={blank}
      display={blank ? '' : fmt(value)}
      placeholder={fmt(start)}
      onPick={([n]) => onValueChange(String(n))}
      onClear={() => onValueChange('')}
      className={className}
      {...rest}
    />
  )
}
