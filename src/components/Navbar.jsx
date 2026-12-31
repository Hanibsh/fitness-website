import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Menu, X, MessagesSquare, UsersRound, ClipboardList, Contact, Calculator, RefreshCw, UserStar } from 'lucide-react'
import { toggleCalculator } from '../lib/calculator'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useCoachAccess } from '../lib/useClientsState'
import { useMyCoach } from '../lib/useMyCoach'
import { useCoachUnread, useMyUnreadMessages } from '../lib/useChat'
import { useCommunityNew } from '../lib/useCommunity'
import { useFriendsNews } from '../lib/useFriends'
import { DEV_CLIENT_ID, DEV_COACH_ID } from '../lib/messages'
import AuthModal from './AuthModal'
import NavPill from './NavPill'
import ChatTabs from './ChatTabs'
import VersionBadge from './VersionBadge'
import { useSlideCloses } from '../lib/swipeLayers'

// `match` is every path a link stands for, so it stays lit across its whole
// section: Programs over your splits, their days and Import — not only on its
// own address. The calendar lives on the dashboard and the log and Progress
// in Tools, so those light Home and Tools. The profile page
// works signed out too (its logging settings), so it's always there.
const navLinks = [
  { to: '/', label: 'Home', match: ['/', '/dashboard', '/calendar'], exact: true },
  { to: '/account', label: 'Profile', match: ['/account', '/profile'] },
  { to: '/programs', label: 'Programs', match: ['/programs', '/split', '/import'] },
  { to: '/exercises', label: 'Exercises', match: ['/exercises'] },
  { to: '/tools', label: 'Tools', match: ['/tools', '/log', '/injuries', '/progress'] },
  { to: '/contact', label: 'Contact', match: ['/contact'] },
]

function isCurrent(link, pathname) {
  return link.match.some((p) => pathname === p || (!link.exact && pathname.startsWith(`${p}/`)))
}

function linkLabel(link, user) {
  return link.to === '/' && user ? 'Dashboard' : link.label
}

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false)
  useSlideCloses(() => setIsOpen(false), isOpen)
  const [authOpen, setAuthOpen] = useState(false)
  const location = useLocation()
  const { user } = useAuth()
  const { isCoach } = useCoachAccess()
  // Chat sits in the bar itself, at every width, so an unread message shows
  // without opening the menu. One icon for everyone you talk to: Leon and his
  // clients (messages, the community and, for the coach, the client list), and
  // your friends. The pill at the bottom of those pages (ChatTabs) switches
  // between them. The first part is only for a coached client or the coach
  // (signed out, that's the dev samples), friends for any account.
  const { coach } = useMyCoach()
  const coached = isCoach || !!coach
  const friendsNews = useFriendsNews(user?.id, location.pathname)
  const friendsCount = friendsNews.unread + friendsNews.requests
  const showChat = coached || friendsNews.ready
  const me = user?.id || (isCoach ? DEV_COACH_ID : DEV_CLIENT_ID)
  const messagesTo = isCoach ? '/coach/messages' : '/messages'
  // A coach can have a coach of their own: then both chats are here.
  const myUnread = useMyUnreadMessages(user?.id || DEV_CLIENT_ID, !!coach, location.pathname)
  const coachUnread = useCoachUnread(me, isCoach, location.pathname)
  const clientsUnread = Object.values(coachUnread).reduce((a, n) => a + n, 0)
  const unreadMessages = clientsUnread + myUnread
  // A dot when someone posted since this device last looked.
  const onCommunity = location.pathname === '/community'
  const newOwn = useCommunityNew(me, me, isCoach && !onCommunity, location.pathname)
  const newTheirs = useCommunityNew(coach?.coach_id, me, !!coach && !onCommunity, location.pathname)
  const newPosts = newOwn || newTheirs
  const onFriends = location.pathname === '/friends' || location.pathname.startsWith('/friends/')
  const onChat = onCommunity || onFriends || location.pathname === '/messages' || location.pathname === '/coach' || location.pathname.startsWith('/coach/')
  // Opens on friends (Hani, 2026-12-23), unless the only news is somewhere else.
  // Before schema.sql is run there are no friends, so on messages.
  const chatNews = friendsCount ? '/friends' : clientsUnread ? '/coach/messages' : myUnread ? '/messages' : newPosts ? '/community' : null
  const chatTo = chatNews || (friendsNews.ready ? '/friends' : messagesTo)
  const chatCount = unreadMessages + friendsCount
  const chatName = coached ? 'Messages and friends' : 'Friends'
  // Left to right as Hani set it: friends, community, coach, clients. A client's
  // messages are all with their coach, so that's what the tab is called.
  const chatTabs = [
    ...(friendsNews.ready ? [{ id: 'friends', to: '/friends', label: 'Friends', Icon: Contact, count: friendsCount }] : []),
    ...(coached ? [
      { id: 'community', to: '/community', label: 'Community', Icon: UsersRound, dot: newPosts },
    ] : []),
    ...(coach ? [{ id: 'coach', to: '/messages', label: 'Coach', Icon: isCoach ? UserStar : MessagesSquare, count: myUnread }] : []),
    ...(isCoach ? [{ id: 'messages', to: '/coach/messages', label: 'Messages', Icon: MessagesSquare, count: clientsUnread }] : []),
    ...(isCoach ? [{ id: 'clients', to: '/coach', label: 'Clients', Icon: ClipboardList }] : []),
  ]

  // The item the pill sits on. A page that still has to load only becomes the
  // location once it has, so a tap moves the pill right away; the tap is
  // forgotten as soon as the location changes, or going back would light it again.
  const [tapped, setTapped] = useState(null)
  const here = onChat ? 'chat' : navLinks.find((l) => isCurrent(l, location.pathname))?.to
  if (tapped && tapped.from !== location.key) setTapped(null)
  const lit = tapped?.from === location.key ? tapped.to : here
  const tap = (to) => (e) => {
    // A new tab or window leaves this page where it is.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    setTapped({ to, from: location.key })
  }

  // One solid colour, no backdrop-blur or see-through: iOS 26 matches the clock
  // area to it, and lays its own blur over the bar when it can't.
  return (
    <nav data-top-bar className={`fixed top-0 left-0 right-0 z-50 bg-surface-nav border-b border-border ${isOpen ? 'rounded-b-card shadow-lg lg:rounded-none lg:shadow-none' : ''}`}>
      <div className="status-strip" aria-hidden="true" />
      <div className="relative isolate max-w-5xl mx-auto px-6 h-14 flex items-center justify-between">
        <NavPill active={lit} />
        <div className="flex items-center gap-2">
          {/* For a mouse or trackpad only: a phone pulls the page down
              instead (PullToRefresh). */}
          <button
            onClick={() => window.location.reload()}
            aria-label="Refresh"
            title="Refresh"
            className="hidden pointer-fine:inline-flex mr-1 items-center text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer p-0 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <Link to="/" onClick={tap('/')} className="font-heading text-lg font-semibold text-text-primary tracking-tight no-underline">
            LEON
          </Link>
          <VersionBadge />
          {showChat && (
            <Link
              to={chatTo}
              data-nav="chat"
              onClick={tap('chat')}
              aria-label={chatCount ? `${chatName}, ${chatCount} new` : newPosts ? `${chatName}, new posts` : chatName}
              title={chatName}
              className={`tap-44 ml-4 inline-flex items-center no-underline transition-colors ${
                lit === 'chat' ? 'text-text-primary' : 'text-text-muted hover:text-text-primary'
              }`}
            >
              <MessagesSquare className="w-[18px] h-[18px]" />
              {chatCount > 0 ? (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-text-primary text-cream text-[9px] font-semibold flex items-center justify-center">
                  {chatCount > 9 ? '9+' : chatCount}
                </span>
              ) : newPosts && <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-text-primary" />}
            </Link>
          )}

          {/* The calculator, from every page (on the log it's also the corner
              bubble). Opens the same pop-up either way. */}
          <button
            onClick={toggleCalculator}
            aria-label="Calculator"
            title="Calculator"
            className="tap-44 ml-4 inline-flex items-center text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer p-0 transition-colors"
          >
            <Calculator className="w-[18px] h-[18px]" />
          </button>
        </div>

        <div className="flex items-center">
          {/* The full row from 1024px; the menu below that. gap-6 at every
              width. */}
          <div className="hidden lg:flex items-center gap-6">
          {navLinks.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              data-nav={link.to}
              onClick={tap(link.to)}
              aria-current={isCurrent(link, location.pathname) ? 'page' : undefined}
              className={`text-[13px] tracking-wide no-underline transition-colors ${
                lit === link.to
                  ? 'text-text-primary font-medium'
                  : 'text-text-muted hover:text-text-primary'
              }`}
            >
              {linkLabel(link, user)}
            </Link>
          ))}

          {supabase && !user && (
            <button
              onClick={() => setAuthOpen(true)}
              className="rounded-full text-[13px] font-medium text-text-primary bg-transparent border border-border px-3.5 py-1.5 cursor-pointer hover:border-border-hover transition-colors"
            >
              Log in
            </button>
          )}
        </div>

        <button
          onClick={() => setIsOpen(!isOpen)}
          aria-label={isOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={isOpen}
          className="tap-44 lg:hidden text-text-primary bg-transparent border-none cursor-pointer"
        >
          {isOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
        </div>
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="lg:hidden overflow-hidden"
          >
            <div className="px-6 py-4 flex flex-col gap-4">
              {navLinks.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  onClick={() => setIsOpen(false)}
                  aria-current={isCurrent(link, location.pathname) ? 'page' : undefined}
                  className={`text-sm no-underline ${
                    isCurrent(link, location.pathname) ? 'text-text-primary font-medium' : 'text-text-muted'
                  }`}
                >
                  {linkLabel(link, user)}
                </Link>
              ))}

              {supabase && !user && (
                <div className="pt-3 border-t border-border">
                  <button
                    onClick={() => { setAuthOpen(true); setIsOpen(false) }}
                    className="text-sm font-medium text-text-primary bg-transparent border-none cursor-pointer"
                  >
                    Log in
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}
      {showChat && <ChatTabs tabs={chatTabs} />}
    </nav>
  )
}
