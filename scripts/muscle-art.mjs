// Turns Hani's colour-coded muscle pictures into what the app draws: the gold
// lines as a see-through picture, and each part of the muscle as a shape that can
// be tapped and lit (src/data/muscleArt.js).
//
//   node scripts/muscle-art.mjs
//
// The art (art/muscles/<group>-<sex>.jpeg, square) has its parts in flat red,
// green, blue and magenta. Those colours only say which part is where; none of
// them reach the app. Nothing is traced by hand: a new group is a new entry in
// GROUPS and its two pictures.
import fs from 'node:fs'
import sharp from 'sharp'

const GROUPS = {
  chest: {
    // What's shown of the art, in its own pixels.
    crop: { x: 130, y: 150, w: 764, h: 490 },
    parts: { red: 'upper-chest', green: 'middle-chest', blue: 'lower-chest' },
  },
}
const SEXES = ['male', 'female']
const SCALE = 2 // the lines are saved this much bigger than the art
const UNDER = 5 // px each part reaches on under the gold line round it
const EDGE = 5 // px, the gold edge round the whole muscle
const FADE = 46 // px the lines fade out over, at the edges of the crop
const SMALL = 200 // px, the width of the lines for an exercise card

const GOLD = [212, 175, 55]
const clamp = (n) => Math.min(1, Math.max(0, n))
const COLOURS = {
  red: (r, g, b) => (r - Math.max(g, b)) / 255,
  green: (r, g, b) => (g - Math.max(r, b)) / 255,
  blue: (r, g, b) => (b - Math.max(r, g)) / 255,
  magenta: (r, g, b) => (Math.min(r, b) - g) / 255,
}

// The outline of everything over 0.5 in `field`, as closed loops with the
// crossing worked out between pixels, so edges come out smooth.
function outlines(field, W, H) {
  const v = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : field[y * W + x])
  const next = new Map()
  const points = new Map()
  const cut = (x1, y1, x2, y2) => {
    const key = `${x1},${y1},${x2},${y2}`
    if (!points.has(key)) {
      const a = v(x1, y1)
      const t = (0.5 - a) / (v(x2, y2) - a)
      points.set(key, [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t])
    }
    return key
  }
  for (let y = -1; y < H; y++) {
    for (let x = -1; x < W; x++) {
      const tl = v(x, y) > 0.5, tr = v(x + 1, y) > 0.5, br = v(x + 1, y + 1) > 0.5, bl = v(x, y + 1) > 0.5
      const code = tl * 8 + tr * 4 + br * 2 + bl * 1
      if (!code || code === 15) continue
      const top = () => cut(x, y, x + 1, y), bottom = () => cut(x, y + 1, x + 1, y + 1)
      const left = () => cut(x, y, x, y + 1), right = () => cut(x + 1, y, x + 1, y + 1)
      // Each with the inside on the same hand, so the pieces join up.
      const pieces = {
        1: [[left, bottom]], 2: [[bottom, right]], 3: [[left, right]], 4: [[right, top]],
        5: [[left, top], [right, bottom]], 6: [[bottom, top]], 7: [[left, top]], 8: [[top, left]],
        9: [[top, bottom]], 10: [[top, right], [bottom, left]], 11: [[top, right]], 12: [[right, left]],
        13: [[right, bottom]], 14: [[bottom, left]],
      }[code]
      for (const [a, b] of pieces) next.set(a(), b())
    }
  }
  const loops = []
  while (next.size) {
    const loop = []
    let k = next.keys().next().value
    while (next.has(k)) {
      loop.push(points.get(k))
      const to = next.get(k)
      next.delete(k)
      k = to
    }
    loops.push(loop)
  }
  return loops
}
const area = (p) => Math.abs(p.reduce((s, [x, y], i) => { const [u, w] = p[(i + 1) % p.length]; return s + x * w - u * y }, 0) / 2)

// Drops the points a straight line can stand in for (Douglas-Peucker).
function simplify(p, slack) {
  if (p.length < 3) return p
  const [[x1, y1], [x2, y2]] = [p[0], p[p.length - 1]]
  const len = Math.hypot(x2 - x1, y2 - y1)
  let far = 0, at = 0
  for (let i = 1; i < p.length - 1; i++) {
    const [x, y] = p[i]
    const d = len ? Math.abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / len : Math.hypot(x - x1, y - y1)
    if (d > far) { far = d; at = i }
  }
  if (far <= slack) return [p[0], p[p.length - 1]]
  return [...simplify(p.slice(0, at + 1), slack).slice(0, -1), ...simplify(p.slice(at), slack)]
}

// Three unknowns, three equations.
function solve(m, v) {
  const det = (a) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0])
  return [0, 1, 2].map((k) => det(m.map((row, i) => row.map((n, j) => (j === k ? v[i] : n)))) / det(m))
}

async function blur(field, W, H, sigma) {
  const bytes = Buffer.from(field.map((n) => Math.round(clamp(n) * 255)))
  const out = await sharp(bytes, { raw: { width: W, height: H, channels: 1 } }).blur(sigma).extractChannel(0).raw().toBuffer()
  return Float32Array.from(out, (n) => n / 255)
}

async function build(group, sex) {
  const { crop, parts } = GROUPS[group]
  const file = `art/muscles/${group}-${sex}.jpeg`
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width: W, height: H } = info
  const N = W * H

  // ---- The parts. Each pixel near one belongs to the nearest, so they meet
  // each other and carry on under the lines.
  const names = Object.keys(parts)
  const owner = new Int8Array(N).fill(-1)
  let edge = []
  const muscle = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const k = names.findIndex((c) => COLOURS[c](data[i * 3], data[i * 3 + 1], data[i * 3 + 2]) > 0.5)
    if (k >= 0) { owner[i] = k; edge.push(i); muscle[i] = 1 }
  }
  for (let step = 0; step < UNDER; step++) {
    const grown = []
    for (const i of edge) {
      for (const j of step % 2 ? [i - 1, i + 1, i - W, i + W] : [i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1]) {
        if (owner[j] === -1) { owner[j] = owner[i]; grown.push(j) }
      }
    }
    edge = grown
  }
  const trace = (field) => outlines(field, W, H).filter((l) => area(l) > 200)
    .map((l) => { const half = l.length >> 1; return [...simplify(l.slice(0, half + 1), 0.35).slice(0, -1), ...simplify([...l.slice(half), l[0]], 0.35).slice(0, -1)] })
    .map((l) => `M${l.map(([x, y]) => `${+(x + 0.5).toFixed(1)} ${+(y + 0.5).toFixed(1)}`).join('L')}Z`)
    .join('')
  const shapes = {}
  for (const [k, colour] of names.entries()) {
    const path = trace(await blur(Float32Array.from(owner, (o) => (o === k ? 1 : 0)), W, H, 1.2))
    if (!path) throw new Error(`${file}: no ${colour} part found`)
    shapes[parts[colour]] = path
  }

  // ---- The lines. Gold is the only colour here with all of red, green and blue
  // in it, so the least of the three says how much gold a pixel has.
  const w = crop.w * SCALE, h = crop.h * SCALE
  const big = await sharp(file).removeAlpha().extract({ left: crop.x, top: crop.y, width: crop.w, height: crop.h }).png().toBuffer()
    .then((b) => sharp(b).resize(w, h, { kernel: 'lanczos3' }).raw().toBuffer())
  const gold = new Float32Array(w * h)
  for (let i = 0; i < gold.length; i++) gold[i] = clamp((Math.min(big[i * 3] / GOLD[0], big[i * 3 + 1] / GOLD[1], big[i * 3 + 2] / GOLD[2]) - 0.36) / 0.3)
  // The whole muscle gets a gold edge, also where the art left it out. The art's
  // own lines cover it everywhere else.
  const edging = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${crop.x} ${crop.y} ${crop.w} ${crop.h}"><path d="${trace(await blur(Float32Array.from(owner, (o) => (o < 0 ? 0 : 1)), W, H, 3))}" fill="none" stroke="#fff" stroke-width="${EDGE}"/></svg>`
  const edged = await sharp(Buffer.from(edging)).extractChannel('alpha').raw().toBuffer()
  // The gold runs from dark to light across the art. Beside a part it's stained
  // by the part's colour, so the run is worked out from the lines further off.
  const apart = await blur(muscle, W, H, 8)
  const run = [0, 1, 2].map(() => ({ m: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v: [0, 0, 0] }))
  for (let i = 0; i < gold.length; i++) {
    const x = i % w, y = Math.floor(i / w)
    if (gold[i] < 1 || apart[(crop.y + Math.floor(y / SCALE)) * W + crop.x + Math.floor(x / SCALE)] > 0.01) continue
    const at = [1, x / w, y / h]
    for (let c = 0; c < 3; c++) for (let a = 0; a < 3; a++) {
      run[c].v[a] += at[a] * big[i * 3 + c]
      for (let b = 0; b < 3; b++) run[c].m[a][b] += at[a] * at[b]
    }
  }
  const tint = run.map(({ m, v }) => solve(m, v))
  const rgba = Buffer.alloc(w * h * 4)
  for (let i = 0; i < gold.length; i++) {
    const x = (i % w) / SCALE, y = Math.floor(i / w) / SCALE
    const out = clamp(Math.min(x, crop.w - x, y, crop.h - y) / FADE)
    for (let c = 0; c < 3; c++) rgba[i * 4 + c] = Math.min(255, Math.max(0, Math.round(tint[c][0] + (tint[c][1] * x) / crop.w + (tint[c][2] * y) / crop.h)))
    rgba[i * 4 + 3] = Math.round(Math.max(gold[i], edged[i] / 255) * out * out * (3 - 2 * out) * 255)
  }
  const lines = sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
  const src = `images/muscles/${group}-${sex}.webp`
  const small = `images/muscles/${group}-${sex}-small.webp`
  const a = await lines.clone().webp({ quality: 88, alphaQuality: 95 }).toFile(`public/${src}`)
  const b = await lines.clone().resize(SMALL).webp({ quality: 80 }).toFile(`public/${small}`)
  console.log(`${group} ${sex}: lines ${a.width}x${a.height} ${Math.round(a.size / 1024)} KB, small ${Math.round(b.size / 1024)} KB, shapes ${Math.round(JSON.stringify(shapes).length / 102.4) / 10} KB`)
  return { src, small, parts: shapes }
}

fs.mkdirSync('public/images/muscles', { recursive: true })
const out = {}
for (const group of Object.keys(GROUPS)) {
  const [male, female] = await Promise.all(SEXES.map((s) => build(group, s)))
  out[group] = { box: GROUPS[group].crop, male, female }
}
fs.writeFileSync('src/data/muscleArt.js', `// Made by scripts/muscle-art.mjs from art/muscles. Don't edit by hand.\n// \`box\` is what shows of the art; the parts are in the art's own pixels.\nexport const MUSCLE_ART = ${JSON.stringify(out, null, 2)}\n`)
