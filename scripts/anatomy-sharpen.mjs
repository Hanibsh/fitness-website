// Turns Hani's labelled anatomy art into the picture the body map serves.
//
//   node scripts/anatomy-sharpen.mjs art/anatomy/male-2026-12.jpeg public/images/anatomy-male.webp
//
// The art is 1344x756, soft on a phone's screen. It's line art, only ink on a
// flat background, so it can be enlarged and its blurred edges tightened again.
// The gold title and FRONT/BACK are cropped off (the map shows one figure at a
// time), and the background becomes the map panel's own colour.
//
// After it, run scripts/anatomy-zones.mjs on the result.
import sharp from 'sharp'

const SCALE = 3 // keep in step with anatomy-zones.mjs
const CROP = { left: 22, top: 80, width: 1268, height: 624 }
const PANEL = [13, 14, 18] // #0d0e12, InteractiveAnatomy.jsx
const FLOOR = 24 // the brightest the art's grainy background gets

const [, , from, to] = process.argv
if (!from || !to) {
  console.error('usage: node scripts/anatomy-sharpen.mjs <art> <out.webp>')
  process.exit(1)
}
const meta = await sharp(from).metadata()
if (meta.width !== 1344 || meta.height !== 756) throw new Error(`CROP is for 1344x756 art, this is ${meta.width}x${meta.height}`)

const W = CROP.width * SCALE
const H = CROP.height * SCALE
const N = W * H
const cropped = await sharp(from).removeAlpha().extract(CROP).png().toBuffer()
const big = await sharp(cropped).resize(W, H, { kernel: 'lanczos3' }).raw().toBuffer()

const light = new Float32Array(N)
for (let i = 0; i < N; i++) light[i] = Math.max(0, Math.max(big[i * 3], big[i * 3 + 1], big[i * 3 + 2]) - FLOOR)

// The brightest value within `r` pixels, across then down.
function brightest(src, r) {
  const pass = (a, step, len, size) => {
    const out = new Float32Array(N)
    for (let i = 0; i < N; i++) {
      const at = step === 1 ? i % W : Math.floor(i / W)
      let m = 0
      for (let d = Math.max(-r, -at); d <= r && at + d < size; d++) m = Math.max(m, a[i + d * step])
      out[i] = m
    }
    return out
  }
  return pass(pass(src, 1, N, W), W, N, H)
}
// `near` is how bright the line itself is here. `wide` only sets where its edge
// goes. Two lines crossing are brighter than either, so the cut is kept low
// enough that they don't thin out beside the crossing.
const near = brightest(light, 2)
const wide = brightest(light, 5)

const out = Buffer.alloc(N * 3)
for (let i = 0; i < N; i++) {
  let ink = 0
  if (wide[i] > 20) {
    const t = Math.min(1, Math.max(0, (light[i] / wide[i] - 0.2) / 0.36))
    ink = t * t * (3 - 2 * t)
  }
  const lift = light[i] > 0 ? (near[i] + FLOOR) / (light[i] + FLOOR) : 1
  for (let c = 0; c < 3; c++) {
    const colour = Math.min(255, big[i * 3 + c] * lift)
    out[i * 3 + c] = Math.round(PANEL[c] + (colour - PANEL[c]) * ink)
  }
}
const done = await sharp(out, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 90, smartSubsample: true }).toFile(to)
console.log(`${to}: ${done.width}x${done.height}, ${Math.round(done.size / 1024)} KB`)
