// The dashboard's Photos card: up to five of your own pictures, private to your
// account (schema.sql section 2l). Signed in only.
//
// Each photo is { path, x, y, zoom }, kept in order in profiles.dashboard_photos.
// The file is stored whole; the crop is only numbers: `x`/`y` (0 to 1) say which
// part shows where the photo is bigger than the card, `zoom` how far in. So one
// crop works in every shape the card takes, and can always be changed.
//
// A path starts with its owner's id, and that is checked everywhere a list is
// read, so one account's photos can't show under another. This device keeps a
// copy of each file in IndexedDB (localStorage is too small), under that same
// path: the card opens at once, with no signal too.
import { supabase } from './supabase'

export const PHOTO_LIMIT = 5
export const ZOOM_MAX = 3
export const PICK_MAX_BYTES = 50 * 1024 * 1024
export const SAVED_MAX_BYTES = 1024 * 1024 // the bucket's own cap
const MAX_SIDE = 2000
const BUCKET = 'dashboard-photos'

const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi)
const number = (n, fallback) => (Number.isFinite(n) ? n : fallback)

export function cleanPhotos(saved, userId) {
  const photos = []
  for (const p of Array.isArray(saved) ? saved : []) {
    if (!userId || typeof p?.path !== 'string' || !p.path.startsWith(`${userId}/`)) continue
    if (photos.length === PHOTO_LIMIT || photos.some((q) => q.path === p.path)) continue
    const shown = p.shown === true && !photos.some((q) => q.shown)
    photos.push({ path: p.path, ...cleanCrop(p), ...(shown && { shown }) })
  }
  return photos
}

// The photo the card is on: `shown` in the list, so it's the same on every device.
export const shownPath = (photos) => (photos.find((p) => p.shown) || photos[0])?.path
export const withShown = (photos, path) => photos.map((p) => ({ ...p, shown: p.path === path }))

// ---- Crop ------------------------------------------------------------------------

const cleanCrop = (c) => ({
  x: clamp(number(c?.x, 0.5), 0, 1),
  y: clamp(number(c?.y, 0.5), 0, 1),
  zoom: clamp(number(c?.zoom, 1), 1, ZOOM_MAX),
})

// The card's shape (width / height) when it isn't on screen to be measured, as in
// the profile. Same numbers as SHAPES in PhotosCard.jsx.
export function photosRatio(size, pc, phone) {
  if (pc) return size === 1 ? 1 : 16 / 10
  if (phone) return size === 1 ? 1 : 4 / 5
  return size === 1 ? 3 : 3 / 2
}

// A photo filling its frame, cropped. The same spot anchors the fit and the zoom,
// so at any zoom `x` 0 is the photo's left edge and 1 its right.
export function cropStyle({ x, y, zoom }) {
  const at = `${(x * 100).toFixed(2)}% ${(y * 100).toFixed(2)}%`
  return { objectFit: 'cover', objectPosition: at, transformOrigin: at, transform: zoom > 1 ? `scale(${zoom})` : undefined }
}

// How many px of the photo are out of sight, across and down.
function spare(photo, frame, zoom) {
  const fit = Math.max(frame.w / photo.w, frame.h / photo.h) * zoom
  return { w: photo.w * fit - frame.w, h: photo.h * fit - frame.h }
}

// Dragged by dx, dy px: the photo follows the finger until its edge.
export function panCrop(crop, { dx, dy }, photo, frame) {
  const out = spare(photo, frame, crop.zoom)
  return cleanCrop({
    ...crop,
    x: out.w > 0.5 ? crop.x - dx / out.w : crop.x,
    y: out.h > 0.5 ? crop.y - dy / out.h : crop.y,
  })
}

// Zoomed in or out on what's in the middle of the frame.
export function zoomCrop(crop, zoom, photo, frame) {
  const to = clamp(zoom, 1, ZOOM_MAX)
  const before = spare(photo, frame, crop.zoom)
  const after = spare(photo, frame, to)
  const along = (at, side) => {
    const middle = (at * before[side] + frame[side] / 2) / (before[side] + frame[side])
    return after[side] > 0.5 ? (middle * (after[side] + frame[side]) - frame[side] / 2) / after[side] : at
  }
  return cleanCrop({ x: along(crop.x, 'w'), y: along(crop.y, 'h'), zoom: to })
}

// ---- Shrinking -------------------------------------------------------------------

// Tried in turn until a photo fits: a little less quality, then smaller.
export function* shrinkSteps(width, height) {
  let scale = Math.min(1, MAX_SIDE / Math.max(width, height))
  for (let i = 0; i < 8; i++, scale *= 0.8) {
    const size = { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
    for (const quality of i ? [0.75] : [0.85, 0.78, 0.7]) yield { ...size, quality }
  }
}

// A picked file as a JPEG under the limit, or an Error with something to say.
// Read through an <img>, which turns a sideways phone photo the right way up.
export async function shrinkPhoto(file) {
  if (file.size > PICK_MAX_BYTES) throw new PhotoError('That photo is too big. Pick one under 50 MB.')
  const url = URL.createObjectURL(file)
  const canvas = document.createElement('canvas')
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    for (const { width, height, quality } of shrinkSteps(img.naturalWidth, img.naturalHeight)) {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.imageSmoothingQuality = 'high'
        ctx.fillStyle = '#fff' // a see-through PNG would turn black
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(img, 0, 0, width, height)
      }
      const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', quality))
      if (blob && blob.size <= SAVED_MAX_BYTES) return blob
    }
  } catch {
    // Not a picture this browser can open (iPhone HEIC files on a PC).
  } finally {
    URL.revokeObjectURL(url)
    canvas.width = 0 // iPhones are slow to give a canvas's memory back
  }
  throw new PhotoError('Couldn’t read that photo.')
}

// A message fit to show as it is; any other error is a failed save.
export class PhotoError extends Error {}

// ---- This device's copy ------------------------------------------------------------

let db = null
function openDb() {
  db ||= new Promise((resolve, reject) => {
    const open = indexedDB.open('leon_photos', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('photos')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
    setTimeout(() => reject(new Error('IndexedDB is stuck')), 2000)
  })
  return db
}

// Runs one request; null when the device won't store anything (a private tab).
async function onDevice(mode, run) {
  try {
    const store = (await openDb()).transaction('photos', mode).objectStore('photos')
    const request = run(store)
    return await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } catch {
    return null
  }
}

const urls = new Map() // path → a promise of its blob: URL, for this visit

const forget = (path) => {
  urls.get(path)?.then((url) => url && URL.revokeObjectURL(url))
  urls.delete(path)
  return onDevice('readwrite', (s) => s.delete(path))
}

// On log out, and when the account is deleted.
export async function dropDevicePhotos(userId) {
  for (const path of [...urls.keys()]) if (path.startsWith(`${userId}/`)) await forget(path)
  await onDevice('readwrite', (s) => s.delete(IDBKeyRange.bound(`${userId}/`, `${userId}/\uffff`)))
}

// Copies of photos removed on another device. One in use this visit stays: it may
// only be off the list until a failed removal puts it back.
export async function tidyDevicePhotos(userId, photos) {
  const keep = new Set(photos.map((p) => p.path))
  const saved = await onDevice('readonly', (s) => s.getAllKeys(IDBKeyRange.bound(`${userId}/`, `${userId}/\uffff`)))
  for (const path of saved || []) if (!keep.has(path) && !urls.has(path)) await forget(path)
}

// Something an <img> can show, from this device or else the account; null if
// neither has it (no signal), and the next try starts over.
export function photoUrl(path) {
  if (!urls.has(path)) {
    const url = load(path)
    urls.set(path, url)
    url.then((got) => { if (!got) urls.delete(path) })
  }
  return urls.get(path)
}

async function load(path) {
  let blob = await onDevice('readonly', (s) => s.get(path))
  if (!blob) {
    const { data } = await supabase.storage.from(BUCKET).download(path).catch(() => ({ data: null }))
    if (!data) return null
    blob = data
    await onDevice('readwrite', (s) => s.put(blob, path))
  }
  return URL.createObjectURL(blob)
}

// ---- The account -------------------------------------------------------------------

// Every change starts from the list as it is on the account right now, so an
// open page that's behind can't undo what another device did. One at a time.
let queue = Promise.resolve()
export function changePhotos(userId, change) {
  const run = queue.then(async () => {
    const { data, error } = await supabase.from('profiles').select('dashboard_photos').eq('id', userId).maybeSingle()
    if (error) throw error
    const next = cleanPhotos(change(cleanPhotos(data?.dashboard_photos, userId)), userId)
    // Not saveProfile: it saves what it can and says nothing of a column the
    // database doesn't have yet, and a photo would look saved when it isn't.
    const { error: failed } = await supabase.from('profiles').upsert({ id: userId, dashboard_photos: next })
    if (failed) throw failed
    return next
  })
  queue = run.catch(() => {})
  return run
}

// The account's list as it is now, after any change still on its way.
export function readPhotos(userId) {
  return queue.then(async () => {
    const { data, error } = await supabase.from('profiles').select('dashboard_photos').eq('id', userId).maybeSingle()
    if (error) throw error
    return cleanPhotos(data?.dashboard_photos, userId)
  })
}

// Shrinks and uploads a picked file, then puts it in the list with `place`, which
// gets (photos, photo). Returns the new list. If it doesn't end up in there, the
// file goes again.
export async function savePhoto(userId, file, place) {
  const blob = await shrinkPhoto(file)
  const path = `${userId}/${newId()}.jpg`
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false })
  if (error) throw error
  try {
    const next = await changePhotos(userId, (photos) => place(photos, { path, ...cleanCrop() }))
    if (!next.some((p) => p.path === path)) throw new PhotoError(`Only ${PHOTO_LIMIT} photos fit.`)
    urls.set(path, Promise.resolve(URL.createObjectURL(blob)))
    onDevice('readwrite', (s) => s.put(blob, path))
    return next
  } catch (e) {
    deleteFiles([path])
    throw e
  }
}

// supabase-js reports a failure rather than throwing it. A file that couldn't be
// deleted is caught by the next sweep.
export async function deleteFiles(paths) {
  paths.forEach(forget)
  if (paths.length) await supabase.storage.from(BUCKET).remove(paths).catch(() => {})
}

// Deletes files that aren't in the list any more: a delete that failed, an upload
// the page was closed on. Not the last hour's, which another device may be adding.
const HOUR = 60 * 60 * 1000
export async function sweepFiles(userId) {
  try {
    const files = await listFiles(userId)
    const old = files.filter((f) => Date.now() - new Date(f.created_at).getTime() > HOUR)
    if (!old.length) return
    const { data, error } = await supabase.from('profiles').select('dashboard_photos').eq('id', userId).maybeSingle()
    if (error || !data) return
    const keep = new Set(cleanPhotos(data.dashboard_photos, userId).map((p) => p.path))
    await deleteFiles(old.map((f) => `${userId}/${f.name}`).filter((path) => !keep.has(path)))
  } catch {
    // Next time.
  }
}

async function listFiles(userId) {
  const { data, error } = await supabase.storage.from(BUCKET).list(userId)
  if (error) throw error
  return data || []
}

// Before the account itself is deleted: SQL can't delete storage files.
export async function deleteAllPhotos(userId) {
  const files = await listFiles(userId).catch(() => [])
  await deleteFiles(files.map((f) => `${userId}/${f.name}`))
  await dropDevicePhotos(userId)
}

function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}
