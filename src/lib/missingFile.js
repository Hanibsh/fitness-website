// An app file (/assets/…) that couldn't be loaded, and getting past it.
//
// It happens around an update: the page asks for a file that isn't on the server
// yet, or any more. The server used to answer with the home page (vercel.json
// now says 404), and the service worker could keep that page as if it were the
// script, so every reload failed the same way until the next update.
//
// ErrorBoundary calls recover(): bad copies are replaced, then one reload. What
// you've saved is in localStorage and isn't touched, nor are the good copies the
// app opens from without a connection.

const TRIED = 'leon_missing_file_reload' // sessionStorage: when it last did
const WAIT_MS = 60_000
const PAUSE_MS = 1000 // an update finishing its switch-over

// The browsers' own words: Safari (two), Chrome, Firefox, Vite (a page's CSS).
const MESSAGES = /is not a valid JavaScript MIME type|Importing a module script failed|dynamically imported module|Unable to preload CSS/i
export const isMissingFile = (error) => MESSAGES.test(String(error?.message || error || ''))

const isAppFile = (url) => /\/assets\/[^?]+\.(js|css)(\?|$)/.test(url)
const isPage = (res) => /text\/html/i.test(res?.headers.get('content-type') || '')

// Once a minute at most, so a file that stays missing can't reload forever.
// Without storage there's no telling, so then never by itself.
let recovering = false
export function canRecover(now = Date.now()) {
  if (recovering) return true
  if (navigator.onLine === false) return false
  try {
    sessionStorage.setItem(`${TRIED}_check`, '1')
    sessionStorage.removeItem(`${TRIED}_check`)
    return now - (Number(sessionStorage.getItem(TRIED)) || 0) > WAIT_MS
  } catch {
    return false
  }
}

// Every stored script or stylesheet that's really a page: fetched again, or just
// dropped when it still can't be had (the app then asks the server for it).
export async function replaceBadCopies(stores = globalThis.caches, get = fetch) {
  if (!stores) return 0
  let bad = 0
  for (const name of await stores.keys()) {
    const cache = await stores.open(name)
    for (const request of await cache.keys()) {
      if (!isAppFile(request.url) || !isPage(await cache.match(request))) continue
      bad++
      await cache.delete(request)
      const res = await get(request.url, { cache: 'reload' }).catch(() => null)
      if (res?.ok && !isPage(res)) await cache.put(request, res)
    }
  }
  return bad
}

export async function recover(reload = () => window.location.reload()) {
  if (recovering) return
  recovering = true
  try { sessionStorage.setItem(TRIED, String(Date.now())) } catch { /* no storage */ }
  await new Promise((r) => setTimeout(r, PAUSE_MS))
  // Never stuck on "Updating": a slow connection gets its reload all the same.
  await Promise.race([replaceBadCopies().catch(() => 0), new Promise((r) => setTimeout(r, 8000))])
  reload()
}
