import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import BodyweightTracker from '../components/BodyweightTracker'
import { useAuth } from '../lib/auth'
import { getHistory, getUnit } from '../lib/workoutStore'
import { fetchRemoteHistory } from '../lib/workoutRemote'
import { readSnapshot } from '../lib/snapshot'
import { useWeeklyLog } from '../lib/useWeeklyLog'
import { useDailyTargets, pickTargets } from '../lib/useDailyTargets'
import { useMyCoach } from '../lib/useMyCoach'
import { useFromCoach } from '../lib/useCoachNotes'

// Weight & food in full — /weight, opened from the dashboard's weight card.
// A real page (it was a pop-up) so swiping back returns to the dashboard.
export default function Weight() {
  const { user } = useAuth()
  const unit = getUnit()
  const weekly = useWeeklyLog()
  const { coach } = useMyCoach()
  const fromCoach = useFromCoach(!!coach)

  // The log only feeds the food targets (training hours), so the dashboard's
  // saved copy is enough to start; the server's replaces it when it lands.
  const [sessions, setSessions] = useState(() => (user && readSnapshot(user.id)?.sessions) || getHistory())
  useEffect(() => {
    if (!user) return
    let cancelled = false
    fetchRemoteHistory(user.id).then((s) => { if (!cancelled && s) setSessions(s) }).catch(() => {})
    return () => { cancelled = true }
  }, [user])
  const now = useMemo(() => Date.now(), [sessions])
  const own = useDailyTargets(sessions, now)
  const targets = pickTargets(coach ? fromCoach.targets : null, own.result)

  return (
    <div className="pt-24 pb-24 px-6">
      <div data-slide-page className="max-w-2xl mx-auto">
        <Link to="/" className="inline-flex items-center gap-1.5 text-text-muted hover:text-text-primary no-underline text-[13px] mb-6 transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" /> Dashboard
        </Link>
        <h1 className="font-heading text-3xl sm:text-4xl font-medium text-text-primary mb-6">
          {weekly.enabled ? 'Weight & food' : 'Bodyweight'}
        </h1>
        <div className="bg-white border border-border p-5 sm:p-6">
          <BodyweightTracker page user={user} unit={unit} weekly={weekly.enabled ? weekly : null} targets={targets} sex={own.p.sex} />
        </div>
      </div>
    </div>
  )
}
