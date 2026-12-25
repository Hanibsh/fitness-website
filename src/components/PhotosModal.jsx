import { useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import Modal from './Modal'
import PhotoCropper from './PhotoCropper'
import SlideClosed from './SlideClosed'
import { SortableList, SortableItem, DragHandle } from './Sortable'
import { PHOTO_LIMIT, cropStyle } from '../lib/dashboardPhotos'

// Behind the pencil on the Photos card, and Manage photos in the profile: add, crop, replace, remove, and drag into
// order. Everything saves as you do it. `album` is useDashboardPhotos(), `urls`
// its pictures, `ratio` the card's shape right now, for the crop.
const ROW_BTN = 'bg-transparent border-none p-0 py-3 text-[13px] text-text-muted hover:text-text-primary cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-default'

export default function PhotosModal({ album, urls, ratio, onClose }) {
  const { photos, busy, note, setNote } = album
  const [cropping, setCropping] = useState(null) // a path
  const picker = useRef(null)
  const replacing = useRef(null) // the path a pick takes the place of, or null to add
  const cropped = photos.find((p) => p.path === cropping)

  function pick(path) {
    replacing.current = path
    picker.current.multiple = !path
    picker.current.click()
  }
  function picked(e) {
    if (replacing.current) album.replace(replacing.current, e.target.files[0])
    else album.add(e.target.files)
    e.target.value = ''
  }
  function close() {
    setNote('')
    onClose()
  }

  return (
    // Closing the crop comes back to the list.
    <Modal onClose={cropped ? () => setCropping(null) : close} maxWidth="max-w-md">
      <div className="p-5 sm:p-7">
        {cropped ? (
          <PhotoCropper
            url={urls[cropped.path]}
            photo={cropped}
            ratio={ratio}
            onSave={(crop) => {
              album.crop(cropped.path, crop)
              setCropping(null)
            }}
            onCancel={() => setCropping(null)}
          />
        ) : (
          <>
            <h3 className="font-heading text-xl font-medium text-text-primary mb-1">Photos</h3>
            <p className="text-[12px] text-text-light mb-3">{photos.length} of {PHOTO_LIMIT}</p>
            <SlideClosed ids={photos.map((p) => p.path)} />
            <SortableList ids={photos.map((p) => p.path)} onMove={album.move}>
              <ul className="list-none m-0 p-0 divide-y divide-border">
                {photos.map((p, i) => (
                  <SortableItem key={p.path} id={p.path} as="li" data-slide-item={p.path} className="flex items-center gap-2.5 sm:gap-4 py-2 bg-white">
                    <span className="relative w-12 h-12 shrink-0 rounded-xl overflow-hidden bg-cream">
                      {urls[p.path] && <img src={urls[p.path]} alt="" draggable={false} className="absolute inset-0 w-full h-full" style={cropStyle(p)} />}
                    </span>
                    <span className="flex-1 min-w-0 flex items-center gap-2.5 min-[375px]:gap-4">
                      <button type="button" disabled={!urls[p.path]} onClick={() => setCropping(p.path)} aria-label={`Crop photo ${i + 1}`} className={ROW_BTN}>Crop</button>
                      <button type="button" disabled={busy} onClick={() => pick(p.path)} aria-label={`Replace photo ${i + 1}`} className={ROW_BTN}>Replace</button>
                      <button type="button" disabled={busy} onClick={() => album.remove(p.path)} aria-label={`Remove photo ${i + 1}`} className={ROW_BTN}>Remove</button>
                    </span>
                    <DragHandle label={`Reorder photo ${i + 1}`} className="w-8 h-8" />
                  </SortableItem>
                ))}
              </ul>
            </SortableList>
            {(photos.length < PHOTO_LIMIT || busy) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => pick(null)}
                className="rounded-full mt-4 w-full inline-flex items-center justify-center gap-2 text-[13px] font-medium text-text-primary bg-white border border-border hover:border-border-hover py-3 cursor-pointer disabled:cursor-default transition-colors"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {busy ? 'Adding photo…' : 'Add photos'}
              </button>
            )}
            {note && <p role="status" className="mt-3 text-[13px] text-red-600">{note}</p>}
          </>
        )}
        <input ref={picker} type="file" accept="image/*" className="hidden" onChange={picked} />
      </div>
    </Modal>
  )
}
