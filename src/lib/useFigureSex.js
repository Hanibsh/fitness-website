import { useEffect, useState } from 'react'
import { useAuth } from './auth'
import { SEXES, readAnatomySexChoice, writeAnatomySex } from '../data/anatomyRegions'

export const SEX_OPTIONS = SEXES.map((s) => ({ value: s.id, label: s.label }))

// Which figure the muscle pictures show, the same everywhere: [sex, choose].
export function useFigureSex() {
  const { profile } = useAuth()
  const [sex, setSex] = useState(() => readAnatomySexChoice() || 'female')

  // The profile arrives after first paint, so the saved sex can't be a useState
  // initializer. An explicit toggle choice always wins over it.
  useEffect(() => {
    const chosen = readAnatomySexChoice()
    if (!chosen && (profile?.sex === 'male' || profile?.sex === 'female')) setSex(profile.sex)
  }, [profile])

  const choose = (id) => {
    setSex(id)
    writeAnatomySex(id)
  }
  return [sex, choose]
}
