import { Star } from 'lucide-react'

// The star that keeps an exercise in your favourites (lib/useFavourites.js):
// bare on a card, with words beside it on the exercise's own page.
export default function FavouriteButton({ on, onToggle, name, words = false, className = '' }) {
  const star = <Star className={`w-4 h-4 ${on ? 'fill-current text-text-primary' : ''}`} />
  if (words) {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={on}
        className={`inline-flex items-center gap-1.5 bg-white text-text-muted hover:text-text-primary text-[13px] font-medium px-4 py-[7px] rounded-lg border border-border hover:border-border-hover cursor-pointer transition-colors ${className}`}
      >
        {star} Favourite
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={on}
      aria-label={`Favourite ${name}`}
      className={`w-10 h-10 inline-flex items-center justify-center p-0 bg-transparent border-none text-text-light hover:text-text-primary cursor-pointer transition-colors ${className}`}
    >
      {star}
    </button>
  )
}
