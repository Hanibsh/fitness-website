import { motion } from 'framer-motion'
import SplitWizard from '../components/SplitWizard'
import BackButton from '../components/BackButton'

// Build me a split — /split/generate, and /split/generate/:step for every card
// after the first. The questions and the split are SplitWizard; this is only the
// page around them. If the generator ever becomes a paid tier, the gate belongs
// here, not inside it.
export default function GenerateSplit() {
  return (
    <div className="pt-24 pb-24 px-4 sm:px-6">
      <div data-slide-page className="max-w-2xl mx-auto">
        <BackButton />
        <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="font-heading text-3xl sm:text-4xl font-medium text-text-primary mb-3 tracking-tight">Build me a split</h1>
          <SplitWizard base="/split/generate" />
        </motion.div>
      </div>
    </div>
  )
}
