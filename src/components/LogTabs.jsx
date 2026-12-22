import { Link } from 'react-router-dom'
import { SWITCH_BOX, SWITCH_PILL } from '../lib/glide'

// The log's switcher: the sessions you train, and the injuries that change
// what you should be doing. Rendered at the top of both pages so they read as
// one place rather than two addresses. The split and the calendar used to sit
// here too; they have their own places in the top bar now (Programs and
// Calendar), so this area is only about what you did and what hurts.
//
// Drawn like a GlideSwitch, but these are two pages, so nothing glides.
//
// `active` is the current tab's path.
const TABS = [
  { to: '/log', label: 'Log' },
  { to: '/injuries', label: 'Injuries' },
]

export default function LogTabs({ active }) {
  return (
    // The scroller is a floor for large-text accessibility settings, not the
    // plan: at every normal size both labels fit without it.
    <div className="-mt-1.5 py-1.5 mb-[34px] overflow-x-auto">
      <div className={`inline-flex ${SWITCH_BOX} border-border bg-white`}>
        {TABS.map((t) => {
          const isActive = t.to === active
          return (
            <Link
              key={t.to}
              to={t.to}
              aria-current={isActive ? 'page' : undefined}
              className={`tap-44 shrink-0 px-3 py-1.5 text-[13px] font-medium no-underline transition-colors ${SWITCH_PILL} ${
                isActive ? 'bg-text-primary text-cream' : 'text-text-muted hover:text-text-primary'
              }`}
            >
              {t.label}
            </Link>
          )
        })}
      </div>
    </div>
  )
}
