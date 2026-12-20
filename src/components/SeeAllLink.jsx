import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'

// The one way a card opens its full page: "See all ›", top right of the card.
// Every card that has a page of its own uses this, so they all look and work
// the same (2026-12-20).
export default function SeeAllLink({ to, label = 'See all' }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1 text-[13px] font-medium text-text-secondary hover:text-text-primary no-underline">
      {label} <ChevronRight className="w-4 h-4" />
    </Link>
  )
}
