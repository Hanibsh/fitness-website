// Saving the coach's client list without wiping what another device saved
// (lib/clientsMerge.js explains the merge). The save only goes through if the
// account's row is still the one that was read; if another device got in
// between, it reads again and merges again.
import { fetchRemoteClients, saveRemoteClients } from './workoutRemote'
import { mergeClients, sameClients } from './clientsMerge'

const TRIES = 5

// Returns the list both sides now agree on. Throws when it couldn't be saved
// (no signal): the list here is untouched and the next sync sends it.
export async function syncClients(userId, mine, base) {
  for (let i = 0; i < TRIES; i++) {
    const remote = await fetchRemoteClients(userId)
    const merged = remote ? mergeClients(base, mine, remote.list) : mine
    if (sameClients(merged, remote?.list || [])) return merged
    if (await saveRemoteClients(userId, merged, remote?.stamp ?? null)) return merged
  }
  throw new Error('The client list kept changing on another device')
}
