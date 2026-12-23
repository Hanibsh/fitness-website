import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from './auth'
import { PHOTO_LIMIT, PhotoError, changePhotos, cleanPhotos, deleteFiles, photoUrl, readPhotos, savePhoto, shownPath, sweepFiles, tidyDevicePhotos, withShown } from './dashboardPhotos'

const SAVE_FAILED = 'Couldn’t save. Check your connection and try again.'

// The Photos card's pictures and everything you can do to them
// (lib/dashboardPhotos.js). `busy` while one uploads, `note` is the last thing
// that went wrong. Moving, cropping and removing show straight away and go back
// if they can't be saved.
export function useDashboardPhotos() {
  const { user, profile, profileLoading, mergeProfile } = useAuth()
  const userId = user?.id || null
  const saved = profile?.dashboard_photos
  const photos = useMemo(() => cleanPhotos(saved, userId), [saved, userId])
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const pending = useRef(0)

  const show = (list) => mergeProfile({ dashboard_photos: list })

  // The copies on this device follow the account's list, once that's known.
  const listKey = photos.map((p) => p.path).join()
  useEffect(() => {
    if (userId && !profileLoading) tidyDevicePhotos(userId, cleanPhotos(saved, userId))
  }, [userId, profileLoading, listKey]) // eslint-disable-line react-hooks/exhaustive-deps

  async function add(files) {
    const picked = [...files]
    const room = PHOTO_LIMIT - photos.length
    if (!picked.length || busy) return
    setBusy(true)
    setNote('')
    let problem = picked.length > room ? `Only ${PHOTO_LIMIT} photos fit.` : ''
    await sweepFiles(userId)
    for (const file of picked.slice(0, room)) {
      try {
        show(await savePhoto(userId, file, (list, photo) => [...list, photo]))
      } catch (e) {
        problem = e instanceof PhotoError ? e.message : SAVE_FAILED
      }
    }
    setNote(problem)
    setBusy(false)
  }

  async function replace(path, file) {
    if (!file || busy) return
    setBusy(true)
    setNote('')
    try {
      show(await savePhoto(userId, file, (list, photo) => list.map((p) => (p.path === path ? { ...photo, shown: p.shown } : p))))
      deleteFiles([path])
    } catch (e) {
      setNote(e instanceof PhotoError ? e.message : SAVE_FAILED)
    }
    setBusy(false)
  }

  async function change(fn) {
    const before = photos
    setNote('')
    show(fn(photos))
    pending.current++
    try {
      const next = await changePhotos(userId, fn)
      // Mid-way through several quick changes, the screen is already ahead.
      if (pending.current === 1) show(next)
      return true
    } catch {
      show(before)
      setNote(SAVE_FAILED)
      return false
    } finally {
      pending.current--
    }
  }

  // By path, not position: the account's list may have changed on another device.
  function move(from, to) {
    const order = photos.map((p) => p.path)
    order.splice(to, 0, ...order.splice(from, 1))
    const at = (p) => (order.includes(p.path) ? order.indexOf(p.path) : order.length)
    return change((list) => [...list].sort((a, b) => at(a) - at(b)))
  }
  const crop = (path, to) => change((list) => list.map((p) => (p.path === path ? { ...p, ...to } : p)))
  async function remove(path) {
    if (await change((list) => list.filter((p) => p.path !== path))) deleteFiles([path])
  }

  // The photo the card is on, saved to the account shortly after the last swipe,
  // or at once when the card or the app is left. `keeping` is one not saved yet.
  const [keeping, setKeeping] = useState(null)
  const waiting = useRef(null) // { path, timer }
  const latest = useRef(null)
  useEffect(() => { latest.current = { photos, keepNow } })

  function keep(path) {
    clearTimeout(waiting.current?.timer)
    setKeeping(path)
    waiting.current = { path, timer: setTimeout(() => latest.current.keepNow(), 800) }
  }
  async function keepNow() {
    if (!waiting.current) return
    const { path, timer } = waiting.current
    clearTimeout(timer)
    waiting.current = null
    if (userId && path !== shownPath(latest.current.photos)) {
      show(withShown(latest.current.photos, path))
      pending.current++
      try {
        const next = await changePhotos(userId, (list) => withShown(list, path))
        if (pending.current === 1) show(next)
      } catch {
        // No signal: this device still has it, and the next swipe tries again.
      } finally {
        pending.current--
      }
    }
    setKeeping((k) => (k === path ? null : k))
  }
  useEffect(() => {
    const leave = () => { if (document.visibilityState === 'hidden') latest.current.keepNow() }
    document.addEventListener('visibilitychange', leave)
    return () => {
      document.removeEventListener('visibilitychange', leave)
      latest.current.keepNow()
    }
  }, [])

  // What another device changed since. Not over a change of this one's own.
  async function refresh() {
    if (!userId || pending.current || waiting.current) return
    const next = await readPhotos(userId).catch(() => null)
    if (!next || pending.current || waiting.current) return
    if (JSON.stringify(next) !== JSON.stringify(latest.current.photos)) show(next)
  }

  return { keep, keeping: keeping !== null, refresh, signedIn: !!user, loading: !!user && !profile && profileLoading, photos, busy, note, setNote, add, replace, move, crop, remove }
}

// An address for each photo's <img>: undefined while it loads, null if it can't.
export function usePhotoUrls(photos) {
  const [urls, setUrls] = useState({})
  const key = photos.map((p) => p.path).join()
  useEffect(() => {
    let gone = false
    for (const { path } of photos) {
      photoUrl(path).then((url) => {
        if (!gone) setUrls((was) => (was[path] === url ? was : { ...was, [path]: url }))
      })
    }
    return () => { gone = true }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return urls
}
