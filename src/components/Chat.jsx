import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, SendHorizontal, X, Trash2, Loader2, Reply, Copy, SmilePlus, Image as ImageIcon, ChevronRight, Check, CheckCheck } from 'lucide-react'
import BackButton from './BackButton'
import ChatFrame, { Initial, useChatApp } from './ChatFrame'
import ConfirmModal from './ConfirmModal'
import ChatCard from './ChatCard'
import MessageMenu from './MessageMenu'
import ChatProfile from './ChatProfile'
import SharePickers, { ShareMenu, cardMenuItems } from './SharePickers'
import { useChat } from '../lib/useChat'
import { useMessageTouch } from '../lib/useMessageTouch'
import { prepareMedia, reactionChips, MESSAGE_MAX } from '../lib/messages'
import { cardLabel } from '../lib/chatCards'

const dayLabel = (iso) => {
  const d = new Date(iso)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}
const timeLabel = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

// What a message says, in one line — for reply quotes.
function snippet(m) {
  if (!m) return 'Earlier message'
  if (m.body) return m.body
  if (m.card) return cardLabel(m.card)
  return m.media_type === 'video' ? 'Video' : 'Photo'
}

const dayOf = (m) => new Date(m.created_at).toDateString()

// The little tail on the last bubble in a row, over the bubble's corner. The
// line runs on from the bubble's own border.
function Tail({ mine }) {
  return (
    <svg viewBox="0 0 20 20" className={`absolute -bottom-px w-5 h-5 ${mine ? '-right-[7px] -scale-x-100' : '-left-[7px]'}`} aria-hidden="true">
      <path d="M6.5 3V7C6.5 12.5 4.5 17 .7 19.2C6 20 12 19.5 20 19.5V3Z" className={mine ? 'fill-text-primary' : 'fill-white'} />
      <path d="M6.5 3V7C6.5 12.5 4.5 17 .7 19.2C6 20 12 19.5 20 19.5" fill="none" strokeWidth="1" className={mine ? 'stroke-text-primary' : 'stroke-border'} />
    </svg>
  )
}

// When it was sent and, on your own, whether it's been seen.
function Stamp({ m, mine, onPhoto = false }) {
  const Ticks = m.read_at ? CheckCheck : Check
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] leading-none whitespace-nowrap ${onPhoto ? 'text-[#fff]' : mine ? 'text-cream-80' : 'text-text-light'}`}>
      {timeLabel(m.created_at)}
      {mine && <Ticks className={`w-[15px] h-[15px] ${m.read_at ? (onPhoto ? 'text-[#8FC7F0]' : 'text-tick') : ''}`} role="img" aria-label={m.read_at ? 'Seen' : 'Sent'} />}
    </span>
  )
}

// A coach ↔ client chat: the messages, then the composer pinned to the bottom
// of the screen. Used by the client's /messages and the coach's
// /coach/:id/messages.
//
// Slide a message right to reply (useMessageTouch). Hold it to react, reply, copy
// or (your own) delete (MessageMenu); with a mouse that's a right-click, or the
// button beside it. The + button shares a
// photo or video, an exercise, one of `splits`, or a workout from `sessions`
// ({ list, unit }) — each only offered when the page passes it. `saveSplit`
// and `sentSplitPath`: see ChatCard.
//
// Back and the page's title are drawn here: `title`, tapped, opens the profile
// panel (ChatProfile) with `about` and this chat's photos and videos. On phones
// and tablets they're a bar that stays on screen (ChatFrame).
export default function Chat({ coachId, clientId, ...props }) {
  const chat = useChat(coachId, clientId, props.meId)
  return <ChatScreen chat={chat} {...props} />
}

// The screen itself, for whichever `chat` it's given (useChat, or useFriendChat
// between friends). `textOnly`: no sharing, reactions or replies — tapping your
// own message offers Delete. `titleTo`: the title is a link there instead.
export function ChatScreen({ chat, meId, otherName, title = otherName, titleTo = null, textOnly = false, maxLength = MESSAGE_MAX, about = null, splits = null, sessions = null, saveSplit = null, sentSplitPath = null, initialCard = null }) {
  const { messages, loading, error, send, remove, react, typing, otherTyping, urlFor } = chat
  const app = useChatApp()
  const [text, setText] = useState('')
  // What goes with the text: { media } (a prepared file + preview URL) or { card }.
  // `initialCard`: shared from elsewhere in the app (SendToCoachButton).
  const [attachment, setAttachment] = useState(() => (initialCard ? { card: initialCard } : null))
  const [replyTo, setReplyTo] = useState(null)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [selected, setSelected] = useState(null) // between friends: id of the message showing Delete
  const [held, setHeld] = useState(null) // the message whose menu is open: { id, bubble, focus }
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [picker, setPicker] = useState(null) // 'exercise' | 'split' | 'workout'
  const [highlight, setHighlight] = useState(null)
  const fileRef = useRef(null)
  const inputRef = useRef(null)
  const lastCount = useRef(0)
  const contentRef = useRef(null)
  const arrowRef = useRef(null)
  const listRef = useRef(null) // what scrolls in ChatFrame; on a computer the page does
  const pinned = useRef(true) // at the newest message — the chat keeps you there
  const composerRef = useRef(null)
  const [composerH, setComposerH] = useState(80)

  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages])
  const [profileOpen, setProfileOpen] = useState(false)
  const sharedMedia = useMemo(
    () =>
      messages
        .filter((m) => m.media_path && m.media_type)
        .map((m) => ({ id: m.id, type: m.media_type, url: urlFor(m), date: m.created_at }))
        .reverse(),
    [messages, urlFor]
  )
  const media = attachment?.media || null

  // Tracks the composer's height (an attachment preview or a long message
  // makes it taller) so the last message never hides behind it.
  useLayoutEffect(() => {
    const el = composerRef.current
    if (!el) return
    // Also where the pill at the bottom of the page sits: above it (ChatTabs).
    const root = document.documentElement.style
    const measure = () => {
      setComposerH(el.offsetHeight)
      root.setProperty('--composer-h', `${el.offsetHeight}px`)
    }
    measure()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(el)
    return () => {
      ro?.disconnect()
      root.removeProperty('--composer-h')
    }
  }, [app])

  // Arrived with something attached: ready for the question that goes with it.
  useEffect(() => {
    if (initialCard) inputRef.current?.focus({ preventScroll: true })
  }, [initialCard])

  // Land on the newest message, and follow new ones.
  const toNewest = useCallback(() => {
    const el = app ? listRef.current : document.documentElement
    if (!el) return // leaving the chat
    if (app) el.scrollTop = el.scrollHeight
    else window.scrollTo(0, el.scrollHeight)
  }, [app])
  useLayoutEffect(() => {
    if (messages.length !== lastCount.current) {
      lastCount.current = messages.length
      pinned.current = true
    }
    if (pinned.current) toNewest()
  }, [messages.length, toNewest])

  // Photos and videos load after the chat opens and push the bottom down —
  // while you're at the newest message, stay there. The same for "typing…", an
  // opened message's actions and a taller composer. Scroll up to read and it
  // lets you be. The keyboard is ChatFrame's business.
  useEffect(() => {
    const list = app ? listRef.current : null
    const boxNow = () => (list ? list.clientHeight : window.innerHeight)
    let box = boxNow()
    const onScroll = () => {
      // Moved by the screen turning, not by you.
      if (box !== boxNow()) {
        box = boxNow()
        return
      }
      const left = list
        ? list.scrollHeight - list.clientHeight - list.scrollTop
        : document.documentElement.scrollHeight - window.innerHeight - window.scrollY
      pinned.current = left < 80
    }
    const target = list || window
    target.addEventListener('scroll', onScroll, { passive: true })
    let ro
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        if (pinned.current) toNewest()
      })
      ro.observe(contentRef.current)
      if (list) ro.observe(list)
    }
    return () => {
      target.removeEventListener('scroll', onScroll)
      ro?.disconnect()
    }
  }, [app, toNewest])

  // The text box grows with what's typed, up to about five lines.
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    const full = el.scrollHeight + 2 // the border isn't in it
    el.style.height = `${Math.min(full, 132)}px`
    el.style.overflowY = full > 132 ? 'auto' : 'hidden'
  }, [text, app])

  // The + menu opens where the pill sits: the pill steps aside (ChatTabs).
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-chat-menu', menuOpen)
    return () => document.documentElement.removeAttribute('data-chat-menu')
  }, [menuOpen])

  useEffect(() => () => { if (media?.preview) URL.revokeObjectURL(media.preview) }, [media])

  async function pick(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setSendError('')
    const prepared = await prepareMedia(file)
    if (prepared.error) {
      setSendError(prepared.error)
      return
    }
    setAttachment({ media: { ...prepared, preview: URL.createObjectURL(prepared.blob) } })
  }

  function attachCard(card) {
    setAttachment({ card })
    setPicker(null)
    inputRef.current?.focus({ preventScroll: true })
  }

  async function submit(e) {
    e?.preventDefault()
    if (sending || (!text.trim() && !attachment)) return
    setSending(true)
    setSendError('')
    try {
      await send(text, media, { card: attachment?.card || null, replyTo: replyTo?.id || null })
      setText('')
      setAttachment(null)
      setReplyTo(null)
    } catch (err) {
      setSendError(
        err?.message === 'too_fast' ? 'That’s a lot of messages. Wait a minute.'
          : err?.message === 'media_limit' ? 'File limit reached. Delete some old ones, or try again tomorrow.'
            : 'Didn’t send — check your connection and try again.'
      )
    }
    setSending(false)
  }

  // Enter sends on a keyboard; on a phone it's a new line (the button sends).
  function onKeyDown(e) {
    if (e.key !== 'Enter' || e.shiftKey) return
    if (window.matchMedia?.('(pointer: coarse)').matches) return
    e.preventDefault()
    submit()
  }

  function startReply(m) {
    if (!m) return
    setReplyTo(m)
    inputRef.current?.focus({ preventScroll: true })
  }

  function jumpTo(id) {
    const el = document.getElementById(`msg-${id}`)
    if (!el) return
    el.scrollIntoView({ block: 'center' })
    setHighlight(id)
    setTimeout(() => setHighlight((h) => (h === id ? null : h)), 1500)
  }

  function openMenu(id, focus = false) {
    const bubble = document.getElementById(`msg-${id}`)?.querySelector('[data-msg-bubble]')
    if (bubble) setHeld({ id, bubble, focus })
  }
  function closeMenu() {
    // Opened from the keyboard: back to the button it came from.
    if (held.focus && document.activeElement !== inputRef.current) {
      document.querySelector(`#msg-${held.id} [aria-haspopup="dialog"]`)?.focus({ preventScroll: true })
    }
    setHeld(null)
  }
  useMessageTouch({
    list: contentRef,
    arrow: arrowRef,
    on: !textOnly,
    redo: app,
    onReply: (id) => startReply(byId.get(id)),
    onHold: openMenu,
  })

  // A right-click. On a touch screen it's the phone's own long press, which the
  // hold already took. With text marked it's the browser's, to copy it.
  function rightClick(e, id) {
    if (e.nativeEvent.pointerType && e.nativeEvent.pointerType !== 'mouse') return e.preventDefault()
    if (!window.getSelection()?.isCollapsed) return
    e.preventDefault()
    openMenu(id)
  }

  function copyText(body) {
    const failed = () => setSendError('Couldn’t copy — try again.')
    if (navigator.clipboard) navigator.clipboard.writeText(body).catch(failed)
    else failed()
  }

  function doReact(m, emoji) {
    react(m, emoji).catch(() => setSendError('Couldn’t react — try again.'))
  }

  const canSend = !sending && (text.trim() || attachment)
  const nameOf = (m) => (m?.sender_id === meId ? 'You' : otherName)
  const menu = [
    { key: 'media', label: 'Photo or video', icon: ImageIcon, run: () => fileRef.current?.click() },
    ...cardMenuItems({ splits, sessions, open: setPicker }),
  ]

  const messageList = (
    <div ref={contentRef} className="relative pb-4" data-edge-back={textOnly ? undefined : ''}>
      {!textOnly && (
        <span ref={arrowRef} aria-hidden="true" style={{ opacity: 0 }} className="group/arrow absolute left-0 top-0 pointer-events-none">
          <span className="w-8 h-8 rounded-full flex items-center justify-center shadow-sm border border-border bg-white text-text-light transition-transform duration-150 group-data-[ready]/arrow:scale-110 group-data-[ready]/arrow:bg-text-primary group-data-[ready]/arrow:text-cream group-data-[ready]/arrow:border-text-primary">
            <Reply className="w-4 h-4" />
          </span>
        </span>
      )}
      {loading && <p className="text-[13px] text-text-muted">Loading…</p>}
      {error && <p className="text-[13px] text-red-600">{error}</p>}
      {!loading && !error && messages.length === 0 && (
        <p className="w-fit mx-auto mt-10 px-4 py-2 rounded-2xl bg-white text-[13px] text-text-muted text-center">No messages yet. Say hi to {otherName}.</p>
      )}
      {messages.map((m, i) => {
        const mine = m.sender_id === meId
        const prev = messages[i - 1]
        const next = messages[i + 1]
        const newDay = !prev || dayOf(prev) !== dayOf(m)
        // Messages in a row from one person sit together; the last has the tail.
        const first = newDay || prev.sender_id !== m.sender_id
        const last = !next || next.sender_id !== m.sender_id || dayOf(next) !== dayOf(m)
        const url = m.media_path ? urlFor(m) : null
        const quoted = m.reply_to ? byId.get(m.reply_to) : null
        const chips = reactionChips(m.reactions, meId)
        const isOpen = selected === m.id
        const toggle = () => setSelected(isOpen ? null : m.id)
        // Between friends it's still a tap, and only your own have anything to offer.
        const tappable = textOnly && mine
        // A photo on its own carries the time in its corner.
        const onPhoto = m.media_type === 'image' && !m.body && !m.card
        return (
          <Fragment key={m.id}>
            {newDay && (
              <p className="w-fit mx-auto mt-4 mb-2 px-3 py-1 rounded-full bg-white text-[11px] text-text-muted">{dayLabel(m.created_at)}</p>
            )}
            <div id={`msg-${m.id}`} {...(textOnly ? {} : { 'data-msg': m.id, style: { touchAction: 'pan-y' } })} className={`group/msg flex ${mine ? 'justify-end' : 'justify-start'} ${newDay ? '' : first ? 'mt-3' : 'mt-[3px]'}`}>
              <div data-msg-body className={`max-w-[80%] flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div className="relative max-w-full">
                {/* Reactions sit on its bottom edge, like a sticker, clear of the
                    time. */}
                <div
                  data-msg-bubble
                  onContextMenu={textOnly ? undefined : (e) => rightClick(e, m.id)}
                  style={textOnly ? undefined : { WebkitTouchCallout: 'none' }}
                  className={`relative max-w-full ${textOnly ? '' : 'pointer-coarse:select-none'} ${chips.length ? 'mb-[18px]' : ''}`}
                >
                  <div
                    {...(tappable ? {
                      onClick: toggle,
                      onKeyDown: (e) => e.key === 'Enter' && e.target === e.currentTarget && toggle(),
                      role: 'button',
                      tabIndex: 0,
                      'aria-label': 'Message options',
                      'aria-expanded': isOpen,
                    } : {})}
                    className={`relative rounded-[18px] border ${mine ? 'bg-text-primary border-text-primary text-cream' : 'bg-white border-border text-text-primary'} ${tappable ? 'cursor-pointer' : ''} ${highlight === m.id ? 'ring-2 ring-text-muted' : ''}`}
                  >
                    {last && <Tail mine={mine} />}
                    <div className="relative">
                      {m.reply_to && (
                        <div className="px-1 pt-1">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); jumpTo(m.reply_to) }}
                            className={`block w-full text-left cursor-pointer px-2.5 py-1.5 rounded-[14px] border-none ${mine ? 'bg-cream-10 text-cream' : 'bg-cream text-text-primary'}`}
                          >
                            <span className="block text-[12px] font-medium">{nameOf(quoted)}</span>
                            <span className={`block text-[12px] truncate max-w-[14rem] ${mine ? 'text-cream-80' : 'text-text-muted'}`}>{snippet(quoted)}</span>
                          </button>
                        </div>
                      )}
                      {m.media_type === 'image' && (
                        <div className="relative p-1">
                          {url ? (
                            <img src={url} alt="Photo" className="block max-w-[66vw] w-60 rounded-[14px]" loading="lazy" />
                          ) : (
                            <span className="block w-60 max-w-[66vw] h-40 rounded-[14px] bg-cream" aria-label="Photo loading" />
                          )}
                          {onPhoto && <span className="absolute right-2.5 bottom-2.5 px-2 py-1 rounded-full bg-black/50 flex"><Stamp m={m} mine={mine} onPhoto /></span>}
                        </div>
                      )}
                      {m.media_type === 'video' && (
                        <div className="p-1">
                          {url ? (
                            <video src={url} controls playsInline preload="metadata" className="block max-w-[66vw] w-64 rounded-[14px] bg-black" onClick={(e) => e.stopPropagation()} />
                          ) : (
                            <span className="block w-64 max-w-[66vw] h-36 rounded-[14px] bg-cream" aria-label="Video loading" />
                          )}
                        </div>
                      )}
                      {m.card && (
                        <div className="p-1">
                          <ChatCard card={m.card} mine={mine} saveSplit={saveSplit} sentSplitPath={sentSplitPath} />
                        </div>
                      )}
                      {/* The time closes the last line when it fits there, and
                          takes a line of its own when it doesn't. */}
                      {m.body ? (
                        <div className={`flow-root px-3 pb-[7px] text-[15px] leading-[1.35] whitespace-pre-wrap break-words ${m.media_path || m.card || m.reply_to ? 'pt-0.5' : 'pt-[7px]'} ${m.media_path || m.card ? 'max-w-[calc(66vw_+_0.5rem)] sm:max-w-[16.5rem]' : ''}`}>
                          {m.body}
                          <span className="float-right flex ml-2.5 mt-[7px] -mb-0.5"><Stamp m={m} mine={mine} /></span>
                        </div>
                      ) : !onPhoto && (
                        <div className="flex justify-end px-3 pt-0.5 pb-[7px]"><Stamp m={m} mine={mine} /></div>
                      )}
                    </div>
                  </div>
                  {chips.length > 0 && (
                    // 24px tall, 18px of it below the bubble — the rest only
                    // covers the bubble's padding, never its text.
                    <div className="absolute left-3 -bottom-[18px] z-[1] flex items-center gap-px p-px rounded-full bg-white border border-border shadow-sm">
                      {chips.map((c) => (
                        <button
                          key={c.emoji}
                          type="button"
                          onClick={() => doReact(m, c.emoji)}
                          aria-label={c.mine ? `Remove your ${c.emoji}` : `React ${c.emoji}`}
                          className={`inline-flex items-center justify-center gap-0.5 h-5 min-w-5 px-1 rounded-full text-[13px] leading-none border cursor-pointer ${
                            c.mine ? 'bg-cream border-text-primary' : 'bg-transparent border-transparent'
                          }`}
                        >
                          {c.emoji}
                          {c.count > 1 && <span className="text-[11px] text-text-muted tabular-nums">{c.count}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {!textOnly && (
                  // For a mouse, and for the keyboard and screen readers.
                  <button
                    type="button"
                    onClick={(e) => openMenu(m.id, e.detail === 0)}
                    aria-label="Message options"
                    aria-haspopup="dialog"
                    className={`absolute top-1/2 -translate-y-1/2 ${mine ? 'right-full mr-2' : 'left-full ml-2'} w-8 h-8 rounded-full inline-flex items-center justify-center p-0 bg-white border border-border text-text-muted hover:text-text-primary cursor-pointer opacity-0 group-hover/msg:opacity-100 focus-visible:opacity-100 transition-opacity pointer-coarse:sr-only`}
                  >
                    <SmilePlus className="w-4 h-4" />
                  </button>
                )}
                </div>
                {isOpen && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(m)}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 mt-1.5 mb-1 rounded-full text-[13px] text-text-primary hover:text-red-600 bg-white border border-border hover:border-border-hover cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                )}
              </div>
            </div>
          </Fragment>
        )
      })}
      {otherTyping && (
        <div className="flex mt-3" aria-live="polite">
          <p className="relative rounded-[18px] border border-border bg-white px-3 py-[7px] text-[13px] text-text-muted">
            <Tail mine={false} /><span className="relative">typing…</span>
          </p>
        </div>
      )}
    </div>
  )
  // On a phone it's lifted onto the keyboard; the page's colour goes along
  // under it, for what shows past the keyboard's round corners.
  const composer = (
    <form
      ref={composerRef}
      onSubmit={submit}
      className={`${app ? 'relative z-10 shrink-0 group-data-[kb]/chat:touch-none after:absolute after:inset-x-0 after:top-full after:h-screen after:bg-cream' : 'fixed bottom-0 left-0 right-0 z-40'} bg-cream pt-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]`}
    >
      <div className="chat-wallpaper absolute inset-0" aria-hidden="true" />
      <div className="relative max-w-2xl mx-auto">
      {replyTo && (
        <div className="flex items-center gap-2 mb-2 pl-4 pr-1 py-1.5 rounded-[18px] bg-white border border-border">
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-medium text-text-primary truncate">{nameOf(replyTo)}</p>
            <p className="text-[13px] text-text-muted truncate">{snippet(replyTo)}</p>
          </div>
          <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="shrink-0 w-10 h-10 inline-flex items-center justify-center text-text-light hover:text-text-primary bg-transparent border-none cursor-pointer p-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {attachment && (
        <div className="relative inline-block mb-2 max-w-full">
          {media ? (
            media.type === 'image' ? (
              <img src={media.preview} alt="Photo to send" className="block h-20 rounded-[14px] border border-border" />
            ) : (
              <video src={media.preview} className="block h-20 rounded-[14px] border border-border bg-black" muted playsInline />
            )
          ) : (
            <p className="text-[13px] text-text-primary bg-white border border-border rounded-[18px] pl-4 pr-8 py-2.5 break-words">{cardLabel(attachment.card)}</p>
          )}
          <button
            type="button"
            onClick={() => setAttachment(null)}
            aria-label="Remove attachment"
            className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-text-primary text-cream border-none cursor-pointer flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {sendError && <p className="text-[12px] text-red-600 mb-2">{sendError}</p>}
      <div className="relative flex items-end gap-2">
        <input ref={fileRef} type="file" accept="image/*,video/*" onChange={pick} className="hidden" />
        {menuOpen && <ShareMenu items={menu} onClose={() => setMenuOpen(false)} />}
        {!textOnly && <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          disabled={sending}
          aria-label="Share something"
          aria-expanded={menuOpen}
          className="shrink-0 w-11 h-11 rounded-full inline-flex items-center justify-center text-text-primary bg-white border border-border hover:border-border-hover cursor-pointer transition-colors disabled:opacity-40"
        >
          <Plus className="w-5 h-5" />
        </button>}
        <textarea
          ref={inputRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (e.target.value.trim()) typing()
          }}
          onKeyDown={onKeyDown}
          maxLength={maxLength}
          rows={1}
          placeholder="Message"
          aria-label={`Message ${otherName}`}
          // 16px: iOS zooms the page into any smaller text box.
          className="flex-1 min-w-0 resize-none block bg-white border border-border rounded-[22px] px-4 py-[10px] text-[16px] leading-snug text-text-primary outline-none focus:border-text-primary transition-colors"
        />
        {/* On the page's colour, so a faded button doesn't show the drawings. */}
        <span className="shrink-0 flex rounded-full bg-cream">
        <button
          type="submit"
          disabled={!canSend}
          aria-label="Send"
          className="shrink-0 w-11 h-11 rounded-full inline-flex items-center justify-center bg-text-primary text-cream border-none cursor-pointer hover:bg-accent-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {sending ? <Loader2 className="w-5 h-5 animate-spin" /> : <SendHorizontal className="w-5 h-5" />}
        </button>
        </span>
      </div>
      {sending && media?.type === 'video' && <p className="text-[11px] text-text-light mt-1.5">Uploading video…</p>}
      </div>
    </form>
  )
  // Gone if the other person deletes it meanwhile.
  const heldMessage = held && byId.get(held.id)
  const popups = (
    <>
      {heldMessage && (
        <MessageMenu
          key={held.id}
          bubble={held.bubble}
          focus={held.focus}
          mine={heldMessage.sender_id === meId}
          current={heldMessage.reactions?.find((r) => r.user_id === meId)?.emoji || null}
          items={[
            { label: 'Reply', icon: Reply, atOnce: true, moves: true, run: () => startReply(heldMessage) },
            ...(heldMessage.body ? [{ label: 'Copy', icon: Copy, atOnce: true, run: () => copyText(heldMessage.body) }] : []),
            ...(heldMessage.sender_id === meId ? [{ label: 'Delete', icon: Trash2, destructive: true, run: () => setConfirmDelete(heldMessage) }] : []),
          ]}
          onReact={(emoji) => doReact(heldMessage, emoji)}
          onClose={closeMenu}
        />
      )}
      {profileOpen && about && <ChatProfile name={title} about={about} media={sharedMedia} onClose={() => setProfileOpen(false)} />}
      <SharePickers picker={picker} splits={splits} sessions={sessions} onPick={attachCard} onClose={() => setPicker(null)} />

      {confirmDelete && (
        <ConfirmModal
          title="Delete this message?"
          message={`It's removed for ${otherName} too.`}
          confirmLabel="Delete"
          onConfirm={() => {
            remove(confirmDelete).catch(() => setSendError('Couldn’t delete — try again.'))
            setSelected(null)
            if (replyTo?.id === confirmDelete.id) setReplyTo(null)
          }}
          onClose={() => setConfirmDelete(null)}
        />
      )}
    </>
  )

  if (app) {
    return (
      <>
        <ChatFrame
          title={title}
          titleTo={titleTo}
          onTitle={about ? () => setProfileOpen(true) : null}
          note={about ? 'Progress, split, media' : ''}
          listRef={listRef}
          composer={composer}
          composerRef={composerRef}
          atNewest={() => pinned.current}
        >
          {messageList}
        </ChatFrame>
        {popups}
      </>
    )
  }

  return (
    <>
      <div className="chat-wallpaper fixed inset-0" aria-hidden="true" />
      <div className="relative flex flex-col">
      <BackButton />
      {titleTo ? (
        <Link to={titleTo} className="self-start max-w-full mb-2 no-underline group">
          <span className="flex items-center gap-1 font-heading text-3xl font-medium text-text-primary">
            <Initial name={title} className="w-11 h-11 mr-2 text-[20px]" />
            <span className="min-w-0 break-words">{title}</span> <ChevronRight className="w-6 h-6 shrink-0 text-text-light group-hover:text-text-primary transition-colors" />
          </span>
        </Link>
      ) : about ? (
        <button
          type="button"
          onClick={() => setProfileOpen(true)}
          className="self-start flex items-center gap-3 text-left bg-transparent border-none cursor-pointer p-0 mb-2 group"
        >
          <Initial name={title} className="w-11 h-11 text-[20px]" />
          <span className="min-w-0">
          <span className="flex items-center gap-1 font-heading text-3xl font-medium text-text-primary break-words">
            {title} <ChevronRight className="w-6 h-6 shrink-0 text-text-light group-hover:text-text-primary transition-colors" />
          </span>
          <span className="block text-[12px] text-text-muted mt-0.5">Progress, split, media</span>
          </span>
        </button>
      ) : (
        <h1 className="font-heading text-3xl font-medium text-text-primary mb-2 break-words">{title}</h1>
      )}
      {messageList}

      {/* Room for the composer, which is fixed to the bottom of the screen —
          sticky would leave it mid-screen under a short chat. */}
      <div style={{ height: `calc(${composerH}px + var(--tabs-room, 0px))` }} aria-hidden="true" />
      {composer}
      {popups}
      </div>
    </>
  )
}
