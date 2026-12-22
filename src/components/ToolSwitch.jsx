import GlideSwitch from './GlideSwitch'

const SEX_OPTIONS = [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]

// The full-width switch of the calculators, the profile and the split wizard.
// `options` as for GlideSwitch. `snug` is for three long words in a row: each
// takes the room its word needs, so they fit a 320px phone.
export default function ToolSwitch({ itemClass = 'py-3', snug = false, ...rest }) {
  const fit = snug ? 'flex-auto px-0.5 text-[12px] min-[375px]:text-[13px]' : 'flex-1 min-w-0 px-1.5 text-[13px]'
  return <GlideSwitch itemClass={`${fit} leading-tight ${itemClass}`} {...rest} />
}

// `metric` and `imperial` are the labels: each calculator names the units it uses.
// Shares its row with the "?" (UnitHelp).
export function UnitSwitch({ value, onChange, metric, imperial }) {
  return <ToolSwitch options={[{ value: 'metric', label: metric }, { value: 'imperial', label: imperial }]} value={value} onChange={onChange} label="Units" className="flex-1 min-w-0" />
}

export function SexSwitch(props) {
  return <ToolSwitch options={SEX_OPTIONS} label="Sex" {...props} />
}
