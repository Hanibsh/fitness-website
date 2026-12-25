import { useRef, useState } from 'react'
import { ZOOM_MAX, cropStyle, panCrop, zoomCrop } from '../lib/dashboardPhotos'

// Pick the part of a photo that shows: drag it around in a frame the card's own
// shape, pinch or slide to zoom. Arrow keys move it too. Only the choice is
// saved, never a cut photo (lib/dashboardPhotos.js), so it can be redone any time.
const KEY_STEP = 16 // px
const ARROWS = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }

export default function PhotoCropper({ url, photo, ratio, onSave, onCancel }) {
  const [crop, setCrop] = useState({ x: photo.x, y: photo.y, zoom: photo.zoom })
  const frame = useRef(null)
  const img = useRef(null)
  const fingers = useRef(new Map())

  // The sizes the maths needs: the photo's own, and the frame's on screen.
  const sizes = () => [
    { w: img.current.naturalWidth || 1, h: img.current.naturalHeight || 1 },
    { w: frame.current.clientWidth, h: frame.current.clientHeight },
  ]
  const zoomTo = (to) => {
    const at = sizes()
    setCrop((c) => zoomCrop(c, typeof to === 'function' ? to(c.zoom) : to, ...at))
  }
  const panBy = (dx, dy) => {
    const at = sizes()
    setCrop((c) => panCrop(c, { dx, dy }, ...at))
  }

  // The middle of the fingers, and how far apart two of them are.
  const grip = () => {
    const [a, b = a] = [...fingers.current.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.hypot(a.x - b.x, a.y - b.y) }
  }
  function down(e) {
    if (fingers.current.size === 2) return
    e.currentTarget.setPointerCapture(e.pointerId)
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  function drag(e) {
    if (!fingers.current.has(e.pointerId)) return
    const was = grip()
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const now = grip()
    panBy(now.x - was.x, now.y - was.y)
    if (was.apart > 0 && now.apart > 0) zoomTo((zoom) => zoom * (now.apart / was.apart))
  }
  const up = (e) => fingers.current.delete(e.pointerId)

  const fraction = (crop.zoom - 1) / (ZOOM_MAX - 1)
  return (
    <div>
      <h3 className="font-heading text-xl font-medium text-text-primary mb-1">Crop</h3>
      <p className="text-[12px] text-text-light mb-4">Drag to move it.</p>
      <div
        ref={frame}
        data-no-slide=""
        role="group"
        tabIndex={0}
        aria-label="Photo position. Use the arrow keys to move it."
        onPointerDown={down}
        onPointerMove={drag}
        onPointerUp={up}
        onPointerCancel={up}
        onLostPointerCapture={up}
        onKeyDown={(e) => {
          const arrow = ARROWS[e.key]
          if (!arrow) return
          e.preventDefault()
          panBy(arrow[0] * KEY_STEP, arrow[1] * KEY_STEP)
        }}
        className="relative mx-auto rounded-card overflow-hidden bg-cream cursor-grab active:cursor-grabbing select-none"
        // Never taller than about half the screen, so Save stays in reach.
        style={{ aspectRatio: ratio, width: `min(100%, ${(50 * ratio).toFixed(2)}vh)`, touchAction: 'none', WebkitTouchCallout: 'none' }}
      >
        <img ref={img} src={url} alt="" draggable={false} className="absolute inset-0 w-full h-full pointer-events-none" style={cropStyle(crop)} />
      </div>
      <label className="mt-5 flex items-center gap-4 text-[13px] text-text-muted">
        Zoom
        <input
          type="range"
          min={1}
          max={ZOOM_MAX}
          step={0.01}
          value={crop.zoom}
          onChange={(e) => zoomTo(Number(e.target.value))}
          aria-valuetext={`${Math.round(crop.zoom * 100)}%`}
          style={{ backgroundImage: `linear-gradient(to right, var(--color-text-primary) ${fraction * 100}%, var(--color-cream) 0%)` }}
          className="flex-1 min-w-0 h-2 m-0 rounded-full border border-border appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:box-border [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-text-primary [&::-moz-range-thumb]:w-6 [&::-moz-range-thumb]:h-6 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:box-border [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-[3px] [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-text-primary"
        />
      </label>
      <div className="flex gap-3 mt-6">
        <button type="button" onClick={() => onSave(crop)} className="rounded-full flex-1 bg-text-primary text-cream font-medium py-3 border-none cursor-pointer text-[14px] hover:bg-accent-hover transition-colors">
          Save
        </button>
        <button type="button" onClick={onCancel} className="rounded-full px-5 text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover cursor-pointer text-[13px] transition-colors">
          Cancel
        </button>
      </div>
    </div>
  )
}
