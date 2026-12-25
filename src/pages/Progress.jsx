import { useSearchParams } from 'react-router-dom'
import ProgressView from '../components/ProgressView'
import { useMyCoach } from '../lib/useMyCoach'
import { useMyProgressData } from '../lib/useMyProgressData'
import { useProgramsState } from '../lib/useProgramsState'
import BackButton from '../components/BackButton'

// Your progress over time — /progress, opened from the dashboard's Progress
// card or from Tools: strength, bodyweight, body fat, lean mass, calories and protein on one
// timeline. The same view your coach sees on their side.
//
// ?split=<id> opens Compare on that split ("See chart" on its How it went page).
// ?lift=<name> opens Strength on that lift (See all on Lift progress).
// Both are dropped once opened, so closing the split and reloading stays closed.
export default function Progress() {
  const { coach } = useMyCoach()
  const data = useMyProgressData(coach)
  const { programsState } = useProgramsState()
  const [params, setParams] = useSearchParams()

  return (
    <div className="pt-24 pb-24 px-6">
      <div className="max-w-2xl mx-auto">
        <BackButton />
        <h1 className="font-heading text-3xl sm:text-4xl font-medium text-text-primary mb-6">General progress</h1>
        <section className="rounded-card bg-white border border-border p-5 sm:p-7">
          {data.loading ? (
            <p className="text-[13px] text-text-muted">Loading…</p>
          ) : (
            <ProgressView sessions={data.sessions} bodyweight={data.bodyweight} weekly={data.weekly} programs={programsState.programs} activeId={programsState.activeId} openSplitId={params.get('split')} onSplitOpened={() => setParams({}, { replace: true })} openLift={params.get('lift')} onLiftOpened={() => setParams({}, { replace: true })} targets={data.targets} unit={data.unit} />
          )}
        </section>
      </div>
    </div>
  )
}
