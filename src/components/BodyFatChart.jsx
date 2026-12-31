import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Maximize2, X } from 'lucide-react'
import ToolSwitch from './ToolSwitch'
import { asset } from '../lib/assets'
import { useSlideCloses } from '../lib/swipeLayers'

const OPTIONS = [{ value: 'male', label: 'Men' }, { value: 'female', label: 'Women' }]
const PICTURES = {
  male: { src: 'images/bodyfat-men.webp', alt: "Men's body fat chart, from 4% to 40%" },
  female: { src: 'images/bodyfat-women.webp', alt: "Women's body fat chart, from 10% to 48%" },
}

// The body fat pictures, men or women. It opens on `sex` and follows it when
// that changes; its own switch only changes the picture, never the numbers.
export default function BodyFatChart({ sex, className = '' }) {
  const own = sex === 'female' ? 'female' : 'male'
  const [shown, setShown] = useState(own)
  const [was, setWas] = useState(own)
  if (was !== own) {
    setWas(own)
    setShown(own)
  }
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const { src, alt } = PICTURES[shown]

  return (
    <div className={className}>
      <ToolSwitch options={OPTIONS} value={shown} onChange={setShown} label="Body fat pictures" itemClass="py-2.5" className="mb-3" />
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Open full screen: ${alt}`}
        className="relative block w-full p-0 rounded-box border border-border overflow-hidden bg-transparent cursor-zoom-in"
      >
        <img src={asset(src)} alt="" width="1344" height="756" className="block w-full h-auto" />
        <span aria-hidden="true" className="absolute top-1.5 right-1.5 flex p-1.5 rounded-full bg-black/60 text-[#fff]">
          <Maximize2 className="w-3.5 h-3.5" />
        </span>
      </button>
      {open && <FullScreen src={src} alt={alt} onClose={close} />}
    </div>
  )
}

// Upright, the picture fills the height and slides sideways: fitted to a phone's
// width it would be no bigger than it is on the page. On a wide screen it all fits.
function FullScreen({ src, alt, onClose }) {
  const pressedOutside = useRef(false)
  const outside = (e) => !e.target.closest('img, button')
  useSlideCloses(onClose)
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-black"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      onPointerDown={(e) => { pressedOutside.current = outside(e) }}
      onClick={(e) => { if (pressedOutside.current && outside(e)) onClose() }}
    >
      <div className="flex justify-end shrink-0">
        <button type="button" onClick={onClose} autoFocus aria-label="Close" className="p-3 text-[#fff] bg-transparent border-none cursor-pointer">
          <X className="w-6 h-6" />
        </button>
      </div>
      <div className="flex-1 min-h-0 flex overflow-x-auto overflow-y-hidden overscroll-contain">
        <img
          src={asset(src)}
          alt={alt}
          width="1344"
          height="756"
          className="block m-auto shrink-0 w-auto h-full max-w-none max-h-[900px] landscape:h-auto landscape:max-w-full landscape:max-h-full"
        />
      </div>
    </div>,
    document.body
  )
}
