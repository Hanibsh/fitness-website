import { useLayoutEffect, useRef } from 'react'

const LOOKS = {
  box: 'rounded-full text-[13px] text-text-primary bg-white border border-border hover:border-border-hover px-4 py-2',
  text: 'py-1 text-[13px] font-medium text-text-muted hover:text-text-primary bg-transparent border-none px-0',
  row: 'w-full text-left px-3 py-2 bg-transparent border-none text-[11px] text-text-light hover:text-text-primary',
}

// Show more | Show less, at the end of a list that starts short. More adds a
// step; less goes back to the start, and the page moves with it so the end of
// the list stays under your finger. Any list that can grow uses this.
//
//   total, shown  how many there are, and how many are asked for
//   first, step   how many it starts with, and how many more a tap adds
//   onChange(n)   the new `shown`
//   onMore        there's more on the server: load it, once all of `total` shows
//   moreLabel     instead of "Show more"
export default function ShowMore({ total, shown, first, step = first, onChange, onMore = null, busy = false, moreLabel = 'Show more', look = 'box', className = 'mt-3' }) {
  const row = useRef(null)
  const heldAt = useRef(null) // where the buttons were when Show less was tapped

  useLayoutEffect(() => {
    if (heldAt.current == null) return
    const moved = row.current ? row.current.getBoundingClientRect().top - heldAt.current : 0
    heldAt.current = null
    if (moved) window.scrollBy(0, moved)
  })

  const hidden = shown < total
  const more = hidden || !!onMore
  const less = Math.min(shown, total) > first
  if (!more && !less) return null
  const button = `${LOOKS[look]} cursor-pointer transition-colors disabled:opacity-50`
  return (
    <div ref={row} className={`flex flex-wrap ${look === 'text' ? 'gap-x-5' : look === 'row' ? '' : 'gap-2'} ${className}`}>
      {more && (
        <button type="button" disabled={busy} onClick={() => (hidden ? onChange(shown + step) : onMore())} className={button}>
          {busy ? 'Loading…' : moreLabel}
        </button>
      )}
      {less && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            heldAt.current = row.current.getBoundingClientRect().top
            onChange(first)
          }}
          className={button}
        >
          Show less
        </button>
      )}
    </div>
  )
}
