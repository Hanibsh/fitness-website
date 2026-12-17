import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { SlidersHorizontal } from 'lucide-react'
import { shownTools } from '../lib/toolsLayout'
import { useToolsLayout } from '../lib/useToolsLayout'

// The tools, in the order and selection picked in Profile → Tools
// (lib/toolsLayout.js has the list itself).

function ToolCardBody({ tool }) {
  return (
    <>
      <tool.icon className="w-5 h-5 text-text-primary mb-4" />
      <h3 className="font-heading text-[15px] font-medium text-text-primary mb-1.5 group-hover:text-accent-hover transition-colors">
        {tool.title}
      </h3>
      <p className="text-text-muted text-[13px] leading-relaxed">{tool.desc}</p>
    </>
  )
}

export default function Tools() {
  const { layout } = useToolsLayout()
  const tools = shownTools(layout)

  return (
    <div className="pt-24 pb-16 px-6">
      <div className="max-w-5xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-14"
        >
          <p className="text-[11px] uppercase tracking-[3px] text-text-light mb-4">Tools</p>
          <h1 className="font-heading text-4xl md:text-5xl font-medium text-text-primary mb-3 tracking-tight">
            Fitness tools
          </h1>
          <p className="text-text-muted text-[15px]">
            Every calculator a lifter needs. Science-backed, no BS.
          </p>
          <Link
            to="/account#tools"
            className="inline-flex items-center gap-1.5 mt-4 text-[12px] text-text-muted hover:text-text-primary no-underline transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Customize tools
          </Link>
        </motion.div>

        {tools.length === 0 ? (
          <p className="text-center text-[13px] text-text-muted">
            All tools are hidden.{' '}
            <Link to="/account#tools" className="text-text-secondary underline hover:text-text-primary">
              Pick some
            </Link>
            .
          </p>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {tools.map((tool, i) => (
              <motion.div
                key={tool.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: i * 0.06 }}
              >
                {tool.onClick ? (
                  <button
                    onClick={tool.onClick}
                    className="block w-full text-left bg-white border border-border rounded-xl p-6 cursor-pointer hover:border-border-hover transition-all group h-full"
                  >
                    <ToolCardBody tool={tool} />
                  </button>
                ) : (
                  <Link
                    to={tool.to}
                    className="block bg-white border border-border rounded-xl p-6 no-underline hover:border-border-hover transition-all group h-full"
                  >
                    <ToolCardBody tool={tool} />
                  </Link>
                )}
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
