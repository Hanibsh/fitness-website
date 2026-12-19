// A cardio entry's stopwatch: Start, Pause, Done.
//
// Stored on the entry itself as `timer: { from, at, ms }` so it lives in the
// draft and survives a locked phone or a reload — the count is worked out from
// timestamps, never from ticks:
//   from — when it was first started (the rest clock stops from here)
//   at   — when the current run started, null while paused
//   ms   — time banked by earlier runs
// Done writes the minutes into the entry and drops the timer; stripHints drops
// any timer still left at finish, so it never reaches saved history.

export function timerElapsedMs(timer, now = Date.now()) {
  if (!timer) return 0
  return (timer.ms || 0) + (timer.at ? Math.max(0, now - timer.at) : 0)
}

export function timerRunning(timer) {
  return !!timer?.at
}

export function startTimer(timer, now = Date.now()) {
  return { from: timer?.from || now, at: now, ms: timer?.ms || 0 }
}

export function pauseTimer(timer, now = Date.now()) {
  if (!timer?.at) return timer
  return { ...timer, at: null, ms: timerElapsedMs(timer, now) }
}

// Minutes for the Min field, to a tenth. Anything started counts as at least
// 0.1, so Done always logs something.
export function timerMinutes(timer, now = Date.now()) {
  const ms = timerElapsedMs(timer, now)
  if (!(ms > 0)) return null
  return Math.max(0.1, Math.round(ms / 6000) / 10)
}

// "4:07", or "1:02:07" past an hour.
export function formatTimer(ms) {
  const total = Math.floor(Math.max(0, ms) / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}
