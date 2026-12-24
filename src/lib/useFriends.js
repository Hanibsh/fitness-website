// React side of lib/friends.js: the list, one chat, and the top bar's badge.
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  fetchFriends, fetchFriendsNews, subscribeToFriends,
  fetchFriendMessages, sendFriendMessage, markFriendRead, deleteFriendMessage, subscribeToFriendChat,
} from './friends'

// Goes up whenever something about your friends changes on the server.
function useFriendsTick(enabled) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!enabled) return undefined
    return subscribeToFriends(() => setTick((t) => t + 1))
  }, [enabled])
  return tick
}

// Runs again when the app comes back to the front: a friend's workout doesn't
// reach us live, and a phone keeps the page open for days.
function useOnReturn(run) {
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') run() }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [run])
}

// { friends, blocked, past, openInvites, loading, error: '' | 'missing' | 'failed', reload }
export function useFriends(userId) {
  const [state, setState] = useState({ friends: [], blocked: [], past: [], openInvites: 0, loading: true, error: '' })
  const tick = useFriendsTick(!!userId)
  const asked = useRef(0)

  const reload = useCallback(async () => {
    const turn = ++asked.current
    try {
      const d = await fetchFriends()
      if (turn === asked.current) setState({ friends: d.friends, blocked: d.blocked, past: d.past || [], openInvites: d.open_invites, loading: false, error: '' })
    } catch (e) {
      // A list that's already on screen stays there.
      if (turn === asked.current) setState((s) => (s.loading ? { ...s, loading: false, error: e.missing ? 'missing' : 'failed' } : s))
    }
  }, [])

  useEffect(() => {
    if (userId) reload()
  }, [userId, tick, reload])
  useOnReturn(useCallback(() => { if (userId) reload() }, [userId, reload]))

  return { ...state, reload }
}

// The top bar: is Friends there at all (`ready`), and what's new in it. Whether
// it's there is remembered, so the icon doesn't pop in on every open.
const READY_KEY = 'leon_friends_ready'
const wasReady = () => { try { return localStorage.getItem(READY_KEY) === '1' } catch { return false } }

export function useFriendsNews(userId, refreshKey) {
  const [news, setNews] = useState(() => ({ ready: wasReady(), unread: 0, requests: 0 }))
  const tick = useFriendsTick(!!userId && news.ready)
  useEffect(() => {
    if (!userId) return undefined
    let gone = false
    const settle = (next) => {
      if (gone) return
      try { localStorage.setItem(READY_KEY, next.ready ? '1' : '0') } catch { /* no storage */ }
      setNews(next)
    }
    fetchFriendsNews()
      .then((d) => settle({ ready: true, unread: d?.unread || 0, requests: d?.requests || 0 }))
      .catch((e) => { if (e.missing) settle({ ready: false, unread: 0, requests: 0 }) })
    return () => { gone = true }
  }, [userId, refreshKey, tick])
  return userId ? news : { ready: false, unread: 0, requests: 0 }
}

// One chat, in the shape components/Chat.jsx draws (see useChat). Text only, so
// the photo, reaction and typing parts are empty.
const NOTHING = () => {}
export function useFriendChat(id, meId) {
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let gone = false
    const read = () => markFriendRead(id).catch(NOTHING)
    fetchFriendMessages(id)
      .then((rows) => {
        if (gone) return
        // Any that arrived live while this was loading are kept.
        setMessages((live) => [...rows, ...live.filter((m) => !rows.some((r) => r.id === m.id))])
        setLoading(false)
        read()
      })
      .catch(() => {
        if (gone) return
        setError('Couldn’t load messages. Pull down to try again.')
        setLoading(false)
      })
    const stop = subscribeToFriendChat(id, {
      onInsert: (row) => {
        setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]))
        if (row.sender_id !== meId) read()
      },
      onUpdate: (row) => setMessages((prev) => prev.map((m) => (m.id === row.id ? { ...m, ...row } : m))),
      onDelete: (gid) => setMessages((prev) => prev.filter((m) => m.id !== gid)),
    })
    return () => {
      gone = true
      stop()
    }
  }, [id, meId])

  const send = useCallback(async (body) => {
    const row = await sendFriendMessage(id, body)
    setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]))
    return row
  }, [id])

  const remove = useCallback(async (message) => {
    await deleteFriendMessage(message.id)
    setMessages((prev) => prev.filter((m) => m.id !== message.id))
  }, [])

  return { messages, loading, error, send, remove, react: NOTHING, typing: NOTHING, otherTyping: false, urlFor: () => null }
}
