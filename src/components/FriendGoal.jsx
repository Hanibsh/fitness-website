import { useState } from 'react'
import ConfirmModal from './ConfirmModal'
import GoalWeek from './GoalWeek'
import NumberWheel from './NumberWheel'
import {
  acceptFriendCardio, acceptFriendGoal, askFriendCardio, askFriendGoal, friendName, goalAskText, stopFriendCardio, stopFriendGoal,
} from '../lib/friends'

const PRIMARY = 'rounded-full bg-text-primary text-cream text-[13px] font-medium px-4 py-2.5 border border-text-primary cursor-pointer hover:bg-accent-hover transition-colors disabled:opacity-50'
const SECONDARY = 'rounded-full bg-white text-text-muted hover:text-text-primary text-[13px] px-4 py-2.5 border border-border hover:border-border-hover cursor-pointer transition-colors disabled:opacity-50'
const QUIET = 'text-[12px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer py-2 px-0 transition-colors disabled:opacity-50'

const KINDS = {
  workouts: {
    of: (friend) => friend.goal,
    ask: askFriendGoal, accept: acceptFriendGoal, stop: stopFriendGoal,
    title: 'Weekly goal together', asks: 'asks for a weekly goal',
    seen: 'You’ll both see how many days the other trained each week, even with sharing off.',
    start: '3', wheel: { min: 1, max: 7, title: 'Workouts a week', format: (n) => `${n} workout${Number(n) === 1 ? '' : 's'}` },
  },
  cardio: {
    of: (friend) => friend.cardio,
    ask: askFriendCardio, accept: acceptFriendCardio, stop: stopFriendCardio,
    title: 'Weekly cardio together', asks: 'asks for a weekly cardio goal',
    seen: 'You’ll both see how many minutes of cardio the other did each week, even with sharing off.',
    start: '150', wheel: { min: 5, max: 600, step: 5, title: 'Cardio a week', format: (n) => `${n} min` },
  },
}

// A weekly goal with one friend (`kind`: workouts or cardio): ask, answer, watch it fill, stop. Accepting
// shows each other's count for the week, so both ways in say so first.
export default function FriendGoal({ friend, reload, kind = 'workouts' }) {
  const k = KINDS[kind]
  const [mine, setMine] = useState(k.start)
  const [theirs, setTheirs] = useState(k.start)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [stopping, setStopping] = useState(false)
  const goal = k.of(friend)
  if (goal === undefined) return null // schema.sql hasn't been run again yet
  const name = friendName(friend)

  const act = (run) => async () => {
    setBusy(true)
    setProblem('')
    let ok = false
    try {
      ok = (await run()) !== false
    } catch { /* said below */ }
    await reload()
    setBusy(false)
    if (!ok) setProblem('That didn’t work. Check what it says now and try again.')
  }
  const stop = act(() => k.stop(friend.id))

  return (
    <section className={`rounded-card bg-white border p-5 ${goal?.state === 'asked' ? 'border-text-primary' : 'border-border'}`}>
      {goal?.state === 'on' ? (
        <>
          <GoalWeek friend={friend} kind={kind} />
          <button type="button" disabled={busy} onClick={() => setStopping(true)} className={`${QUIET} mt-2 -mb-2`}>Stop goal</button>
        </>
      ) : (
        <>
          <h2 className="text-[14px] font-medium text-text-primary mb-1 break-words">
            {goal?.state === 'asked' ? `${name} ${k.asks}` : k.title}
          </h2>
          {goal && <p className="text-[13px] text-text-secondary mb-1 break-words">{goalAskText(friend, kind)}</p>}
          {goal?.state !== 'sent' && <p className="text-[12px] text-text-muted mb-4">{k.seen}</p>}
          {!goal && (
            <>
              <div className="grid grid-cols-2 gap-3 mb-4">
                {[['You', mine, setMine], [name, theirs, setTheirs]].map(([who, value, set], i) => (
                  <div key={i} className="min-w-0">
                    <p className="text-[12px] text-text-muted mb-1.5 truncate">{who}</p>
                    <NumberWheel
                      {...k.wheel} value={value} onValueChange={set} clearable={false}
                      aria-label={`${k.wheel.title}, ${who}`}
                      className="rounded-box w-full bg-white border border-border px-3 py-2.5 text-[16px] sm:text-[14px] text-text-primary"
                    />
                  </div>
                ))}
              </div>
              <button type="button" disabled={busy} onClick={act(() => k.ask(friend.id, Number(mine), Number(theirs)))} className={`${PRIMARY} max-w-full truncate`}>
                {busy ? 'Asking…' : `Ask ${name}`}
              </button>
            </>
          )}
          {goal?.state === 'sent' && (
            <button type="button" disabled={busy} onClick={stop} className={`${QUIET} -mb-2`}>Cancel</button>
          )}
          {goal?.state === 'asked' && (
            <div className="flex gap-3">
              <button type="button" disabled={busy} onClick={act(() => k.accept(friend.id, goal.mine, goal.theirs))} className={PRIMARY}>Accept</button>
              <button type="button" disabled={busy} onClick={stop} className={SECONDARY}>Decline</button>
            </div>
          )}
        </>
      )}
      {problem && <p className="text-[12px] text-red-600 mt-3">{problem}</p>}
      {stopping && (
        <ConfirmModal
          title="Stop this goal?"
          message={`It stops for ${name} too, and your weeks in a row start over.`}
          confirmLabel="Stop goal"
          onConfirm={stop}
          onClose={() => setStopping(false)}
        />
      )}
    </section>
  )
}
