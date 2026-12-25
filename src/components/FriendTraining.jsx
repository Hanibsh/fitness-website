import { useEffect, useState } from 'react'
import { useStoredState } from '../lib/useStoredState'
import { ChevronDown } from 'lucide-react'
import GlideSwitch from './GlideSwitch'
import ShowMore from './ShowMore'
import { shownDays, shownDay, restWeekday, WEEKDAY_SHORT } from '../lib/program'
import {
  WORKOUTS_PAGE, dayText, fetchFriendRecords, fetchFriendSplit, fetchFriendWorkouts,
  friendName, localDay, plannedText, recordText, workoutRows,
} from '../lib/friends'

// What a friend lets you see of their training: Workouts, Records, Split — only
// the ones they switched on. The server sends nothing for the others.
const PARTS = [
  { value: 'workouts', label: 'Workouts', Part: Workouts },
  { value: 'records', label: 'Records', Part: Records },
  { value: 'split', label: 'Split', Part: Split },
]

export default function FriendTraining({ friend, unit }) {
  const parts = PARTS.filter((p) => friend.their_shares.includes(p.value))
  const [picked, setPicked] = useStoredState('leon_friend_tab', null)
  if (!parts.length) {
    return friend.their_shares.length ? null : (
      <p className="rounded-card bg-white border border-border p-5 text-[13px] text-text-muted">{friendName(friend)} isn’t sharing anything with you yet.</p>
    )
  }
  const { value, label, Part } = parts.find((p) => p.value === picked) || parts[0]
  return (
    <section>
      {parts.length > 1
        ? <GlideSwitch options={parts} value={value} onChange={setPicked} label="What to show" className="mb-3" itemClass="flex-1 px-2 py-2.5 text-[13px]" />
        : <h2 className="text-[14px] font-medium text-text-primary mb-3">{label}</h2>}
      <Part key={`${friend.id} ${value}`} friend={friend} unit={unit} />
    </section>
  )
}

// Asks once when it opens. `data` is undefined while loading; null means they
// switched it off a moment ago.
function useAsk(ask) {
  const [state, setState] = useState({})
  useEffect(() => {
    let gone = false
    ask()
      .then((data) => { if (!gone) setState({ data }) })
      .catch(() => { if (!gone) setState({ failed: true }) })
    return () => { gone = true }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return state
}

function Note({ children }) {
  return <p className="rounded-card bg-white border border-border p-5 text-[13px] text-text-muted">{children}</p>
}

function waitingFor({ data, failed }) {
  if (failed) return <Note>Couldn’t load this. Pull down to try again.</Note>
  if (data === undefined) return <Note>Loading…</Note>
  if (data === null) return <Note>Not shared anymore.</Note>
  return null
}

function Workouts({ friend, unit }) {
  const first = useAsk(() => fetchFriendWorkouts(friend.id))
  const [more, setMore] = useState([])
  const [end, setEnd] = useState(false)
  const [busy, setBusy] = useState(false)
  const [shown, setShown] = useState(WORKOUTS_PAGE)
  const [open, setOpen] = useState(undefined) // the newest, until one is tapped
  const wait = waitingFor(first)
  if (wait) return wait
  // Someone finishing a workout between two pages shifts them by one.
  const list = [...first.data, ...more.filter((w) => !first.data.some((x) => x.id === w.id))]
  if (!list.length) return <Note>No workouts yet.</Note>
  const opened = open === undefined ? list[0].id : open

  async function loadMore() {
    setBusy(true)
    try {
      const next = (await fetchFriendWorkouts(friend.id, first.data.length + more.length)) || []
      setMore((m) => [...m, ...next])
      setShown((n) => n + WORKOUTS_PAGE)
      if (next.length < WORKOUTS_PAGE) setEnd(true)
    } catch { /* the button stays, to try again */ }
    setBusy(false)
  }

  return (
    <>
      <div className="rounded-box overflow-hidden bg-white border border-border divide-y divide-border">
        {list.slice(0, shown).map((w) => {
          const rows = workoutRows(w, unit)
          const isOpen = opened === w.id
          return (
            <div key={w.id}>
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : w.id)}
                aria-expanded={isOpen}
                className="w-full flex items-center justify-between gap-3 px-4 py-3.5 bg-transparent border-none cursor-pointer text-left"
              >
                <span className="min-w-0">
                  <span className="block text-[14px] font-medium text-text-primary truncate">{w.name || 'Workout'}</span>
                  <span className="block text-[12px] text-text-muted mt-0.5">{dayText(w.day)} · {rows.length} exercise{rows.length === 1 ? '' : 's'}</span>
                </span>
                <ChevronDown className={`w-4 h-4 shrink-0 text-text-light transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="px-4 pb-4 space-y-3">
                  {rows.map((e, i) => (
                    <div key={i}>
                      <p className="text-[13px] font-medium text-text-primary break-words">{e.name}</p>
                      {e.sets.map((s, n) => <p key={n} className="text-[13px] text-text-muted tabular-nums">{s}</p>)}
                    </div>
                  ))}
                  {!rows.length && <p className="text-[13px] text-text-muted">Nothing logged in it.</p>}
                </div>
              )}
            </div>
          )
        })}
      </div>
      <ShowMore
        total={list.length}
        shown={shown}
        first={WORKOUTS_PAGE}
        onChange={setShown}
        onMore={!end && first.data.length === WORKOUTS_PAGE ? loadMore : null}
        busy={busy}
        className="mt-4 justify-center"
      />
    </>
  )
}

function Records({ friend, unit }) {
  const got = useAsk(() => fetchFriendRecords(friend.id))
  const wait = waitingFor(got)
  if (wait) return wait
  if (!got.data.length) return <Note>No records yet.</Note>
  return (
    <div className="rounded-box overflow-hidden bg-white border border-border divide-y divide-border">
      {got.data.map((r) => (
        <div key={`${r.name} ${r.one_side}`} className="flex items-center justify-between gap-4 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-text-primary break-words">{r.name}{r.one_side ? ' (one side)' : ''}</p>
            <p className="text-[12px] text-text-light mt-0.5">{dayText(r.day)}</p>
          </div>
          <p className="shrink-0 max-w-[50%] text-right text-[13px] text-text-primary tabular-nums">{recordText(r, unit)}</p>
        </div>
      ))}
    </div>
  )
}

function Split({ friend }) {
  const got = useAsk(() => fetchFriendSplit(friend.id))
  const wait = waitingFor(got)
  if (wait) return wait
  const s = got.data
  if (s.hidden) return <Note>No split to show.</Note>
  // Each workout once, as on your own splits (lib/program.js shownDays). The
  // server doesn't say which days repeat, so the same name and rows is a repeat.
  const split = {
    ...(s.weekdays ? { schedule: 'rotating', weekdays: s.weekdays } : {}),
    days: s.days.map((d, i) => ({ ...d, id: i, kind: d.rest ? 'rest' : 'train', twin: d.rest ? null : JSON.stringify([d.name, d.exercises]) })),
  }
  const next = shownDay(split, split.days[s.next?.index])?.id
  return (
    <div className="rounded-card bg-white border border-border">
      <p className="px-4 pt-4 pb-3 text-[14px] font-medium text-text-primary break-words">{s.name || 'Split'}</p>
      <div className="divide-y divide-border border-t border-border">
        {shownDays(split).map((d, i) => (
          <div key={i} className="px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <p className={`text-[13px] font-medium break-words min-w-0 ${d.rest ? 'text-text-light' : 'text-text-primary'}`}>
                {d.name || (d.rest ? 'Rest' : 'Training day')}
                {restWeekday(split, d) != null && ` · ${WEEKDAY_SHORT[restWeekday(split, d)]}`}
              </p>
              {d.id === next && <p className="shrink-0 text-[12px] text-text-primary">{s.next.day === localDay() ? 'Today' : 'Up next'}</p>}
            </div>
            {d.exercises.map((e, n) => (
              <div key={n} className="flex items-baseline justify-between gap-3 mt-1">
                <span className="min-w-0 text-[13px] text-text-muted break-words">
                  {!d.rest && <span className="text-text-light tabular-nums">{n + 1}. </span>}
                  {e.name}
                </span>
                <span className="shrink-0 text-[12px] text-text-light tabular-nums">{plannedText(e)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
