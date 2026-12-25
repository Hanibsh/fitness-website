import { useEffect, useRef, useState } from 'react'
import Toggle from './Toggle'
import { SHARES, friendName, setFriendShares } from '../lib/friends'

// What this friend sees of you: four switches, all off to begin with. Saved as
// you tap, one after the other, so the last tap is always what the server has.
export default function FriendShares({ friend, onSaved }) {
  const [mine, setMine] = useState(null) // while saving; null: what the server says
  const [error, setError] = useState('')
  const queue = useRef(Promise.resolve())
  const wanted = useRef(null)
  const shown = mine || friend.my_shares

  // Left while saving: every tap still goes out, there's just nothing to redraw.
  useEffect(() => () => { wanted.current = null }, [])

  function flip(id) {
    const next = SHARES.map((s) => s.id).filter((s) => (s === id ? !shown.includes(s) : shown.includes(s)))
    wanted.current = next
    setMine(next)
    setError('')
    queue.current = queue.current.then(async () => {
      let failed = false
      try {
        failed = !(await setFriendShares(friend.id, next))
      } catch {
        failed = true
      }
      if (wanted.current !== next) return // a newer tap is still to be saved
      await onSaved()
      wanted.current = null
      setMine(null)
      if (failed) setError('Couldn’t save that. Check what’s on and try again.')
    })
  }

  return (
    <section className="rounded-card bg-white border border-border p-5">
      <h2 className="text-[14px] font-medium text-text-primary mb-4 break-words">{friendName(friend)} sees your</h2>
      <div className="space-y-4">
        {SHARES.map((s) => (
          <label key={s.id} className="flex items-center justify-between gap-4 cursor-pointer">
            <span className="min-w-0">
              <span className="block text-[14px] text-text-primary">{s.label}</span>
              <span className="block text-[12px] text-text-muted mt-0.5">{s.sub}</span>
            </span>
            <Toggle checked={shown.includes(s.id)} onChange={() => flip(s.id)} />
          </label>
        ))}
      </div>
      {error && <p className="text-[12px] text-red-600 mt-4">{error}</p>}
      <p className="text-[12px] text-text-light mt-5">Never shared: bodyweight, body fat, photos, food, notes, injuries, or anything with your coach.</p>
    </section>
  )
}
