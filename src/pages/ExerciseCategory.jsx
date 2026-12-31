import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { categoryExercises, subcategoryExercises, subcategoryTiles, EXERCISE_COUNT } from '../lib/exerciseBank'
import { searchExercises } from '../lib/exerciseLibrary'
import { loggedNames } from '../lib/loggedExercises'
import { useSearchQuery } from '../lib/useSearchQuery'
import { useFigureSex } from '../lib/useFigureSex'
import { useTyping } from '../lib/useTyping'
import { matchesFilters, useBankFilters } from '../lib/useBankFilters'
import { categoryBySlug, SUBCATEGORIES, MUSCLE_INFO } from '../data/muscleInfo'
import BankFilters from '../components/BankFilters'
import GlideSwitch from '../components/GlideSwitch'
import ExerciseGrid, { useMyExercises } from '../components/ExerciseGrid'
import MuscleGuide from '../components/MuscleGuide'
import MusclePicture, { hasPicture } from '../components/MusclePicture'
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

// Hop to another of the group's muscles; '' is the whole group. It keeps the
// search and filters and replaces the history step: Back leaves the group instead
// of replaying every muscle you tapped. The screen never jumps.
function useHop(slug) {
  const navigate = useNavigate()
  const { search } = useLocation()
  return (v) => navigate(`/exercises/group/${slug}${v ? `/${v}` : ''}${search}`, { replace: true, state: { keepScroll: true } })
}

// The group's muscles, so you can hop between them; All is the whole group.
function MuscleSwitch({ category, sub, total, onHop, itemClass = 'px-3 py-2 text-[13px]', className = '' }) {
  const go = useHop(category.slug)
  const options = [
    { value: '', label: 'All', count: total, words: `All ${category.name}, ${total}` },
    ...subcategoryTiles(category.slug).map((t) => ({ value: t.slug, label: t.short, count: t.count, words: `${t.name}, ${t.count}` })),
  ]
  function hop(v) {
    onHop?.()
    go(v)
  }
  return (
    <GlideSwitch
      options={options}
      value={sub}
      onChange={hop}
      label="Muscle"
      itemClass={`${itemClass} whitespace-nowrap`}
      className={`flex-wrap w-fit max-w-full ${className}`}
    />
  )
}

// The one after the last exercise, on a wider screen. The next muscle's list is
// longer or shorter, so the page scrolls by the difference: the switch stays put
// under the mouse.
function EndSwitch(props) {
  const box = useRef(null)
  const held = useRef(null) // where it was on the screen when tapped
  useLayoutEffect(() => {
    if (held.current == null) return
    window.scrollBy(0, box.current.getBoundingClientRect().top - held.current)
    held.current = null
  }, [props.sub])
  return (
    <div ref={box} className="max-sm:hidden mt-8">
      <MuscleSwitch {...props} onHop={() => { held.current = box.current.getBoundingClientRect().top }} className="mx-auto" />
    </div>
  )
}

// On a phone the switch lives at the bottom of the screen instead, always in
// reach. It says how tall it is (--tabs-room, as ChatTabs does), so the page
// ends clear of it and the workout bubble sits above it. It steps aside only
// while the keyboard is up. Outside the page: the page's fade-in is a transform,
// which would pin it to the page rather than the screen.
function BottomSwitch(props) {
  const { pathname } = useLocation()
  const typing = useTyping(pathname)
  const bar = useRef(null)
  useLayoutEffect(() => {
    const root = document.documentElement.style
    const measure = () => {
      const h = bar.current?.offsetHeight // 0 on a wider screen, where it's hidden
      if (h) root.setProperty('--tabs-room', `${h + 20}px`)
      else root.removeProperty('--tabs-room')
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(bar.current)
    return () => {
      watch.disconnect()
      root.removeProperty('--tabs-room')
    }
  }, [])
  const many = props.category.subs.length > 4 // Legs: two rows, not three
  return createPortal(
    <div
      ref={bar}
      className={`sm:hidden fixed bottom-[calc(0.75rem_+_env(safe-area-inset-bottom,0px))] left-0 right-0 z-30 flex justify-center px-3 pointer-events-none ${typing ? 'invisible' : ''}`}
    >
      <MuscleSwitch
        {...props}
        itemClass={`${many ? 'px-1.5 min-[375px]:px-2' : 'px-2 min-[375px]:px-3'} py-2.5 text-[12px]`}
        className={`justify-center shadow-lg ${typing ? '' : 'pointer-events-auto'}`}
      />
    </div>,
    document.body
  )
}

// The hub's exercises, yours first.
function Exercises({ rows, mine, lit }) {
  if (!rows.length) {
    return <p className="text-text-muted text-[14px] py-10 text-center">No exercises here yet.</p>
  }
  return <ExerciseGrid rows={mine.order(rows)} mine={mine} {...lit} />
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
function Results({ name, rows, query, filters, mine, lit }) {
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
        <ExerciseGrid rows={hits} mine={mine} {...lit} />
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
  const go = useHop(cat)
  const [sex, chooseSex] = useFigureSex()
  const category = categoryBySlug(cat)
  if (!category) return <NotFound />
  const muscle = sub ? SUBCATEGORIES[sub] : null
  if (sub && muscle?.parent !== cat) return <NotFound />

  const all = categoryExercises(cat)
  const rows = muscle ? subcategoryExercises(sub) : all
  const { name } = muscle || category
  const hops = { category, sub, total: all.length }
  const pictured = hasPicture(cat)
  const lit = pictured ? { group: cat, sex } : null
  // Chrome scrolls by itself to follow a card that's in both lists; Safari doesn't.
  // Off, so switching muscle leaves the page where it is in both.
  return (
    <div className="pt-24 pb-[calc(4rem_+_var(--tabs-room,0px))] px-6 [overflow-anchor:none]">
      <div className="max-w-5xl mx-auto">
        <BackButton />
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <p className="text-[11px] uppercase tracking-[3px] text-text-light mb-2">{muscle ? category.name : 'Muscle group'}</p>
          <h1 className="font-heading text-3xl md:text-4xl font-medium text-text-primary tracking-tight">{name}</h1>
          {category.subs && <MuscleSwitch {...hops} className="max-sm:hidden mt-5" />}
          <HubSearch name={name} query={query} setQuery={setQuery} />
          <BankFilters filters={filters} rows={rows} canClear={narrowed} className="mt-3" />
          {narrowed ? (
            <Results name={name} rows={rows} query={query} filters={filters} mine={mine} lit={lit} />
          ) : (
            <>
              {pictured ? (
                <div className="md:grid md:grid-cols-2 md:gap-6 md:items-start">
                  <MusclePicture group={cat} picked={sub} onPick={go} sex={sex} onSex={chooseSex} className="mt-6 max-sm:-mx-3" />
                  <MuscleGuide info={MUSCLE_INFO[sub || cat]} />
                </div>
              ) : (
                <MuscleGuide info={MUSCLE_INFO[sub || cat]} />
              )}
              <p className="text-text-light text-[12px] mb-4">
                {category.subs && !muscle ? 'All ' : ''}{rows.length} {rows.length === 1 ? 'exercise' : 'exercises'}
              </p>
              <Exercises rows={rows} mine={mine} lit={lit} />
            </>
          )}
          {category.subs && <EndSwitch {...hops} />}
        </motion.div>
        {category.subs && <BottomSwitch {...hops} />}
      </div>
    </div>
  )
}
