// Before lifts | After lifts, on a cardio row in the split editor (DayEditor).
// The logger has no toggle: its "Cardio before lifts" section is the choice.
export default function CardioWhenToggle({ value = 'after', onChange, name = '' }) {
  const opt = (when, label) => {
    const on = value === when
    return (
      <button
        type="button"
        aria-pressed={on}
        onClick={() => !on && onChange(when)}
        className={`min-h-[36px] px-3 text-[11px] font-medium uppercase tracking-wider border-none cursor-pointer transition-colors ${
          on ? 'bg-text-primary text-cream' : 'bg-white text-text-secondary hover:bg-cream-dark'
        }`}
      >
        {label}
      </button>
    )
  }
  return (
    <div role="group" aria-label={name ? `When to do ${name}` : 'When to do this cardio'} className="inline-flex gap-px bg-border border border-border">
      {opt('before', 'Before lifts')}
      {opt('after', 'After lifts')}
    </div>
  )
}
