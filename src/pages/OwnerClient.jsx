import { useMemo } from 'react'
import { useOutletContext, useParams } from 'react-router-dom'
import BackButton from '../components/BackButton'
import Card from '../components/Card'
import MiniStat from '../components/MiniStat'
import ClientCheckinsCard from '../components/ClientCheckinsCard'
import { SplitDays } from '../components/ChatCard'
import { TrainingTabs } from './ClientTraining'
import { useClientData } from '../lib/useClientData'
import { useClientTargets } from '../lib/useCoachNotes'

// /coach/coaches/:coachId/:clientId — another coach's client, for the owner.
// The same training pages their coach sees, all of it read-only. Their chat
// isn't here: that stays between the two of them.
export default function OwnerClient() {
  const { coachId, clientId } = useParams()
  const { user, coaches } = useOutletContext()
  const coach = coaches.find((c) => c.id === coachId)
  const client = coach?.clients.find((c) => c.id === clientId)
  const { data, loading } = useClientData(client ? client.id : null)
  // The dev sample's notes are kept under "signed out".
  const from = user ? coachId : undefined

  if (!client) {
    return (
      <>
        <BackButton />
        <p className="text-[13px] text-text-muted">They’re not linked to this coach anymore.</p>
      </>
    )
  }

  return (
    <>
      <BackButton />
      <h1 className="font-heading text-3xl sm:text-4xl font-medium text-text-primary mb-1 break-words">{client.name}</h1>
      <p className="text-[13px] text-text-muted mb-6 break-words">Coached by {coach.name}</p>
      <TrainingTabs
        id={client.id}
        clientUserId={client.id}
        data={data}
        loading={loading}
        coachId={from}
        readOnly
        overviewExtra={
          <>
            <Targets clientUserId={client.id} />
            <ClientCheckinsCard clientName={client.name} clientUserId={client.id} weekly={data?.weekly || []} coachId={from} readOnly />
          </>
        }
        extraTabs={[{ value: 'split', label: 'Split', content: <Split program={data?.program} /> }]}
      />
    </>
  )
}

function Split({ program }) {
  return (
    <Card>
      {program ? (
        <>
          <h2 className="font-heading text-xl font-medium text-text-primary mb-5 break-words">{program.name}</h2>
          <SplitDays program={program} />
        </>
      ) : (
        <p className="text-[13px] text-text-muted">No split yet.</p>
      )}
    </Card>
  )
}

const TARGETS = [['calories', 'Calories', ''], ['protein', 'Protein', ' g'], ['carbs', 'Carbs', ' g'], ['fat', 'Fat', ' g']]

function Targets({ clientUserId }) {
  const { targets } = useClientTargets(clientUserId)
  const rows = useMemo(() => {
    const t = targets || {}
    return [
      t.goalWeight ? ['Goal weight', `${t.goalWeight} ${t.unit || 'kg'}`] : null,
      ...TARGETS.map(([key, label, unit]) => (t[key] ? [label, `${t[key]}${unit}`] : null)),
    ].filter(Boolean)
  }, [targets])
  if (!rows.length) return null
  return (
    <Card>
      <h2 className="font-heading text-xl font-medium text-text-primary mb-4">Targets</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {rows.map(([label, value]) => <MiniStat key={label} label={label} value={value} />)}
      </div>
    </Card>
  )
}
