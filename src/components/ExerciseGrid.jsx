import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useFavourites } from '../lib/useFavourites'
import { useLoggedExercises } from '../lib/useLoggedExercises'
import { sortMine } from '../lib/loggedExercises'
import ExerciseCard from './ExerciseCard'

const NO_TAPS = new Map()

// What the bank knows about you: favourites, what you've logged, and `order`,
// which puts a list your way round. `order` and `starred` leave out the stars
// tapped since `view` last changed: a card fills its star without jumping away
// from under your finger, and one you un-star by mistake is still there to tap
// again.
export function useMyExercises(view = '') {
  const { favourites, toggle } = useFavourites()
  const { logged, ready } = useLoggedExercises()
  const [taps, setTaps] = useState({ view, was: NO_TAPS }) // id → starred before the tap
  const was = taps.view === view ? taps.was : NO_TAPS
  const latest = useRef(null)
  useEffect(() => {
    latest.current = (id) => {
      if (!was.has(id)) setTaps({ view, was: new Map(was).set(id, favourites.has(id)) })
      toggle(id)
    }
  })
  const onFavourite = useCallback((id) => latest.current(id), [])
  const starred = useMemo(() => {
    const set = new Set(favourites)
    for (const [id, on] of was) {
      if (on) set.add(id)
      else set.delete(id)
    }
    return set
  }, [favourites, was])
  const order = useCallback((rows) => sortMine(rows, starred, logged), [starred, logged])
  return { favourites, starred, logged, ready, order, onFavourite }
}

// Exercise cards in a grid. `mine`: useMyExercises. `backLabel`: what an
// exercise's page calls the way back here, search and filters included.
export default function ExerciseGrid({ rows, mine, backLabel }) {
  const { pathname, search } = useLocation()
  const state = useMemo(() => ({ backTo: pathname + search, backLabel }), [pathname, search, backLabel])
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {rows.map((e) => (
        <ExerciseCard key={e.id} e={e} logged={mine.logged.get(e.id)} favourite={mine.favourites.has(e.id)} onFavourite={mine.onFavourite} state={state} />
      ))}
    </div>
  )
}
