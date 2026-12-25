import NumberWheel from './NumberWheel'
import { activityById, strokeById, speedUnitFor, kmhToMph } from '../lib/cardio'

// The optional machine settings under one logged cardio entry, and the calories
// they work out to. Every field can stay blank: what the split (or last time)
// set shows in grey, and is taken up when the entry gets its minutes.
//
//   activity    lib/cardio activity id, or null for a movement it doesn't know
//               (then only heart rate is asked)
//   set         the entry
//   suggestion  grey values, in the entry's shape (lib/cardio loggedSettingsFromPlan)
//   onField     (field, value) for the number fields
//   onPatch     (patch) for the chips
//   kcal        this entry's net calories, or null
//
// Compact: it sits under a row on a 320px phone and wraps.

const inputCls = 'rounded-xl w-12 min-w-0 bg-white border border-border px-1 py-1 text-center text-text-primary text-[12px] outline-none focus:border-text-primary transition-colors'
const tagCls = 'text-[11px] uppercase tracking-wider text-text-light'
const blank = (v) => v === '' || v == null

function Chip({ active, suggested, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full px-1.5 py-0.5 text-[11px] font-medium border cursor-pointer leading-tight ${
        active
          ? 'bg-text-primary text-cream border-text-primary'
          : suggested
            ? 'bg-white text-text-muted border-dashed border-text-light'
            : 'bg-white text-text-light border-border hover:border-border-hover'
      }`}
    >
      {children}
    </button>
  )
}

// The wheel across the activity's own speed limits, in the unit the entry is
// logged in.
function speedWheel(a, mph) {
  const shown = (kmh) => (mph ? kmhToMph(kmh) : kmh)
  return {
    min: Math.ceil(shown(a.speedKmh.min) * 10) / 10,
    max: Math.floor(shown(a.speedKmh.max) * 10) / 10,
    step: 0.1,
    suffix: mph ? ' mph' : ' km/h',
    start: Math.round(shown(a.speedKmh.default) * 10) / 10,
  }
}

export default function CardioEntrySettings({ activity, set, suggestion, unit, onField, onPatch, kcal, entryNo }) {
  const a = activityById[activity]
  const sug = suggestion || {}
  const ph = (f) => (blank(sug[f]) ? '—' : String(sug[f]))
  // Every setting spins on a wheel; `wheel` is its min/max/step/suffix.
  const field = (f, tag, label, wheel) => (
    <label className="flex items-center gap-1">
      <span className={tagCls}>{tag}</span>
      <NumberWheel
        {...wheel}
        value={set[f] ?? ''}
        onValueChange={(v) => onField(f, v)}
        placeholder={ph(f)}
        title={`${tag} · entry ${entryNo}`}
        aria-label={`Entry ${entryNo} ${label}`}
        className={inputCls}
      />
    </label>
  )
  // A chip row picks an index; the suggested one is dashed until chosen. With
  // no suggestion the calories assume the first (easiest), so that one is.
  const levelChips = (levels) => {
    const chosen = blank(set.level) ? null : Number(set.level)
    const suggested = blank(sug.level) ? 0 : Number(sug.level)
    return levels.map((l, i) => (
      <Chip key={l.label} active={chosen === i} suggested={chosen == null && suggested === i} onClick={() => onPatch({ level: chosen === i ? '' : i })}>
        {l.label}
      </Chip>
    ))
  }

  let settings = null
  if (a?.kind === 'speed') {
    settings = (
      <>
        {field('speed', speedUnitFor(unit), `speed in ${speedUnitFor(unit)}`, speedWheel(a, speedUnitFor(unit) === 'mph'))}
        {field('incline', 'Incline %', 'incline percent', { min: 0, max: a.grade.max, step: 0.5, suffix: '%' })}
      </>
    )
  } else if (a?.kind === 'watts' || a?.kind === 'row') {
    settings = field('watts', 'Watts', 'watts', { min: a.watts.min, max: a.watts.max, step: 5, suffix: ' W', start: a.watts.default })
  } else if (a?.kind === 'steps') {
    settings = field('level', 'Level', 'machine level', { min: a.level.min, max: a.level.max, start: a.level.default })
  } else if (a?.kind === 'level' && a.levels.length > 1) {
    settings = <div className="flex flex-wrap gap-1">{levelChips(a.levels)}</div>
  } else if (a?.kind === 'stroke') {
    const strokeId = blank(set.stroke) ? null : set.stroke
    const stroke = strokeById(a, strokeId ?? sug.stroke)
    settings = (
      <div className="flex flex-wrap gap-1">
        {a.strokes.map((s) => (
          <Chip
            key={s.id}
            active={strokeId === s.id}
            suggested={strokeId == null && (sug.stroke ?? a.strokes[0].id) === s.id}
            onClick={() => onPatch({ stroke: s.id, level: blank(set.level) ? '' : Math.min(Number(set.level), s.levels.length - 1) })}
          >
            {s.label}
          </Chip>
        ))}
        {stroke.levels.length > 1 && levelChips(stroke.levels)}
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {settings}
      {field('hr', 'Avg HR', 'average heart rate', { min: 60, max: 200, suffix: ' bpm', start: 130 })}
      {kcal != null && <span className="ml-auto text-[12px] text-text-secondary tabular-nums">≈ {kcal} cal</span>}
    </div>
  )
}
