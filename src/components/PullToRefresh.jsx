import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'

// Pull down from the top of any page to reload the app. Reloading also picks up
// a new deploy: navigations are network-first (vite.config.js).
//
// By touch: in the installed app only, where the phone has no pull-to-refresh
// of its own (a browser tab already does).
// On a computer: a two-finger swipe or the mouse wheel, everywhere, since no
// desktop browser has one. The navbar's Refresh icon does the same in a click.
//
// It stays out of the way: only from the very top of the page, never while a
// popup is open, never from a drag grip or an inner list that's scrolled, and
// only past a deliberate pull. A workout in progress is safe — the draft is
// saved on the device as it's typed.
//
// In local development (touch only), localStorage `leon_dev_ptr` = '1' turns it on in a
// normal tab so it can be tried.

const TRIGGER = 70 // px of (damped) pull that reloads
const MAX = 100

const WHEEL_SCALE = 0.14 // px of pull per px scrolled: 5 mouse notches reload
const WHEEL_GAP = 200 // ms without wheel events that ends one swipe
const WHEEL_REST = 400 // ms the page must have sat still at the top first
const WHEEL_SETTLE = 1000 // ms after load before a swipe counts
const WHEEL_RELEASE = 450 // ms without wheel events that lets go of the pull

function touchEnabled() {
  if (typeof window === 'undefined') return false
  const standalone = window.navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches
  if (standalone) return true
  if (!import.meta.env.DEV) return false
  try {
    return localStorage.getItem('leon_dev_ptr') === '1'
  } catch {
    return false
  }
}

// Whether a touch or swipe starting on `el` may begin a pull.
function canStartFrom(el) {
  if (window.scrollY > 0) return false
  if (document.querySelector('[role="dialog"]') || document.body.style.overflow === 'hidden') return false
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.matches?.('[aria-roledescription="sortable"], input[type="range"], textarea, [data-no-pull]')) return false
    if (n.scrollTop > 0) return false
  }
  return true
}

// The wheel is easier to set off by accident than a finger, so it also stays
// off while a text box is in use and over any list that scrolls by itself
// (reaching the top of a chat's history isn't asking for a refresh).
function canWheelFrom(el) {
  if (!canStartFrom(el)) return false
  const active = document.activeElement
  if (active?.matches?.('textarea, [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"])')) return false
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollHeight > n.clientHeight && /auto|scroll/.test(getComputedStyle(n).overflowY)) return false
  }
  return true
}

export default function PullToRefresh() {
  const [pull, setPull] = useState(0)
  // True from the first wheel pull on: the arrow then glides between notches
  // and back up, where a finger's pull tracks the finger exactly.
  const [glide, setGlide] = useState(false)
  const [reloading, setReloading] = useState(false)
  const start = useRef(null) // { x, y } of a touch that may become a pull
  const pullRef = useRef(0)

  useEffect(() => {
    if (!touchEnabled()) return
    const set = (v) => {
      pullRef.current = v
      setPull(v)
    }
    function onStart(e) {
      if (e.touches.length !== 1 || !canStartFrom(e.target)) {
        start.current = null
        return
      }
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    }
    function onMove(e) {
      if (!start.current) return
      const dy = e.touches[0].clientY - start.current.y
      const dx = e.touches[0].clientX - start.current.x
      // A sideways swipe, an upward scroll, or the page has moved: not a pull.
      if (dy <= 0 || Math.abs(dx) > dy || window.scrollY > 0) {
        if (pullRef.current) set(0)
        if (dy < 0 || window.scrollY > 0) start.current = null
        return
      }
      set(Math.min(MAX, dy * 0.5))
    }
    function onEnd() {
      if (!start.current) return
      start.current = null
      if (pullRef.current >= TRIGGER) {
        setReloading(true)
        window.location.reload()
      } else {
        set(0)
      }
    }
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: true })
    window.addEventListener('touchend', onEnd, { passive: true })
    window.addEventListener('touchcancel', onEnd, { passive: true })
    return () => {
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
      window.removeEventListener('touchcancel', onEnd)
    }
  }, [])

  useEffect(() => {
    const loadedAt = performance.now()
    let lastWheel = loadedAt
    let lastScroll = loadedAt
    let armed = false // this swipe began at rest at the top of the page
    let done = false
    let release = null
    const set = (v) => {
      pullRef.current = v
      setPull(v)
    }
    const letGo = () => {
      clearTimeout(release)
      armed = false
      if (pullRef.current) set(0)
    }
    function onScroll() {
      lastScroll = performance.now()
    }
    function onWheel(e) {
      const now = performance.now()
      const fresh = now - lastWheel > WHEEL_GAP
      lastWheel = now
      // ctrl + wheel (and a trackpad pinch) is zoom.
      if (done || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      if (e.deltaY >= 0 || window.scrollY > 0) {
        if (e.deltaY > 0 || window.scrollY > 0) letGo()
        return
      }
      // Only a new swipe can start a pull. The tail of the one that scrolled
      // up here, or of the one that just reloaded the page, never does.
      if (fresh && !pullRef.current) {
        armed = now - lastScroll > WHEEL_REST && now - loadedAt > WHEEL_SETTLE && canWheelFrom(e.target)
      }
      if (!armed) return
      const px = -e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? window.innerHeight : 1)
      setGlide(true)
      set(Math.min(MAX, pullRef.current + px * WHEEL_SCALE))
      clearTimeout(release)
      if (pullRef.current >= TRIGGER) {
        done = true
        setReloading(true)
        window.location.reload()
      } else {
        release = setTimeout(letGo, WHEEL_RELEASE)
      }
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('wheel', onWheel, { passive: true })
    return () => {
      clearTimeout(release)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('wheel', onWheel)
    }
  }, [])

  if (!pull && !reloading && !glide) return null
  const shown = reloading ? TRIGGER : pull
  const ready = reloading || pull >= TRIGGER
  return (
    <div
      className={`fixed left-0 right-0 z-[60] flex justify-center pointer-events-none ${glide ? 'transition-[top] duration-200 motion-reduce:transition-none' : ''}`}
      style={{ top: `calc(env(safe-area-inset-top, 0px) + 56px + ${shown * 0.6}px)` }}
      aria-hidden={!reloading}
      role={reloading ? 'status' : undefined}
    >
      <span
        className={`w-9 h-9 rounded-full bg-white border border-border flex items-center justify-center shadow-sm ${glide ? 'transition-opacity duration-200 motion-reduce:transition-none' : ''}`}
        style={{ opacity: Math.min(1, shown / TRIGGER) }}
      >
        <RefreshCw
          className={`w-4 h-4 ${ready ? 'text-text-primary' : 'text-text-light'} ${reloading ? 'animate-spin' : ''}`}
          style={reloading ? undefined : { transform: `rotate(${pull * 3}deg)` }}
        />
        {reloading && <span className="sr-only">Refreshing</span>}
      </span>
    </div>
  )
}
