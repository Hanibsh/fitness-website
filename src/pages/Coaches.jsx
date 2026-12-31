import { useState } from 'react'
import { motion } from 'framer-motion'
import { Link, useOutletContext } from 'react-router-dom'
import { ChevronRight, Users } from 'lucide-react'
import BackButton from '../components/BackButton'
import { findAccount, setCoachAccess } from '../lib/owner'

const clientCount = (n) => `${n} client${n === 1 ? '' : 's'}`

// /coach/coaches — the owner's list of coaches, and giving someone access.
export default function Coaches() {
  const { user, coaches, reload } = useOutletContext()

  return (
    <>
      <BackButton />
      <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="font-heading text-4xl font-medium text-text-primary mb-8">Coaches</h1>
        <AddCoach user={user} onAdded={reload} />
        {coaches.length === 0 ? (
          <div className="rounded-card bg-white border border-border p-7 text-center">
            <Users className="w-5 h-5 text-text-light mx-auto mb-3" />
            <p className="text-[13px] text-text-muted">No other coaches yet.</p>
          </div>
        ) : (
          <div className="rounded-box overflow-hidden bg-white border border-border divide-y divide-border">
            {coaches.map((c) => (
              <Link key={c.id} to={`/coach/coaches/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3.5 no-underline hover:bg-cream transition-colors">
                <span className="min-w-0">
                  <span className="block text-[14px] font-medium text-text-primary break-words">{c.name}</span>
                  <span className="block text-[11px] text-text-light mt-0.5">{clientCount(c.clients.length)}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-text-light shrink-0" />
              </Link>
            ))}
          </div>
        )}
      </motion.div>
    </>
  )
}

// Email → whose account that is → yes. Two steps, so a typo that happens to be
// someone else's address doesn't hand them access.
function AddCoach({ user, onAdded }) {
  const [email, setEmail] = useState('')
  const [found, setFound] = useState(null) // the account to confirm
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(fn) {
    setBusy(true)
    setNote('')
    try {
      await fn()
    } catch (e) {
      setNote(e?.message === 'name_needed' ? 'They need a nickname on their profile first.' : 'That didn’t work. Try again.')
    }
    setBusy(false)
  }

  function find(e) {
    e.preventDefault()
    if (!email.trim() || busy) return
    run(async () => {
      const a = await findAccount(user?.id, email)
      if (!a) setNote('No account with that email. They need to sign up first.')
      else if (a.is_self) setNote('That’s your own account.')
      else if (a.is_coach) setNote(`${a.name || a.email} is already a coach.`)
      else if (!a.name) setNote('They need a nickname on their profile first. It’s what their clients see.')
      else setFound(a)
    })
  }

  const give = () => run(async () => {
    await setCoachAccess(user?.id, found.id, true)
    await onAdded()
    setNote(`${found.name} is a coach now. They’ll see Clients the next time they open the app.`)
    setFound(null)
    setEmail('')
  })

  const primary = 'rounded-full shrink-0 bg-text-primary text-cream font-medium px-5 py-2.5 border-none cursor-pointer text-[13px] hover:bg-accent-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed'

  return (
    <section className="rounded-card bg-white border border-border p-5 sm:p-6 mb-6">
      {found ? (
        <>
          <p className="text-[14px] font-medium text-text-primary break-words">Make {found.name} a coach?</p>
          <p className="text-[12px] text-text-light break-all mt-0.5 mb-3">{found.email}</p>
          <p className="text-[13px] text-text-muted leading-relaxed mb-4">They can invite clients and see everything those clients log. They can’t see yours.</p>
          <div className="flex gap-2">
            <button onClick={give} disabled={busy} className={primary}>{busy ? 'Saving…' : 'Make coach'}</button>
            <button
              onClick={() => { setFound(null); setNote('') }}
              disabled={busy}
              className="rounded-full px-5 py-2.5 text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover cursor-pointer text-[13px] transition-colors"
            >
              Cancel
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={find}>
          <label htmlFor="coach-email" className="text-[11px] uppercase tracking-wider text-text-light block mb-2">Add a coach</label>
          <div className="flex gap-2">
            <input
              id="coach-email"
              type="email"
              autoComplete="off"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setNote('') }}
              placeholder="Their account’s email"
              className="rounded-xl flex-1 min-w-0 bg-cream border border-border px-3 py-2.5 text-text-primary text-[14px] outline-none focus:border-text-primary transition-colors"
            />
            <button type="submit" disabled={busy || !email.trim()} className={primary}>{busy ? 'Finding…' : 'Find'}</button>
          </div>
        </form>
      )}
      {note && <p role="status" className="text-[13px] text-text-secondary mt-3 break-words">{note}</p>}
    </section>
  )
}
