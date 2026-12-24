import MiniStat from './MiniStat'
import { formatDuration } from '../lib/dashboard'

const num = (n) => Math.round(n || 0).toLocaleString()

// Everything you've logged, in six numbers (lib/dashboard.js lifetimeStats).
// The dashboard's Workouts card and /workouts; `className` sets the columns.
export default function LifetimeStats({ stats, unit, className }) {
  return (
    <div className={`grid gap-2.5 ${className}`}>
      <MiniStat label="Workouts" value={num(stats.workouts)} />
      <MiniStat label="Exercises" value={num(stats.exercises)} />
      <MiniStat label="Sets" value={num(stats.sets)} />
      <MiniStat label="Reps" value={num(stats.reps)} />
      <MiniStat label="Volume" value={`${num(stats.volume)} ${unit}`} />
      <MiniStat label="Time" value={formatDuration(stats.durationMs) || '—'} />
    </div>
  )
}
