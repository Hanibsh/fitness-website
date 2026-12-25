import { Check } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { saveProfile } from '../lib/profile'
import { inkTheme } from '../lib/inkTheme'
import { THEMES, useTheme } from '../lib/theme'

// The profile page's Appearance section: one card per theme, drawn in that
// theme's own colours (page, card, ink) whatever the current theme is, so you
// can see what you're picking. Spreads from the tap like ink; saved on this device, and on
// the account when signed in so your other devices follow.
export default function ThemePicker() {
  const current = useTheme()
  const { user, mergeProfile } = useAuth()

  function pick(id, e) {
    // A keyboard pick has no tap point, so it spreads from the card's middle.
    const card = e.currentTarget.getBoundingClientRect()
    const tapped = e.detail > 0
    inkTheme(id, {
      x: tapped ? e.clientX : card.left + card.width / 2,
      y: tapped ? e.clientY : card.top + card.height / 2,
    })
    if (user) {
      mergeProfile({ theme: id })
      saveProfile(user.id, { theme: id }).catch(() => {})
    }
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {THEMES.map((t) => {
        const [page, card, ink] = t.swatch
        const on = t.id === current
        return (
          <button
            key={t.id}
            type="button"
            onClick={(e) => pick(t.id, e)}
            aria-pressed={on}
            className={`rounded-box overflow-hidden text-left p-0 cursor-pointer bg-white border transition-colors ${
              on ? 'border-text-primary' : 'border-border hover:border-border-hover'
            }`}
            style={on ? { boxShadow: '0 0 0 1px var(--color-text-primary)' } : undefined}
          >
            <span className="block p-2.5" style={{ background: page }} aria-hidden="true">
              <span className="block rounded-lg px-2.5 py-2" style={{ background: card, border: `1px solid ${ink}22` }}>
                <span className="block h-1.5 w-2/3 mb-1.5 rounded-full" style={{ background: ink }} />
                <span className="block h-1 w-full mb-1 rounded-full" style={{ background: ink, opacity: 0.45 }} />
                <span className="block h-1 w-4/5 rounded-full" style={{ background: ink, opacity: 0.45 }} />
                <span className="flex items-center justify-between mt-2">
                  <span className="inline-block h-3 w-10 rounded-full" style={{ background: ink }} />
                  <span className="flex gap-1">
                    {t.chart.map((c) => (
                      <span key={c} className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: c }} />
                    ))}
                  </span>
                </span>
              </span>
            </span>
            <span className="flex items-center justify-between gap-2 px-2.5 py-2">
              <span className="text-[12px] font-medium text-text-primary">{t.label}</span>
              {on && <Check className="w-3.5 h-3.5 text-text-primary shrink-0" />}
            </span>
          </button>
        )
      })}
    </div>
  )
}
