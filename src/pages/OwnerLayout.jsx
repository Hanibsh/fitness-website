import { useCallback, useEffect, useState } from 'react'
import { Navigate, Outlet, useOutletContext } from 'react-router-dom'
import { useCoachAccess } from '../lib/useClientsState'
import { fetchCoaches } from '../lib/owner'

// Everything under /coach/coaches: only the owner's account gets in. Holds the
// list of coaches, so moving between them doesn't refetch it.
export default function OwnerLayout() {
  const { isOwner, checking } = useCoachAccess()
  const { user } = useOutletContext()
  const userId = user?.id || null
  const [coaches, setCoaches] = useState(null) // null while loading
  const [failed, setFailed] = useState(false)

  const reload = useCallback(async () => {
    try {
      setCoaches(await fetchCoaches(userId))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [userId])
  useEffect(() => {
    if (isOwner) reload()
  }, [isOwner, reload])

  if (!isOwner) return checking ? <p className="text-[13px] text-text-muted">Loading…</p> : <Navigate to="/coach" replace />
  if (!coaches) {
    return failed ? (
      <p className="text-[13px] text-text-muted">
        Couldn’t load the coaches.{' '}
        <button onClick={reload} className="bg-transparent border-none p-0 cursor-pointer text-[13px] font-medium text-text-primary underline">Try again</button>
      </p>
    ) : (
      <p className="text-[13px] text-text-muted">Loading…</p>
    )
  }
  return <Outlet context={{ user, coaches, reload }} />
}
