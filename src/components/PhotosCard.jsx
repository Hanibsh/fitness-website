import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Loader2, Pencil } from 'lucide-react'
import AuthModal from './AuthModal'
import PhotosModal from './PhotosModal'
import { cropStyle, shownPath } from '../lib/dashboardPhotos'
import { useDashboardPhotos, usePhotoUrls } from '../lib/useDashboardPhotos'
import { reducedMotion } from '../lib/glide'

// The dashboard's Photos card: up to five of your own pictures, one at a time.
// Swipe, or the arrows on a PC, round and round; it never moves on by itself, and
// opens on the photo you left it on, on any device. A tap on the
// photo shows the pencil and the dots for a few seconds; another hides them sooner. The pencil opens
// PhotosModal. Small or medium only: small is a square on a PC and a phone, a
// strip on a tablet (full width there, so a square would fill the screen).
// `fill`: on a phone, beside the session card, it takes the shape of the box it's put in.
//
// Everything on top of a photo has fixed colours: a photo doesn't follow the theme.
// The shapes are also in photosRatio (lib/dashboardPhotos.js).
const SHAPES = {
  pc: { 1: 'aspect-square', 2: 'aspect-[16/10]' },
  touch: { 1: 'aspect-square sm:aspect-[3/1]', 2: 'aspect-[4/5] sm:aspect-[3/2]' },
}
const ON_PHOTO = 'flex items-center justify-center rounded-full bg-[rgba(0,0,0,0.5)] text-[#fff]'
const PHOTO_BTN = `absolute z-10 ${ON_PHOTO} border-none p-0 cursor-pointer hover:bg-[rgba(0,0,0,0.7)] transition`

export default function PhotosCard({ size, pc, fill = false }) {
  const album = useDashboardPhotos()
  const { signedIn, loading, photos, busy, note, setNote, keep, keeping, refresh } = album
  const urls = usePhotoUrls(photos)
  const box = useRef(null)
  const strip = useRef(null)
  const picker = useRef(null)
  const [open, setOpen] = useState(null) // the pop-up: { ratio } of the card when it opened
  const [controls, setControls] = useState(false) // pencil and dots
  const [login, setLogin] = useState(false)
  const filled = photos.length > 0

  // The photo in view, by its path, so a reorder doesn't matter. When the account's
  // changes (another device swiped), the card goes there, unless you just swiped.
  const saved = shownPath(photos)
  const [at, setAt] = useState(saved)
  const [known, setKnown] = useState(saved)
  const [moved, setMoved] = useState(0)
  if (saved !== known) {
    setKnown(saved)
    if (!keeping && saved !== at) {
      setAt(saved)
      setMoved(moved + 1)
    }
  }
  const index = Math.max(0, photos.findIndex((p) => p.path === at))
  const order = photos.map((p) => p.path).join()

  // Coming back to the card or the app: another device may have moved on.
  const look = useRef(refresh)
  useEffect(() => { look.current = refresh })
  useEffect(() => {
    if (!signedIn) return undefined
    const back = () => { if (document.visibilityState === 'visible') look.current() }
    back()
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    return () => {
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('focus', back)
    }
  }, [signedIn])

  // The loop: a copy of the last photo sits before the first, and one of the first
  // after the last. Once a swipe comes to rest on a copy, the strip jumps to the
  // real one, which looks the same. `lead` is how many copies come first.
  const loops = photos.length > 1
  const lead = loops ? 1 : 0
  const slides = loops ? [photos.at(-1), ...photos, photos[0]] : photos
  const slideWidth = (el) => el.scrollWidth / el.children.length
  const jump = (el) => {
    const slot = Math.round(el.scrollLeft / slideWidth(el))
    const by = !loops ? 0 : slot === 0 ? photos.length : slot > photos.length ? -photos.length : 0
    if (by) el.scrollTo({ left: el.scrollLeft + by * slideWidth(el), behavior: 'instant' })
    return slot + by
  }
  const touching = useRef(false)
  const rest = useRef(0)
  const whenAtRest = (el) => {
    clearTimeout(rest.current)
    rest.current = setTimeout(() => {
      const slot = el.scrollLeft / slideWidth(el)
      // Never mid-swipe: iOS drops a swipe when the strip moves by itself.
      if (!touching.current && Math.abs(slot - Math.round(slot)) < 0.02) jump(el)
    }, 100)
  }
  const touch = (e) => {
    touching.current = e.touches.length > 0
    if (!touching.current) whenAtRest(e.currentTarget)
    // Swiping again before it came to rest: jump first, so there's always a next one.
    else if (e.type === 'touchstart' && e.touches.length === 1) jump(e.currentTarget)
  }
  useEffect(() => () => clearTimeout(rest.current), [])

  // It opens on that photo, and a wider or narrower card keeps it in view.
  const shown = useRef(0)
  useLayoutEffect(() => { shown.current = index + lead })
  useLayoutEffect(() => {
    const el = strip.current
    if (!el) return undefined
    const settle = () => el.scrollTo({ left: shown.current * slideWidth(el), behavior: 'instant' })
    settle() // before anything is drawn, so it never slides over from the first
    const watch = new ResizeObserver(settle)
    watch.observe(el)
    return () => watch.disconnect()
  }, [filled, order, moved])

  // What went wrong shows on the card for a while; in the pop-up it stays.
  useEffect(() => {
    if (!note || open || !filled) return undefined
    const timer = setTimeout(() => setNote(''), 6000)
    return () => clearTimeout(timer)
  }, [note, open, filled, setNote])

  // The pencil and dots go by themselves; a swipe to another photo starts the wait again.
  useEffect(() => {
    if (!controls) return undefined
    const timer = setTimeout(() => setControls(false), 3000)
    return () => clearTimeout(timer)
  }, [controls, index])

  const go = (by) => {
    const el = strip.current
    el.scrollTo({ left: (jump(el) + by) * slideWidth(el), behavior: reducedMotion() ? 'auto' : 'smooth' })
  }

  return (
    <div
      ref={box}
      role="group"
      aria-label="Photos"
      className={`group overflow-hidden bg-white border border-border ${fill ? 'absolute inset-0' : `relative ${SHAPES[pc ? 'pc' : 'touch'][size]}`}`}
    >
      {filled ? (
        <>
          <div
            ref={strip}
            data-no-slide=""
            onClick={() => setControls((on) => !on)}
            tabIndex={loops ? 0 : undefined}
            aria-label={loops ? `Photo ${index + 1} of ${photos.length}` : undefined}
            onScroll={(e) => {
              const el = e.currentTarget
              const slot = Math.round(el.scrollLeft / slideWidth(el))
              const { path } = photos[(slot - lead + photos.length) % photos.length]
              if (path !== photos[index].path) {
                setAt(path)
                keep(path)
              }
              if (loops) whenAtRest(el)
            }}
            onTouchStart={loops ? touch : undefined}
            onTouchEnd={loops ? touch : undefined}
            onTouchCancel={loops ? touch : undefined}
            className="absolute inset-0 flex cursor-pointer [-webkit-tap-highlight-color:transparent] overflow-x-auto overflow-y-hidden snap-x snap-mandatory overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {slides.map((p, slot) => {
              const i = slot - lead
              const copy = i < 0 || i >= photos.length
              return (
              <div key={copy ? `copy ${slot ? 'after' : 'before'}` : p.path} aria-hidden={copy || undefined} className="relative w-full h-full shrink-0 snap-center snap-always overflow-hidden bg-cream">
                {urls[p.path] && (
                  <img src={urls[p.path]} alt={copy ? '' : `Photo ${i + 1}`} decoding="sync" draggable={false} className="absolute inset-0 w-full h-full" style={cropStyle(p)} />
                )}
                {urls[p.path] === null && (
                  <p className="absolute inset-0 flex items-center justify-center text-[13px] text-text-muted">Couldn’t load this photo.</p>
                )}
              </div>
              )
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              setControls(false)
              setOpen({ ratio: box.current.clientWidth / box.current.clientHeight })
            }}
            aria-label="Edit photos"
            className={`${PHOTO_BTN} top-2 right-2 ${controls ? '' : 'opacity-0 pointer-events-none focus-visible:opacity-100'} ${pc ? 'w-8 h-8' : fill ? "w-8 h-8 before:absolute before:-inset-2 before:content-['']" : 'w-10 h-10'}`}
          >
            <Pencil className="w-4 h-4" />
          </button>
          {loops && (
            <>
              {pc && (
                <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className={`${PHOTO_BTN} left-2 top-1/2 -translate-y-1/2 w-8 h-8 opacity-0 group-hover:opacity-100 focus-visible:opacity-100`}>
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              {pc && (
                <button type="button" onClick={() => go(1)} aria-label="Next photo" className={`${PHOTO_BTN} right-2 top-1/2 -translate-y-1/2 w-8 h-8 opacity-0 group-hover:opacity-100 focus-visible:opacity-100`}>
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
              <div aria-hidden="true" className={`absolute z-10 bottom-2 left-1/2 -translate-x-1/2 gap-1.5 px-2 py-1.5 pointer-events-none transition-opacity ${controls ? '' : 'opacity-0'} ${ON_PHOTO}`}>
                {photos.map((p, i) => (
                  <span key={p.path} className={`w-1.5 h-1.5 rounded-full ${i === index ? 'bg-[#fff]' : 'bg-[rgba(255,255,255,0.45)]'}`} />
                ))}
              </div>
            </>
          )}
          {(busy || note) && !open && (
            <p role="status" className={`absolute z-10 top-2 left-2 right-14 w-fit min-h-8 gap-2 px-3 py-1.5 text-[12px] ${ON_PHOTO}`}>
              {busy && <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />}
              {busy ? 'Adding photo…' : note}
            </p>
          )}
        </>
      ) : !loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-2 text-center">
          <button
            type="button"
            disabled={busy}
            onClick={() => (signedIn ? picker.current.click() : setLogin(true))}
            className={`inline-flex items-center gap-2 text-[13px] font-medium text-text-primary bg-white border border-border hover:border-border-hover ${fill ? 'px-3' : 'px-5'} py-2.5 cursor-pointer disabled:cursor-default transition-colors`}
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {busy ? 'Adding photo…' : signedIn ? 'Add photos' : 'Log in to add photos'}
          </button>
          <p role="status" className={`${fill ? 'text-[11px] leading-snug' : 'text-[12px]'} ${note ? 'text-red-600' : 'text-text-light'}`}>{note || 'Up to 5'}</p>
          <input
            ref={picker}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              album.add(e.target.files)
              e.target.value = ''
            }}
          />
        </div>
      )}
      {open && <PhotosModal album={album} urls={urls} ratio={open.ratio} onClose={() => setOpen(null)} />}
      {login && <AuthModal onClose={() => setLogin(false)} />}
    </div>
  )
}
