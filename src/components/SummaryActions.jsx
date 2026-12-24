import { useNavigate } from 'react-router-dom'
import { Pencil, Trash2 } from 'lucide-react'
import SendToCoachButton from './SendToCoachButton'
import ShareToCommunityButton from './ShareToCommunityButton'
import { workoutCard } from '../lib/chatCards'

const BUTTON = 'inline-flex items-center gap-1.5 text-[12px] text-text-light bg-transparent border-none cursor-pointer transition-colors'

// Under a workout opened outside the log (SessionSummary `actions`): send,
// share, edit or delete it. The dashboard and /workouts.
export default function SummaryActions({ session, sessions, unit, coachId, coachName, onDelete }) {
  const navigate = useNavigate()
  const makeCard = () => workoutCard(session, sessions, unit)
  return (
    <div className="flex flex-wrap items-center gap-4">
      <SendToCoachButton makeCard={makeCard} coachId={coachId} coachName={coachName} />
      <ShareToCommunityButton makeCard={makeCard} />
      <button onClick={() => navigate('/log', { state: { editSessionId: session.id } })} className={`${BUTTON} hover:text-text-primary`}>
        <Pencil className="w-3.5 h-3.5" /> Edit in the log
      </button>
      <button onClick={onDelete} className={`${BUTTON} hover:text-red-600`}>
        <Trash2 className="w-3.5 h-3.5" /> Delete session
      </button>
    </div>
  )
}
