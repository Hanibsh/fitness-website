// Going back, the one way the whole app does it: the Back button
// (components/BackButton.jsx) and the left-to-right slide (SwipeBack.jsx).
//
// Back is a real step back in the browser's history, so you return to exactly
// the page you came from, with its search, state and scroll as you left them,
// and the phone's own back gesture agrees with ours. A link to "the page
// above" would add a step instead, and the two would bounce you to and fro.
//
// The trail remembers which page each history step was (React Router numbers
// them: history.state.idx), so Back can pass over a page that's since been
// deleted, and one that's the page you're already on. Kept per tab, so a reload
// keeps it. With nothing behind you — opened from a link, or the account
// changed — Back goes to the page above this one (parentOf).
//
// The trail itself is pure and tested by scripts/test-back.mjs.
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

const KEY = 'leon_trail'
const EMPTY = { steps: {}, gone: [], floor: 0 }

// ---- The trail --------------------------------------------------------------

const pathOf = (url) => {
  const p = url.split(/[?#]/)[0].replace(/(.)\/+$/, '$1')
  if (p === '/dashboard') return '/'
  return p === '/profile' ? '/account' : p
}

// The dashboard, or the front page signed out: where Back stops.
export const isHome = (url) => pathOf(url) === '/'

const under = (path, root) => path === root || path.startsWith(`${root}/`)
const isGone = (path, gone) => gone.some((g) => under(path, g))

// Step `idx` is now `url`. Anything after it has been overwritten.
export function noteStep(trail, idx, url) {
  const steps = {}
  for (const [i, u] of Object.entries(trail.steps)) if (Number(i) < idx) steps[i] = u
  steps[idx] = url
  return { ...trail, steps, floor: Math.min(trail.floor, idx) }
}

export function noteGone(trail, path) {
  return isGone(path, trail.gone) ? trail : { ...trail, gone: [...trail.gone, path].slice(-50) }
}

// How many steps back the previous page is; 0 when there's none to go to.
export function stepsBack(trail, idx, here) {
  for (let i = idx - 1; i >= trail.floor; i--) {
    const url = trail.steps[i]
    if (url == null) return idx - i // one of ours from before it was noted
    const path = pathOf(url)
    if (path !== pathOf(here) && !isGone(path, trail.gone)) return idx - i
  }
  return 0
}

// The step a finished flow's next page (`to`) goes on: the first of the run of
// `root`'s pages you're on now (the split wizard's cards, one address each), or
// the one before it when that's already `to`, so it isn't there twice.
export function flowStart(trail, idx, root, to = null) {
  let i = idx
  const before = () => (i > trail.floor && trail.steps[i - 1] != null ? pathOf(trail.steps[i - 1]) : null)
  while (before() && under(before(), root)) i--
  return before() && before() === to ? i - 1 : i
}

// Chats open at their newest message, whichever way you got there.
export const isChat = (url) => /^\/messages$|^\/coach\/[^/]+\/messages$|^\/friends\/[^/]+\/chat$/.test(pathOf(url))

// The page above, for when there's no page behind.
export function parentOf(url) {
  const [a, b, c, d, e] = pathOf(url).split('/').filter(Boolean)
  switch (a) {
    case 'tools': return b ? '/tools' : '/'
    case 'exercises':
      if (b === 'group' && d) return `/exercises/group/${c}`
      return b ? '/exercises' : '/'
    case 'split': return c ? `/split/${b}` : '/programs'
    case 'import': return '/programs'
    case 'injuries': return b ? '/injuries' : '/'
    case 'friends': return c === 'chat' ? `/friends/${b}` : b ? '/friends' : '/'
    case 'coach':
      if (b === 'messages') return '/'
      if (b === 'coaches') return d ? `/coach/coaches/${c}` : c ? '/coach/coaches' : '/coach'
      if (c === 'split' && e) return `/coach/${b}/split/${d}`
      if (c === 'generate' && d) return `/coach/${b}/generate`
      if (c) return `/coach/${b}`
      return b ? '/coach' : '/'
    default: return '/'
  }
}

// ---- In the browser -----------------------------------------------------------

function read() {
  try {
    const t = JSON.parse(sessionStorage.getItem(KEY))
    return t?.steps ? { ...EMPTY, ...t } : EMPTY
  } catch {
    return EMPTY
  }
}

function write(trail) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(trail))
  } catch { /* no storage: Back still steps back, it just can't pass over anything */ }
}

const stepNow = () => window.history.state?.idx ?? 0

// Something with a page of its own was deleted: Back never opens it again.
export function markGone(path) {
  write(noteGone(read(), path))
}

// Mounted once, at the app root. Signing out or switching account ends the
// trail there: what's behind belongs to someone else.
export function useTrackTrail(userId) {
  const { pathname, search } = useLocation()
  useLayoutEffect(() => {
    write(noteStep(read(), stepNow(), pathname + search))
  }, [pathname, search])

  const known = useRef(userId)
  useEffect(() => {
    if (known.current && known.current !== userId) write({ ...read(), floor: stepNow() })
    known.current = userId
  }, [userId])
  useKeepScroll()
}

const hereNow = () => window.location.pathname.slice(import.meta.env.BASE_URL.length - 1) || '/'

let wentAt = 0 // a double tap is one Back

export function useGoBack() {
  const navigate = useNavigate()
  return useCallback(() => {
    if (Date.now() - wentAt < 350) return
    wentAt = Date.now()
    const here = hereNow()
    const n = stepsBack(read(), stepNow(), here)
    if (n) navigate(-n)
    else navigate(parentOf(here), { replace: true })
  }, [navigate])
}

let leaving = false // a finished flow opens its next page at the top

// Done with a flow of several pages (`root` and everything under it): on to
// `to`, which takes the place of all of them, so Back from there goes to
// wherever the flow was opened from and never into a finished card.
export function useLeaveFlow(root) {
  const navigate = useNavigate()
  return useCallback((to) => {
    const arrive = () => {
      leaving = false
      navigate(to, { replace: true })
      requestAnimationFrame(() => window.scrollTo(0, 0))
    }
    const idx = stepNow()
    const n = idx - flowStart(read(), idx, root, to)
    if (!n) return arrive()
    leaving = true
    window.addEventListener('popstate', () => setTimeout(arrive), { once: true })
    navigate(-n)
  }, [navigate, root])
}

// Back returns you to where you were on the page, too. The browser tries once,
// straight away, when most pages are still loading and too short to scroll; this
// keeps trying until the page is long enough, you touch it, or it gives up.
const GIVE_UP = 2500 // ms

function useKeepScroll() {
  useEffect(() => {
    const at = {} // scroll by history step
    let going = null // { y, until } while returning to one
    let frame = 0

    const stop = () => {
      cancelAnimationFrame(frame)
      going = null
    }
    const onScroll = () => { if (!going) at[stepNow()] = window.scrollY }
    const settle = () => {
      if (!going) return
      const reach = document.documentElement.scrollHeight - window.innerHeight
      if (reach >= going.y && Math.abs(window.scrollY - going.y) > 1) window.scrollTo(0, going.y)
      if (performance.now() > going.until) return stop()
      frame = requestAnimationFrame(settle)
    }
    const onPop = () => {
      stop()
      const y = at[stepNow()]
      if (leaving || !y || isChat(hereNow())) return
      going = { y, until: performance.now() + GIVE_UP }
      frame = requestAnimationFrame(settle)
    }
    const touched = ['touchstart', 'wheel', 'keydown', 'pointerdown']
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('popstate', onPop)
    touched.forEach((t) => window.addEventListener(t, stop, { passive: true }))
    return () => {
      stop()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('popstate', onPop)
      touched.forEach((t) => window.removeEventListener(t, stop))
    }
  }, [])
}
