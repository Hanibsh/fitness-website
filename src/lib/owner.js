// The owner's side (schema.sql section 2o): giving and taking away coach
// access, and the list of coaches with their linked clients. The clients'
// training itself is read like a coach reads it (lib/coach.js fetchClientData);
// the database lets the owner's reads through and none of their writes.
import { supabase } from './supabase'

// ---- Dev sample ----------------------------------------------------------------
// In local development, signed out, localStorage `leon_dev_owner` = '1' (with
// `leon_dev_coach` = '1') stands in for the owner. Mia's client is this
// device's own log.
const DEV_STORE = 'leon_dev_coaches'
const isDev = (userId) => import.meta.env.DEV && !userId
const DAY = 86400000
const ago = (days) => new Date(Date.now() - days * DAY).toISOString()
const DEV_PEOPLE = [
  { id: 'dev-mia', name: 'Mia', email: 'mia@example.test' },
  { id: 'dev-tom', name: 'Tom', email: 'tom@example.test' },
  { id: 'dev-dee', name: null, email: 'dee@example.test' },
]
const DEV_CLIENTS = {
  'dev-mia': [{ id: 'dev-client', name: 'Alex', since: ago(20) }],
  'dev-tom': [],
}
function devCoaches() {
  try {
    return JSON.parse(localStorage.getItem(DEV_STORE)) || ['dev-mia']
  } catch {
    return ['dev-mia']
  }
}

// ---- Calls ---------------------------------------------------------------------

// Every other coach: [{ id, name, email, clients: [{ id, name, since }] }].
export async function fetchCoaches(userId) {
  if (isDev(userId)) return DEV_PEOPLE.filter((p) => devCoaches().includes(p.id)).map((p) => ({ ...p, clients: DEV_CLIENTS[p.id] || [] }))
  const { data, error } = await supabase.rpc('owner_coaches')
  if (error) throw error
  return data || []
}

// The account behind an email: { id, email, name, is_coach, is_self } or null.
export async function findAccount(userId, email) {
  if (isDev(userId)) {
    const p = DEV_PEOPLE.find((x) => x.email === email.trim().toLowerCase())
    return p ? { ...p, is_coach: devCoaches().includes(p.id), is_self: false } : null
  }
  const { data, error } = await supabase.rpc('owner_find_user', { p_email: email })
  if (error) throw error
  return data || null
}

export async function setCoachAccess(userId, targetId, on) {
  if (isDev(userId)) {
    const rest = devCoaches().filter((id) => id !== targetId)
    localStorage.setItem(DEV_STORE, JSON.stringify(on ? [...rest, targetId] : rest))
    return
  }
  const { error } = await supabase.rpc('owner_set_coach', { p_user: targetId, p_on: on })
  if (error) throw error
}
