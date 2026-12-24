// Card choices (lib/choices.js) on the account: profiles.view_choices. Brought
// together when the app opens, when it comes back into view, and shortly after
// a choice is made. Until that column exists, choices just stay on the device.
import { useEffect } from 'react'
import { supabase } from './supabase'
import { deviceOwner } from './workoutStore'
import { applyChoices, cleanChoices, mergeChoices, onAnyChoice, readChoices } from './choices'

const SAVE_AFTER_MS = 800 // a few taps in a row make one save
const LOOK_AGAIN_MS = 15000 // coming back into view, at most this often

export async function syncChoices(userId) {
  const { data, error } = await supabase.from('profiles').select('view_choices').eq('id', userId).maybeSingle()
  if (error) throw error
  // Mid-switch the choices here can still be the other account's: never mix them.
  if (deviceOwner() !== userId) return
  const { merged, changed, behind } = mergeChoices(readChoices(), cleanChoices(data?.view_choices))
  if (changed.length) applyChoices(merged, changed)
  if (!behind) return
  const { error: failed } = await supabase.from('profiles').upsert({ id: userId, view_choices: merged })
  if (failed) throw failed
}

export function useChoicesSync(userId) {
  useEffect(() => {
    if (!supabase || !userId) return
    let timer = null
    let queue = Promise.resolve()
    let looked = 0
    let off = false // no column yet, or this account is gone from the page

    // One at a time, so quick changes don't cross. A failed one (no signal)
    // needs no retry: the next sync sends whatever the account is missing.
    const run = () => {
      clearTimeout(timer)
      timer = null
      looked = Date.now()
      queue = queue.then(() => (off ? null : syncChoices(userId))).catch((e) => {
        if (e?.code === '42703' || e?.code === 'PGRST204') off = true
      })
    }
    const later = () => {
      clearTimeout(timer)
      timer = setTimeout(run, SAVE_AFTER_MS)
    }
    const seen = () => {
      if (document.visibilityState === 'hidden') {
        if (timer) run()
      } else if (Date.now() - looked > LOOK_AGAIN_MS) run()
    }

    run()
    const stop = onAnyChoice(later)
    document.addEventListener('visibilitychange', seen)
    window.addEventListener('online', run)
    return () => {
      off = true
      clearTimeout(timer)
      stop()
      document.removeEventListener('visibilitychange', seen)
      window.removeEventListener('online', run)
    }
  }, [userId])
}
