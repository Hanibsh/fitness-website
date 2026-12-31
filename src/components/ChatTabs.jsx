import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import { GLIDE_EASE, GLIDE_MS } from '../lib/glide'
import { useTyping } from '../lib/useTyping'

// The pill at the bottom of Friends, Community, Messages and (the coach's)
// Clients: one place in the top bar, several pages behind it. The open tab shows its name, the
// others are icons. Mounted by the Navbar, outside the pages, so it stays put
// and glides while they change underneath.
//
// Smoothness first, as for NavPill: every tab opens to the SAME width, so the
// box never changes size and the dark block only ever slides. Icons and names
// move by `transform` and `opacity` alone; the only thing laid out again is the
// invisible tap areas.
//
// It sits above a chat's message box (Chat sets --composer-h), and gets out of
// the way while you type on a phone. The pages leave --tabs-room for it.
//
// Up to four, or five for a coach who has a coach too: a little narrower then,
// so the box still fits the smallest phone.
//
//   tabs  [{ id, to, label, Icon, count, dot }]
const SHUT = 44 // px, a closed tab: a finger's width
const OPEN_WIDE = 132
const OPEN_NARROW = 112 // with five tabs
const ICON = 18
const SPACE = 7 // between an icon and its name
const ROOM = 68 // the box plus air above and below it

const move = `transform ${GLIDE_MS}ms ${GLIDE_EASE}`

export default function ChatTabs({ tabs }) {
  const OPEN = tabs.length > 4 ? OPEN_NARROW : OPEN_WIDE
  const location = useLocation()
  // As in the Navbar: the tap moves the block, the page catches up.
  const [tapped, setTapped] = useState(null)
  const here = tabs.findIndex((t) => t.to === location.pathname)
  const at = tapped?.from === location.key ? tabs.findIndex((t) => t.id === tapped.id) : here
  const typing = useTyping(location.pathname)

  // How wide each name is, to centre it with its icon in an open tab.
  const names = useRef({})
  const [widths, setWidths] = useState({})
  const ids = tabs.map((t) => t.id).join()
  const shown = here !== -1 && tabs.length > 1 // on its own it switches nothing
  useLayoutEffect(() => {
    if (!shown) return
    const measure = () => setWidths(Object.fromEntries(Object.entries(names.current).filter(([, el]) => el).map(([id, el]) => [id, el.offsetWidth])))
    measure()
    document.fonts?.ready.then(measure)
  }, [ids, shown])

  useLayoutEffect(() => {
    if (!shown) return
    document.documentElement.style.setProperty('--tabs-room', `${ROOM}px`)
    return () => document.documentElement.style.removeProperty('--tabs-room')
  }, [shown])

  if (!shown) return null

  return createPortal(
    <nav
      aria-label="Messages and friends"
      inert={typing}
      className="fixed bottom-3 left-0 right-0 z-30 flex justify-center pointer-events-none [html[data-chat-menu]_&]:hidden"
      style={{
        transform: 'translateY(calc(-1 * var(--composer-h, env(safe-area-inset-bottom, 0px))))',
        opacity: typing ? 0 : 1,
        transition: `${move}, opacity 120ms`,
      }}
    >
      <div
        className="relative isolate flex p-1 rounded-full bg-white border border-border-hover shadow-sm pointer-events-auto"
        style={{ width: OPEN + SHUT * (tabs.length - 1) + 10, visibility: typing ? 'hidden' : undefined }}
      >
        <span
          aria-hidden="true"
          className="absolute left-1 top-1 -z-10 h-11 rounded-full bg-text-primary motion-reduce:!transition-none"
          style={{ width: OPEN, transform: `translateX(${at * SHUT}px)`, transition: move }}
        />
        {tabs.map(({ id, to, label, Icon, count = 0, dot = false }, i) => {
          const open = i === at
          const left = i * SHUT + (i > at ? OPEN - SHUT : 0)
          const x = left + (open ? (OPEN - ICON - SPACE - (widths[id] || 0)) / 2 : (SHUT - ICON) / 2)
          const news = count ? `${count} new` : dot ? 'new posts' : ''
          return (
            <Link
              key={id}
              to={to}
              replace
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                setTapped({ id, from: location.key })
              }}
              aria-label={news ? `${label}, ${news}` : label}
              aria-current={i === here ? 'page' : undefined}
              title={open ? undefined : label}
              className={`block h-11 shrink-0 rounded-full no-underline transition-colors ${open ? 'text-cream' : 'text-text-muted hover:text-text-primary'}`}
              style={{ width: open ? OPEN : SHUT }}
            >
              {/* Placed from the box's edge, not the tab's, so the tab
                  widening doesn't move it: only the transform does. */}
              <span
                className="absolute left-1 top-1 h-11 flex items-center pointer-events-none motion-reduce:!transition-none"
                style={{ transform: `translateX(${x}px)`, transition: move }}
              >
                <span className="relative flex">
                  <Icon style={{ width: ICON, height: ICON }} />
                  {!open && count > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-text-primary text-cream text-[9px] font-semibold flex items-center justify-center">
                      {count > 9 ? '9+' : count}
                    </span>
                  )}
                  {!open && !count && dot && <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-text-primary" />}
                </span>
                <span
                  ref={(el) => { names.current[id] = el }}
                  className="absolute text-[13px] font-medium whitespace-nowrap"
                  style={{ left: ICON + SPACE, opacity: open ? 1 : 0, transition: `opacity ${open ? GLIDE_MS : 80}ms` }}
                >
                  {label}
                </span>
              </span>
            </Link>
          )
        })}
      </div>
    </nav>,
    document.body
  )
}
