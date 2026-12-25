import { useState } from 'react'
import { Star } from 'lucide-react'
import { REVIEW_NOTE_MAX } from '../lib/splitStats'

// Your verdict on a split: 1–5 and a short note ("felt great", "elbows hurt").
// Used on the split's stats page and in the prompt when you switch splits.
export default function SplitRating({ review, onSave, saveLabel = 'Save' }) {
  const [rating, setRating] = useState(review?.rating || 0)
  const [note, setNote] = useState(review?.note || '')
  const dirty = rating !== (review?.rating || 0) || note !== (review?.note || '')
  return (
    <div>
      <div className="flex items-center gap-0.5 -ml-2" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} of 5`}
            onClick={() => setRating(n)}
            className={`w-11 h-11 inline-flex items-center justify-center bg-transparent border-none cursor-pointer p-0 ${n <= rating ? 'text-text-primary' : 'text-text-light hover:text-text-primary'}`}
          >
            <Star className="w-6 h-6" fill={n <= rating ? 'currentColor' : 'none'} />
          </button>
        ))}
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value.slice(0, REVIEW_NOTE_MAX))}
        placeholder="Note (optional)"
        rows={2}
        aria-label="Note on this split"
        className="rounded-xl w-full mt-2 bg-cream border border-border px-3 py-2 text-text-primary text-[14px] outline-none focus:border-text-primary transition-colors resize-y"
      />
      <button
        type="button"
        disabled={!rating || !dirty}
        onClick={() => onSave({ rating, note: note.trim() })}
        className="rounded-full mt-2 min-h-[44px] px-5 bg-text-primary text-cream font-medium border-none cursor-pointer text-[13px] hover:bg-accent-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {saveLabel}
      </button>
    </div>
  )
}
