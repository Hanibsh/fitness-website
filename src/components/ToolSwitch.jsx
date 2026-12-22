import GlideSwitch from './GlideSwitch'

const SEX_OPTIONS = [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]

// The calculators' full-width switch. `options` as for GlideSwitch.
export default function ToolSwitch({ itemClass = 'py-3', ...rest }) {
  return <GlideSwitch itemClass={`flex-1 min-w-0 px-1.5 text-[13px] ${itemClass}`} {...rest} />
}

// `metric` and `imperial` are the labels: each calculator names the units it uses.
// Shares its row with the "?" (UnitHelp).
export function UnitSwitch({ value, onChange, metric, imperial }) {
  return <ToolSwitch options={[{ value: 'metric', label: metric }, { value: 'imperial', label: imperial }]} value={value} onChange={onChange} label="Units" className="flex-1 min-w-0" />
}

export function SexSwitch({ value, onChange }) {
  return <ToolSwitch options={SEX_OPTIONS} value={value} onChange={onChange} label="Sex" />
}
