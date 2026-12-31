import { useState } from 'react'
import { motion } from 'framer-motion'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import BackButton from '../components/BackButton'
import HoldToDelete from '../components/HoldToDelete'
import { setCoachAccess } from '../lib/owner'
import { markGone } from '../lib/back'

const fmt = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

// /coach/coaches/:coachId — one coach, for the owner: their linked clients,
// and taking their access away.
export default function CoachPage() {
  const { coachId } = useParams()
  const { user, coaches, reload } = useOutletContext()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const coach = coaches.find((c) => c.id === coachId)

  if (!coach) {
    return (
      <>
        <BackButton />
        <p className="text-[13px] text-text-muted">They’re not a coach anymore.</p>
      </>
    )
  }

  async function remove() {
    setError('')
    try {
      await setCoachAccess(user?.id, coach.id, false)
    } catch {
      setError('That didn’t work. Try again.')
      return
    }
    markGone(`/coach/coaches/${coach.id}`)
    navigate('/coach/coaches', { replace: true })
    reload()
  }

  return (
    <>
      <BackButton />
      <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="font-heading text-4xl font-medium text-text-primary mb-1 break-words">{coach.name}</h1>
        <p className="text-[13px] text-text-muted mb-8 break-all">{coach.email}</p>

        <h2 className="text-[11px] uppercase tracking-wider text-text-light mb-3">Clients</h2>
        {coach.clients.length === 0 ? (
          <p className="text-[13px] text-text-muted">No linked clients yet.</p>
        ) : (
          <div className="rounded-box overflow-hidden bg-white border border-border divide-y divide-border">
            {coach.clients.map((c) => (
              <Link key={c.id} to={`/coach/coaches/${coach.id}/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3.5 no-underline hover:bg-cream transition-colors">
                <span className="min-w-0">
                  <span className="block text-[14px] font-medium text-text-primary break-words">{c.name}</span>
                  {c.since && <span className="block text-[11px] text-text-light mt-0.5">Since {fmt(c.since)}</span>}
                </span>
                <ChevronRight className="w-4 h-4 text-text-light shrink-0" />
              </Link>
            ))}
          </div>
        )}

        <div className="border-t border-border mt-10 pt-6">
          <p className="text-[13px] font-medium text-text-primary mb-1">Remove coach access</p>
          <p className="text-[13px] text-text-muted leading-relaxed mb-4">
            Unlinks their clients, who keep their own logs and splits. Giving access back doesn’t relink them.
          </p>
          <HoldToDelete label="Hold to remove" busyLabel="Removing…" onConfirm={remove} />
          {error && <p className="text-[13px] text-red-600 mt-3">{error}</p>}
        </div>
      </motion.div>
    </>
  )
}
