// Opens the one QuickCalculator (mounted in App.jsx) from anywhere: the
// navbar's icon toggles it, the Tools card opens it.
export const OPEN_EVENT = 'leon:calculator-open'
export const TOGGLE_EVENT = 'leon:calculator-toggle'

export function openCalculator() {
  window.dispatchEvent(new Event(OPEN_EVENT))
}

export function toggleCalculator() {
  window.dispatchEvent(new Event(TOGGLE_EVENT))
}
