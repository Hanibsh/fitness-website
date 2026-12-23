import { ArrowLeft } from 'lucide-react'
import { useGoBack } from '../lib/back'

// The one back button: top of every page except the dashboard and the four in
// the top bar. Always says Back, always goes to the page you came from
// (lib/back.js). The padding makes it finger-sized without moving anything.
export default function BackButton() {
  const goBack = useGoBack()
  return (
    <button
      type="button"
      onClick={goBack}
      className="flex w-fit items-center gap-1.5 -mt-3 -ml-2 mb-3 py-3 pl-2 pr-4 bg-transparent border-none cursor-pointer text-[13px] text-text-muted hover:text-text-primary transition-colors"
    >
      <ArrowLeft className="w-3.5 h-3.5" /> Back
    </button>
  )
}
