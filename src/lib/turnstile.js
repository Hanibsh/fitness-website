// Cloudflare Turnstile — fetches a fresh, single-use verification token on
// demand (invisible until a challenge is actually needed). Used to prove a
// guest contribution comes from a real browser before it hits the edge function,
// and that a login, sign-up or password reset does (Supabase checks that one).

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || ''

export const turnstileConfigured = () => !!SITE_KEY

let scriptPromise
function loadScript() {
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise((resolve, reject) => {
    if (window.turnstile) return resolve()
    const s = document.createElement('script')
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    s.async = true
    s.defer = true
    s.onload = () => resolve()
    s.onerror = () => {
      scriptPromise = null // the next try loads it again
      s.remove()
      reject(new Error('Failed to load Turnstile'))
    }
    document.head.appendChild(s)
  })
  return scriptPromise
}

// `into`: where to draw it if it wants a tap; the bottom of the page otherwise.
export async function getTurnstileToken({ into = document.body, onAsk } = {}) {
  if (!SITE_KEY) throw new Error('Turnstile not configured')
  await loadScript()
  return new Promise((resolve, reject) => {
    const container = document.createElement('div')
    into.appendChild(container)
    let widgetId
    const finish = (fn, arg) => {
      try { window.turnstile.remove(widgetId) } catch { /* ignore */ }
      container.remove()
      fn(arg)
    }
    try {
      widgetId = window.turnstile.render(container, {
        sitekey: SITE_KEY,
        execution: 'execute',
        appearance: 'interaction-only',
        size: container.clientWidth < 300 ? 'compact' : 'flexible',
        'before-interactive-callback': onAsk,
        callback: (token) => finish(resolve, token),
        'error-callback': () => finish(reject, new Error('Turnstile error')),
        'timeout-callback': () => finish(reject, new Error('Turnstile timeout')),
      })
      window.turnstile.execute(widgetId)
    } catch (e) {
      finish(reject, e)
    }
  })
}

const WAIT_MS = 12000

// For logging in: a token, or undefined when the check can't run (no key, an ad
// blocker, no signal). Supabase decides whether it's needed, so a login is never
// stopped here. Waits without limit only while the person is being asked to tap.
export async function captchaToken(into) {
  if (!SITE_KEY || !into) return undefined
  let timer
  const tooLong = new Promise((resolve) => { timer = setTimeout(resolve, WAIT_MS) })
  try {
    return await Promise.race([getTurnstileToken({ into, onAsk: () => { clearTimeout(timer); setTimeout(() => into.scrollIntoView({ block: 'center' }), 300) } }), tooLong])
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
    into.replaceChildren()
  }
}
