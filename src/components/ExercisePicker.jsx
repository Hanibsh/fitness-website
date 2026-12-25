import { useState, useRef, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { SearchX, Star } from 'lucide-react'
import { searchExercises } from '../lib/exerciseLibrary'
import { exerciseKey, loggedNames } from '../lib/loggedExercises'
import { useFavourites } from '../lib/useFavourites'
import { useLoggedExercises } from '../lib/useLoggedExercises'
import { useInjuryRisk } from '../lib/useInjuries'
import InjuryBadge from './InjuryBadge'
import SearchField from './SearchField'

// Searchable exercise picker: filters the exercise library as you type, your
// favourites first, then what you've logged (most-done first, or in the order
// `recentNames` gives), then the rest. Picking is
// restricted to the library — no free-text custom exercises — so every logged
// exercise has real muscle data behind it and counts toward effective volume.
export default function ExercisePicker({ onSelect, recentNames = null, onlyCategory, excludeCategory, placeholder = 'Search for an exercise…', autoFocus = false }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)
  const injuryRisk = useInjuryRisk()
  const { favourites } = useFavourites()
  const { logged } = useLoggedExercises(open)
  const mine = useMemo(() => recentNames || loggedNames(logged), [recentNames, logged])

  useEffect(() => {
    const onDoc = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  // Scope the library to this section: a resistance picker hides cardio moves,
  // a cardio picker shows only cardio.
  let results = open ? searchExercises(query, mine, favourites) : []
  if (onlyCategory) results = results.filter((m) => m.category === onlyCategory)
  if (excludeCategory) results = results.filter((m) => m.category !== excludeCategory)
  const matches = results.slice(0, query.trim() ? 8 : 30)

  function pick(m) {
    onSelect(m.name, m.category, m.id)
    setQuery('')
    setOpen(false)
  }

  return (
    <div ref={boxRef} className="relative">
      <SearchField
        value={query}
        onChange={(v) => { setQuery(v); setOpen(true) }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && matches[0]) { e.preventDefault(); pick(matches[0]) }
          else if (e.key === 'Escape') setOpen(false)
        }}
        maxLength={60}
        placeholder={placeholder}
        padY="py-3"
        autoFocus={autoFocus}
      />

      {open && (
        <div className="absolute z-30 left-0 right-0 mt-1 rounded-box bg-white border border-border max-h-64 overflow-y-auto shadow-lg">
          {matches.map((m) => (
            <button
              key={m.name}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(m)}
              className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left bg-transparent border-none border-b border-border cursor-pointer hover:bg-cream transition-colors"
            >
              <span className="min-w-0 text-[13px] text-text-primary">
                {m.name}
                {favourites.has(m.id) && <Star role="img" aria-label="Favourite" className="inline w-3 h-3 ml-1.5 -mt-0.5 fill-current" />}
              </span>
              {/* Warn at the point of choosing, not after it's in the session.
                  Not a link here — the row is already a button, and nesting one
                  inside it would swallow the pick. */}
              {injuryRisk.get(m.id)
                ? <InjuryBadge hit={injuryRisk.get(m.id)} compact asLink={false} />
                : <span className="text-[10px] uppercase tracking-wider text-text-light shrink-0">{logged.has(exerciseKey(m)) ? `Logged · ${m.category}` : m.category}</span>}
            </button>
          ))}

          {matches.length === 0 && query.trim() && (
            <div className="flex items-start gap-2 px-4 py-3">
              <SearchX className="w-3.5 h-3.5 text-text-light shrink-0 mt-0.5" />
              <p className="text-[12px] text-text-light leading-relaxed">
                No exercise found for “{query.trim()}”. Try a different search — only exercises in the library can be logged.{' '}
                <Link to="/contact" className="text-text-secondary underline hover:text-text-primary">
                  Can’t find it? Message me and I’ll add it to the library.
                </Link>
              </p>
            </div>
          )}

          {matches.length === 0 && !query.trim() && (
            <p className="px-4 py-3 text-[12px] text-text-light">Start typing to search…</p>
          )}
        </div>
      )}
    </div>
  )
}
