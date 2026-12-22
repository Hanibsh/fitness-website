// How the navbar's pill (NavPill) and the switches (GlideSwitch) move, in one
// place so they feel the same.
export const GLIDE_MS = 260
export const GLIDE_EASE = 'cubic-bezier(0.3, 0.7, 0.2, 1)'

export const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
