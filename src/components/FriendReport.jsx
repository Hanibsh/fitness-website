import { useState } from 'react'
import Modal from './Modal'
import { REPORT_REASONS, friendName, reportFriend } from '../lib/friends'

// Report someone: a reason, a note if you like. It blocks them too.
export default function FriendReport({ friend, onDone, onClose }) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function send(e) {
    e.preventDefault()
    if (!reason || busy) return
    setBusy(true)
    setError('')
    try {
      await reportFriend(friend.id, reason, note.trim())
      onDone()
    } catch {
      setError('Couldn’t send it. Try again.')
      setBusy(false)
    }
  }

  return (
    <Modal onClose={onClose} maxWidth="max-w-sm">
      <form onSubmit={send} className="p-7">
        <h3 className="font-heading text-xl font-medium text-text-primary mb-2 pr-6 break-words">Report {friendName(friend)}?</h3>
        <p className="text-[13px] text-text-muted mb-5 leading-relaxed">Leon sees the report and the last 20 messages they sent you. They’re blocked, the chat is deleted, and they aren’t told.</p>
        <fieldset className="border-none p-0 m-0 mb-4">
          <legend className="sr-only">Reason</legend>
          {REPORT_REASONS.map((r) => (
            <label key={r.id} className="flex items-center gap-3 py-2 text-[14px] text-text-primary cursor-pointer">
              <input type="radio" name="reason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} className="w-4 h-4 m-0 shrink-0 accent-text-primary" />
              {r.label}
            </label>
          ))}
        </fieldset>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          rows={3}
          placeholder="Anything to add? (optional)"
          aria-label="Anything to add?"
          className="rounded-xl w-full resize-none bg-white border border-border px-3 py-2 text-[16px] leading-snug text-text-primary outline-none focus:border-text-primary transition-colors mb-4"
        />
        {error && <p className="text-[12px] text-red-600 mb-3">{error}</p>}
        <div className="flex gap-3">
          <button type="submit" disabled={!reason || busy} className="rounded-full flex-1 bg-red-600 text-[#fff] font-medium py-3 border-none cursor-pointer text-[14px] hover:bg-red-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
            {busy ? 'Sending…' : 'Report'}
          </button>
          <button type="button" onClick={onClose} className="rounded-full px-5 text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover cursor-pointer text-[13px] transition-colors">
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  )
}
