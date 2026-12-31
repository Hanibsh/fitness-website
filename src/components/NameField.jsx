import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { saveProfile } from '../lib/profile'
import { NICKNAME_MAX, nicknameError, validateNickname, mayBeLeon } from '../lib/nickname'

// The name others see, asked for before a first community post, or
// adding a friend — nobody is ever shown an email.
export default function NameField({ onSaved }) {
  const { user, profile, setNickname, mergeProfile } = useAuth()
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save(e) {
    e.preventDefault()
    if (!value.trim() || saving) return
    const checked = validateNickname(value, { owner: mayBeLeon(profile) })
    if (!checked.ok) return setError(checked.error)
    const name = checked.value
    setSaving(true)
    setError('')
    try {
      await saveProfile(user.id, { display_name: name })
      mergeProfile({ display_name: name })
      setNickname(name)
      onSaved?.(name)
    } catch (err) {
      setError(nicknameError(err) || 'Couldn’t save — try again.')
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save}>
      <label htmlFor="others-see-name" className="block text-[13px] font-medium text-text-primary mb-1.5">Pick a name others see</label>
      <div className="flex items-end gap-2">
        <input
          id="others-see-name"
          value={value}
          onChange={(e) => { setValue(e.target.value); setError('') }}
          maxLength={NICKNAME_MAX}
          placeholder="e.g. Alex"
          className="rounded-xl flex-1 min-w-0 bg-white border border-border px-3 py-2 text-[16px] leading-snug text-text-primary outline-none focus:border-text-primary transition-colors"
        />
        <button
          type="submit"
          disabled={saving || !value.trim()}
          className="rounded-full shrink-0 h-10 px-4 bg-text-primary text-cream text-[13px] font-medium border-none cursor-pointer hover:bg-accent-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
      {error && <p className="text-[12px] text-red-600 mt-1.5">{error}</p>}
    </form>
  )
}
