import { useCallback, useMemo, useState } from 'react'
import { useAuth } from './auth'
import { saveProfile } from './profile'
import { defaultToolsLayout, getLocalToolsLayout, normalizeToolsLayout, saveLocalToolsLayout } from './toolsLayout'

// The Tools page layout, read and written in one place — the same shape and
// rules as useDashboardLayout: signed in, the account's copy wins; the device
// keeps a copy of every save, so it still holds before profiles.tools_layout
// exists in the DB or when you're signed out. Saves are instant.
export function useToolsLayout() {
  const { user, profile, mergeProfile } = useAuth()
  const [local, setLocal] = useState(() => getLocalToolsLayout())
  const remote = user ? profile?.tools_layout : null
  const layout = useMemo(() => normalizeToolsLayout(remote || local), [remote, local])

  const save = useCallback(
    (next) => {
      const clean = normalizeToolsLayout(next)
      setLocal(clean)
      saveLocalToolsLayout(clean)
      if (user) {
        mergeProfile({ tools_layout: clean })
        saveProfile(user.id, { tools_layout: clean }).catch(() => {})
      }
    },
    [user, mergeProfile]
  )

  const reset = useCallback(() => save(defaultToolsLayout()), [save])

  return { layout, save, reset }
}
