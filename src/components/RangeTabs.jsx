import { PROGRESS_RANGES } from '../lib/useProgressLines'
import GlideSwitch from './GlideSwitch'

const OPTIONS = PROGRESS_RANGES.map((r) => ({ value: r.id, label: r.label }))

// 1M · 3M · 6M · 1Y · All — the one range a progress view is drawn over.
export default function RangeTabs({ value, onChange, className = '' }) {
  return <GlideSwitch options={OPTIONS} value={value} onChange={onChange} label="Time range" itemClass="flex-1 py-1.5 text-[12px]" className={className} />
}
