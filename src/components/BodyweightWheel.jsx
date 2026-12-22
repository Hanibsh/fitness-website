import NumberWheel from './NumberWheel'

// Your bodyweight on a wheel: whole | .1, in kg or lbs. Every box that holds
// the person's own weight uses this; weights you lift stay typed.
//
//   imperial   lbs instead of kg
//   start      where it opens while empty: their last weigh-in when the
//              caller knows it, else a numeric placeholder, else 80 kg / 176 lbs
//
// Everything else (value, onValueChange, placeholder, className, aria-label…)
// passes through to NumberWheel, string in and out.

export const BODYWEIGHT_WHEEL = {
  kg: { min: 30, max: 250, start: 80 },
  lbs: { min: 66, max: 550, start: 176 },
}

export default function BodyweightWheel({ imperial = false, start, title = 'Bodyweight', ...rest }) {
  const b = imperial ? BODYWEIGHT_WHEEL.lbs : BODYWEIGHT_WHEEL.kg
  return (
    <NumberWheel
      min={b.min}
      max={b.max}
      step={0.1}
      suffix={imperial ? ' lbs' : ' kg'}
      start={start ?? b.start}
      title={title}
      aria-label={rest['aria-label'] || title}
      {...rest}
    />
  )
}
