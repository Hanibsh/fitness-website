import { useCallback, useSyncExternalStore } from 'react'

export function useMediaQuery(query) {
  const subscribe = useCallback(
    (onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query]
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

// A PC: a wide window and a mouse. A tablet on its side is wide enough too, but
// has no hover, so it keeps the phone's layout.
export const usePc = () => useMediaQuery('(min-width: 1024px) and (hover: hover) and (pointer: fine)')

// Narrower than Tailwind's `sm:`.
export const usePhone = () => useMediaQuery('(max-width: 639px)')
