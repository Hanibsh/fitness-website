import { filterOptions, SHOW } from '../lib/useBankFilters'
import GlideSwitch from './GlideSwitch'

const ITEM = 'text-[11px] min-[375px]:text-[12px] px-2.5 min-[375px]:px-3 py-1.5 whitespace-nowrap'

// The exercise bank's filter pills. A second tap on gear or type clears it.
// `filters`: useBankFilters. `rows`: the page's exercises, so gear and types it
// has none of aren't offered. `canClear`: there's something to clear.
export default function BankFilters({ filters, rows = null, canClear, center = false, className = '' }) {
  const { show, gear, type, setShow, setGear, setType, clear } = filters
  const options = filterOptions(rows, filters)
  return (
    <div className={`flex flex-col gap-2 ${center ? 'items-center' : 'items-start'} ${className}`}>
      <GlideSwitch look="soft" options={SHOW} value={show} onChange={(v) => setShow(v === 'all' ? '' : v)} label="Show" itemClass={ITEM} />
      <div className={`flex flex-wrap items-center gap-2 ${center ? 'justify-center' : ''}`}>
        {options.gear.length > 0 && <GlideSwitch look="soft" clearable options={options.gear} value={gear} onChange={setGear} label="Equipment" itemClass={ITEM} />}
        {options.type.length > 0 && <GlideSwitch look="soft" clearable options={options.type} value={type} onChange={setType} label="Type" itemClass={ITEM} />}
      </div>
      {canClear && (
        <button
          onClick={clear}
          className="text-[12px] px-3 py-1 text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer underline underline-offset-2"
        >
          Clear
        </button>
      )}
    </div>
  )
}
