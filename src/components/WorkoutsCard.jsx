import { useMemo } from 'react'
import { History } from 'lucide-react'
import Card from './Card'
import GlideSwitch from './GlideSwitch'
import LifetimeStats from './LifetimeStats'
import PreviousWorkouts from './PreviousWorkouts'
import SectionHeading from './SectionHeading'
import SeeAllLink from './SeeAllLink'
import { lifetimeStats } from '../lib/dashboard'
import { useStoredState } from '../lib/useStoredState'

const VIEWS = [
  { value: 'previous', label: 'Previous' },
  { value: 'lifetime', label: 'Lifetime' },
]
const VIEW_IDS = VIEWS.map((v) => v.value)
const LATEST = 3

// The dashboard's Workouts card: your last few, or everything you've logged in
// six numbers. The rest is on /workouts.
export default function WorkoutsCard({ sessions, unit, onOpen }) {
  const [view, setView] = useStoredState('leon_workouts_view', 'previous', VIEW_IDS)
  const stats = useMemo(() => lifetimeStats(sessions, unit), [sessions, unit])
  const any = sessions.length > 0
  return (
    <Card>
      <SectionHeading icon={History} right={any && <SeeAllLink to="/workouts" />}>Workouts</SectionHeading>
      {!any ? (
        <p className="text-[13px] text-text-muted">No workouts yet.</p>
      ) : (
        <>
          <GlideSwitch options={VIEWS} value={view} onChange={setView} label="Show" itemClass="flex-1 px-2 py-2 text-[13px]" className="mb-4" />
          {view === 'lifetime' ? (
            <LifetimeStats stats={stats} unit={unit} className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 card-s:grid-cols-2 card-m:grid-cols-3" />
          ) : (
            <PreviousWorkouts sessions={sessions} onOpen={onOpen} inCard latest={LATEST} />
          )}
        </>
      )}
    </Card>
  )
}
