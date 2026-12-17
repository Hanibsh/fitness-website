import { RotateCcw } from 'lucide-react'
import { isDefaultToolsLayout, moveToolTo, toggleTool, toolById } from '../lib/toolsLayout'
import { useToolsLayout } from '../lib/useToolsLayout'
import { SortableList, SortableItem, DragHandle } from './Sortable'

// The profile page's "Tools" section: every tool, a box to show it, and a grip
// to drag it into place — the Tools page follows it. Saves on every change.
// Same look and rules as DashboardSettings.
export default function ToolsSettings() {
  const { layout, save, reset } = useToolsLayout()
  const hidden = new Set(layout.hidden)

  return (
    <div>
      <SortableList ids={layout.order} onMove={(from, to) => save(moveToolTo(layout, from, to))}>
        <ul className="list-none m-0 p-0 divide-y divide-border">
          {layout.order.map((id) => {
            const tool = toolById(id)
            const on = !hidden.has(id)
            return (
              <SortableItem key={id} id={id} as="li" className="flex items-center gap-3 py-2.5 bg-white">
                <label className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(e) => save(toggleTool(layout, id, e.target.checked))}
                    className="w-4 h-4 shrink-0 accent-text-primary cursor-pointer"
                  />
                  <tool.icon className={`w-4 h-4 shrink-0 ${on ? 'text-text-primary' : 'text-text-light'}`} aria-hidden="true" />
                  <span className={`min-w-0 text-[13px] font-medium break-words ${on ? 'text-text-primary' : 'text-text-light'}`}>
                    {tool.title}
                  </span>
                </label>
                <DragHandle label={`Reorder ${tool.title}`} className="w-8 h-8" />
              </SortableItem>
            )
          })}
        </ul>
      </SortableList>
      <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-4 border-t border-border">
        <p className="text-[12px] text-text-light">Hold ⋮⋮ and drag to reorder. Saved straight away.</p>
        <button
          type="button"
          onClick={reset}
          disabled={isDefaultToolsLayout(layout)}
          className="inline-flex items-center gap-1.5 text-[12px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer p-0 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset to default
        </button>
      </div>
    </div>
  )
}
