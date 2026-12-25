import { useState } from 'react'
import { Image } from 'lucide-react'
import PhotosModal from './PhotosModal'
import { photosRatio } from '../lib/dashboardPhotos'
import { useDashboardPhotos, usePhotoUrls } from '../lib/useDashboardPhotos'

// The Photos card's pop-up, opened from the profile. Not for guests.
export default function ManagePhotos({ size, pc, phone, className }) {
  const album = useDashboardPhotos()
  const urls = usePhotoUrls(album.photos)
  const [open, setOpen] = useState(false)
  if (!album.signedIn) return null
  return (
    <>
      <button type="button" disabled={album.loading} onClick={() => setOpen(true)} className={className}>
        <Image className="w-3.5 h-3.5" /> Manage photos
      </button>
      {open && <PhotosModal album={album} urls={urls} ratio={photosRatio(size, pc, phone)} onClose={() => setOpen(false)} />}
    </>
  )
}
