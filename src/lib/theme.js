import { useEffect, useState } from 'react'

// Site themes. Preference is stored on the device, and on the account when
// signed in (profiles.theme — auth.jsx brings it to each device you sign in
// on); with nothing stored we follow the OS (light or dark). The actual
// switch is just `data-theme` on
// <html>, which re-points the --color-* variables (see index.css). index.html
// sets it before first paint to avoid a flash; this module keeps it in sync
// when the theme changes from the profile's Appearance picker (the only
// control since the navbar's light/dark button was removed, 2026-10-03 — it
// fought the picker's coloured themes).
//
// `tone` is whether the page is light or dark: it picks the `dark:` variant
// (index.css lists the dark-tone themes). `bg` is the page colour — keep
// it in step with --color-cream in index.css. `bar` is the navbar's, for the
// browser chrome and the iPhone's clock area above it — keep it, and the copy
// in index.html, in step with --color-surface-nav. `swatch` is what the picker draws:
// page, card, ink. `chart` is the first three series colours, so the picker
// shows each theme's charts too.
export const THEMES = [
  { id: 'light', label: 'Light', tone: 'light', bg: '#FAF9F6', bar: '#F3F1EC', swatch: ['#FAF9F6', '#FFFFFF', '#1a1a1a'], chart: ['#2a78d6', '#eb6834', '#1baf7a'] },
  { id: 'dark', label: 'Dark', tone: 'dark', bg: '#15161a', bar: '#1E2027', swatch: ['#15161a', '#1e2027', '#f0efeb'], chart: ['#3987e5', '#d95926', '#199e70'] },
  { id: 'olive', label: 'Olive & cream', tone: 'light', bg: '#EFE9DA', bar: '#E6DEC9', swatch: ['#EFE9DA', '#F8F4E9', '#3A4628'], chart: ['#4c7fb9', '#c07a4f', '#226531'] },
  { id: 'burgundy', label: 'Burgundy & black', tone: 'dark', bg: '#2B1016', bar: '#1F0B0F', swatch: ['#2B1016', '#150F10', '#EFE4D4'], chart: ['#4e81bc', '#c57f52', '#33733e'] },
  { id: 'gold', label: 'Gold & black', tone: 'dark', bg: '#0F0E0C', bar: '#15130F', swatch: ['#0F0E0C', '#1A1814', '#C8AB6E'], chart: ['#4e81bc', '#c57f52', '#33733e'] },
  { id: 'blush', label: 'Blush & white', tone: 'light', bg: '#F2E2E0', bar: '#E9D5D3', swatch: ['#F2E2E0', '#FDF8F6', '#6A2C40'], chart: ['#4c7fb9', '#c07a4f', '#226531'] },
  { id: 'crimson', label: 'Crimson & ivory', tone: 'light', bg: '#F4EEE2', bar: '#EBE3D3', swatch: ['#F4EEE2', '#FCF9F1', '#7B1E26'], chart: ['#4c7fb9', '#c07a4f', '#226531'] },
  { id: 'forest', label: 'Forest & brass', tone: 'dark', bg: '#12291F', bar: '#0D2018', swatch: ['#12291F', '#0C1A14', '#D0B988'], chart: ['#4e81bc', '#c57f52', '#33733e'] },
  { id: 'navy', label: 'Navy & silver', tone: 'dark', bg: '#14223B', bar: '#0F1A2E', swatch: ['#14223B', '#0D1728', '#D3DAE3'], chart: ['#4e81bc', '#c57f52', '#33733e'] },
]

const KEY = 'leon_theme'
const EVENT = 'leon-themechange'

export function themeById(id) {
  return THEMES.find((t) => t.id === id) || null
}

export function storedTheme() {
  try {
    const t = localStorage.getItem(KEY)
    return themeById(t) ? t : null
  } catch {
    return null
  }
}

export function systemPrefersDark() {
  return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
}

// The theme actually in effect: the stored choice, or the OS preference.
export function effectiveTheme() {
  return storedTheme() || (systemPrefersDark() ? 'dark' : 'light')
}

// Colours the browser's own chrome: see applyTheme for why it's replaced.
export function setBarColor(color) {
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove())
  const next = document.createElement('meta')
  next.setAttribute('name', 'theme-color')
  next.setAttribute('content', color)
  document.head.appendChild(next)
}

export function applyTheme(theme) {
  if (typeof document === 'undefined') return
  const t = themeById(theme) || THEMES[0]
  document.documentElement.dataset.theme = t.id
  // Keep the mobile browser chrome in step with the page. Two subtleties here,
  // both of which showed up as a stubbornly white status bar on iOS:
  //   1. *Every* theme-color tag has to go, not just the first. vite-plugin-pwa
  //      injects its own from the manifest's theme_color at the end of <head>,
  //      and a browser honours the first tag it finds — so leaving a stale one
  //      behind means the toggle appears to do nothing.
  //   2. The tag is replaced rather than edited in place, because older iOS
  //      Safari reads theme-color on insert and won't repaint for a mutated
  //      `content` attribute.
  setBarColor(t.bar)
}

export function setTheme(theme) {
  try {
    localStorage.setItem(KEY, theme)
  } catch {
    // ignore — still apply for this session
  }
  applyTheme(theme)
  // Anything showing the current theme (the profile picker) follows along.
  window.dispatchEvent(new Event(EVENT))
}

// The theme in effect, kept current when either control changes it.
export function useTheme() {
  const [theme, setState] = useState(() => effectiveTheme())
  useEffect(() => {
    const sync = () => setState(effectiveTheme())
    window.addEventListener(EVENT, sync)
    return () => window.removeEventListener(EVENT, sync)
  }, [])
  return theme
}
