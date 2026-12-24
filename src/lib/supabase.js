import './authLink' // first: decides about a login in the address before Supabase takes it
import { createClient } from '@supabase/supabase-js'

// These come from environment variables:
//  - locally: .env.local (git-ignored)
//  - production: the Vercel project's Environment Variables
// The anon key is safe to ship in the browser — it's public by design, and
// row-level security in the database is what actually protects the data.
const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// Null until the project is wired up, so the site keeps running fully
// anonymously (localStorage only) and nothing breaks before Supabase exists.
// Wrapped in try/catch so a misconfigured URL/key just disables accounts
// gracefully instead of crashing the whole app to a blank screen.
// "Pretend the signal is bad" — LOCAL DEV ONLY. ?slow=3000 holds every
// Supabase request back 3 s (remembered until ?slow=0), so a slow-gym open can
// be checked on fast wifi. A production build drops it.
let options
// The scripts/ checks load this file in Node, where there's no window.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  const KEY = 'leon_debug_slow_ms'
  const fromUrl = new URL(window.location.href).searchParams.get('slow')
  try {
    if (fromUrl !== null) {
      if (Number(fromUrl) > 0) localStorage.setItem(KEY, String(Number(fromUrl)))
      else localStorage.removeItem(KEY)
    }
  } catch { /* no storage */ }
  let ms = 0
  try { ms = Number(localStorage.getItem(KEY)) || 0 } catch { /* no storage */ }
  if (ms) {
    options = { global: { fetch: (...args) => new Promise((r) => setTimeout(r, ms)).then(() => fetch(...args)) } }
    console.info(`[dev] Supabase requests delayed ${ms} ms (?slow=0 to stop)`)
  }
}

let client = null
if (url && anonKey) {
  try {
    client = createClient(url, anonKey, options)
  } catch (e) {
    console.error('Supabase not initialized (check VITE_SUPABASE_URL / _ANON_KEY):', e?.message || e)
  }
}

export const supabase = client

export const isSupabaseConfigured = () => supabase !== null
