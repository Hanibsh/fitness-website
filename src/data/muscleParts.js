import { ATOM_TO_GROUP } from '../lib/engineConfig'
import { SUBCATEGORIES } from './muscleInfo'

// The parts of the muscle pictures (muscleArt.js). Most are a page of the bank
// and go by its slug. These are finer: several of them make up one page.
const FINER = {
  biceps: { slug: 'biceps', atoms: ['Biceps'] },
  brachialis: { slug: 'biceps', atoms: ['Brachialis'] },
  brachioradialis: { slug: 'forearms', atoms: ['Brachioradialis'] },
  'wrist-flexors': { slug: 'forearms', atoms: ['Wrist Flexors', 'Deep Finger Flexors', 'Pronators'] },
  'wrist-extensors': { slug: 'forearms', atoms: ['Wrist Extensors', 'Supinator'] },
  gastrocnemius: { slug: 'calves', atoms: ['Gastrocnemius'] },
  soleus: { slug: 'calves', atoms: ['Soleus'] },
}

export const slugOf = (part) => FINER[part]?.slug || part

const inPart = (part, muscle) => {
  const { atoms, value } = FINER[part] || SUBCATEGORIES[part]
  return atoms ? atoms.includes(muscle) : ATOM_TO_GROUP[muscle] === value
}

// What an exercise works in a part, [muscle, weight], hardest first.
export const workedIn = (part, muscles) => Object.entries(muscles).filter(([m]) => inPart(part, m)).sort((a, b) => b[1] - a[1])
