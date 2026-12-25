import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { ArrowLeft, ChevronRight } from 'lucide-react'
import BackButton from './BackButton'
import { useGoBack } from '../lib/back'
import { useKeyboardGlide } from '../lib/useKeyboardGlide'
import { useMediaQuery } from '../lib/useMediaQuery'

// Phones and tablets get a chat laid out like a chat app: one bar with back and
// the name (it takes the LEON bar's place), the messages scrolling between it
// and the message box. A computer keeps the ordinary page.
export const useChatApp = () => useMediaQuery('(max-width: 767px), (pointer: coarse)')

//   title     the name; `titleTo` makes it a link, `onTitle` a button
//   note      a small line under it
//   listRef   the element that scrolls
//   composer  the message box, under the messages; `composerRef` is its element
//   atNewest  () => whether the list is kept at the newest message
export default function ChatFrame({ title, titleTo = null, onTitle = null, note = '', listRef = null, composer = null, composerRef = null, atNewest = null, children }) {
  const goBack = useGoBack()
  const ownList = useRef(null)
  const list = listRef || ownList
  const { outer, frame, clip, body, room } = useKeyboardGlide({ list, boxRef: composerRef, atNewest })

  // Hides the LEON bar and holds the page behind still (index.css).
  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-chat-app', '')
    return () => document.documentElement.removeAttribute('data-chat-app')
  }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [])

  const name = (
    <span className="min-w-0">
      <span className="flex items-center gap-0.5">
        <span className="font-heading text-[17px] leading-tight font-medium text-text-primary truncate">{title}</span>
        {(titleTo || onTitle) && <ChevronRight className="w-4 h-4 shrink-0 text-text-light" />}
      </span>
      {note && <span className="block text-[11px] leading-tight text-text-muted truncate">{note}</span>}
    </span>
  )
  const nameCls = 'flex w-full min-w-0 h-11 items-center text-left no-underline bg-transparent border-none p-0 cursor-pointer'

  // The outer box is the bar's colour because iOS 26 gives the clock area the
  // colour of whatever is fixed at the top; its lower half shows past the
  // keyboard's round corners, so that's the page's.
  return createPortal(
    <div ref={outer} className="fixed inset-0 z-20 bg-surface-nav">
      <div className="absolute inset-x-0 top-1/2 bottom-0 bg-cream" aria-hidden="true" />
      <div ref={frame} className="group/chat absolute inset-x-0 top-0 h-full flex flex-col bg-cream">
        <header className="shrink-0 bg-surface-nav border-b border-border group-data-[kb]/chat:touch-none">
          <div className="status-strip" aria-hidden="true" />
          <div className="max-w-2xl mx-auto h-14 pl-3 pr-6 flex items-center gap-1">
            <button
              type="button"
              onClick={goBack}
              aria-label="Back"
              className="shrink-0 w-11 h-11 inline-flex items-center justify-center text-text-primary bg-transparent border-none cursor-pointer p-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="flex-1 min-w-0">
              {titleTo ? <Link to={titleTo} className={nameCls}>{name}</Link>
                : onTitle ? <button type="button" onClick={onTitle} className={nameCls}>{name}</button>
                  : <span className="flex min-w-0 h-11 items-center">{name}</span>}
            </h1>
          </div>
        </header>
        {/* A pixel taller than its box while the keyboard is open: a list with
            nothing to scroll hands the finger to the page behind, which moves. */}
        <div ref={list} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6">
          <div ref={clip} className="max-w-2xl mx-auto pt-3 group-data-[kb]/chat:min-h-[calc(100%_+_1px)]">
            <div ref={body}>{children}</div>
            {/* For what floats over the messages: the pill (ChatTabs) and the
                workout bubble, or the keyboard, which hides both. */}
            <div ref={room} className="h-[calc(var(--tabs-room,0px)_+_var(--bubble-room,0px))]" aria-hidden="true" />
          </div>
        </div>
        {composer}
      </div>
    </div>,
    document.body
  )
}

// While the chat itself is still loading.
export function ChatLoading({ title = '' }) {
  const app = useChatApp()
  const line = <p className="text-[13px] text-text-muted">Loading…</p>
  if (app) return <ChatFrame title={title}>{line}</ChatFrame>
  return (
    <>
      <BackButton />
      {title && <h1 className="font-heading text-3xl font-medium text-text-primary mb-2">{title}</h1>}
      {line}
    </>
  )
}
