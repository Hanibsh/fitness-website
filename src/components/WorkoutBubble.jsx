import { useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import { Activity, Dumbbell, Timer } from 'lucide-react'
import { workoutBubble } from '../lib/liveWorkout'
import { formatTimer } from '../lib/cardioTimer'
import { getDraft, getProgram, getRestTimer } from '../lib/workoutStore'
import { useTyping } from '../lib/useTyping'

// You're in the middle of a workout and looking at another page: a bubble in
// the rest timer's corner that says so, and takes you back to the log, at the set
// you logged last (lib/useLandAt.js). One bubble that changes — your rest, else
// the running stopwatch, else how long you've been at it (lib/liveWorkout.js).
// The log has its own rest timer, so this isn't shown there.
//
// It reads the workout from storage rather than from the log, which isn't
// mounted here. Once a second is plenty, and only while there is one.
const ICONS = { rest: Timer, cardio: Activity, warmup: Timer, cooldown: Timer, workout: Dumbbell }
const read = () => workoutBubble(getDraft(), { restTimer: getRestTimer(), program: getProgram() })

export default function WorkoutBubble() {
  const { pathname } = useLocation()
  const typing = useTyping(pathname)
  const [bubble, setBubble] = useState(read)
  const on = !!bubble

  // Another page, another tab, or a phone waking up: ask again.
  useEffect(() => {
    const sync = () => setBubble(read())
    sync()
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('focus', sync)
    window.addEventListener('pageshow', sync)
    window.addEventListener('storage', sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('focus', sync)
      window.removeEventListener('pageshow', sync)
      window.removeEventListener('storage', sync)
    }
  }, [pathname])

  useEffect(() => {
    if (!on) return undefined
    const id = setInterval(() => setBubble(read()), 1000)
    return () => clearInterval(id)
  }, [on])

  // Room under the page, so its last line can be scrolled clear (App.jsx).
  useLayoutEffect(() => {
    if (!on) return undefined
    document.documentElement.style.setProperty('--bubble-room', '4rem')
    return () => document.documentElement.style.removeProperty('--bubble-room')
  }, [on])

  if (!bubble) return null
  const Icon = ICONS[bubble.kind]
  const time = bubble.ms == null ? '' : formatTimer(bubble.ms)

  // Above a chat's message box and the chat tabs; under the calculator (z-80),
  // whose panel reaches this far on a small phone. Gone while the dashboard is
  // being edited (DashboardEditBar) or you type on a phone.
  return createPortal(
    <Link
      to="/log"
      state={{ landAt: bubble.landAt }}
      aria-label={`${bubble.label}${time ? ` ${time}` : ''}, back to your workout`}
      className={`fixed bottom-[calc(max(1rem,env(safe-area-inset-bottom),calc(var(--composer-h,0px)_+_0.75rem))_+_var(--tabs-room,0px))] left-[max(1rem,env(safe-area-inset-left))] z-[79] h-12 px-4 rounded-full bg-text-primary text-cream no-underline shadow-lg inline-flex items-center gap-2 hover:bg-accent-hover transition-colors [html[data-editing-dashboard]_&]:hidden ${typing ? 'invisible' : ''}`}
    >
      <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
      <span className="text-[13px] font-medium">{bubble.label}</span>
      {time && <span className="font-heading text-[15px] font-medium tabular-nums">{time}</span>}
    </Link>,
    document.body
  )
}
