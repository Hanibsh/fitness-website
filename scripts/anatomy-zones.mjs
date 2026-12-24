// Regenerates the clickable label-zone geometry for the anatomy map
// (src/data/anatomyRegions.js) from the art itself, whenever Hani re-exports
// the labelled male/female images.
//
//   node scripts/anatomy-zones.mjs public/images/anatomy-male.webp male
//
// Method (matches how the original rects were produced):
//   1. Figure boxes: mask every non-background pixel, find the empty vertical
//      gutter between the two figures, take a tight bbox per side (front left,
//      back right).
//   2. Label rects: mask near-WHITE pixels (label text + leader lines; the gold
//      figure art fails the whiteness test), take connected components, drop
//      line-like components (long/thin = leader lines), cluster the remaining
//      glyphs into horizontal text lines. Faint letters fail that test (the
//      male art's last "s" and thin "I" did, so their names were cut short), so
//      each line then reaches out to the dimmer letters right beside it.
//      Every rect is a pill of one height, centred on the capital letter so a
//      "p" hanging below doesn't push it down, with PAD_X clear at each end.
//   3. Assign slugs by vertical order per side — the expected order is declared
//      in LABELS below and the script REFUSES to print output if the detected
//      line count doesn't match, so a re-export with added/removed labels is
//      surfaced instead of silently mislabelled.
// Output is the ANATOMY_SOURCES entry + zone arrays, ready to paste into
// anatomyRegions.js (rects normalized 0..1 within each view's box).
import sharp from 'sharp'

// Expected labels per sex/view, top-to-bottom as drawn in the art.
const LABELS = {
  male: {
    front: [
      ['traps', 'Neck and Trapezius'],
      ['shoulders', 'Shoulders'],
      ['chest', 'Chest'],
      ['biceps', 'Biceps'],
      ['core', 'Core'],
      ['forearms', 'Forearms'],
      ['quads', 'Quadriceps'],
      ['adductors', 'Inner Thighs'],
      ['tibialis', 'Tibialis Anterior'],
    ],
    back: [
      ['traps', 'Neck and Trapezius'],
      ['shoulders', 'Shoulders'],
      ['triceps', 'Triceps'],
      ['lats', 'Lats'],
      ['spinal-erectors', 'Lower Back'],
      ['forearms', 'Forearms'],
      ['glutes', 'Glutes'],
      ['abductors', 'Outer Thighs'],
      ['hamstrings', 'Hamstrings'],
      ['calves', 'Calves'],
    ],
  },
  female: {
    front: [
      ['traps', 'Neck and Trapezius'],
      ['shoulders', 'Shoulders'],
      ['chest', 'Chest'],
      ['biceps', 'Biceps'],
      ['forearms', 'Forearms'],
      ['core', 'Core'],
      ['adductors', 'Inner Thighs'],
      ['quads', 'Quadriceps'],
      ['tibialis', 'Tibialis Anterior'],
    ],
    back: [
      ['traps', 'Neck and Trapezius'],
      ['shoulders', 'Shoulders'],
      ['triceps', 'Triceps'],
      ['lats', 'Lats'],
      ['spinal-erectors', 'Lower Back'],
      ['forearms', 'Forearms'],
      ['glutes', 'Glutes'],
      ['abductors', 'Outer Thighs'],
      ['hamstrings', 'Hamstrings'],
      ['calves', 'Calves'],
    ],
  },
}

const [, , file, sex] = process.argv
if (!file || !LABELS[sex]) {
  console.error('usage: node scripts/anatomy-zones.mjs <image> <male|female>')
  process.exit(1)
}

const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const { width: W, height: H } = info
const px = (x, y) => {
  const i = (y * W + x) * 4
  return [data[i], data[i + 1], data[i + 2]]
}

// ---- 1. figure boxes --------------------------------------------------------
// Content = anything meaningfully brighter than the near-black background.
const isContent = (x, y) => {
  const [r, g, b] = px(x, y)
  return r + g + b > 150
}
const colHas = new Array(W).fill(false)
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    if (isContent(x, y)) colHas[x] = true
  }
}
// The gutter between the figures: an empty column run near the image's centre.
// NOT the widest run — the figures' arms can interleave, leaving several empty
// bands (e.g. between a hanging hand and the torso it belongs to), and picking
// the widest one splits an arm off its figure. The run closest to centre is the
// true seam.
let best = null
for (let x = Math.floor(W * 0.25), runStart = -1; x < Math.floor(W * 0.75) + 1; x++) {
  const empty = x < Math.floor(W * 0.75) && !colHas[x]
  if (empty && runStart === -1) runStart = x
  if (!empty && runStart !== -1) {
    const run = { x: runStart, w: x - runStart }
    if (run.w >= 4 && (!best || Math.abs(run.x + run.w / 2 - W / 2) < Math.abs(best.x + best.w / 2 - W / 2))) best = run
    runStart = -1
  }
}
if (!best) throw new Error('no gutter found between the two figures')
const gutterMid = best.x + best.w / 2

const bboxOfSide = (x0, x1) => {
  let minX = Infinity, maxX = -1, minY = Infinity, maxY = -1
  for (let y = 0; y < H; y++) {
    for (let x = x0; x < x1; x++) {
      if (isContent(x, y)) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}
// Pad each box a little into the surrounding empty background, so zone-rect
// padding around edge-hugging labels isn't clipped by the viewBox.
const PAD_BOX = 8
const pad = (b) => ({
  x: Math.max(0, b.x - PAD_BOX),
  y: Math.max(0, b.y - PAD_BOX),
  w: Math.min(W - 1, b.x + b.w - 1 + PAD_BOX) - Math.max(0, b.x - PAD_BOX) + 1,
  h: Math.min(H - 1, b.y + b.h - 1 + PAD_BOX) - Math.max(0, b.y - PAD_BOX) + 1,
})
const boxes = { front: pad(bboxOfSide(0, Math.floor(gutterMid))), back: pad(bboxOfSide(Math.ceil(gutterMid), W)) }

// ---- 2. label text ----------------------------------------------------------
// White-ish: bright AND unsaturated (the gold art is bright but saturated).
const isText = (x, y) => {
  const [r, g, b] = px(x, y)
  return Math.min(r, g, b) > 170 && Math.max(r, g, b) - Math.min(r, g, b) < 55
}
// Connected components over the text mask (4-connectivity, iterative flood).
const seen = new Uint8Array(W * H)
const comps = []
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    if (seen[y * W + x] || !isText(x, y)) continue
    const stack = [[x, y]]
    seen[y * W + x] = 1
    let minX = x, maxX = x, minY = y, maxY = y, area = 0
    while (stack.length) {
      const [cx, cy] = stack.pop()
      area++
      if (cx < minX) minX = cx
      if (cx > maxX) maxX = cx
      if (cy < minY) minY = cy
      if (cy > maxY) maxY = cy
      for (const [nx, ny] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[ny * W + nx] || !isText(nx, ny)) continue
        seen[ny * W + nx] = 1
        stack.push([nx, ny])
      }
    }
    comps.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, area })
  }
}
// Glyphs are compact; leader lines are long and sparse — and the leader lines
// are DASHED, so each dash is its own small component. Dashes are 1–2px in one
// dimension while real glyphs are at least ~5px tall and ~3px wide, which is
// the cleanest separator.
const glyphs = comps.filter((c) => {
  if (c.area < 6) return false
  if (c.h < 5 || c.w < 3) return false // dash / anti-aliased line fragment
  const long = Math.max(c.w, c.h)
  const fill = c.area / (c.w * c.h)
  if (long > 45 && fill < 0.25) return false // leader line (possibly touching a glyph)
  if (c.h > 34 || c.w > 60) return false
  return true
})

// Cluster glyphs into text lines: same side, vertical overlap, small x gaps.
const lines = []
for (const g of glyphs.sort((a, b) => a.x - b.x)) {
  const line = lines.find(
    (l) =>
      (g.x < gutterMid) === (l.x < gutterMid) &&
      g.y < l.y + l.h && g.y + g.h > l.y &&
      g.x - (l.x + l.w) < 32 && g.x - (l.x + l.w) > -10
  )
  if (line) {
    const maxX = Math.max(line.x + line.w, g.x + g.w)
    const maxY = Math.max(line.y + line.h, g.y + g.h)
    line.x = Math.min(line.x, g.x)
    line.y = Math.min(line.y, g.y)
    line.w = maxX - line.x
    line.h = maxY - line.y
  } else {
    lines.push({ ...g })
  }
}

// A real label is at least a short word; a lone line fragment that survived the
// glyph filter stays a tiny single-component cluster. Drop those.
const textLines = lines.filter((l) => l.w >= 15)

// Reach out to dim letters. Leader lines are never picked up: they're either
// wider than any letter or too flat to be one.
const isFaint = (x, y) => {
  const [r, g, b] = px(x, y)
  return Math.min(r, g, b) > 75 && Math.max(r, g, b) - Math.min(r, g, b) < 40
}
function faintLetter(x0, x1, line) {
  // Columns with ink, walking outwards from the word: stop at the first gap
  // wider than a letter space.
  const GAP = 5
  const step = Math.sign(x1 - x0)
  let edge = null
  let run = []
  for (let x = x0, empty = 0; x !== x1 && empty <= GAP; x += step) {
    const ys = []
    for (let y = line.y - 1; y <= line.y + line.h; y++) if (isFaint(x, y)) ys.push(y)
    if (ys.length) {
      run.push(...ys)
      empty = 0
      // Tall enough to be a letter, not a line going past.
      if (Math.max(...run) - Math.min(...run) >= 6) edge = x
    } else {
      empty++
      run = []
    }
  }
  return edge
}
for (const l of textLines) {
  const left = faintLetter(l.x - 1, l.x - 15, l)
  if (left != null) {
    l.w += l.x - left
    l.x = left
  }
  const right = faintLetter(l.x + l.w, l.x + l.w + 14, l)
  if (right != null) l.w = right - l.x + 1
}

// ---- 3. assign + print ------------------------------------------------------
const PAD_X = 8 // keep in step with LABEL_PAD in anatomyRegions.js
const PILL_H = 26
// Capitals and tall letters: the usual height of a name with nothing hanging down.
const heights = textLines.map((l) => l.h).sort((a, b) => a - b)
const CAP_H = heights[Math.floor(heights.length / 4)]
const round = (n) => Math.round(n * 1e4) / 1e4
for (const view of ['front', 'back']) {
  const expected = LABELS[sex][view]
  const box = boxes[view]
  const sideLines = textLines
    .filter((l) => (l.x + l.w / 2 < gutterMid) === (view === 'front'))
    .sort((a, b) => a.y - b.y)
  if (sideLines.length !== expected.length) {
    console.error(`${view}: found ${sideLines.length} text lines, expected ${expected.length}:`)
    for (const l of sideLines) console.error(`  [${l.x}, ${l.y}, ${l.w}, ${l.h}]`)
    process.exit(1)
  }
  console.log(`  ${view}: { x: ${box.x}, y: ${box.y}, w: ${box.w}, h: ${box.h} },`)
  for (let i = 0; i < sideLines.length; i++) {
    const l = sideLines[i]
    const [slug, label] = expected[i]
    const rect = [
      round((l.x - PAD_X - box.x) / box.w),
      round((l.y + CAP_H / 2 - PILL_H / 2 - box.y) / box.h),
      round((l.w + 2 * PAD_X) / box.w),
      round(PILL_H / box.h),
    ]
    console.log(`      { slug: '${slug}', label: '${label}', rect: [${rect.join(', ')}] },`)
  }
}
console.log(`image: ${W}x${H}`)
