// "Pretend it's tomorrow" — LOCAL DEV ONLY. Shifts the app's clock so you can
// click through what happens when you start a workout and come back later:
//
//   http://localhost:5173/log?clock=1      → the app thinks it's 1 day later
//   ?clock=0.5  (12 hours)   ?clock=-1 (yesterday)   ?clock=0 (back to normal)
//
// or from the browser console: leonClock(1). The offset is remembered (in
// localStorage) until you set it back to 0, and a small orange badge shows
// whenever it's on, so a shifted clock can't be mistaken for a bug.
//
// Works by replacing the global Date before any app code runs (main.jsx
// imports this first), so `Date.now()` and `new Date()` everywhere read the
// shifted time. Saved data keeps its real timestamps — which is exactly the
// "closed the app yesterday, opened it today" situation.
//
// Everything below is inside `import.meta.env.DEV`, so a production build drops
// it entirely: the live site can never run on a shifted clock.

const KEY = 'leon_debug_clock_days'
const DAY_MS = 86400000

if (import.meta.env.DEV) {
  const RealDate = Date
  const url = new URL(window.location.href)
  const fromUrl = url.searchParams.get('clock')
  if (fromUrl !== null) {
    const days = Number(fromUrl) || 0
    try {
      if (days) localStorage.setItem(KEY, String(days))
      else localStorage.removeItem(KEY)
    } catch { /* no storage */ }
    url.searchParams.delete('clock')
    window.history.replaceState(window.history.state, '', url)
  }

  let days = 0
  try { days = Number(localStorage.getItem(KEY)) || 0 } catch { /* no storage */ }

  window.leonClock = (d = 0) => {
    try {
      if (Number(d)) localStorage.setItem(KEY, String(Number(d)))
      else localStorage.removeItem(KEY)
    } catch { /* no storage */ }
    window.location.reload()
  }

  if (days) {
    const offset = days * DAY_MS
    class ShiftedDate extends RealDate {
      constructor(...args) {
        if (args.length) super(...args)
        else super(RealDate.now() + offset)
      }
      static now() {
        return RealDate.now() + offset
      }
    }
    globalThis.Date = ShiftedDate

    const badge = () => {
      const el = document.createElement('div')
      const sign = days > 0 ? '+' : '−'
      const whole = Number.isInteger(days)
      const amount = whole ? `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}` : `${Math.round(Math.abs(days) * 24 * 10) / 10} h`
      el.textContent = `Clock ${sign}${amount} · ${new ShiftedDate().toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })} (dev) — tap to reset`
      el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;background:#f97316;color:#000;font:600 11px system-ui;padding:4px 8px;cursor:pointer'
      el.onclick = () => window.leonClock(0)
      document.body.appendChild(el)
    }
    if (document.body) badge()
    else window.addEventListener('DOMContentLoaded', badge)
  }
}
