import { useState, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import Chat from '../components/Chat'
import { useAuth } from '../lib/auth'
import { useMyCoach } from '../lib/useMyCoach'
import { useProgramsState } from '../lib/useProgramsState'
import { DEV_CLIENT_ID } from '../lib/messages'
import { copyOfSharedSplit } from '../lib/chatCards'
import { useMyCheckins } from '../lib/useCoachNotes'
import { useMyProgressData } from '../lib/useMyProgressData'

// A coached client's chat with their coach — /messages. Your splits and
// workouts are there to share; a split the coach shares can be kept as a copy.
// Tapping the coach's name shows your own progress, split and check-ins — the
// same panel the coach sees about you.
//
// A "Send to Leon" button elsewhere (SendToCoachButton) lands here with its
// card in the router state: it starts attached, and the back link returns there.
export default function Messages() {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const back = location.state?.backTo ? location.state : null
  // Kept once: the chat only mounts after the coach loads, and the state is
  // cleared below so a reload doesn't attach it again.
  const [attach] = useState(() => location.state?.attach || null)
  useEffect(() => {
    if (location.state?.attach) {
      const { attach: _sent, ...rest } = location.state
      navigate(location.pathname, { replace: true, state: rest })
    }
  }, [location, navigate])
  const { coach, coachLoading } = useMyCoach()
  const { programsState, addRoutine } = useProgramsState()
  const { checkins } = useMyCheckins(coach?.coach_id || null)
  const mineData = useMyProgressData(coach)
  // Signed out, only the dev client sample has a coach.
  const me = user?.id || DEV_CLIENT_ID
  const name = coach?.coach_name || 'Leon'
  const history = mineData.sessions

  const active = programsState.programs.find((p) => p.id === programsState.activeId) || null
  const about = {
    since: coach?.since || null,
    sinceLabel: 'Your coach since',
    loading: mineData.loading,
    sessions: history,
    bodyweight: mineData.bodyweight,
    weekly: mineData.weekly,
    targets: mineData.targets,
    annotations: mineData.annotations,
    unit: mineData.unit,
    program: active,
    programs: programsState.programs,
    splitPath: active ? `/split/${active.id}` : null,
    checkins,
  }

  async function saveSplit(program) {
    const copy = copyOfSharedSplit(program)
    addRoutine(copy)
    return `/split/${copy.id}`
  }

  return (
    <div className="pt-24 px-6">
      <div className="max-w-2xl mx-auto">
        <Link
          to={back ? back.backTo : '/'}
          state={back?.backState}
          className="inline-flex items-center gap-1.5 text-text-muted hover:text-text-primary no-underline text-[13px] mb-6 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> {back ? back.backLabel : 'Dashboard'}
        </Link>
        {coachLoading ? (
          <>
            <h1 className="font-heading text-3xl font-medium text-text-primary mb-2">{name}</h1>
            <p className="text-[13px] text-text-muted">Loading…</p>
          </>
        ) : coach?.coach_id ? (
          <Chat
            coachId={coach.coach_id}
            clientId={me}
            meId={me}
            otherName={name}
            about={about}
            splits={programsState.programs}
            sessions={{ list: history, unit: mineData.unit }}
            saveSplit={saveSplit}
            sentSplitPath={(id) => `/split/${id}`}
            initialCard={attach}
          />
        ) : (
          <>
            <h1 className="font-heading text-3xl font-medium text-text-primary mb-2">{name}</h1>
            <p className="text-[13px] text-text-muted pb-24">Messages are for coaching clients. Link your account to a coach to chat.</p>
          </>
        )}
      </div>
    </div>
  )
}
