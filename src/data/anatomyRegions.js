// Clickable-region geometry for the anatomy map (see
// components/InteractiveAnatomy.jsx). Each anatomy image holds a front figure
// and a back figure side by side, with muscle labels drawn into the art itself.
// Every image declares a tight bounding BOX per view (measured from the actual
// art), and the SVG overlay crops to that box via viewBox.
//
// The labels ARE the zones: each zone is a pill round one label's text, so
// tapping "Inner Thighs" opens the adductors hub. The muscle outlines are not
// traced — the art's own leader lines already connect each label to its muscle.
// Coordinates are normalized (0..1) WITHIN that view's box, so they stay aligned
// at any render size.
//
// The rects below are GENERATED — run scripts/anatomy-zones.mjs (its top says how)
// for male and female after any art change and
// paste the output here. The script declares the expected label list per view
// and refuses to emit if the art's labels don't match it. `?anatomy-debug`
// on /exercises logs click coordinates in the image's pixel space for nudging.
import { ENGINE_MUSCLE_TO_SLUG, SUBCATEGORIES } from './muscleInfo'
import { ENGINE_MUSCLES } from '../lib/engineConfig'

// Boxes are {x,y,w,h} of each figure (plus its labels) within its image, in the
// art's own pixels: the served file is the same picture 3x as big, made by
// scripts/anatomy-sharpen.mjs. The two figures are separated by an empty gutter,
// so each box covers one figure and only the labels that point at it.
// If the art changes in a way the old app can't draw, give the file a new name:
// after an update the service worker hands out the old one for one more visit.
export const ANATOMY_SOURCES = {
  male: {
    src: 'images/anatomy-male-lines.webp',
    w: 1268,
    h: 624,
    front: { x: 8, y: 7, w: 629, h: 617 },
    back: { x: 684, y: 7, w: 577, h: 617 },
  },
  female: {
    src: 'images/anatomy-female-lines.webp',
    w: 1268,
    h: 624,
    front: { x: 8, y: 7, w: 629, h: 617 },
    back: { x: 684, y: 7, w: 577, h: 617 },
  },
}

// How far a zone reaches past its text at each end, in the art's own pixels
// (PAD_X in the script).
export const LABEL_PAD = 8

export const SEXES = [
  { id: 'female', label: 'Female' },
  { id: 'male', label: 'Male' },
]

const SEX_KEY = 'leon_anatomy_sex'

// An explicit toggle choice, or null if the user has never picked one. Null means
// callers are free to fall back to the profile's sex (see InteractiveAnatomy).
export function readAnatomySexChoice() {
  try {
    const s = localStorage.getItem(SEX_KEY)
    if (s === 'male' || s === 'female') return s
  } catch { /* ignore */ }
  return null
}

export function writeAnatomySex(id) {
  try { localStorage.setItem(SEX_KEY, id) } catch { /* ignore */ }
}

// Label zones: sex → view → [{ slug, label, rect }], where rect is
// [nx, ny, nw, nh] normalized within the view's box. `label` is the wording as
// drawn in the art, which is plainer than the hub titles it links to (the art
// says "Inner Thighs", the hub is "Adductors") — that's deliberate.
export const ANATOMY_ZONES = {
  male: {
    front: [
      { slug: 'traps', label: 'Neck and Trapezius', rect: [0, 0.0681, 0.3227, 0.0486] },
      { slug: 'shoulders', label: 'Shoulders', rect: [0.2607, 0.1426, 0.1781, 0.0486] },
      { slug: 'chest', label: 'Chest', rect: [0.213, 0.201, 0.1113, 0.0486] },
      { slug: 'biceps', label: 'Biceps', rect: [0.31, 0.2674, 0.124, 0.0486] },
      { slug: 'core', label: 'Core', rect: [0.2273, 0.3744, 0.0938, 0.0486] },
      { slug: 'forearms', label: 'Forearms', rect: [0.2687, 0.4392, 0.1685, 0.0486] },
      { slug: 'quads', label: 'Quadriceps', rect: [0.1192, 0.5446, 0.1987, 0.0486] },
      { slug: 'adductors', label: 'Inner Thighs', rect: [0.213, 0.7066, 0.2146, 0.0486] },
      { slug: 'tibialis', label: 'Tibialis Anterior', rect: [0.2337, 0.7974, 0.2655, 0.0486] },
    ],
    back: [
      { slug: 'traps', label: 'Neck and Trapezius', rect: [0.6516, 0.0454, 0.3466, 0.0486] },
      { slug: 'shoulders', label: 'Shoulders', rect: [0.5165, 0.1637, 0.1941, 0.0486] },
      { slug: 'triceps', label: 'Triceps', rect: [0.7435, 0.2075, 0.1456, 0.0486] },
      { slug: 'lats', label: 'Lats', rect: [0.7712, 0.2853, 0.0936, 0.0486] },
      { slug: 'spinal-erectors', label: 'Lower Back', rect: [0.5043, 0.3468, 0.2201, 0.0486] },
      { slug: 'forearms', label: 'Forearms', rect: [0.747, 0.4554, 0.182, 0.0486] },
      { slug: 'glutes', label: 'Glutes', rect: [0.5719, 0.5284, 0.1334, 0.0486] },
      { slug: 'abductors', label: 'Outer Thighs', rect: [0.6846, 0.5818, 0.2426, 0.0486] },
      { slug: 'hamstrings', label: 'Hamstrings', rect: [0.5338, 0.6775, 0.2184, 0.0486] },
      { slug: 'calves', label: 'Calves', rect: [0.5026, 0.7763, 0.1334, 0.0486] },
    ],
  },
  female: {
    front: [
      { slug: 'traps', label: 'Neck and Trapezius', rect: [0, 0.0681, 0.3227, 0.0486] },
      { slug: 'shoulders', label: 'Shoulders', rect: [0.2607, 0.1426, 0.1781, 0.0486] },
      { slug: 'chest', label: 'Chest', rect: [0.213, 0.201, 0.1113, 0.0486] },
      { slug: 'biceps', label: 'Biceps', rect: [0.31, 0.2674, 0.124, 0.0486] },
      { slug: 'core', label: 'Core', rect: [0.2273, 0.3744, 0.0938, 0.0486] },
      { slug: 'forearms', label: 'Forearms', rect: [0.2687, 0.4392, 0.1669, 0.0486] },
      { slug: 'quads', label: 'Quadriceps', rect: [0.1176, 0.5446, 0.2003, 0.0486] },
      { slug: 'adductors', label: 'Inner Thighs', rect: [0.213, 0.7066, 0.2162, 0.0486] },
      { slug: 'tibialis', label: 'Tibialis Anterior', rect: [0.2337, 0.7974, 0.2655, 0.0486] },
    ],
    back: [
      { slug: 'traps', label: 'Neck and Trapezius', rect: [0.6516, 0.0454, 0.3466, 0.0486] },
      { slug: 'shoulders', label: 'Shoulders', rect: [0.5165, 0.1637, 0.1941, 0.0486] },
      { slug: 'triceps', label: 'Triceps', rect: [0.7435, 0.2075, 0.1456, 0.0486] },
      { slug: 'lats', label: 'Lats', rect: [0.7712, 0.2853, 0.0936, 0.0486] },
      { slug: 'spinal-erectors', label: 'Lower Back', rect: [0.5043, 0.3468, 0.2201, 0.0486] },
      { slug: 'forearms', label: 'Forearms', rect: [0.747, 0.4554, 0.182, 0.0486] },
      { slug: 'glutes', label: 'Glutes', rect: [0.5719, 0.5284, 0.1317, 0.0486] },
      { slug: 'abductors', label: 'Outer Thighs', rect: [0.6846, 0.5818, 0.2426, 0.0486] },
      { slug: 'hamstrings', label: 'Hamstrings', rect: [0.5338, 0.6791, 0.2184, 0.0486] },
      { slug: 'calves', label: 'Calves', rect: [0.5043, 0.778, 0.1317, 0.0486] },
    ],
  },
}

// Label zones for a given sex + view.
export function zonesFor(sex, view) {
  return ANATOMY_ZONES[sex]?.[view] || []
}

// Every slug the art actually has a label for.
const ZONE_SLUGS = new Set(
  Object.values(ANATOMY_ZONES).flatMap((views) => Object.values(views)).flatMap((zs) => zs.map((z) => z.slug))
)

// Which label zone an engine muscle (engineConfig.js ENGINE_MUSCLES) lands on,
// or null when the art has no label for it.
//
// The art is coarser than the engine, so this is deliberately many-to-one: the
// three delts all land on "Shoulders", and Abs + Obliques both land on "Core" —
// resolved by walking up to the parent hub when the muscle's own slug has no
// label. "Upper Back" has no label at all (it'd fall back to the `back` hub,
// which isn't a zone) so it returns null and stays off the map; the dashboard's
// volume and recovery lists still report it in full.
export function zoneSlugForEngineMuscle(engineMuscle) {
  const slug = ENGINE_MUSCLE_TO_SLUG[engineMuscle]
  if (!slug) return null
  if (ZONE_SLUGS.has(slug)) return slug
  const parent = SUBCATEGORIES[slug]?.parent
  return parent && ZONE_SLUGS.has(parent) ? parent : null
}

// Convert a normalized rect to SVG attrs in the box's pixel space (which is also
// the overlay's viewBox), so zones line up with the art at any render size.
export function rectAttrs(rect, box) {
  const [nx, ny, nw, nh] = rect
  return {
    x: box.x + nx * box.w,
    y: box.y + ny * box.h,
    width: nw * box.w,
    height: nh * box.h,
  }
}

// The engine muscles a label zone stands for — the reverse of
// zoneSlugForEngineMuscle, for picking muscles on the map (FocusPicker). Several
// muscles share a label (the three delts on "Shoulders", abs and obliques on
// "Core"), so a pick on those opens a close-up. Upper Back rides on "Lats": the
// art has no label of its own for it, and a picker has to be able to reach every
// muscle it offers.
export function zoneMuscles(slug) {
  const out = ENGINE_MUSCLES.filter((m) => zoneSlugForEngineMuscle(m) === slug)
  if (slug === 'lats') out.push('Upper Back')
  return out
}
