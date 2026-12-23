import { RotateCcw } from 'lucide-react'
import { isDefaultToolsLayout, moveToolTo, orderedTools } from '../lib/toolsLayout'
import { useToolsLayout } from '../lib/useToolsLayout'
import { SortableList, SortableItem, DragHandle } from './Sortable'

// The profile page's "Tools" section: every tool, with a grip to drag it into
// place. The Tools page follows it. Order only: tools can't be switched off
// (lib/toolsLayout.js). Saves on every change.
export default function ToolsSettings() {
  const { layout, save, reset } = useToolsLayout()

  return (
    <div>
      <SortableList ids={layout.order} onMove={(from, to) => save(moveToolTo(layout, from, to))}>
        <ul className="list-none m-0 p-0 divide-y divide-border">
          {orderedTools(layout).map((tool) => (
            <SortableItem key={tool.id} id={tool.id} as="li" className="flex items-center gap-3 py-2.5 bg-white">
              <tool.icon className="w-4 h-4 shrink-0 text-text-primary" aria-hidden="true" />
              <span className="flex-1 min-w-0 text-[13px] font-medium break-words text-text-primary">{tool.title}</span>
              <DragHandle label={`Reorder ${tool.title}`} className="w-8 h-8" />
            </SortableItem>
          ))}
        </ul>
      </SortableList>
      <div className="flex justify-end mt-4 pt-4 border-t border-border">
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
