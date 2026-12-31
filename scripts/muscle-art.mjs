// Turns Hani's colour-coded muscle pictures into what the app draws: the gold
// lines as a see-through picture, and each part of the muscle as a shape that can
// be tapped and lit (src/data/muscleArt.js).
//
//   node scripts/muscle-art.mjs            all of them
//   node scripts/muscle-art.mjs legs arms  only these
//
// The art (art/muscles/<group>.jpeg) has its parts in flat red, green, blue,
// magenta and cyan. Those colours only say which part is where; none of them reach the
// app. Nothing is traced by hand: a new group is a new entry in GROUPS and its
// picture. One figure stands for everyone (Hani, 2026-12-31).
import fs from 'node:fs'
import sharp from 'sharp'

// A picture is one or more pieces cut out of the art: `cut` [x, y, w, h] in the
// art's own pixels, put down at `at` in the picture. `card` is the small one on
// an exercise card, cut closer. `parts`: colour → muscle, for a piece that
// differs from the group's own. A colour used for several muscles lists them,
// each with where it is: [muscle, from, to, top, bottom], from and to counted
// sideways from the middle of the body (`axis`), all in the art's own pixels.
// `file`: the art, when it isn't the group's own.
//   under  px each part reaches on under the gold line round it: about half a line
//   edge   px, the gold edge round the whole muscle, for where the art has none
const ARM_FRONT = { red: 'biceps', cyan: 'brachialis', blue: 'brachioradialis', green: 'wrist-flexors' }
const ARM_BACK = { green: 'triceps', magenta: 'wrist-extensors' }
const GROUPS = {
  chest: {
    parts: { red: 'upper-chest', green: 'middle-chest', blue: 'lower-chest' },
    under: 5, edge: 5,
    big: [{ cut: [130, 150, 764, 490], at: [0, 0] }],
    card: [{ cut: [204, 236, 616, 328], at: [0, 0] }],
  },
  back: {
    parts: { red: 'mid-back', green: 'lats', blue: 'spinal-erectors' },
    under: 4, edge: 4,
    big: [{ cut: [150, 165, 724, 795], at: [0, 0] }],
    card: [{ cut: [215, 190, 594, 775], at: [0, 0] }],
  },
  // Front above, back below. A card has one shoulder of each, side by side.
  shoulders: {
    under: 3, edge: 3,
    big: [
      { cut: [37, 225, 570, 225], at: [0, 0], parts: { red: 'front-delts', green: 'side-delts' } },
      { cut: [736, 225, 570, 225], at: [0, 235], parts: { green: 'side-delts', blue: 'rear-delts' } },
    ],
    card: [
      { cut: [428, 244, 164, 184], at: [0, 0], parts: { red: 'front-delts', green: 'side-delts' } },
      { cut: [1124, 244, 164, 184], at: [164, 0], parts: { green: 'side-delts', blue: 'rear-delts' } },
    ],
  },
  // Front above, back below. A card has one arm of each.
  arms: {
    under: 3, edge: 3,
    big: [
      { cut: [61, 275, 530, 315], at: [0, 0], parts: ARM_FRONT },
      { cut: [751, 275, 530, 315], at: [0, 325], parts: ARM_BACK },
    ],
    card: [
      { cut: [432, 284, 142, 284], at: [0, 0], parts: ARM_FRONT },
      { cut: [1121, 284, 142, 284], at: [142, 0], parts: ARM_BACK },
    ],
  },
  // Front and back side by side, with room between them for the names.
  legs: {
    under: 3, edge: 3,
    big: [
      { cut: [204, 215, 252, 505], at: [0, 0], fade: [8, 46, 6], parts: { red: 'quads', green: 'adductors', blue: 'tibialis' } },
      { cut: [888, 215, 252, 505], at: [438, 0], fade: [8, 46, 6], parts: { red: 'glutes', green: 'hamstrings', blue: 'gastrocnemius', cyan: 'soleus', magenta: 'abductors' } },
    ],
    card: [
      { cut: [216, 218, 228, 427], at: [0, 0], parts: { red: 'quads', green: 'adductors', blue: 'tibialis' } },
      { cut: [899, 218, 228, 427], at: [228, 0], parts: { red: 'glutes', green: 'hamstrings', blue: 'gastrocnemius', cyan: 'soleus', magenta: 'abductors' } },
    ],
  },
  core: {
    parts: { red: 'abs', green: 'obliques' },
    under: 3, edge: 2,
    big: [{ cut: [110, 198, 804, 690], at: [0, 0], fade: [46, 16, 46] }],
    card: [{ cut: [212, 206, 600, 636], at: [0, 0] }],
  },
  traps: {
    parts: { red: 'upper-traps', green: 'mid-traps', blue: 'lower-traps' },
    under: 3, edge: 3,
    big: [{ cut: [112, 72, 800, 580], at: [0, 0], fade: [46, 10, 46] }],
    card: [{ cut: [250, 72, 524, 550], at: [0, 0] }],
  },
  // Everyone's whole body, front and back. Only ever shown small, so its lines
  // are saved at the art's own size and it has no card.
  body: {
    under: 3, edge: 2, scale: 1,
    big: [
      {
        file: 'body-front', axis: 416, cut: [110, 40, 612, 1170], at: [0, 0], fade: 0,
        parts: {
          red: [['front-delts', 80, 180, 260, 390], ['abs', 0, 70, 395, 630], ['brachioradialis', 160, 260, 440, 630], ['quads', 0, 150, 610, 890]],
          green: [['side-delts', 125, 200, 260, 400], ['lower-chest', 0, 124, 360, 415], ['wrist-flexors', 120, 260, 470, 630], ['adductors', 0, 80, 640, 800]],
          blue: [['biceps', 115, 190, 350, 490], ['obliques', 50, 112, 415, 590], ['tibialis', 60, 140, 900, 1110]],
          cyan: [['upper-chest', 0, 130, 280, 350], ['brachialis', 150, 210, 365, 470]],
          magenta: [['upper-traps', 40, 120, 225, 285], ['middle-chest', 0, 135, 305, 385]],
        },
      },
      {
        file: 'body-back', axis: 416, cut: [110, 40, 612, 1170], at: [640, 0], fade: 0,
        parts: {
          red: [['upper-traps', 0, 115, 185, 300], ['lats', 20, 130, 375, 560]],
          green: [['mid-traps', 0, 95, 275, 375], ['side-delts', 100, 185, 270, 380], ['wrist-extensors', 130, 250, 475, 635], ['hamstrings', 20, 125, 700, 920]],
          blue: [['lower-traps', 0, 60, 310, 470], ['rear-delts', 75, 175, 280, 370], ['glutes', 0, 110, 550, 715], ['gastrocnemius', 30, 130, 870, 1030]],
          cyan: [['triceps', 110, 195, 340, 485], ['spinal-erectors', 0, 65, 440, 600], ['soleus', 40, 120, 990, 1150]],
          magenta: [['mid-back', 40, 130, 300, 400], ['abductors', 60, 140, 550, 860]],
        },
      },
    ],
  },
}
const scaleOf = (group) => group.scale || 2 // the lines are saved this much bigger than the art
const FADE = [46, 46, 46] // px the lines fade out over at a piece's sides, top and bottom
const CARD_H = 140 // px, the height of a card's lines: 3x what it shows at

const GOLD = [212, 175, 55]
const clamp = (n) => Math.min(1, Math.max(0, n))
const COLOURS = {
  red: (r, g, b) => (r - Math.max(g, b)) / 255,
  green: (r, g, b) => (g - Math.max(r, b)) / 255,
  blue: (r, g, b) => (b - Math.max(r, g)) / 255,
  magenta: (r, g, b) => (Math.min(r, b) - g) / 255,
  cyan: (r, g, b) => (Math.min(g, b) - r) / 255,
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

// The part each patch of colour belongs to, by where its middle is.
function placed(colourAt, names, parts, axis, W, H, file) {
  const slugs = [], owner = new Int8Array(W * H).fill(-1), seen = new Uint8Array(W * H)
  for (let start = 0; start < W * H; start++) {
    if (seen[start] || colourAt[start] < 0) continue
    const k = colourAt[start], patch = [start]
    seen[start] = 1
    let sx = 0, sy = 0
    for (let n = 0; n < patch.length; n++) {
      const i = patch[n]
      sx += i % W
      sy += Math.floor(i / W)
      for (const j of [i - 1, i + 1, i - W, i + W]) if (!seen[j] && colourAt[j] === k) { seen[j] = 1; patch.push(j) }
    }
    if (patch.length < 12) continue // a speck
    const x = sx / patch.length, y = sy / patch.length, off = Math.abs(x - axis)
    const its = parts[names[k]]
    const hits = typeof its === 'string' ? [[its]] : its.filter(([, from, to, top, bottom]) => off >= from && off <= to && y >= top && y <= bottom)
    if (hits.length !== 1) throw new Error(`${file}: ${names[k]} patch at ${Math.round(x)},${Math.round(y)} (${patch.length} px) fits ${hits.length} parts`)
    const [[slug]] = hits
    if (!slugs.includes(slug)) slugs.push(slug)
    for (const i of patch) owner[i] = slugs.indexOf(slug)
  }
  return { slugs, owner }
}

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

const sizeOf = (pieces) => ({
  w: Math.max(...pieces.map((p) => p.at[0] + p.cut[2])),
  h: Math.max(...pieces.map((p) => p.at[1] + p.cut[3])),
})

// One piece: its parts as paths, already in the picture's own pixels, and its
// lines as a see-through picture.
async function piece(art, group, { cut, at, parts = group.parts, fade = FADE, axis }, slack) {
  const SCALE = scaleOf(group)
  const { file, data, W, H } = art
  const [cx, cy, cw, ch] = cut
  const inside = (i) => { const x = i % W, y = Math.floor(i / W); return x >= cx && x < cx + cw && y >= cy && y < cy + ch }
  const N = W * H

  // ---- The parts. Each pixel near one belongs to the nearest, so they meet
  // each other and carry on under the lines.
  const names = Object.keys(parts)
  const colourAt = new Int8Array(N).fill(-1)
  const muscle = new Float32Array(N)
  let front = []
  for (let i = 0; i < N; i++) {
    const k = names.findIndex((c) => COLOURS[c](data[i * 3], data[i * 3 + 1], data[i * 3 + 2]) > 0.5)
    if (k >= 0 && inside(i)) colourAt[i] = k
  }
  const { slugs, owner } = placed(colourAt, names, parts, axis, W, H, file)
  for (let i = 0; i < N; i++) if (owner[i] >= 0) { front.push(i); muscle[i] = 1 }
  for (let step = 0; step < group.under; step++) {
    const grown = []
    for (const i of front) {
      for (const j of step % 2 ? [i - 1, i + 1, i - W, i + W] : [i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1]) {
        if (owner[j] === -1) { owner[j] = owner[i]; grown.push(j) }
      }
    }
    front = grown
  }
  const halves = (l) => { const m = l.length >> 1; return [...simplify(l.slice(0, m + 1), slack).slice(0, -1), ...simplify([...l.slice(m), l[0]], slack).slice(0, -1)] }
  const trace = (field, dx, dy) => outlines(field, W, H).filter((l) => area(l) > 60)
    .map(halves)
    .map((l) => `M${l.map(([x, y]) => `${+(x + 0.5 + dx).toFixed(1)} ${+(y + 0.5 + dy).toFixed(1)}`).join('L')}Z`)
    .join('')
  const shapes = {}
  const wanted = Object.values(parts).flatMap((p) => (typeof p === 'string' ? [p] : p.map(([slug]) => slug)))
  const missing = wanted.filter((slug) => !slugs.includes(slug))
  if (missing.length) throw new Error(`${file}: no ${missing} found`)
  for (const [k, slug] of slugs.entries()) {
    const path = trace(await blur(Float32Array.from(owner, (o) => (o === k ? 1 : 0)), W, H, 1.2), at[0] - cx, at[1] - cy)
    if (!path) throw new Error(`${file}: ${slug} is too small`)
    shapes[slug] = path
  }

  // ---- The lines. Gold is the only colour here with all of red, green and blue
  // in it, so the least of the three says how much gold a pixel has.
  const w = cw * SCALE, h = ch * SCALE
  const big = await sharp(file).removeAlpha().extract({ left: cx, top: cy, width: cw, height: ch }).png().toBuffer()
    .then((b) => sharp(b).resize(w, h, { kernel: 'lanczos3' }).raw().toBuffer())
  const gold = new Float32Array(w * h)
  for (let i = 0; i < gold.length; i++) gold[i] = clamp((Math.min(big[i * 3] / GOLD[0], big[i * 3 + 1] / GOLD[1], big[i * 3 + 2] / GOLD[2]) - 0.36) / 0.3)
  // The whole muscle gets a gold edge, also where the art left it out. The art's
  // own lines cover it everywhere else.
  const rim = trace(await blur(Float32Array.from(owner, (o) => (o < 0 ? 0 : 1)), W, H, group.under * 0.6), 0, 0)
  const edging = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${cut.join(' ')}"><path d="${rim}" fill="none" stroke="#fff" stroke-width="${group.edge}"/></svg>`
  const edged = await sharp(Buffer.from(edging)).extractChannel('alpha').raw().toBuffer()
  // The gold runs from dark to light across the figure. Beside a part it's
  // stained by the part's colour, so the run is worked out from the lines further off.
  const apart = await blur(muscle, W, H, 8)
  const run = [0, 1, 2].map(() => ({ m: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v: [0, 0, 0] }))
  for (let i = 0; i < gold.length; i++) {
    const x = i % w, y = Math.floor(i / w)
    if (gold[i] < 1 || apart[(cy + Math.floor(y / SCALE)) * W + cx + Math.floor(x / SCALE)] > 0.01) continue
    const p = [1, x / w, y / h]
    for (let c = 0; c < 3; c++) for (let a = 0; a < 3; a++) {
      run[c].v[a] += p[a] * big[i * 3 + c]
      for (let b = 0; b < 3; b++) run[c].m[a][b] += p[a] * p[b]
    }
  }
  const tint = run.map(({ m, v }) => solve(m, v))
  const rgba = Buffer.alloc(w * h * 4)
  for (let i = 0; i < gold.length; i++) {
    const x = (i % w) / SCALE, y = Math.floor(i / w) / SCALE
    const out = fade ? clamp(Math.min(x / fade[0], (cw - x) / fade[0], y / fade[1], (ch - y) / fade[2])) : 1
    for (let c = 0; c < 3; c++) rgba[i * 4 + c] = Math.min(255, Math.max(0, Math.round(tint[c][0] + (tint[c][1] * x) / cw + (tint[c][2] * y) / ch)))
    rgba[i * 4 + 3] = Math.round(Math.max(gold[i], edged[i] / 255) * out * out * (3 - 2 * out) * 255)
  }
  const input = await sharp(rgba, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()
  return { shapes, layer: { input, left: at[0] * SCALE, top: at[1] * SCALE } }
}

async function picture(name, group, pieces, card) {
  const SCALE = scaleOf(group)
  const { w, h } = sizeOf(pieces)
  const done = await Promise.all(pieces.map(async (p) => piece(await artOf(p.file || name), group, card ? { ...p, fade: 0 } : p, card ? 1 : 0.7 / scaleOf(group))))
  const parts = {}
  for (const { shapes } of done) for (const [slug, d] of Object.entries(shapes)) parts[slug] = (parts[slug] || '') + d
  const src = `images/muscles/${name}${card ? '-card' : ''}.webp`
  const lines = await sharp({ create: { width: w * SCALE, height: h * SCALE, channels: 4, background: '#0000' } }).composite(done.map((d) => d.layer)).png().toBuffer()
  const saved = await sharp(lines).resize(card ? { height: CARD_H } : undefined).webp({ quality: 88, alphaQuality: 95 }).toFile(`public/${src}`)
  console.log(`${src}: ${saved.width}x${saved.height} ${Math.round(saved.size / 1024)} KB, shapes ${(JSON.stringify(parts).length / 1024).toFixed(1)} KB`)
  return { src, w, h, parts }
}

async function artOf(name) {
  const file = `art/muscles/${name}.jpeg`
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return { file, data, W: info.width, H: info.height }
}

async function build(name) {
  const group = GROUPS[name]
  const [big, card] = await Promise.all([picture(name, group, group.big, false), group.card && picture(name, group, group.card, true)])
  return [name, { ...big, ...(card && { card }) }]
}

fs.mkdirSync('public/images/muscles', { recursive: true })
const only = process.argv.slice(2)
const before = only.length ? (await import('../src/data/muscleArt.js')).MUSCLE_ART : {}
const made = Object.fromEntries(await Promise.all((only.length ? only : Object.keys(GROUPS)).map(build)))
const out = Object.fromEntries(Object.keys(GROUPS).map((name) => [name, made[name] || before[name]]))
fs.writeFileSync('src/data/muscleArt.js', `// Made by scripts/muscle-art.mjs from art/muscles. Don't edit by hand.\n// The parts are in their picture's own pixels (w x h).\nexport const MUSCLE_ART = ${JSON.stringify(out, null, 2)}\n`)
