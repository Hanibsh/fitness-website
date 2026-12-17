import { useState, useRef, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Calculator, X, Delete, ChevronDown } from 'lucide-react'
import { OPEN_EVENT, TOGGLE_EVENT } from '../lib/calculator'

// A four-function calculator with a unit converter (a pair picker + toggle). Mounted once for
// the whole app (App.jsx): on the log it sits as a bubble in the corner, for
// the arithmetic that comes up mid-session (plate math, total volume, a coach's
// percentage); everywhere else the navbar's calculator icon and the Tools card
// open it (openCalculator / toggleCalculator in lib/calculator.js).
//
// It keeps one accumulator, so `2 + 2 =` leaves 4 on screen and the next
// operator picks that 4 back up as its left-hand side.

// Results come back through toPrecision to shake off binary-float noise
// (0.1 + 0.2 would otherwise read 0.30000000000000004). 12 digits is well
// inside a double's 15-17 and far past anything a barbell needs.
function fmt(n) {
  const r = Number(n.toPrecision(12))
  return Object.is(r, -0) ? '0' : String(r)
}

// Returns null for the one undefined case, which the caller turns into Error.
function apply(a, b, op) {
  switch (op) {
    case '+': return a + b
    case '−': return a - b
    case '×': return a * b
    case '÷': return b === 0 ? null : a / b
    default: return b
  }
}

// The conversions a lifter meets. `factor`: how many of the second unit make
// one of the first — exact by definition (fl oz is the US one).
const PAIRS = [
  { id: 'lb-kg', units: ['lb', 'kg'], factor: 0.45359237 },
  { id: 'oz-g', units: ['oz', 'g'], factor: 28.349523125 },
  { id: 'kcal-kj', units: ['kcal', 'kJ'], factor: 4.184 },
  { id: 'floz-ml', units: ['fl oz', 'ml'], factor: 29.5735295625 },
  { id: 'in-cm', units: ['in', 'cm'], factor: 2.54 },
  { id: 'mi-km', units: ['mi', 'km'], factor: 1.609344 },
  { id: 'mph-kmh', units: ['mph', 'km/h'], factor: 1.609344 },
  { id: 'yd-m', units: ['yd', 'm'], factor: 0.9144 },
]
const PAIR_KEY = 'leon_calc_pair' // this device's last pick

function convertValue(pair, value, from, to) {
  if (from === to) return value
  const res = from === pair.units[0] ? value * pair.factor : value / pair.factor
  return Math.round(res * 100) / 100
}

function savedPair() {
  try {
    return PAIRS.find((x) => x.id === localStorage.getItem(PAIR_KEY)) || PAIRS[0]
  } catch {
    return PAIRS[0]
  }
}

// `lit`: which side of the toggle is lit — the unit the number on screen is in
// (null until used, and again after a new pair is picked). `origin`: the number
// as it was before this run of toggling ({ unit, value }), so flipping back
// gives it back exactly instead of drifting through rounding. Anything but a
// toggle drops it.
const START = {
  display: '0', acc: null, op: null, history: '', fresh: true, error: false, converted: false,
  lit: null, origin: null,
}

export default function QuickCalculator({ bubble = false }) {
  const [open, setOpen] = useState(false)
  const [calc, setCalc] = useState(START)
  const [pair, setPair] = useState(savedPair)
  const fabRef = useRef(null)
  const panelRef = useRef(null)

  // `fresh` marks a display the next digit should replace rather than extend:
  // true after =, after an operator, and at the start.
  const digit = useCallback((d) => {
    setCalc((p) => {
      const base = p.error ? START : p
      if (base.fresh || base.display === '0') return { ...base, display: d, fresh: false, error: false, origin: null }
      if (base.display.replace(/[^0-9]/g, '').length >= 12) return base
      return { ...base, display: base.display + d, fresh: false, origin: null }
    })
  }, [])

  const dot = useCallback(() => {
    setCalc((p) => {
      const base = p.error ? START : p
      if (base.fresh) return { ...base, display: '0.', fresh: false, error: false, origin: null }
      return base.display.includes('.') ? base : { ...base, display: base.display + '.', origin: null }
    })
  }, [])

  const operator = useCallback((next) => {
    setCalc((p) => {
      if (p.error) return p
      const cur = parseFloat(p.display)
      // Pressing an operator twice in a row just swaps it — nothing new to fold in.
      // A just-converted number is new, though fresh (see convert).
      if (p.op && (!p.fresh || p.converted)) {
        const res = apply(p.acc, cur, p.op)
        if (res === null) return { ...START, error: true, display: 'Error' }
        return { ...p, acc: res, display: fmt(res), op: next, fresh: true, converted: false, origin: null, history: `${fmt(res)} ${next}` }
      }
      return { ...p, acc: cur, op: next, fresh: true, converted: false, origin: null, history: `${fmt(cur)} ${next}` }
    })
  }, [])

  const equals = useCallback(() => {
    setCalc((p) => {
      if (p.error) return p
      const cur = parseFloat(p.display)
      if (p.op == null) return { ...p, history: `${fmt(cur)} =`, fresh: true, origin: null }
      const res = apply(p.acc, cur, p.op)
      if (res === null) return { ...START, error: true, display: 'Error' }
      return { ...p, display: fmt(res), acc: null, op: null, fresh: true, error: false, converted: false, origin: null, history: `${fmt(p.acc)} ${p.op} ${fmt(cur)} =` }
    })
  }, [])

  const back = useCallback(() => {
    setCalc((p) => {
      if (p.error) return START
      if (p.fresh) return p
      const next = p.display.slice(0, -1)
      return { ...p, display: next === '' || next === '-' ? '0' : next, origin: null }
    })
  }, [])

  // Puts the number on screen into `to`, rounded to 2 decimals. Tapping the lit
  // side does nothing; with neither lit, the number is taken to be in the other
  // unit. A pending operator stays pending, so `100 + 225 [kg] =` adds 102.06.
  const setUnit = useCallback((to) => {
    setCalc((p) => {
      if (p.error || p.lit === to) return p
      const from = p.lit ?? pair.units.find((u) => u !== to)
      const origin = p.origin ?? { unit: from, value: parseFloat(p.display) }
      const res = convertValue(pair, origin.value, origin.unit, to)
      const prefix = p.op != null ? `${fmt(p.acc)} ${p.op} ` : ''
      const what = to === origin.unit ? `${fmt(origin.value)} ${to}` : `${fmt(origin.value)} ${origin.unit} → ${to}`
      // fresh: the next digit starts a new number; converted: it's still the
      // operand an operator should fold in.
      return { ...p, display: fmt(res), fresh: true, converted: true, origin, lit: to, history: `${prefix}${what}` }
    })
  }, [pair])

  // A new pair starts unlit: the number on screen isn't in either unit yet.
  const pickPair = useCallback((id) => {
    const next = PAIRS.find((x) => x.id === id) || PAIRS[0]
    setPair(next)
    setCalc((p) => ({ ...p, lit: null, origin: null }))
    try { localStorage.setItem(PAIR_KEY, next.id) } catch { /* private mode: just this visit */ }
  }, [])

  const clear = useCallback(() => setCalc(START), [])

  const close = useCallback(() => setOpen(false), [])

  // The navbar icon toggles, the Tools card opens.
  useEffect(() => {
    const onToggle = () => setOpen((o) => !o)
    const onOpen = () => setOpen(true)
    window.addEventListener(TOGGLE_EVENT, onToggle)
    window.addEventListener(OPEN_EVENT, onOpen)
    return () => {
      window.removeEventListener(TOGGLE_EVENT, onToggle)
      window.removeEventListener(OPEN_EVENT, onOpen)
    }
  }, [])

  // Physical keyboards drive the pad too, but the log page is wall-to-wall
  // weight and rep fields — anything typed into one of those is the user
  // logging a set, never calculator input.
  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target
      const tag = t?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return
      // A modal covers the pad, so the pad shouldn't answer the keyboard from
      // under it — Escape belongs to the dialog on top, not to us.
      if (document.querySelector('[aria-modal="true"]')) return

      const k = e.key
      if (k >= '0' && k <= '9') digit(k)
      else if (k === '.' || k === ',') dot()
      else if (k === '+') operator('+')
      else if (k === '-') operator('−')
      else if (k === '*' || k === 'x' || k === 'X') operator('×')
      else if (k === '/') operator('÷')
      else if (k === 'Enter' || k === '=') equals()
      else if (k === 'Backspace') back()
      else if (k === 'Escape') close()
      else if (k === 'c' || k === 'C' || k === 'Delete') clear()
      else return
      e.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, digit, dot, operator, equals, back, clear, close])

  // Focus follows the toggle in both directions. On close it has to happen in
  // an effect, not in the handler: the bubble only mounts once `open` is false,
  // so the ref is still null while close() runs.
  const openedOnce = useRef(false)
  useEffect(() => {
    if (open) {
      openedOnce.current = true
      panelRef.current?.focus({ preventScroll: true })
    } else if (openedOnce.current) {
      fabRef.current?.focus({ preventScroll: true })
    }
  }, [open])

  // The two share everything but their text color, and that color can't be
  // overridden by appending a second utility — both compile to `color`, so the
  // stylesheet's order decides the winner, not the order in this string.
  const base = 'py-3.5 text-[15px] bg-white border-none cursor-pointer hover:bg-cream-dark active:bg-cream-dark transition-colors'
  const key = `${base} text-text-primary`
  const opKey = `${base} text-text-muted font-medium`

  // Portalled to body: the log wraps its content in a motion.div, and a
  // transform on an ancestor makes it the containing block for anything fixed.
  return createPortal(
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-label="Calculator"
            initial={{ opacity: 0, scale: 0.94, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 8 }}
            transition={{ duration: 0.14 }}
            style={{ transformOrigin: 'bottom right' }}
            className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-[80] w-60 max-w-[calc(100vw-2rem)] bg-white border border-border shadow-xl outline-none"
          >
            <div className="flex items-start justify-between gap-2 px-3 pt-2.5 pb-2">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-text-light h-4 truncate" aria-hidden="true">{calc.history}</p>
                <p className="font-heading text-2xl font-medium text-text-primary text-right truncate tabular-nums" aria-live="polite">
                  {calc.display}
                </p>
              </div>
              <button
                onClick={close}
                aria-label="Minimize calculator"
                className="shrink-0 text-text-light hover:text-text-primary bg-transparent border-none cursor-pointer p-0.5 -mr-0.5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-px bg-border border-t border-border">
              {/* The label is drawn here; the real <select> sits invisibly on top
                  so a tap opens the phone's own picker. Touch screens force
                  selects to 16px (index.css, stops iOS zooming), which wouldn't
                  fit "mph ⇄ km/h" in this box. */}
              <div className="col-span-2 bg-white p-1.5">
                <div className="relative h-full flex items-center justify-between gap-1 border border-border hover:border-border-hover focus-within:border-text-primary pl-1.5 pr-1 py-1.5 transition-colors">
                  <span className="text-[12px] font-medium text-text-primary whitespace-nowrap" aria-hidden="true">
                    {pair.units[0]} ⇄ {pair.units[1]}
                  </span>
                  <ChevronDown className="w-3 h-3 shrink-0 text-text-light" aria-hidden="true" />
                  <select
                    value={pair.id}
                    onChange={(e) => pickPair(e.target.value)}
                    aria-label="Units to convert"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  >
                    {PAIRS.map((x) => (
                      <option key={x.id} value={x.id}>{x.units[0]} ⇄ {x.units[1]}</option>
                    ))}
                  </select>
                </div>
              </div>
              {[pair].map(({ id, units }) => (
                <div key={id} role="group" aria-label={`${units[0]} or ${units[1]}`} className="col-span-2 grid grid-cols-2 gap-1 bg-white p-1.5">
                  {units.map((u) => {
                    const lit = calc.lit === u
                    return (
                      <button
                        key={u}
                        onClick={() => setUnit(u)}
                        aria-pressed={lit}
                        className={`py-1.5 px-0.5 text-[13px] font-medium border cursor-pointer whitespace-nowrap transition-colors ${
                          lit
                            ? 'bg-text-primary text-cream border-text-primary'
                            : 'bg-white text-text-muted border-border hover:text-text-primary hover:border-border-hover'
                        }`}
                      >
                        {u}
                      </button>
                    )
                  })}
                </div>
              ))}

              <button onClick={clear} className={`${opKey} col-span-2`}>C</button>
              <button onClick={back} aria-label="Delete last digit" className={`${opKey} inline-flex items-center justify-center`}>
                <Delete className="w-4 h-4" />
              </button>
              <button onClick={() => operator('÷')} className={opKey} aria-label="Divide">÷</button>

              {['7', '8', '9'].map((d) => <button key={d} onClick={() => digit(d)} className={key}>{d}</button>)}
              <button onClick={() => operator('×')} className={opKey} aria-label="Multiply">×</button>

              {['4', '5', '6'].map((d) => <button key={d} onClick={() => digit(d)} className={key}>{d}</button>)}
              <button onClick={() => operator('−')} className={opKey} aria-label="Subtract">−</button>

              {['1', '2', '3'].map((d) => <button key={d} onClick={() => digit(d)} className={key}>{d}</button>)}
              <button onClick={() => operator('+')} className={opKey} aria-label="Add">+</button>

              <button onClick={() => digit('0')} className={`${key} col-span-2`}>0</button>
              <button onClick={dot} className={key} aria-label="Decimal point">.</button>
              <button
                onClick={equals}
                aria-label="Equals"
                className="py-3.5 text-[15px] font-medium bg-text-primary text-cream border-none cursor-pointer hover:bg-accent-hover transition-colors"
              >
                =
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {bubble && !open && (
        <button
          ref={fabRef}
          onClick={() => setOpen(true)}
          aria-label="Open calculator"
          title="Calculator"
          className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-[80] w-12 h-12 rounded-full bg-text-primary text-cream border-none cursor-pointer shadow-lg inline-flex items-center justify-center hover:bg-accent-hover transition-colors"
        >
          <Calculator className="w-5 h-5" />
        </button>
      )}
    </>,
    document.body
  )
}
