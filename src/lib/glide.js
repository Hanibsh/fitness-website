// How the navbar's pill (NavPill), the switches (GlideSwitch) and the on/off
// toggles (Toggle) move, in one place so they feel the same.
export const GLIDE_MS = 260
export const GLIDE_EASE = 'cubic-bezier(0.3, 0.7, 0.2, 1)'
export const SQUASH_MS = 300

export const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// A round thing sliding from `from` to rest: it stretches as it travels,
// squashes against the far side, then settles. Keyframes for element.animate,
// transform only, scaled about its own middle.
//
//   from      { transform, x, sx } where it starts; sx is its width there over
//             its width at rest
//   x         where it rests, in px
//   stretch   how much wider at full speed
//   push      px it leans into the far side
export function squashFrames({ from, x, stretch, push }) {
  const at = (tx, sx, sy) => `translateX(${tx}px) scale(${sx}, ${sy})`
  const dir = Math.sign(x - from.x)
  return [
    { transform: from.transform ?? at(from.x, from.sx ?? 1, 1), easing: 'cubic-bezier(0.4, 0.2, 0.7, 0.7)' },
    { transform: at((from.x + x) / 2, (((from.sx ?? 1) + 1) / 2) * stretch, 0.8), offset: 0.42, easing: 'cubic-bezier(0.2, 0.5, 0.4, 1)' },
    { transform: at(x + dir * push, 0.84, 1.1), offset: 0.74, easing: 'ease-out' },
    { transform: at(x, 1, 1) },
  ]
}
