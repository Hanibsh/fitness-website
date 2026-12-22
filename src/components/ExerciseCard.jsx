import { memo } from 'react'
import { Link } from 'react-router-dom'
import { primaryMuscles, titleCase } from '../lib/exerciseBank'
import { loggedLine } from '../lib/loggedExercises'
import FavouriteButton from './FavouriteButton'

// Deliberately rare mini-badge: only exercises the DB rates excellent on BOTH
// stimulus-to-fatigue and hypertrophy potential (~1 in 6) qualify, so a badge
// on a card still means something while scanning a grid.
function badges(e) {
  return e.sfr === 'excellent' && e.hypertrophyPotential === 'excellent' ? ['Top pick'] : []
}

// Compact card for one exercise in the bank (browse landing, hubs, search).
// `logged`: this exercise's entry from lib/loggedExercises.js, if it was ever
// done. `state`: where its page's back link returns to.
function ExerciseCard({ e, logged = null, favourite = false, onFavourite, state }) {
  const tags = badges(e)
  const line = loggedLine(logged)
  return (
    <div className="relative">
      <Link
        to={`/exercises/${e.id}`}
        state={state}
        className="block h-full bg-white border border-border rounded-xl p-4 no-underline hover:border-border-hover transition-all group"
      >
        <h3 className="font-heading text-[14px] font-medium text-text-primary group-hover:text-accent-hover transition-colors leading-snug pr-7">
          {e.name}
        </h3>
        <p className="text-text-muted text-[12px] mt-1.5">
          {titleCase(e.equipment)} · {titleCase(e.type)}
        </p>
        <p className="text-text-light text-[11px] mt-1 truncate">{primaryMuscles(e).join(', ')}</p>
        {line && <p className="text-text-secondary text-[11px] mt-1.5">{line}</p>}
        {tags.length > 0 && (
          <p className="mt-2 flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <span
                key={t}
                className="text-[10px] font-medium text-text-secondary border border-border rounded-full px-2 py-0.5"
              >
                {t}
              </span>
            ))}
          </p>
        )}
      </Link>
      {/* Beside the link, not in it: a tap on the star never opens the page. */}
      <FavouriteButton on={favourite} onToggle={() => onFavourite(e.id)} name={e.name} className="absolute top-1 right-1" />
    </div>
  )
}

export default memo(ExerciseCard)
