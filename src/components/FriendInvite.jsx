import { useEffect, useState } from 'react'
import { Copy, Check, Share2, QrCode, UserPlus } from 'lucide-react'
import { createFriendInvite, cancelFriendInvites, friendInviteUrl } from '../lib/friends'

// Making a link to add someone. Each one works once and for 7 days, so there's
// nothing to keep: a new one is made whenever you ask.
export default function FriendInvite({ openInvites, onChange }) {
  const [url, setUrl] = useState('')
  const [qr, setQr] = useState(null) // data: URL once drawn
  const [showQr, setShowQr] = useState(false)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function make() {
    setBusy(true)
    setError('')
    try {
      const { code } = await createFriendInvite()
      setQr(null)
      setShowQr(false)
      setUrl(friendInviteUrl(code))
      onChange()
    } catch {
      setError('Couldn’t make a link. Try again.')
    }
    setBusy(false)
  }

  async function cancelAll() {
    setBusy(true)
    setError('')
    try {
      await cancelFriendInvites()
      setUrl('')
      onChange()
    } catch {
      setError('Couldn’t turn them off. Try again.')
    }
    setBusy(false)
  }

  // Drawn on the device, black on white whatever the theme, so any camera reads it.
  useEffect(() => {
    if (!showQr || !url) return undefined
    let gone = false
    import('qrcode')
      .then((QR) => QR.toDataURL(url, { width: 512, margin: 2, color: { dark: '#000000', light: '#ffffff' } }))
      .then((data) => { if (!gone) setQr(data) })
      .catch(() => { if (!gone) setError('Couldn’t draw the QR code.') })
    return () => { gone = true }
  }, [showQr, url])

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setError('Copy failed. Select the link instead.')
    }
  }

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const share = () => navigator.share({ title: 'Leon', text: 'Add me on Leon:', url }).catch(() => {})

  const btn = 'rounded-full shrink-0 inline-flex items-center gap-1.5 text-[13px] font-medium text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover px-3 py-2 cursor-pointer transition-colors'
  const quiet = 'text-[12px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer p-0 transition-colors disabled:opacity-50'

  return (
    <section className="rounded-card bg-white border border-border p-5">
      <h2 className="text-[14px] font-medium text-text-primary mb-1">Add a friend</h2>
      <p className="text-[13px] text-text-muted mb-4">Send them a link. It works once, for 7 days, and you confirm them here.</p>

      {url ? (
        <>
          <div className="flex gap-2">
            <input
              readOnly
              value={url}
              onFocus={(e) => e.target.select()}
              aria-label="Friend link"
              className="rounded-box flex-1 min-w-0 bg-cream border border-border px-3 py-2 text-text-primary text-[12px] outline-none"
            />
            <button type="button" onClick={copy} className={btn} aria-label="Copy link">
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
            </button>
            {canShare && (
              <button type="button" onClick={share} className={btn} aria-label="Share link">
                <Share2 className="w-4 h-4" />
                <span className="hidden sm:inline">Share</span>
              </button>
            )}
            <button type="button" onClick={() => setShowQr((v) => !v)} className={btn} aria-label="QR code" aria-expanded={showQr}>
              <QrCode className="w-4 h-4" />
              <span className="hidden sm:inline">QR</span>
            </button>
          </div>
          {showQr && (
            <div className="mt-4 flex justify-center">
              {qr
                ? <img src={qr} alt="QR code for your friend link" width={224} height={224} className="block rounded-box border border-border" style={{ background: '#ffffff' }} />
                : <div className="w-56 h-56 rounded-box border border-border" aria-hidden="true" />}
            </div>
          )}
        </>
      ) : (
        <button
          type="button"
          onClick={make}
          disabled={busy}
          className="rounded-full inline-flex items-center gap-2 bg-text-primary text-cream text-[14px] font-medium px-5 py-3 border-none cursor-pointer hover:bg-accent-hover transition-colors disabled:opacity-50"
        >
          <UserPlus className="w-4 h-4" /> Make a link
        </button>
      )}

      {(url || openInvites > 0) && (
        <div className="flex flex-wrap gap-x-5 gap-y-2 mt-4">
          {url && <button type="button" onClick={make} disabled={busy} className={quiet}>Another link</button>}
          {openInvites > 0 && (
            <button type="button" onClick={cancelAll} disabled={busy} className={quiet}>
              Turn off {openInvites === 1 ? '1 unused link' : `${openInvites} unused links`}
            </button>
          )}
        </div>
      )}
      {error && <p className="text-[12px] text-red-600 mt-3">{error}</p>}
    </section>
  )
}
