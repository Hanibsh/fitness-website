import { useState } from 'react'

// useState that this device remembers (localStorage, JSON). For small view
// choices — a sort order, a hidden note, a chart's range — not for data that
// should sync. `allowed`: the values it can take; anything else that's stored
// (an option since removed) reads as `initial`.
export function useStoredState(key, initial, allowed = null) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key)
      if (raw == null) return initial
      const saved = JSON.parse(raw)
      return allowed && !allowed.includes(saved) ? initial : saved
    } catch {
      return initial
    }
  })
  const set = (next) => {
    setValue(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* private mode: keep it for this visit */ }
  }
  return [value, set]
}
