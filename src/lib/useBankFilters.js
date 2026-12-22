// The exercise bank's filters, the same on its front page and every muscle
// page: whose (all, favourites, logged), what gear, what type. One pick from
// each, kept in the URL, so back from an exercise lands on the same results.
import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useSearchQuery } from './useSearchQuery'
import { TYPES, titleCase } from './exerciseBank'
import { AT_HOME_EQUIPMENT, GYM_EQUIPMENT } from '../data/equipmentGroups'

// "At home" stands for two of the DB's equipment values.
const isGear = (e, gear) => (gear === 'home' ? AT_HOME_EQUIPMENT.includes(e.equipment) : e.equipment === gear)

export const SHOW = [{ value: 'all', label: 'All' }, { value: 'favourites', label: 'Favourites' }, { value: 'logged', label: 'Logged' }]
const GEAR = [{ value: 'home', label: 'At home' }, ...GYM_EQUIPMENT.map((eq) => ({ value: eq, label: titleCase(eq) }))]
const KINDS = TYPES.map((t) => ({ value: t, label: titleCase(t) }))
const pickFrom = (options, value) => (options.some((o) => o.value === value) ? value : '')

// `any`: something is picked. `clear` empties the search box too.
export function useBankFilters() {
  const [showParam, setShow] = useSearchQuery('show')
  const [gearParam, setGear] = useSearchQuery('gear')
  const [typeParam, setType] = useSearchQuery('type')
  const [, setParams] = useSearchParams()
  const clear = useCallback(() => setParams({}, { replace: true }), [setParams])
  const show = pickFrom(SHOW, showParam) || 'all'
  const gear = pickFrom(GEAR, gearParam)
  const type = pickFrom(KINDS, typeParam)
  return { show, gear, type, any: show !== 'all' || !!gear || !!type, setShow, setGear, setType, clear }
}

// `mine`: useMyExercises (components/ExerciseGrid.jsx).
export function matchesFilters(e, { show, gear, type }, { starred, logged }) {
  return (
    (!gear || isGear(e, gear)) &&
    (!type || e.type === type) &&
    (show !== 'favourites' || starred.has(e.id)) &&
    (show !== 'logged' || logged.has(e.id))
  )
}

// The gear and types worth offering for `rows`: those it has any of, plus what's
// picked. A row left with one choice has nothing to choose. No `rows`: all.
export function filterOptions(rows, { gear, type }) {
  const offer = (options, picked, has) => {
    const left = rows ? options.filter((o) => o.value === picked || rows.some((e) => has(e, o.value))) : options
    return left.length > 1 || picked ? left : []
  }
  return { gear: offer(GEAR, gear, isGear), type: offer(KINDS, type, (e, t) => e.type === t) }
}
