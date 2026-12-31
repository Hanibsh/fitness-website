import { memo } from 'react'
import { Link } from 'react-router-dom'
import { primaryMuscles, titleCase } from '../lib/exerciseBank'
import { loggedLine } from '../lib/loggedExercises'
import FavouriteButton from './FavouriteButton'
import { MuscleThumb } from './MusclePicture'

// Deliberately rare mini-badge: only exercises the DB rates excellent on BOTH
// stimulus-to-fatigue and hypertrophy potential (~1 in 6) qualify, so a badge
// on a card still means something while scanning a grid.
function badges(e) {
  return e.sfr === 'excellent' && e.hypertrophyPotential === 'excellent' ? ['Top pick'] : []
}

// How many working sets of it you've logged, on a gold ribbon hanging from the
// top edge beside the star.
function SetsRibbon({ sets }) {
  return (
    <span className="absolute -top-px right-11 min-w-[34px] h-[40px] px-1.5 pt-1.5 bg-ribbon text-[#101116] text-center [clip-path:polygon(0_0,100%_0,100%_100%,50%_82%,0_100%)]">
      <span className="block text-[12px] font-semibold leading-none">{sets.toLocaleString('en-US')}</span>{' '}
      <span className="block text-[10px] leading-none mt-0.5">{sets === 1 ? 'set' : 'sets'}</span>
    </span>
  )
}

// Compact card for one exercise in the bank (browse landing, hubs, search).
// `logged`: this exercise's entry from lib/loggedExercises.js, if it was ever
// done. `group`, `sex`: show the group's picture, lit by what this one works. It
// has the bottom right corner, so the lines beside it stop short.
function ExerciseCard({ e, logged = null, favourite = false, onFavourite, group = null, sex }) {
  const tags = badges(e)
  const line = loggedLine(logged)
  const sets = logged?.sets || 0
  const room = group ? 'pr-[76px]' : ''
  return (
    <div className="relative">
      <Link
        to={`/exercises/${e.id}`}
        className="relative block h-full bg-white border border-border rounded-xl p-4 no-underline hover:border-border-hover transition-all group"
      >
        <h3 className={`font-heading text-[14px] font-medium text-text-primary group-hover:text-accent-hover transition-colors leading-snug ${sets ? 'pr-[72px]' : 'pr-7'}`}>
          {e.name}
        </h3>
        <p className={`text-text-muted text-[12px] mt-1.5 ${room}`}>
          {titleCase(e.equipment)} · {titleCase(e.type)}
        </p>
        <p className={`text-text-light text-[11px] mt-1 ${group ? '' : 'truncate'} ${room}`}>{primaryMuscles(e).join(', ')}</p>
        {sets > 0 && <SetsRibbon sets={sets} />}
        {line && <p className={`text-text-secondary text-[11px] mt-1.5 ${room}`}>{line}</p>}
        {tags.length > 0 && (
          <p className={`mt-2 flex flex-wrap gap-1.5 ${room}`}>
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
        {group && <MuscleThumb group={group} sex={sex} muscles={e.muscles} className="absolute bottom-2.5 right-3 w-[72px]" />}
      </Link>
      {/* Beside the link, not in it: a tap on the star never opens the page. */}
      <FavouriteButton on={favourite} onToggle={() => onFavourite(e.id)} name={e.name} className="absolute top-1 right-1" />
    </div>
  )
}

export default memo(ExerciseCard)
