// Which tools the Tools page shows, and in what order — chosen on the profile
// page, the same way as the dashboard (lib/dashboardLayout.js).
//
// A layout is { order, hidden }: `order` lists EVERY tool id (shown or not), so
// a tool switched off keeps its place and comes back where it was. Everything
// starts on, in TOOLS order.
//
// Stored on the device always, and on the account (profiles.tools_layout) when
// signed in, so it follows you between devices.
import { Flame, Target, Beef, Pill, Trophy, TrendingDown, Ruler, Dna, ClipboardList, CalendarRange, Footprints, Calculator, TrendingUp } from 'lucide-react'
import { openCalculator } from './calculator'

// `onClick` tools aren't pages: the calculator opens the pop-up (App's
// QuickCalculator). `id` is what layouts store — never rename one.
export const TOOLS = [
  { id: 'log', to: '/log', icon: ClipboardList, title: 'Workout log', desc: 'Track every session set by set — reps, weight, and your training history.' },
  { id: 'split', to: '/programs', icon: CalendarRange, title: 'Training split', desc: 'Plan the split your log follows — days, exercises and rep targets, fixed week or rotating.' },
  { id: 'progress', to: '/progress', icon: TrendingUp, title: 'Progress', desc: 'Your lifts, bodyweight and food over time, on one graph.' },
  { id: 'calculator', onClick: openCalculator, icon: Calculator, title: 'Calculator', desc: 'Quick maths and unit conversions.' },
  { id: 'tdee', to: '/tools/tdee', icon: Flame, title: 'TDEE calculator', desc: 'Find your Total Daily Energy Expenditure — how many calories you burn per day — plus a protein, fat and carb split for your goal.' },
  { id: 'cardio', to: '/tools/cardio', icon: Footprints, title: 'Cardio calculator', desc: 'How long a walk, run, ride or swim takes to burn the calories you want — at your weight, speed and incline.' },
  { id: 'oneRepMax', to: '/tools/one-rep-max', icon: Target, title: 'One rep max', desc: 'Estimate your max lift for bench, squat, deadlift, and more.' },
  { id: 'protein', to: '/tools/protein', icon: Beef, title: 'Protein calculator', desc: 'Find your optimal daily protein intake based on your goals.' },
  { id: 'creatine', to: '/tools/creatine', icon: Pill, title: 'Creatine calculator', desc: 'Calculate your ideal creatine dose for loading and maintenance.' },
  { id: 'strength', to: '/tools/strength-standards', icon: Trophy, title: 'Strength standards', desc: 'See how your lifts stack up against other lifters at your level.' },
  { id: 'deficit', to: '/tools/calorie-deficit', icon: TrendingDown, title: 'Calorie deficit guide', desc: 'Figure out how long your cut should last and how aggressive to go.' },
  { id: 'ffmi', to: '/tools/ffmi', icon: Ruler, title: 'FFMI calculator', desc: 'See how much muscle you\'re carrying relative to your height.' },
  { id: 'musclePotential', to: '/tools/muscle-potential', icon: Dna, title: 'Muscle gain potential', desc: 'Estimate your natural genetic ceiling from your frame size.' },
]

const TOOL_BY_ID = new Map(TOOLS.map((t) => [t.id, t]))

export function toolById(id) {
  return TOOL_BY_ID.get(id) || null
}

// Any stored value in, a complete layout out: unknown ids dropped, duplicates
// removed, and tools it has never seen (new in an update) slotted in, switched
// on, right after the tool they follow in TOOLS.
export function normalizeToolsLayout(saved) {
  const order = []
  for (const id of Array.isArray(saved?.order) ? saved.order : []) {
    if (TOOL_BY_ID.has(id) && !order.includes(id)) order.push(id)
  }
  TOOLS.forEach((tool, i) => {
    if (order.includes(tool.id)) return
    const before = TOOLS.slice(0, i).reverse().find((t) => order.includes(t.id))
    order.splice(before ? order.indexOf(before.id) + 1 : 0, 0, tool.id)
  })
  const hidden = new Set(Array.isArray(saved?.hidden) ? saved.hidden : [])
  return { order, hidden: order.filter((id) => hidden.has(id)) }
}

export function defaultToolsLayout() {
  return normalizeToolsLayout(null)
}

export function isDefaultToolsLayout(layout) {
  return JSON.stringify(normalizeToolsLayout(layout)) === JSON.stringify(defaultToolsLayout())
}

export function toggleTool(layout, id, on) {
  const hidden = layout.hidden.filter((h) => h !== id)
  return normalizeToolsLayout({ order: layout.order, hidden: on ? hidden : [...hidden, id] })
}

// Among ALL tools, shown or not — the profile list shows every one.
export function moveToolTo(layout, from, to) {
  const order = [...layout.order]
  if (from < 0 || from >= order.length || to < 0 || to >= order.length) return layout
  const [id] = order.splice(from, 1)
  order.splice(to, 0, id)
  return normalizeToolsLayout({ order, hidden: layout.hidden })
}

// The tools to show, in order.
export function shownTools(layout) {
  const hidden = new Set(layout.hidden)
  return layout.order.filter((id) => !hidden.has(id)).map(toolById)
}

const LOCAL_KEY = 'leon_tools_layout'

export function getLocalToolsLayout() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function saveLocalToolsLayout(layout) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(layout))
  } catch {
    // Storage full or unavailable — the layout just won't survive a reload.
  }
}
