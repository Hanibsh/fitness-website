import { motion } from 'framer-motion'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { categoryExercises, subcategoryExercises, subcategoryTiles, EXERCISE_COUNT } from '../lib/exerciseBank'
import { searchExercises } from '../lib/exerciseLibrary'
import { loggedNames } from '../lib/loggedExercises'
import { useSearchQuery } from '../lib/useSearchQuery'
import { matchesFilters, useBankFilters } from '../lib/useBankFilters'
import { categoryBySlug, SUBCATEGORIES, MUSCLE_INFO } from '../data/muscleInfo'
import BankFilters from '../components/BankFilters'
import GlideSwitch from '../components/GlideSwitch'
import ExerciseGrid, { useMyExercises } from '../components/ExerciseGrid'
import MuscleGuide from '../components/MuscleGuide'
import SearchField from '../components/SearchField'
import BackButton from '../components/BackButton'

function NotFound() {
  return (
    <div className="pt-24 pb-16 px-6 max-w-2xl mx-auto text-center">
      <BackButton />
      <p className="text-text-muted text-[15px]">Muscle group not found.</p>
    </div>
  )
}

// The group's muscles, on the group's own page and on each muscle's, always in
// the same spot, so you can hop between them. All is the whole group. Hopping
// keeps the search and filters and replaces the history step: Back leaves the
// group instead of replaying every muscle you tapped.
function MuscleSwitch({ category, sub, total }) {
  const navigate = useNavigate()
  const { search } = useLocation()
  const options = [
    { value: '', label: 'All', count: total, words: `All ${category.name}, ${total}` },
    ...subcategoryTiles(category.slug).map((t) => ({ value: t.slug, label: t.short, count: t.count, words: `${t.name}, ${t.count}` })),
  ]
  return (
    <GlideSwitch
      options={options}
      value={sub}
      onChange={(v) => navigate(`/exercises/group/${category.slug}${v ? `/${v}` : ''}${search}`, { replace: true, state: { keepScroll: true } })}
      label="Muscle"
      itemClass="px-2 min-[375px]:px-2.5 sm:px-3 py-2 text-[12px] sm:text-[13px] whitespace-nowrap"
      className="flex-wrap w-fit max-w-full mt-5"
    />
  )
}

// The hub's exercises, yours first.
function Exercises({ rows, mine }) {
  if (!rows.length) {
    return <p className="text-text-muted text-[14px] py-10 text-center">No exercises here yet.</p>
  }
  return <ExerciseGrid rows={mine.order(rows)} mine={mine} />
}

// Search box for a hub's exercises. It sits under the title rather than over
// the grid: the muscle guide above the grid is long, and on a phone the box
// would otherwise be a long scroll away from where you land. It floats once
// you scroll past it, so it's still there at the bottom of the grid.
function HubSearch({ name, query, setQuery }) {
  return (
    <SearchField
      variant="pill"
      floating
      value={query}
      onChange={setQuery}
      placeholder={`Search ${name.toLowerCase()}…`}
      className="max-w-md mt-5"
    />
  )
}

// While searching or filtering, the hub collapses to just the matches (the
// guide steps aside): best match first for a search, yours
// first otherwise. Nothing here? Hand it all to the whole bank rather than
// leaving a dead end — the movement may simply live under another group.
function Results({ name, rows, query, filters, mine }) {
  const { search } = useLocation()
  const q = query.trim()
  const byId = new Map(rows.map((e) => [e.id, e]))
  const found = q
    ? searchExercises(q, loggedNames(mine.logged), mine.starred).map((m) => byId.get(m.id)).filter(Boolean)
    : mine.order(rows)
  const hits = found.filter((e) => matchesFilters(e, filters, mine))
  const group = name.toLowerCase()
  const { show, gear, type } = filters
  // Only the first row picked, and nothing of theirs in this group at all.
  const bare = !q && !gear && !type
  const empty =
    show === 'logged' && !mine.ready ? 'Loading…'
    : bare && show === 'favourites' ? `No ${group} favourites yet. Tap a star.`
    : bare && show === 'logged' ? `No ${group} exercises logged yet.`
    : q ? `No ${group} exercises match “${q}”.`
    : `No ${group} exercises match.`
  return (
    <div className="mt-8">
      <p className="text-text-light text-[12px] mb-4">
        {hits.length} of {rows.length} {rows.length === 1 ? 'exercise' : 'exercises'}
      </p>
      {hits.length ? (
        <ExerciseGrid rows={hits} mine={mine} />
      ) : (
        <div className="text-center py-10">
          <p className="text-text-muted text-[14px] mb-2">{empty}</p>
          {!bare && (
            <Link
              to={`/exercises${search}`}
              className="text-[13px] text-text-primary underline underline-offset-2 hover:text-accent-hover"
            >
              Search all {EXERCISE_COUNT} exercises instead
            </Link>
          )}
        </div>
      )}
    </div>
  )
}

// One page for a whole group (/exercises/group/legs) and for one muscle in it
// (/exercises/group/legs/quads).
export default function ExerciseCategory() {
  const { cat, sub = '' } = useParams()
  const [query, setQuery] = useSearchQuery()
  const filters = useBankFilters()
  const { show, gear, type } = filters
  const narrowed = query.trim().length > 0 || filters.any
  const mine = useMyExercises(`${cat}/${sub}|${show}|${gear}|${type}`)
  const category = categoryBySlug(cat)
  if (!category) return <NotFound />
  const muscle = sub ? SUBCATEGORIES[sub] : null
  if (sub && muscle?.parent !== cat) return <NotFound />

  const all = categoryExercises(cat)
  const rows = muscle ? subcategoryExercises(sub) : all
  const { name } = muscle || category
  return (
    <div className="pt-24 pb-16 px-6">
      <div className="max-w-5xl mx-auto">
        <BackButton />
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <p className="text-[11px] uppercase tracking-[3px] text-text-light mb-2">{muscle ? category.name : 'Muscle group'}</p>
          <h1 className="font-heading text-3xl md:text-4xl font-medium text-text-primary tracking-tight">{name}</h1>
          {category.subs && <MuscleSwitch category={category} sub={sub} total={all.length} />}
          <HubSearch name={name} query={query} setQuery={setQuery} />
          <BankFilters filters={filters} rows={rows} canClear={narrowed} className="mt-3" />
          {narrowed ? (
            <Results name={name} rows={rows} query={query} filters={filters} mine={mine} />
          ) : (
            <>
              <MuscleGuide info={MUSCLE_INFO[sub || cat]} />
              <p className="text-text-light text-[12px] mb-4">
                {category.subs && !muscle ? 'All ' : ''}{rows.length} {rows.length === 1 ? 'exercise' : 'exercises'}
              </p>
              <Exercises rows={rows} mine={mine} />
            </>
          )}
        </motion.div>
      </div>
    </div>
  )
}
