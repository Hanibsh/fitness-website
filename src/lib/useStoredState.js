import { useEffect, useState } from 'react'
import { onChoice, readChoice, writeChoice } from './choices'

// useState that's remembered: on this device, and signed in on the account, so
// it follows you between phone and PC (lib/choices.js). For small view choices
// (a sort order, a hidden note, a chart's range), not for data. `allowed`: the
// values it can take; anything else that's stored (an option since removed)
// reads as `initial`.
//
// The state is React's own, not the store's, so a switch can still redraw its
// card as a transition (GlideSwitch).
export function useStoredState(key, initial, allowed = null) {
  const read = () => {
    const saved = readChoice(key)
    return saved === undefined || (allowed && !allowed.includes(saved)) ? initial : saved
  }
  const [state, setState] = useState(() => ({ key, value: read() }))

  // Changed somewhere else: another card, or another device.
  useEffect(() => {
    const update = () => {
      const value = read()
      setState((s) => (s.key === key && Object.is(s.value, value) ? s : { key, value }))
    }
    update()
    return onChoice(key, update)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (value) => {
    setState({ key, value })
    writeChoice(key, value)
  }
  return [state.key === key ? state.value : read(), set]
}
