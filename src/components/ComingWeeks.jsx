import { comingWeeks, WEEKDAY_SHORT } from '../lib/program'

const DAY_MS = 86400000

// Which workout falls on which day, until the workouts start over (lib/program.js
// comingWeeks). For a split whose workouts take turns on fixed weekdays.
export default function ComingWeeks({ program, annotations = [], className = '' }) {
  const weeks = comingWeeks(program, { annotations })
  if (!weeks.length) return null
  const label = (start) => {
    const away = Math.round((start - weekStart()) / (7 * DAY_MS))
    return away === 0 ? 'This week' : away === 1 ? 'Next week' : new Date(start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  }
  return (
    <ul className={`list-none p-0 m-0 space-y-3 ${className}`}>
      {weeks.map((w) => (
        <li key={w.start}>
          <p className="text-[11px] text-text-light mb-1">{label(w.start)}</p>
          <ul className="list-none p-0 m-0 grid grid-cols-2 gap-x-3 gap-y-0.5">
            {w.days.map((d) => (
              <li key={d.date} className="flex gap-1.5 min-w-0 text-[12px] text-text-secondary">
                <span className="shrink-0 w-7 text-text-light">{WEEKDAY_SHORT[d.weekday]}</span>
                <span className="min-w-0 break-words">{d.day.name}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  )
}

function weekStart() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}
