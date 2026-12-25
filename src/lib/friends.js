// Friends (schema.sql section 2m): two accounts that agreed to see a little of
// each other's training, and to text. Everything is a database function, which
// decides what each side may see; this file only asks and puts it into words.
//
// `missing` — true when schema.sql hasn't been run yet — is how the top bar
// knows to leave Friends out.
import { supabase } from './supabase'
import { convertWeight, convertDistance, distanceUnit } from './workoutStats'

export const FRIEND_MESSAGE_MAX = 2000
export const WORKOUTS_PAGE = 10

// What you can switch on for a friend, in the order shown.
export const SHARES = [
  { id: 'activity', label: 'Trained today and streak', sub: 'Your last training day, weeks in a row' },
  { id: 'workouts', label: 'Workouts', sub: 'Exercises, sets, weights, cardio' },
  { id: 'records', label: 'Records', sub: 'Your heaviest set of each lift' },
  { id: 'split', label: 'Split', sub: 'Your days and what’s next' },
]

export const REPORT_REASONS = [
  { id: 'harassment', label: 'Harassment' },
  { id: 'inappropriate', label: 'Inappropriate messages' },
  { id: 'spam', label: 'Spam' },
  { id: 'other', label: 'Something else' },
]

export const friendInviteUrl = (code) => `${window.location.origin}${import.meta.env.BASE_URL}friends/join/${code}`

// ---- Asking ----------------------------------------------------------------------

const notSetUp = (error) => ['42P01', 'PGRST205', 'PGRST202', '42883'].includes(error?.code)

async function call(name, args) {
  if (!supabase) throw Object.assign(new Error('offline'), { missing: true })
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw Object.assign(new Error(error.message || 'failed'), { missing: notSetUp(error) })
  return data
}

// Today where you are, as the database wants it.
export function localDay(now = new Date()) {
  const two = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

export const fetchFriends = () => call('friends_list', { p_today: localDay() })
export const fetchFriendsNews = () => call('friends_news')
export const createFriendInvite = () => call('friend_invite_create')
export const cancelFriendInvites = () => call('friend_invites_cancel')
export const friendInviteInfo = (code) => call('friend_invite_info', { p_code: code })
export const acceptFriendInvite = (code) => call('friend_invite_accept', { p_code: code })
export const confirmFriend = (id) => call('friend_confirm', { p_id: id })
export const removeFriend = (id) => call('friend_remove', { p_id: id })
export const blockFriend = (id) => call('friend_block', { p_id: id })
export const unblockPerson = (userId) => call('friend_unblock', { p_user: userId })
export const reportFriend = (id, reason, note) => call('friend_report', { p_id: id, p_reason: reason, p_note: note || null })
export const setFriendShares = (id, shares) => call('friend_set_shares', { p_id: id, p_shares: shares })
export const fetchFriendWorkouts = (id, skip = 0) => call('friend_workouts', { p_id: id, p_skip: skip })
export const fetchFriendRecords = (id) => call('friend_records', { p_id: id })
export const fetchFriendSplit = (id) => call('friend_split', { p_id: id, p_today: localDay() })
// The weekly goal: your workouts a week, then theirs.
export const askFriendGoal = (id, mine, theirs) => call('friend_goal_ask', { p_id: id, p_mine: mine, p_theirs: theirs })
export const acceptFriendGoal = (id, mine, theirs) => call('friend_goal_accept', { p_id: id, p_mine: mine, p_theirs: theirs, p_today: localDay() })
export const stopFriendGoal = (id) => call('friend_goal_stop', { p_id: id })
// The same for cardio, in minutes a week. Never calories: they give away
// bodyweight.
export const askFriendCardio = (id, mine, theirs) => call('friend_cardio_ask', { p_id: id, p_mine: mine, p_theirs: theirs })
export const acceptFriendCardio = (id, mine, theirs) => call('friend_cardio_accept', { p_id: id, p_mine: mine, p_theirs: theirs, p_today: localDay() })
export const stopFriendCardio = (id) => call('friend_cardio_stop', { p_id: id })

// ---- Texting ---------------------------------------------------------------------

export async function fetchFriendMessages(id) {
  const { data, error } = await supabase
    .from('friend_messages').select('*').eq('friendship_id', id)
    .order('created_at', { ascending: false }).limit(200)
  if (error) throw error
  return (data || []).reverse()
}

// `p_reply_to` only when there is one: a database from before replies doesn't know it.
export const sendFriendMessage = (id, body, replyTo = null) => call('friend_send', { p_id: id, p_body: body, ...(replyTo && { p_reply_to: replyTo }) })
export const reactToFriend = (messageId, emoji) => call('friend_react', { p_message: messageId, p_emoji: emoji })
export const markFriendRead = (id) => call('friend_read', { p_id: id })

export async function deleteFriendMessage(messageId) {
  const { error } = await supabase.from('friend_messages').delete().eq('id', messageId)
  if (error) throw error
}

const uniqueName = (what) => `${what}:${crypto.randomUUID?.() || Math.random().toString(36).slice(2)}`

// One chat, live. The database's rules decide what reaches this account.
export function subscribeToFriendChat(id, { onInsert, onUpdate, onDelete }) {
  if (!supabase) return () => {}
  const filter = `friendship_id=eq.${id}`
  const channel = supabase
    .channel(uniqueName('friend-chat'))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'friend_messages', filter }, (p) => onInsert(p.new))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'friend_messages', filter }, (p) => onUpdate(p.new))
    // A delete only carries the id, so it can't be filtered by chat.
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'friend_messages' }, (p) => { if (p.old?.id) onDelete(p.old.id) })
    .subscribe()
  return () => supabase.removeChannel(channel)
}

// Anything that changes the friends list or its badges: a request, a yes, a
// switch, a message.
export function subscribeToFriends(onChange) {
  if (!supabase) return () => {}
  const channel = supabase
    .channel(uniqueName('friends'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => onChange())
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'friend_messages' }, () => onChange())
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'friend_messages' }, () => onChange())
    .subscribe()
  return () => supabase.removeChannel(channel)
}

// ---- Words (pure: scripts/test-friends.mjs) -----------------------------------------

export const friendName = (f) => f?.name || 'Friend'

// '2026-12-23' as noon that day, here.
export function dayDate(day) {
  const [y, m, d] = String(day).split('-').map(Number)
  return new Date(y, m - 1, d, 12)
}

// "Today", "Yesterday", "Mon 21 Dec".
export function dayText(day, now = new Date()) {
  const date = dayDate(day)
  const ago = Math.round((dayDate(localDay(now)) - date) / 86400000)
  if (ago === 0) return 'Today'
  if (ago === 1) return 'Yesterday'
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(ago > 300 ? { year: 'numeric' } : {}) })
}

// "Trained today · 3-week streak", or '' when there's nothing to say.
export function activityText(activity, now = new Date()) {
  if (!activity?.last_day) return activity ? 'No workouts yet' : ''
  const day = dayText(activity.last_day, now)
  const last = `Trained ${/^(Today|Yesterday)$/.test(day) ? day.toLowerCase() : `on ${day}`}`
  return activity.streak > 0 ? `${last} · ${activity.streak}-week streak` : last
}

// "next: Lower", or '' when they don't share their split.
export function nextText(next) {
  if (!next) return ''
  return next.rest ? 'next: rest' : `next: ${next.name || 'workout'}`
}

export const weeksText = (n) => `${n} week${n === 1 ? '' : 's'} in a row`

const times = (n) => `${n} workout${n === 1 ? '' : 's'}`

// Someone's question is waiting for your answer, for either goal.
export const asksGoal = (friend) => friend.goal?.state === 'asked' || friend.cardio?.state === 'asked'

// The question while it's still one: "You 4 workouts, Anna 3 workouts a week".
export function goalAskText(friend, kind = 'workouts') {
  const { state, mine, theirs } = kind === 'cardio' ? friend.cardio : friend.goal
  const amount = kind === 'cardio' ? (n) => `${n} min` : times
  const text = `You ${amount(mine)}, ${friendName(friend)} ${amount(theirs)} a week`
  return state === 'sent' ? `Waiting for an answer. ${text}.` : `${text}.`
}

// The line under a friend's name on the dashboard card.
export function friendLine(friend, now = new Date()) {
  if (friend.goal?.state === 'asked') return 'Asks for a weekly goal'
  if (friend.cardio?.state === 'asked') return 'Asks for a cardio goal'
  const said = [activityText(friend.activity && { ...friend.activity, streak: 0 }, now), nextText(friend.next)].filter(Boolean).join(' · ')
  if (said) return said[0].toUpperCase() + said.slice(1)
  if (friend.goal?.state === 'sent' || (!friend.goal && friend.cardio?.state === 'sent')) return 'Weekly goal: waiting for an answer'
  if (friend.goal || friend.cardio) return 'Weekly goal'
  return friend.their_shares.length ? 'See their training' : 'Not sharing anything yet'
}

// Who the card shows: a question first, then goals, then the rest. Up to three.
const CARD_FRIENDS = 3
export function cardFriends(friends) {
  const rank = (f) => (asksGoal(f) ? 0 : f.goal?.state === 'on' || f.cardio?.state === 'on' ? 1 : 2)
  const active = friends.filter((f) => f.status === 'active').sort((a, b) => rank(a) - rank(b))
  return { shown: active.slice(0, CARD_FRIENDS), more: Math.max(0, active.length - CARD_FRIENDS) }
}

// Your own count from this device's workouts, when it's ahead of the server's.
export function withMyDays(friend, sessions = [], now = Date.now()) {
  if (friend.goal?.state !== 'on') return friend
  const today = new Date(now)
  const monday = localDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7)))
  const days = new Set(sessions.map((s) => localDay(new Date(s.date))).filter((d) => d >= monday && d <= localDay(today)))
  return { ...friend, goal: { ...friend.goal, my_days: Math.max(friend.goal.my_days, days.size) } }
}

// What Cheer sends: only for a friend who trained today or yesterday.
export function cheerFor(friend, now = new Date()) {
  const day = friend.activity?.last_day && dayText(friend.activity.last_day, now)
  return day === 'Today' ? 'Nice work today!' : day === 'Yesterday' ? 'Nice work yesterday!' : ''
}

// The last day you cheered each friend for, on this device, per account.
const cheersKey = (userId) => `leon_cheers_${userId}`
function readCheers(userId) {
  try { return JSON.parse(localStorage.getItem(cheersKey(userId))) || {} } catch { return {} }
}
export const wasCheered = (userId, friendId, day) => readCheers(userId)[friendId] === day
export function rememberCheer(userId, friendId, day) {
  try { localStorage.setItem(cheersKey(userId), JSON.stringify({ ...readCheers(userId), [friendId]: day })) } catch { /* no storage */ }
}

const trim = (n) => String(Math.round(n * 10) / 10)

function weightText(weight, from, to) {
  return `${trim(convertWeight(weight, from, to))} ${to}`
}

function sideText(s, from, to) {
  return s?.weight ? `${weightText(s.weight, from, to)} × ${s.reps}` : `${s?.reps || 0} reps`
}

// One set in your unit, or null when nothing was logged in it.
export function setText(set, from, to) {
  const tag = set.type === 'warmup' ? 'Warm-up ' : ''
  if (set.duration || set.distance) {
    const km = set.distance ? convertDistance(set.distance, distanceUnit(from), distanceUnit(to)) : 0
    return [set.duration && `${trim(set.duration)} min`, km && `${trim(km)} ${distanceUnit(to)}`].filter(Boolean).join(' · ')
  }
  if (set.left || set.right) {
    if (!(set.left?.reps > 0 || set.right?.reps > 0)) return null
    return `${tag}L ${sideText(set.left, from, to)} / R ${sideText(set.right, from, to)}`
  }
  if (!(set.reps > 0)) return null
  if ('added' in set) {
    if (!set.added) return `${tag}Bodyweight × ${set.reps}`
    return `${tag}Bodyweight ${set.added > 0 ? '+' : '−'} ${weightText(Math.abs(set.added), from, to)} × ${set.reps}`
  }
  return tag + sideText(set, from, to)
}

// A workout ready to show: only the exercises and sets that were done.
export function workoutRows(workout, unit) {
  return (workout.exercises || [])
    .map((e) => ({ name: e.name || 'Exercise', sets: (e.sets || []).map((s) => setText(s, workout.unit || 'kg', unit)).filter(Boolean) }))
    .filter((e) => e.sets.length)
}

export function recordText(r, unit) {
  return setText(r.bodyweight ? { added: r.weight, reps: r.reps } : { weight: r.weight, reps: r.reps }, r.unit || 'kg', unit)
}

// "3 × 6–8", "3 sets", or '' for cardio.
export function plannedText(e) {
  if (e.cardio || !e.sets) return ''
  if (!e.low && !e.high) return `${e.sets} set${e.sets === 1 ? '' : 's'}`
  const reps = e.low && e.high && e.low !== e.high ? `${e.low}–${e.high}` : `${e.low || e.high}`
  return `${e.sets} × ${reps}`
}
