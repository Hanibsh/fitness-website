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
// The rects below are GENERATED — run `node scripts/anatomy-zones.mjs
// public/images/anatomy-male.webp male` (and female) after any art change and
// paste the output here. The script declares the expected label list per view
// and refuses to emit if the art's labels don't match it. `?anatomy-debug`
// on /exercises logs click coordinates in the image's pixel space for nudging.
import { ENGINE_MUSCLE_TO_SLUG, SUBCATEGORIES } from './muscleInfo'
import { ENGINE_MUSCLES } from '../lib/engineConfig'

// Boxes are natural-pixel {x,y,w,h} of each figure (plus its labels) within its
// image. The two figures are separated by an empty gutter, so each box covers one
// figure and only the labels that point at it.
export const ANATOMY_SOURCES = {
  male: {
    src: 'images/anatomy-male.webp',
    w: 1137,
    h: 561,
    front: { x: 38, y: 20, w: 530, h: 521 },
    back: { x: 568, y: 20, w: 484, h: 521 },
  },
  female: {
    src: 'images/anatomy-female.webp',
    w: 1318,
    h: 652,
    front: { x: 86, y: 26, w: 570, h: 602 },
    back: { x: 664, y: 26, w: 515, h: 601 },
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
  female: {
    front: [
      { slug: 'traps', label: 'Neck and Trapezius', rect: [0, 0.0756, 0.3474, 0.0432] },
      { slug: 'shoulders', label: 'Shoulders', rect: [0.1807, 0.1852, 0.1912, 0.0432] },
      { slug: 'chest', label: 'Chest', rect: [0.2719, 0.2699, 0.1193, 0.0432] },
      { slug: 'biceps', label: 'Biceps', rect: [0.2316, 0.3679, 0.1351, 0.0432] },
      { slug: 'forearms', label: 'Forearms', rect: [0.0526, 0.4792, 0.1825, 0.0432] },
      { slug: 'core', label: 'Core', rect: [0.2509, 0.5556, 0.1, 0.0432] },
      { slug: 'adductors', label: 'Inner Thighs', rect: [0.0281, 0.6952, 0.2316, 0.0432] },
      { slug: 'quads', label: 'Quadriceps', rect: [0.1298, 0.8181, 0.2175, 0.0432] },
      { slug: 'tibialis', label: 'Tibialis Anterior', rect: [0.1333, 0.9128, 0.2842, 0.0432] },
    ],
    back: [
      { slug: 'traps', label: 'Neck and Trapezius', rect: [0.6, 0.0275, 0.3806, 0.0433] },
      { slug: 'shoulders', label: 'Shoulders', rect: [0.7262, 0.1339, 0.2136, 0.0433] },
      { slug: 'triceps', label: 'Triceps', rect: [0.7359, 0.2438, 0.1592, 0.0433] },
      { slug: 'lats', label: 'Lats', rect: [0.7592, 0.3319, 0.101, 0.0433] },
      { slug: 'spinal-erectors', label: 'Lower Back', rect: [0.6777, 0.4218, 0.2408, 0.0433] },
      { slug: 'forearms', label: 'Forearms', rect: [0.7379, 0.5366, 0.2, 0.0433] },
      { slug: 'glutes', label: 'Glutes', rect: [0.7282, 0.6181, 0.1456, 0.0433] },
      { slug: 'abductors', label: 'Outer Thighs', rect: [0.7301, 0.693, 0.268, 0.0433] },
      { slug: 'hamstrings', label: 'Hamstrings', rect: [0.7165, 0.8012, 0.2427, 0.0433] },
      { slug: 'calves', label: 'Calves', rect: [0.699, 0.8943, 0.1456, 0.0433] },
    ],
  },
  male: {
    front: [
      { slug: 'traps', label: 'Neck and Trapezius', rect: [0, 0.0681, 0.3264, 0.0499] },
      { slug: 'shoulders', label: 'Shoulders', rect: [0.2585, 0.143, 0.183, 0.0499] },
      { slug: 'chest', label: 'Chest', rect: [0.2113, 0.2006, 0.1151, 0.0499] },
      { slug: 'biceps', label: 'Biceps', rect: [0.3075, 0.2678, 0.1283, 0.0499] },
      { slug: 'core', label: 'Core', rect: [0.2245, 0.3791, 0.0981, 0.0499] },
      { slug: 'forearms', label: 'Forearms', rect: [0.2679, 0.4386, 0.1717, 0.0499] },
      { slug: 'quads', label: 'Quadriceps', rect: [0.117, 0.5422, 0.2038, 0.0499] },
      { slug: 'adductors', label: 'Inner Thighs', rect: [0.2113, 0.7035, 0.2189, 0.0499] },
      { slug: 'tibialis', label: 'Tibialis Anterior', rect: [0.234, 0.7956, 0.266, 0.0499] },
    ],
    back: [
      { slug: 'traps', label: 'Neck and Trapezius', rect: [0.6488, 0.047, 0.3512, 0.0499] },
      { slug: 'shoulders', label: 'Shoulders', rect: [0.5124, 0.1641, 0.2004, 0.0499] },
      { slug: 'triceps', label: 'Triceps', rect: [0.7397, 0.2083, 0.1529, 0.0499] },
      { slug: 'lats', label: 'Lats', rect: [0.7686, 0.285, 0.0992, 0.0499] },
      { slug: 'spinal-erectors', label: 'Lower Back', rect: [0.5021, 0.3464, 0.2252, 0.0499] },
      { slug: 'forearms', label: 'Forearms', rect: [0.7438, 0.4539, 0.188, 0.0499] },
      { slug: 'glutes', label: 'Glutes', rect: [0.5702, 0.5269, 0.1364, 0.0499] },
      { slug: 'abductors', label: 'Outer Thighs', rect: [0.6798, 0.5806, 0.25, 0.0499] },
      { slug: 'hamstrings', label: 'Hamstrings', rect: [0.531, 0.6766, 0.2252, 0.0499] },
      { slug: 'calves', label: 'Calves', rect: [0.5021, 0.7745, 0.1364, 0.0499] },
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
