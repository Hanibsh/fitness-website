// A goal filling up. `pct` 0–100; `label` is read out, not shown.
export default function GoalBar({ label, pct }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="rounded-full w-full h-2.5 bg-cream border border-border overflow-hidden"
    >
      <div className="h-full bg-text-primary transition-all" style={{ width: `${pct}%` }} />
    </div>
  )
}
