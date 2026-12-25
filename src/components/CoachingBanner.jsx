import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import CoachCardHead from './CoachCardHead'

// The coach card for someone without a coach. The only coaching card on the
// dashboard: a second, fuller one at the bottom was dropped 2026-10-03.
export default function CoachingBanner({ open, onToggle }) {
  return (
    <div className="rounded-card overflow-hidden bg-white border border-border">
      <CoachCardHead title="1:1 online coaching" open={open} onToggle={onToggle} />
      {open && (
        <div className="px-4 sm:px-5 pb-4 sm:pb-5 flex items-center justify-between gap-3 flex-wrap">
          <p className="text-[13px] text-text-secondary">Train with Leon — a plan built around your life.</p>
          <Link
            to="/contact"
            className="rounded-full inline-flex items-center gap-1.5 bg-text-primary text-cream text-[13px] font-medium px-4 py-2 no-underline hover:bg-accent-hover transition-colors"
          >
            Book an intro chat <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}
    </div>
  )
}
