import { useEffect, useRef } from 'react'
import { Check, Minus, Plus, RotateCcw, X } from 'lucide-react'
import ConfirmModal from './ConfirmModal'
import { DASHBOARD_CARDS, isDefaultLayout } from '../lib/dashboardLayout'
import { useSlideCloses } from '../lib/swipeLayers'

// The floating bar while a PC's dashboard is being edited (DashboardGrid.jsx):
// Add cards, Reset, Done. In reach however far down the page you are.
//
// `open` is what it has open: 'add' (the cards that aren't on the page), 'reset'
// (are you sure) or null. `isEmpty` says a card has nothing to show yet: such a
// card can be on without being on the page, so it's listed here with its own −.
const BTN = 'inline-flex items-center gap-1.5 text-[13px] font-medium px-4 py-2.5 cursor-pointer transition-colors'
const QUIET = `${BTN} text-text-muted hover:text-text-primary bg-white border-none disabled:opacity-40 disabled:cursor-not-allowed`

export default function DashboardEditBar({ layout, isEmpty, open, setOpen, onAdd, onRemove, onReset, onDone, addRef }) {
  const box = useRef(null)
  const adding = open === 'add'
  useSlideCloses(() => setOpen(null), adding)

  useEffect(() => {
    if (!adding) return undefined
    const onDown = (e) => {
      if (!box.current?.contains(e.target)) setOpen(null)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [adding, setOpen])

  // The workout bubble steps aside while the page is being edited.
  useEffect(() => {
    document.documentElement.dataset.editingDashboard = ''
    return () => { delete document.documentElement.dataset.editingDashboard }
  }, [])

  const hidden = new Set(layout.hidden)
  const missing = DASHBOARD_CARDS.filter((c) => !c.locked && (hidden.has(c.id) || isEmpty(c.id)))

  return (
    <>
      <div ref={box} className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-3">
        {adding && (
          <div role="dialog" aria-label="Add cards" className="w-[640px] max-w-[calc(100vw-3rem)] rounded-card overflow-hidden bg-white border border-border-hover shadow-xl">
            <div className="flex items-center justify-between pl-5 pr-2 py-2 border-b border-border">
              <h2 className="font-heading text-base font-medium text-text-primary">Add cards</h2>
              <button
                type="button"
                onClick={() => setOpen(null)}
                aria-label="Close"
                className="p-2 text-text-light hover:text-text-primary bg-transparent border-none cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {missing.length ? (
              <ul className="list-none m-0 p-2 grid grid-cols-2 gap-1 overflow-y-auto max-h-[min(420px,55vh)]">
                {missing.map((card) => {
                  const on = !hidden.has(card.id)
                  const Icon = on ? Minus : Plus
                  return (
                    <li key={card.id}>
                      <button
                        type="button"
                        onClick={() => (on ? onRemove(card.id) : onAdd(card.id))}
                        aria-label={`${on ? 'Remove' : 'Add'} ${card.label}`}
                        className="rounded-box w-full h-full flex items-start gap-3 text-left px-3 py-2.5 bg-white hover:bg-cream border-none cursor-pointer transition-colors"
                      >
                        <Icon className="mt-0.5 w-4 h-4 shrink-0 text-text-muted" />
                        <span className="min-w-0">
                          <span className="block text-[13px] font-medium text-text-primary">{card.label}</span>
                          <span className="block text-[11px] text-text-light">{card.sub}</span>
                          {isEmpty(card.id) && (
                            <span className="block text-[11px] text-text-muted">{on ? 'On. ' : ''}Shows once there’s data</span>
                          )}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="px-5 py-6 text-[13px] text-text-muted">Every card is on the page.</p>
            )}
          </div>
        )}
        <div className="flex items-stretch rounded-full overflow-hidden bg-white border border-border-hover shadow-xl divide-x divide-border">
          <button ref={addRef} type="button" aria-expanded={adding} onClick={() => setOpen(adding ? null : 'add')} className={QUIET}>
            <Plus className="w-4 h-4" /> Add cards
          </button>
          <button type="button" onClick={() => setOpen('reset')} disabled={isDefaultLayout(layout)} className={QUIET}>
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
          <button type="button" onClick={onDone} className={`${BTN} px-6 bg-text-primary text-cream border-none hover:bg-accent-hover`}>
            <Check className="w-4 h-4" /> Done
          </button>
        </div>
      </div>
      {open === 'reset' && (
        <ConfirmModal
          title="Reset dashboard?"
          message="Cards, sizes and places all go back to default, on your phone too."
          confirmLabel="Reset"
          onConfirm={onReset}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}
