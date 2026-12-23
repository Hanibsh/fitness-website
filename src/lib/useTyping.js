import { useEffect, useState } from 'react'

// Whether someone is typing on a phone, so floating things can get out of the
// keyboard's way (ChatTabs, WorkoutBubble).
const TEXT_BOX = 'textarea, [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"], [type="file"])'

// A phone's keyboard is up (or about to be). A computer has none to dodge.
const typingNow = () =>
  !!window.matchMedia?.('(pointer: coarse)').matches && !!document.activeElement?.matches?.(TEXT_BOX)

export function useTyping(pathname) {
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    // After the focus has landed: moving between two boxes isn't a stop.
    const check = () => setTimeout(() => setTyping(typingNow()))
    check()
    document.addEventListener('focusin', check)
    document.addEventListener('focusout', check)
    return () => {
      document.removeEventListener('focusin', check)
      document.removeEventListener('focusout', check)
    }
  }, [pathname])
  return typing
}
