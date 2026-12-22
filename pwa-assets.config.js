import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// To change the app icon: replace public/logo.svg, set `background` to its
// background colour, then run `npx pwa-assets-generator`.
// logo.svg must fill its whole square, with nothing important in the outer
// 10% (iOS and Android crop the corners). The preset's own padding would
// shrink it onto a white box, so padding is 0 everywhere.
const background = '#FAF9F6'
const fill = { padding: 0, resizeOptions: { fit: 'contain', background } }

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    transparent: { ...minimal2023Preset.transparent, ...fill },
    maskable: { ...minimal2023Preset.maskable, ...fill },
    apple: { ...minimal2023Preset.apple, ...fill },
  },
  images: ['public/logo.svg'],
})
