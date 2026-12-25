import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { useSlideCloses } from '../lib/swipeLayers'

// A set's number is its menu: set type, the left/right split, and Remove.
// Remove used to be an 18px X beside the done tick — the button you hit
// between every set — so a slightly-off thumb deleted the set. Behind the
// number it takes a deliberate second tap, and the row has room for a done
// tick you can actually hit.
//
// `items`: { label, onSelect, checked?, destructive? } or { divider: true }.
// `checked` (true/false) makes it one of a radio group. With no items there's
// nothing to open, so the label renders as plain text.
export default function SetMenu({ label, ariaLabel, items, className = '', buttonClassName = '' }) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef(null)
  const menuRef = useRef(null)
  useSlideCloses(() => setOpen(false), open)

  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    menuRef.current?.querySelector('button')?.focus({ preventScroll: true })
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  if (!items.length) return <span className={`${className} ${buttonClassName}`}>{label}</span>

  return (
    <div className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        className={`min-h-[44px] -my-1 inline-flex items-center bg-transparent border-none cursor-pointer p-0 ${buttonClassName}`}
      >
        {label}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} aria-hidden="true" />
          <div
            ref={menuRef}
            role="menu"
            aria-label={ariaLabel}
            className="rounded-box absolute left-0 top-full z-30 mt-1 w-52 max-w-[calc(100vw-3rem)] bg-white border border-border shadow-lg py-1.5"
          >
            {items.map((it, i) =>
              it.divider ? (
                <div key={`d${i}`} role="separator" className="my-1 border-t border-border" />
              ) : (
                <button
                  key={it.label}
                  type="button"
                  role={it.checked == null ? 'menuitem' : 'menuitemradio'}
                  aria-checked={it.checked == null ? undefined : it.checked}
                  onClick={() => {
                    setOpen(false)
                    it.onSelect()
                  }}
                  className={`w-full min-h-[44px] flex items-center justify-between gap-2 px-3 text-left text-[14px] bg-transparent border-none cursor-pointer hover:bg-cream ${
                    it.destructive ? 'text-red-700 dark:text-red-400' : 'text-text-primary'
                  }`}
                >
                  <span>{it.label}</span>
                  {it.checked && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
                </button>
              )
            )}
          </div>
        </>
      )}
    </div>
  )
}
