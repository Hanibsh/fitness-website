import { ChevronRight } from 'lucide-react'

// The ways to start a split. "Build me a split" is the recommended one, so it
// sits on top as one big filled card; the others follow as plain rows in one
// list, all the same format. Used on the Programs page. Each option only says
// what it does; the host decides what tapping it means (reveal the generator,
// go to Import, open a blank split, build from the log).
//
// `onHistory` is optional: the "from my workouts" row shows only when the host
// passes it (there's enough logged history to build from).
const OTHERS = [
  { key: 'import', title: 'I have a program', text: 'Open Leon’s .txt file or paste the text.' },
  { key: 'manual', title: 'I’ll make my own', text: 'Pick every day and exercise yourself.' },
  { key: 'history', title: 'Build from my workouts', text: 'Turns your recent sessions into a split.' },
]

export default function StartSplitChoices({ onBuild, onImport, onManual, onHistory, selected = null }) {
  const handlers = { import: onImport, manual: onManual, history: onHistory }
  const rows = OTHERS.filter(o => handlers[o.key])
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={onBuild}
        aria-pressed={selected ? selected === 'build' : undefined}
        className="flex items-center gap-4 text-left p-6 sm:p-7 bg-text-primary border border-text-primary cursor-pointer hover:bg-accent-hover transition-colors"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[10px] uppercase tracking-[2px] text-cream-70 mb-2">Recommended</span>
          <span className="block font-heading text-2xl font-medium text-cream">Build me a split</span>
          <span className="block text-[13px] mt-1.5 leading-relaxed text-cream-70">A few questions, then a full week of training.</span>
        </span>
        <ChevronRight className="w-5 h-5 shrink-0 text-cream" aria-hidden="true" />
      </button>

      <div className="bg-white border border-border divide-y divide-border">
        {rows.map(({ key, title, text }) => (
          <button
            key={key}
            type="button"
            onClick={handlers[key]}
            className="w-full flex items-center gap-4 text-left px-5 py-4 bg-transparent cursor-pointer hover:bg-cream-dark transition-colors"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-medium text-text-primary">{title}</span>
              <span className="block text-[12px] mt-0.5 leading-relaxed text-text-muted">{text}</span>
            </span>
            <ChevronRight className="w-4 h-4 shrink-0 text-text-light" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  )
}
