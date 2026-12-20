import Modal from './Modal'
import SplitRating from './SplitRating'
import { setSplitReview } from '../lib/splitStats'

// Asked once, right after you switch away from a split you trained on and
// never rated. Skippable; you can rate it later on its stats page.
export default function RateSplitModal({ program, onSave, onClose }) {
  return (
    <Modal onClose={onClose} maxWidth="max-w-sm">
      <div className="p-7">
        <h3 className="font-heading text-xl font-medium text-text-primary mb-1 pr-8 break-words">How was {program.name}?</h3>
        <p className="text-[13px] text-text-muted mb-3">For when you look back.</p>
        <SplitRating
          review={program.review}
          onSave={(r) => { onSave(setSplitReview(program, r)); onClose() }}
        />
        <button
          type="button"
          onClick={onClose}
          className="mt-1 min-h-[44px] text-[12px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer p-0"
        >
          Skip
        </button>
      </div>
    </Modal>
  )
}

