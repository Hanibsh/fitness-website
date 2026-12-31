import { useState } from 'react'
import VersionHistory from './VersionHistory'
import { STAGE, VERSION } from '../lib/version'

// The version number beside LEON; a tap opens the history. The `before` box
// makes it easier to hit than it looks.
export default function VersionBadge() {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Version ${VERSION} ${STAGE}, see version history`}
        className="relative before:absolute before:-inset-x-1 before:-inset-y-3.5 before:content-[''] rounded-full text-[10px] font-medium text-text-muted border border-border px-1.5 py-0.5 leading-none cursor-pointer hover:border-border-hover hover:text-text-primary transition-colors"
      >
        {VERSION}
      </button>

      {open && <VersionHistory onClose={() => setOpen(false)} />}
    </>
  )
}
