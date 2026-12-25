import { useLayoutEffect, useRef } from 'react'

// Moves a full-screen chat (components/ChatFrame.jsx) with a phone's keyboard.
//
// The keyboard doesn't make the page shorter, it covers the bottom. Left alone,
// an iPhone also slides the whole page up, name included, and says how much is
// left to see only once the keyboard has stopped moving. So:
//   - on an iPhone a tap on the message box is caught, and the box focused from
//     here with "don't scroll" (react-aria does the same). Left to the iPhone,
//     anything done about it comes too late every other time. The box is also
//     invisible for that instant: the page doesn't slide for what can't be seen
//   - if the page slides after all, the frame glides the other way with it. The
//     iPhone says where it'll end up before it has moved, so jumping there at
//     once throws the name down the screen
//   - the keyboard's height is remembered, so the chat sets off with it. What
//     the screen reports afterwards (`visualViewport`) has the last word
//
// Nothing changes size: the message box is lifted, the messages get that much
// room under them, and both glide there. Set straight on the elements, with
// `data-kb` on the frame while the keyboard is up.
const KEYBOARD = 120 // px; anything less is a browser bar coming or going
const GLIDE_MS = 280
const GLIDE = `transform ${GLIDE_MS}ms cubic-bezier(0.38, 0.7, 0.125, 1)` // close to the iPhone keyboard's own
const WAIT = 1000 // ms for the keyboard to do as expected
const STILL = 150 // ms without a new height before it counts
const TAP = 700 // ms between a touch and the focus it caused
const HOLD = 350 // ms; longer is a press for the paste menu, not a tap
const SLOP = 10 // px a finger may move in a tap
const PAD = 12 // px under the message box above a keyboard
const TEXT_BOX = 'textarea, input'

// This phone's keyboard, upright and on its side: { p, l } in px. About the
// device, not the person, so it isn't synced.
const KEY = 'leon_keyboard'
const side = () => (window.innerWidth > window.innerHeight ? 'l' : 'p')
function known() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} }
}
function remember(px) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...known(), [side()]: px })) } catch { /* no storage */ }
}

const slidesPages = () => !!window.CSS?.supports?.('-webkit-touch-callout', 'none') // iPhone, iPad
const shiftOf = (el) => {
  const t = getComputedStyle(el).transform
  return t && t !== 'none' ? new DOMMatrix(t).m42 : 0
}

//   list      what scrolls
//   boxRef    the message box
//   atNewest  () => whether to stay at the newest message
// Gives back the refs for the rest:
//   outer     fills the screen, never moves
//   frame     what's drawn in it
//   clip      everything in the list: `body`, the messages, then `room`, the
//             empty space under them
export function useKeyboardGlide({ list, boxRef, atNewest }) {
  const outer = useRef(null)
  const frame = useRef(null)
  const clip = useRef(null)
  const body = useRef(null)
  const room = useRef(null)
  const stay = useRef(atNewest)
  useLayoutEffect(() => { stay.current = atNewest })

  useLayoutEffect(() => {
    const vv = window.visualViewport
    const el = frame.current
    if (!vv || !el) return undefined
    let up = 0 // px of keyboard the chat stands on now
    let slid = 0 // px the page has slid up, made up for by the frame
    let press = null // { x, y, t } of a finger on a text box
    let want = null // 'open' | 'shut' while it's ahead of the screen's own report
    let touched = -TAP
    let later, tidy, save

    const smooth = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches

    // Pinched in, less is visible too; the scale takes that back out.
    const measured = () => {
      const px = Math.round(outer.current.clientHeight - vv.height * vv.scale)
      return px > KEYBOARD ? px : 0
    }

    function go(px) {
      if (px === up) return
      const opening = !up
      up = px
      const box = boxRef?.current
      const gliding = smooth()
      const follow = !!stay.current?.()
      const from = list.current.scrollTop - shiftOf(body.current)

      el.toggleAttribute('data-kb', !!px)
      el.toggleAttribute('data-no-pull', !!px) // a refresh would lose what's typed
      let lift = px
      if (box) {
        // The room it keeps from the bottom edge goes behind the keyboard.
        // Held, as phones may drop that edge once the keyboard is up.
        if (opening) box.style.paddingBottom = getComputedStyle(box).paddingBottom
        lift = px && px - Math.max(0, parseFloat(box.style.paddingBottom) - PAD)
        if (!px) box.style.paddingBottom = ''
        box.style.transition = gliding ? GLIDE : 'none'
        box.style.transform = lift ? `translateY(${-lift}px)` : ''
      }

      const b = body.current.style
      b.transition = 'none'
      b.transform = ''
      room.current.style.height = px ? `${lift}px` : ''
      list.current.style.scrollPaddingBottom = px ? `${lift}px` : ''
      if (follow) list.current.scrollTop = list.current.scrollHeight
      // Already where they'll end up: start from where they were.
      const by = list.current.scrollTop - from
      clearTimeout(tidy)
      if (gliding && Math.abs(by) >= 1) {
        clip.current.style.overflow = 'hidden' // or the shift would lengthen the list
        b.transform = `translateY(${by}px)`
        void body.current.offsetHeight
        b.transition = GLIDE
        b.transform = 'translateY(0)'
      }
      tidy = setTimeout(() => {
        b.transition = ''
        b.transform = ''
        clip.current?.style.removeProperty('overflow')
      }, GLIDE_MS + 40)
    }

    function settle() {
      const px = measured()
      // Tapped and nothing came up: a real keyboard is attached.
      if (want === 'open' && !px) remember(0)
      want = null
      go(px)
    }
    function expect(what, px) {
      want = what
      clearTimeout(later)
      later = setTimeout(settle, WAIT)
      go(px)
    }

    // The page slid anyway: keep the name in sight.
    function follow(px) {
      if (px === slid) return
      // Sliding off or back is animated; a finger moving the page isn't.
      el.style.transition = smooth() && (!px || !slid) ? GLIDE : 'none'
      el.style.transform = px ? `translateY(${px}px)` : ''
      slid = px
    }

    function onScreen() {
      const px = measured()
      follow(px && Math.abs(vv.scale - 1) < 0.01 ? Math.max(0, Math.round(vv.offsetTop)) : 0)
      // iOS can leave the page slid up after the keyboard has gone.
      if (!px && window.scrollY) window.scrollTo(0, 0)
      clearTimeout(save)
      if (px) save = setTimeout(() => { if (measured() === px) remember(px) }, STILL)

      if (want === 'open' ? !px : want === 'shut' && px) return // not there yet
      clearTimeout(later)
      // On its way up, or a little taller than last time.
      if (want === 'open' && px !== up) later = setTimeout(settle, STILL)
      else {
        want = null
        go(px)
      }
    }

    function onDown(e) {
      const { clientX: x, clientY: y } = e.touches[0]
      press = e.touches.length === 1 && e.target.matches(TEXT_BOX) ? { x, y, t: e.timeStamp } : null
    }
    function onUp(e) {
      const p = press
      press = null
      const box = e.target
      if (!p || e.touches.length || e.timeStamp - p.t > HOLD) return
      const { clientX: x, clientY: y } = e.changedTouches[0]
      if (Math.hypot(x - p.x, y - p.y) > SLOP) return
      if (document.activeElement === box) {
        // In use: the tap moves the cursor. Unless its keyboard was put away.
        if (measured() || known()[side()] === 0) return
        box.blur()
      }
      e.preventDefault()
      blink(box)
      box.focus({ preventScroll: true })
    }
    function blink(box) {
      box.style.opacity = '0'
      setTimeout(() => { box.style.opacity = '' })
    }

    const onTouch = (e) => { if (e.pointerType !== 'mouse') touched = e.timeStamp }
    function onFocus(e) {
      const box = e.target
      if (!box.matches(TEXT_BOX) || e.timeStamp - touched > TAP) return
      if (slidesPages()) blink(box)
      const px = known()[side()]
      if (px && !measured()) expect('open', px)
    }
    function onBlur(e) {
      if (up && !e.relatedTarget?.matches?.(TEXT_BOX)) {
        // Still the page's focus: only the app was left, the keyboard stays.
        setTimeout(() => { if (up && !document.activeElement?.matches(TEXT_BOX)) expect('shut', 0) })
      }
    }

    onScreen()
    vv.addEventListener('resize', onScreen)
    vv.addEventListener('scroll', onScreen)
    if (slidesPages()) {
      el.addEventListener('touchstart', onDown, { passive: true })
      el.addEventListener('touchend', onUp) // stops the tap, so not passive
    }
    // Anywhere: Reply in a message's menu isn't in the frame.
    document.addEventListener('pointerdown', onTouch, true)
    document.addEventListener('pointerup', onTouch, true)
    el.addEventListener('focusin', onFocus)
    el.addEventListener('focusout', onBlur)
    return () => {
      clearTimeout(later)
      clearTimeout(tidy)
      clearTimeout(save)
      vv.removeEventListener('resize', onScreen)
      vv.removeEventListener('scroll', onScreen)
      el.removeEventListener('touchstart', onDown)
      el.removeEventListener('touchend', onUp)
      document.removeEventListener('pointerdown', onTouch, true)
      document.removeEventListener('pointerup', onTouch, true)
      el.removeEventListener('focusin', onFocus)
      el.removeEventListener('focusout', onBlur)
    }
  }, [list, boxRef])

  return { outer, frame, clip, body, room }
}
