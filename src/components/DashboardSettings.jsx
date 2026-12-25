import { Link } from 'react-router-dom'
import { LayoutGrid, Lock, RotateCcw } from 'lucide-react'
import Toggle from './Toggle'
import GlideSwitch from './GlideSwitch'
import ManagePhotos from './ManagePhotos'
import { cardSize, dashboardCard, isDefaultLayout, moveInList, photosBesideSession, resizeCard, sizeOptions, toggleCard } from '../lib/dashboardLayout'
import { usePc, usePhone } from '../lib/useMediaQuery'
import { useDashboardLayout } from '../lib/useDashboardLayout'
import { SortableList, SortableItem, DragHandle } from './Sortable'

// The profile page's "Dashboard" section. On a PC, a button to the dashboard
// itself, where the cards are arranged on the grid (DashboardGrid.jsx): a list
// says nothing about where they sit. Elsewhere: every card, a box to show it, and a
// grip to drag it into place. Saves on every change. The coaching banner isn't
// listed — it's fixed (lib/dashboardLayout.js). A locked card (the calendar)
// shows a lock instead of a box: it moves, but stays. The session card moves on
// a PC only, so it isn't listed. Cards are full width here, so only one that
// changes shape (Photos) has a size to pick, and on a tablet only: on a phone
// it's always small.
const BTN = 'rounded-full inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover px-4 py-2 no-underline cursor-pointer transition-colors'

export default function DashboardSettings() {
  const { layout, save, reset } = useDashboardLayout()
  const pc = usePc()
  const phone = usePhone()
  const hidden = new Set(layout.hidden)
  const ids = layout.order.filter((id) => !dashboardCard(id).pcOnly)

  const managePhotos = (className) => (
    <ManagePhotos shown={!hidden.has('photos')} size={cardSize(layout, 'photos')} pc={pc} phone={phone} className={className} />
  )

  if (pc) {
    return (
      <div className="flex flex-wrap gap-2">
        <Link to="/dashboard" state={{ editPage: true }} className={BTN}>
          <LayoutGrid className="w-3.5 h-3.5" /> Edit dashboard
        </Link>
        {managePhotos(BTN)}
      </div>
    )
  }

  return (
    <div>
      {managePhotos(`${BTN} mb-3`)}
      <SortableList ids={ids} onMove={(from, to) => save(moveInList(layout, ids, from, to))}>
        <ul className="list-none m-0 p-0 divide-y divide-border">
          {ids.map((id) => {
            const card = dashboardCard(id)
            const on = !hidden.has(id)
            return (
              <SortableItem key={id} id={id} as="li" className="flex items-center gap-3 py-2.5 bg-white">
                <label className={`flex items-start gap-3 flex-1 min-w-0 ${card.locked ? '' : 'cursor-pointer'}`}>
                  {card.locked ? (
                    <Lock className="mt-0.5 mx-2.5 w-4 h-4 shrink-0 text-text-light" role="img" aria-label="Always shown" />
                  ) : (
                    <Toggle checked={on} onChange={(e) => save(toggleCard(layout, id, e.target.checked))} />
                  )}
                  <span className="min-w-0">
                    <span className={`block text-[13px] font-medium break-words ${on ? 'text-text-primary' : 'text-text-light'}`}>
                      {card.label}
                    </span>
                    <span className="block text-[11px] text-text-light break-words">
                      {id === 'photos' && phone && photosBesideSession(layout) ? 'Next to today’s session' : card.sub}
                    </span>
                  </span>
                </label>
                {card.tabletSizes && !phone && on && (
                  <GlideSwitch
                    options={sizeOptions(id)}
                    value={cardSize(layout, id)}
                    onChange={(size) => save(resizeCard(layout, id, size))}
                    label={`${card.label} size`}
                    className="shrink-0"
                    itemClass="px-3 py-1.5 text-[12px]"
                  />
                )}
                <DragHandle label={`Reorder ${card.label}`} className="w-8 h-8" />
              </SortableItem>
            )
          })}
        </ul>
      </SortableList>
      <div className="flex justify-end mt-4 pt-4 border-t border-border">
        <button
          type="button"
          onClick={reset}
          disabled={isDefaultLayout(layout)}
          className="inline-flex items-center gap-1.5 text-[12px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer p-0 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset to default
        </button>
      </div>
    </div>
  )
}
