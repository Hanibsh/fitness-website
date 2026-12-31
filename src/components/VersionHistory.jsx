import Modal from './Modal'
import { STAGE, VERSION, CHANGELOG } from '../lib/version'

// The version history pop-up, opened from the tag beside LEON and from
// Profile → Settings. Its text lives in lib/version.js.
export default function VersionHistory({ onClose }) {
  return (
    <Modal onClose={onClose} maxWidth="max-w-md">
      <div className="p-6 sm:p-7">
        <h3 className="font-heading text-2xl font-medium text-text-primary mb-6 pr-8">Version history</h3>
        <div className="space-y-6">
          {CHANGELOG.map(({ version, date, notes }) => (
            <div key={version} data-version={version}>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-[15px] font-medium text-text-primary">{version}</span>
                {version === VERSION && (
                  <span className="rounded-full text-[11px] font-medium px-2 py-0.5 leading-none bg-text-primary text-cream">{STAGE}</span>
                )}
                <span className="text-[12px] text-text-muted">{date}</span>
              </div>
              <ul className="space-y-1.5">
                {notes.map((note) => (
                  <li key={note} className="text-[13px] text-text-secondary leading-relaxed flex gap-2">
                    <span className="text-text-light shrink-0" aria-hidden="true">·</span>
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}
