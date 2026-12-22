import { useLayoutEffect, useRef } from 'react'

// Plays a capture from lib/setMotion.js as soon as the change it was taken for
// is drawn. `changed` is the state that change goes into.
//   const slide = useSlide(draft)
//   slide(captureSets(card)); setDraft(…)
export function useSlide(changed) {
  const motion = useRef(null)
  useLayoutEffect(() => {
    const m = motion.current
    motion.current = null
    m?.play()
  }, [changed])
  return (m) => { motion.current = m }
}
