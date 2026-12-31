// The version number and its history. For a release worth noting (about once a
// month), put a new entry on top: the tag beside LEON and the row in
// Profile → Settings follow it. Only what people would notice, five short
// lines at most, never small fixes.

export const STAGE = 'Beta'

// Newest first.
export const CHANGELOG = [
  {
    version: '0.4',
    date: 'December 2026',
    notes: [
      'Friends: chat, cheers and shared weekly goals',
      'Dashboard you arrange yourself, with your own photos',
      'Pages for cardio, records, weight and training time',
      'Muscle pictures on every exercise',
      'Nine themes and a rounder look',
    ],
  },
  {
    version: '0.3',
    date: 'October 2026',
    notes: [
      '1:1 coaching in the app: chat, notes, targets and check-ins',
      'Progress page with charts you can compare',
      'Cardio calculator, and cardio in your split',
      'Export and import splits',
    ],
  },
  {
    version: '0.2',
    date: 'August 2026',
    notes: [
      'Exercise library with a tappable body map',
      'Your own splits, or one built for you',
      'Muscle volume and recovery',
      'Injury tracking',
    ],
  },
  {
    version: '0.1',
    date: 'July 2026',
    notes: [
      'First version: calculators, workout log and dashboard',
      'Sync across devices',
      'Install it on your phone',
    ],
  },
]

export const VERSION = CHANGELOG[0].version
