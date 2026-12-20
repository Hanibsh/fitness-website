import { useState } from 'react'

// useState that this device remembers (localStorage, JSON). For small view
// choices — a sort order, a hidden note — not for data that should sync.
export function useStoredState(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw == null ? initial : JSON.parse(raw)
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
