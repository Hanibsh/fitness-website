// How the navbar's pill (NavPill), the switches (GlideSwitch) and the on/off
// toggles (Toggle) move, in one place so they feel the same.
export const GLIDE_MS = 260
export const GLIDE_EASE = 'cubic-bezier(0.3, 0.7, 0.2, 1)'
export const SQUASH_MS = 300

// The one shape every switch has: a round pill, and a box whose corners follow
// it (the pill's 14px + the 2px between them). On a one-line switch the ends
// are fully round; on a taller one both stay rounded tiles.
export const SWITCH_BOX = 'rounded-[17px] border p-0.5'
export const SWITCH_PILL = 'rounded-[14px]'

export const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// A round thing sliding from `from` to rest: it stretches as it travels,
// squashes against the far side, then settles. Keyframes for element.animate,
// transform only, scaled about its own middle.
//
//   from      { transform, x, y, sx } where it starts; sx is its width there
//             over its width at rest, y how far off its row it is (it rests at 0)
//   x         where it rests, in px
//   stretch   how much wider at full speed
//   push      px it leans into the far side
//   soft      1 for something small, less for something wide, which would
//             otherwise lurch by far more px
export function squashFrames({ from, x, stretch, push, soft = 1 }) {
  const y = from.y ?? 0
  const at = (tx, sx, sy, ty = 0) => `${y ? `translate(${tx}px, ${ty}px)` : `translateX(${tx}px)`} scale(${sx}, ${sy})`
  const dir = Math.sign(x - from.x)
  return [
    { transform: from.transform ?? at(from.x, from.sx ?? 1, 1, y), easing: 'cubic-bezier(0.4, 0.2, 0.7, 0.7)' },
    { transform: at((from.x + x) / 2, (((from.sx ?? 1) + 1) / 2) * (1 + (stretch - 1) * soft), 1 - 0.2 * soft, y / 2), offset: 0.42, easing: 'cubic-bezier(0.2, 0.5, 0.4, 1)' },
    { transform: at(x + dir * push, 1 - 0.16 * soft, 1 + 0.1 * soft), offset: 0.74, easing: 'ease-out' },
    { transform: at(x, 1, 1) },
  ]
}
