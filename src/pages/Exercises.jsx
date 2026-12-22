import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { searchExercises } from '../lib/exerciseLibrary'
import { useSearchQuery } from '../lib/useSearchQuery'
import {
  allByCategory,
  bankCategories,
  getFullExercise,
  EXERCISE_COUNT,
} from '../lib/exerciseBank'
import { loggedNames } from '../lib/loggedExercises'
import { matchesFilters, useBankFilters } from '../lib/useBankFilters'
import BankFilters from '../components/BankFilters'
import ExerciseGrid, { useMyExercises } from '../components/ExerciseGrid'
import InteractiveAnatomy from '../components/InteractiveAnatomy'
import SearchField from '../components/SearchField'

const EMPTY = { favourites: 'No favourites yet. Tap a star.', logged: 'Nothing logged yet.' }

// Compact category link — the keyboard/screen-reader path and quick nav that
// sits under the interactive anatomy hero.
function CategoryPill({ cat }) {
  return (
    <Link
      to={`/exercises/group/${cat.slug}`}
      className="inline-flex items-baseline gap-1.5 bg-white border border-border rounded-full px-3.5 py-1.5 no-underline hover:border-border-hover transition-colors group"
    >
      <span className="text-[13px] font-medium text-text-primary group-hover:text-accent-hover transition-colors">
        {cat.name}
      </span>
      <span className="text-text-light text-[11px]">{cat.count}</span>
    </Link>
  )
}

export default function Exercises() {
  // All in the URL, so back from an exercise lands on the same results — and
  // so a muscle hub's "search the whole bank" link can hand its query over.
  const [query, setQuery] = useSearchQuery()
  const filters = useBankFilters()
  const { show, gear, type } = filters

  const q = query.trim()
  const mine = useMyExercises(`${show}|${gear}|${type}|${q}`)
  const { starred, logged, order } = mine
  const picked = !!q || filters.any

  // A search, or a pick from the first row, is one flat list. Gear and type on
  // their own keep the muscle-group sections. Nothing picked: the body map.
  const { list, sections } = useMemo(() => {
    if (!picked) return {}
    const matches = (e) => matchesFilters(e, { show, gear, type }, { starred, logged })
    if (q) return { list: searchExercises(q, loggedNames(logged), starred).map((m) => getFullExercise(m.id)).filter((e) => e && matches(e)) }
    const groups = allByCategory()
    if (show !== 'all') return { list: order(groups.flatMap(([, rows]) => rows).filter(matches)) }
    return { sections: groups.map(([cat, rows]) => [cat, order(rows.filter(matches))]).filter(([, rows]) => rows.length) }
  }, [picked, q, show, gear, type, starred, logged, order])

  const categories = useMemo(() => (picked ? null : bankCategories()), [picked])
  // Nothing in it at all, or just nothing that fits the other picks?
  const bare = show === 'favourites' ? !starred.size : show === 'logged' && !logged.size

  return (
    <div className="pt-24 pb-16 px-6">
      <div className="max-w-5xl mx-auto">
        <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-10">
          <p className="text-[11px] uppercase tracking-[3px] text-text-light mb-4">Exercise Bank</p>
          <h1 className="font-heading text-4xl md:text-5xl font-medium text-text-primary mb-3 tracking-tight">
            Every exercise, explained
          </h1>
          <p className="text-text-muted text-[15px]">
            {EXERCISE_COUNT} movements.
          </p>
        </motion.div>

        {/* Search — floats under the navbar once you scroll past it */}
        <SearchField
          variant="pill"
          floating
          value={query}
          onChange={setQuery}
          placeholder="Search exercises, muscles…"
          className="max-w-md mx-auto mb-4"
        />

        <BankFilters filters={filters} canClear={picked} center className="mb-8" />

        {/* Interactive anatomy hero + category pills (pristine view) */}
        {categories && (
          <div>
            <InteractiveAnatomy />
            <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
              {categories.map((cat) => (
                <CategoryPill key={cat.slug} cat={cat} />
              ))}
            </div>
          </div>
        )}

        {/* One flat list */}
        {list && (
          <div>
            {list.length ? (
              <>
                <p className="text-text-light text-[12px] mb-4">
                  {list.length} {list.length === 1 ? 'exercise' : 'exercises'}
                </p>
                <ExerciseGrid rows={list} mine={mine} backLabel="Exercise bank" />
              </>
            ) : (
              <p className="text-text-muted text-[14px] text-center py-10">
                {show === 'logged' && !mine.ready ? 'Loading…' : bare ? EMPTY[show] : 'No exercises match.'}
              </p>
            )}
          </div>
        )}

        {/* Filtered category sections (gear or type only) */}
        {sections &&
          (sections.length ? (
            sections.map(([category, rows]) => (
              <section key={category} className="mb-11">
                <h2 className="font-heading text-lg font-medium text-text-primary mb-4">
                  {category} <span className="text-text-light text-sm font-normal">· {rows.length}</span>
                </h2>
                <ExerciseGrid rows={rows} mine={mine} backLabel="Exercise bank" />
              </section>
            ))
          ) : (
            <p className="text-text-muted text-[14px] text-center py-10">No exercises match.</p>
          ))}
      </div>
    </div>
  )
}
