import { useId, useState } from 'react'
import { ChevronRight } from 'lucide-react'

// The exercises behind one muscle's number (lib/muscleSources.js).
export function SourceList({ sources, id, className = '' }) {
  return (
    <ul id={id} className={`list-none m-0 p-0 pl-3 border-l border-border space-y-1.5 text-[11px] ${className}`}>
      {sources.map((s) => (
        <li key={s.name} className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 break-words text-text-muted">
            {s.name}
            {s.sets != null && (
              <span className="text-text-light whitespace-nowrap">
                {' '}· {s.sets} set{s.sets === 1 ? '' : 's'}
              </span>
            )}
            {s.parts && (
              <span className="block text-text-light">
                {s.parts.length === 1 ? s.parts[0].muscle : s.parts.map((p) => `${p.muscle} ${p.credit}`).join(' · ')}
              </span>
            )}
          </span>
          <span className="shrink-0 tabular-nums text-text-primary">{s.credit}</span>
        </li>
      ))}
    </ul>
  )
}

// A muscle's row that opens to its exercises, in place. The button lies over the
// row instead of around it, so a row can hold a link of its own (give that link
// `relative z-10`). `children` gets the arrow, to put beside the muscle's name.
// Without `sources` it's just the row. Each row opens on its own: closing
// another one would move the row under your finger. `tight` is a smaller arrow,
// where the name has no width to spare.
export default function SourceRow({ sources, label, className = '', tight = false, listClass = 'mt-1.5 ml-1', children }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  if (!sources?.length) return <div className={className}>{children(null)}</div>
  return (
    <>
      <div className={`relative ${className}`}>
        {children(
          <ChevronRight aria-hidden className={`inline-block align-[-2px] ${tight ? 'ml-0.5 w-2.5 h-2.5' : 'ml-1 w-3 h-3'} shrink-0 text-text-light transition-transform ${open ? 'rotate-90' : ''}`} />
        )}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          aria-label={`${label}: exercises`}
          onClick={() => setOpen(!open)}
          className="absolute inset-0 w-full h-full p-0 rounded-lg bg-transparent border-none cursor-pointer"
        />
      </div>
      {open && <SourceList id={id} sources={sources} className={listClass} />}
    </>
  )
}
