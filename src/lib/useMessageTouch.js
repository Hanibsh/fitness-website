import { useEffect, useLayoutEffect, useRef } from 'react'
import { reducedMotion } from './glide'
import { CHAT_BACK_EDGE } from './swipeLayers'

// A finger on a chat's messages (components/Chat.jsx): slide one to the right to
// reply to it, hold one for its menu (components/MessageMenu.jsx).
//
// Everything that moves is written straight on the elements, by transform, so
// nothing re-renders under the finger. Touch only. The left edge is left to the
// slide that goes back (components/SwipeBack.jsx).
//
// It finds its way by attributes: `data-msg` is a message's whole row, with its
// id; `data-msg-body` in it is what slides; `data-msg-bubble` what can be held.
const LOCK = 8 // px before a touch counts as a slide
const SLANT = 1.2 // times further across than down
const REPLY = 52 // px that replies on letting go
const LOOSE = 64 // px it follows the finger one to one; stiffer after
const STIFF = 0.22
const PRESS = 120 // ms before a held message starts to give
const HOLD = 400 // ms
const BACK = 'transform 320ms cubic-bezier(0.25, 1.25, 0.4, 1)' // a little past, then still
const ARROW = 44 // px from the message to the arrow's far side

const xOf = (el) => {
  const t = getComputedStyle(el).transform
  return t && t !== 'none' ? new DOMMatrixReadOnly(t).e : 0
}

//   list     what holds the messages
//   arrow    the reply arrow, inside it
//   slides   whether there's anything to slide for
//   redo     changes when the list is a new element
//   onReply  (id) — called while the finger lifts, so it may open the keyboard
//   onHold   (id)
export function useMessageTouch({ list, arrow, slides, redo, onReply, onHold }) {
  const now = useRef({})
  useLayoutEffect(() => { now.current = { onReply, onHold } })

  useEffect(() => {
    const el = list.current
    if (!el) return undefined
    let t = null // { id, x, y, body, slides, sliding, held, from, ready }
    let pressing, holding

    const calm = () => {
      clearTimeout(pressing)
      clearTimeout(holding)
    }

    function settle(body) {
      body.style.transition = reducedMotion() ? 'none' : BACK
      body.style.transform = ''
    }

    function showArrow(x) {
      const a = arrow.current
      const p = Math.min(1, x / REPLY)
      a.style.transition = 'none'
      a.style.opacity = p
      a.style.transform = `translateX(${x}px) scale(${0.5 + p / 2})`
      const ready = x >= REPLY
      if (ready !== t.ready) {
        t.ready = ready
        a.toggleAttribute('data-ready', ready)
        if (ready) navigator.vibrate?.(8) // not on an iPhone
      }
    }
    function hideArrow() {
      const a = arrow.current
      if (!a) return
      a.style.transition = 'transform 200ms ease-out, opacity 200ms ease-out'
      a.style.opacity = 0
      a.style.transform = 'translateX(0) scale(0.5)'
      a.removeAttribute('data-ready')
    }

    // Lets go of the message without doing anything.
    function drop() {
      calm()
      if (t && !t.held) settle(t.body)
      if (t?.sliding) hideArrow()
      t = null
    }

    function onStart(e) {
      if (e.touches.length !== 1) return drop()
      const row = e.target.closest('[data-msg]')
      const body = row?.querySelector('[data-msg-body]')
      if (!body) return
      const { clientX: x, clientY: y } = e.touches[0]
      t = { id: row.dataset.msg, x, y, body, slides: slides && x >= CHAT_BACK_EDGE && !e.target.closest('video'), ready: false }
      if (!e.target.closest('[data-msg-bubble]')) return
      pressing = setTimeout(() => {
        if (reducedMotion()) return
        body.style.transition = `transform ${HOLD - PRESS}ms ease-out`
        body.style.transform = 'scale(0.97)'
      }, PRESS)
      holding = setTimeout(() => {
        t.held = true
        body.style.transition = 'none'
        body.style.transform = ''
        navigator.vibrate?.(10)
        now.current.onHold(t.id)
      }, HOLD)
    }

    function startSlide(x) {
      t.sliding = true
      t.from = xOf(t.body) // caught on its way back: carry on from there
      t.x = x // from here, so it doesn't jump
      t.body.style.transition = 'none'
      const box = el.getBoundingClientRect()
      const at = t.body.getBoundingClientRect()
      const a = arrow.current
      a.style.left = `${at.left - t.from - box.left - ARROW}px`
      a.style.top = `${at.top - box.top + at.height / 2 - a.offsetHeight / 2}px`
    }

    function onMove(e) {
      if (!t) return
      if (!t.held && !t.sliding) {
        if (e.touches.length !== 1) return drop()
        const { clientX, clientY } = e.touches[0]
        const dx = clientX - t.x
        const dy = Math.abs(clientY - t.y)
        if (Math.max(Math.abs(dx), dy) < LOCK) return
        if (!t.slides || dx < dy * SLANT) return drop() // scrolling, or to the left
        calm()
        startSlide(clientX)
      }
      // Ours now: the page neither scrolls nor pulls to refresh.
      if (e.cancelable) e.preventDefault()
      e.stopPropagation()
      if (t.held) return
      const x = Math.max(0, t.from + e.touches[0].clientX - t.x)
      const shown = x > LOOSE ? LOOSE + (x - LOOSE) * STIFF : x
      t.body.style.transform = `translateX(${shown}px)`
      showArrow(shown)
    }

    function onEnd(e) {
      if (!t) return
      const { id, sliding, held, ready } = t
      drop()
      if (!sliding && !held) return
      if (e.cancelable) e.preventDefault() // it wasn't a tap
      if (sliding && ready && e.type === 'touchend') now.current.onReply(id)
    }

    // Not passive: once a slide is ours the page has to stay where it is.
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd, { passive: false })
    el.addEventListener('touchcancel', onEnd)
    return () => {
      drop()
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
    }
  }, [list, arrow, slides, redo])
}
