import GlideSwitch from './GlideSwitch'
import NumberField from './NumberField'
import NumberWheel from './NumberWheel'
import {
  CARDIO_ACTIVITIES, activityById, strokeById, kmhToMph, mphToKmh, stairLevelToSpm, wattsToSplit,
  defaultCardioParams, sessionMinutes, sessionKcal, DEFAULT_CARDIO_TARGET,
} from '../lib/cardio'

// One cardio prescription, editable: the machine's settings and how much per
// session — minutes or calories, with the other worked out from bodyweight. The
// split editor's cardio rows and the split generator's cardio planner both use
// it, so both write the same shape (lib/cardio.js).
//
//   value          { activity, params, target }
//   onChange(next) the whole next value
//   unit           'kg' | 'lbs' — speed shows in km/h or mph to match
//   weightKg       for the ≈ half; without it only the target shows
//   chooseActivity show the activity picker (the planner). A split row's
//                  activity follows its movement instead, changed by swapping.
//   label          prefixes the inputs' accessible names
//
// Compact on purpose: it sits inside a DayEditor row on a 320px phone.

const inputCls = 'rounded-xl bg-cream border border-border px-1 py-1.5 text-center text-text-primary text-[13px] outline-none focus:border-text-primary transition-colors'
const tagCls = 'text-[10px] uppercase tracking-wider text-text-light'
const round1 = (n) => Math.round(n * 10) / 10

const SWITCH_ITEM = 'px-2 py-1 text-[11px] leading-tight'
const EFFORT_ITEM = 'flex-auto min-w-0 px-1 sm:px-2 py-1 text-[11px] leading-tight'
const BY_OPTIONS = [{ value: 'minutes', label: 'Minutes' }, { value: 'kcal', label: 'Calories' }]
const PLACE_OPTIONS = [{ value: false, label: 'Treadmill' }, { value: true, label: 'Outdoors' }]
const levelOptions = ({ levels }) => levels.map((l, i) => ({ value: i, label: l.label, sub: l.sub }))

// For choices that wrap onto more rows; a single row is a GlideSwitch.
function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full px-2 py-1 text-[11px] font-medium border cursor-pointer transition-colors leading-tight ${
        active ? 'bg-text-primary text-cream border-text-primary' : 'bg-white text-text-muted border-border hover:border-border-hover'
      }`}
    >
      {children}
    </button>
  )
}

// Speed on a wheel: stored in km/h, shown in mph for lbs users. The wheel runs
// across the activity's own speed limits (the equation holds inside them).
function SpeedWheel({ stored, range, imperial, onStored, ...rest }) {
  const shown = (kmh) => (imperial ? kmhToMph(kmh) : kmh)
  const empty = stored === '' || stored == null
  return (
    <NumberWheel
      {...rest}
      min={Math.ceil(shown(range.min) * 10) / 10}
      max={Math.floor(shown(range.max) * 10) / 10}
      step={0.1}
      suffix={imperial ? ' mph' : ' km/h'}
      value={empty ? '' : String(round1(shown(Number(stored))))}
      start={round1(shown(range.default))}
      onValueChange={(v) => onStored(v === '' ? '' : imperial ? mphToKmh(Number(v)) : Number(v))}
    />
  )
}

// A whole number stored as a number, '' while empty.
function IntField({ value, onValue, ...rest }) {
  return <NumberField {...rest} decimal={false} value={value ?? ''} onValueChange={(v) => onValue(v === '' ? '' : Number(v))} />
}

export default function CardioFields({ value, onChange, unit = 'kg', weightKg = null, chooseActivity = false, label = 'Cardio' }) {
  const a = activityById[value.activity]
  const p = value.params || {}
  const t = value.target || DEFAULT_CARDIO_TARGET
  const imperial = unit === 'lbs' || unit === 'imperial'
  const setParams = (patch) => onChange({ ...value, params: { ...p, ...patch } })
  const setTarget = (patch) => onChange({ ...value, target: { ...t, ...patch } })

  // Minutes ⇄ calories keeps the session the same where bodyweight allows;
  // without one there's nothing to convert with, so it starts from a typical
  // amount instead of reading 20 minutes as 20 calories.
  function pickBy(by) {
    if (by === t.by) return
    const same = by === 'kcal' ? sessionKcal(value, weightKg) : sessionMinutes(value, weightKg)
    const next = same ? (by === 'kcal' ? Math.round(same / 5) * 5 : Math.round(same)) : by === 'kcal' ? 150 : 20
    setTarget({ by, value: next })
  }
  const other = t.by === 'kcal' ? sessionMinutes(value, weightKg) : sessionKcal(value, weightKg)

  let settings = null
  if (a?.kind === 'speed') {
    settings = (
      <>
        <div className="flex items-center gap-1.5">
          <span className={tagCls}>{imperial ? 'mph' : 'km/h'}</span>
          <SpeedWheel
            stored={p.speedKmh}
            range={a.speedKmh}
            imperial={imperial}
            onStored={(v) => setParams({ speedKmh: v })}
            title="Speed"
            aria-label={`${label} speed in ${imperial ? 'mph' : 'km/h'}`}
            className={`w-14 ${inputCls}`}
          />
        </div>
        <div className="flex items-center gap-1.5">
          <span className={tagCls}>Incline %</span>
          <NumberWheel
            min={0} max={a.grade.max} step={0.5} suffix="%" clearable={false}
            value={String(p.gradePct ?? 0)}
            onValueChange={(v) => setParams({ gradePct: Number(v) })}
            title="Incline" aria-label={`${label} incline percent`} className={`w-12 ${inputCls}`}
          />
        </div>
        {value.activity === 'run' && (
          <GlideSwitch options={PLACE_OPTIONS} value={!!p.outdoors} onChange={(outdoors) => setParams({ outdoors })} label={`${label} place`} itemClass={SWITCH_ITEM} />
        )}
      </>
    )
  } else if (a?.kind === 'watts' || a?.kind === 'row') {
    settings = (
      <div className="flex items-center gap-1.5">
        <span className={tagCls}>Watts</span>
        <NumberWheel
          min={a.watts.min} max={a.watts.max} step={5} suffix=" W" start={a.watts.default}
          value={p.watts ?? ''} onValueChange={(v) => setParams({ watts: v === '' ? '' : Number(v) })}
          title="Watts" aria-label={`${label} watts`} className={`w-14 ${inputCls}`}
        />
        {a.kind === 'row' && Number(p.watts) > 0 && (
          <span className="text-[11px] text-text-light">≈ {splitClock(wattsToSplit(Number(p.watts)))} /500 m</span>
        )}
      </div>
    )
  } else if (a?.kind === 'steps') {
    settings = (
      <div className="flex items-center gap-1.5">
        <span className={tagCls}>Level</span>
        <NumberWheel
          min={a.level.min} max={a.level.max} start={a.level.default}
          value={p.level ?? ''} onValueChange={(v) => setParams({ level: v === '' ? '' : Number(v) })}
          title="Machine level" aria-label={`${label} machine level`} className={`w-12 ${inputCls}`}
        />
        {Number(p.level) >= a.level.min && Number(p.level) <= a.level.max && (
          <span className="text-[11px] text-text-light">≈ {Math.round(stairLevelToSpm(Number(p.level)))} steps/min</span>
        )}
      </div>
    )
  } else if (a?.kind === 'stroke') {
    const stroke = strokeById(a, p.stroke)
    settings = (
      <div className="space-y-1.5 w-full">
        <div className="flex flex-wrap gap-1">
          {a.strokes.map((s) => (
            <Chip key={s.id} active={stroke.id === s.id} onClick={() => setParams({ stroke: s.id, level: Math.min(p.level ?? 0, s.levels.length - 1) })}>{s.label}</Chip>
          ))}
        </div>
        {stroke.levels.length > 1 && (
          <GlideSwitch options={levelOptions(stroke)} value={p.level ?? 0} onChange={(level) => setParams({ level })} label={`${label} effort`} itemClass={EFFORT_ITEM} className="w-max max-w-full" />
        )}
      </div>
    )
  } else if (a?.kind === 'level' && a.levels.length > 1) {
    settings = (
      <GlideSwitch options={levelOptions(a)} value={p.level ?? 0} onChange={(level) => setParams({ level })} label={`${label} effort`} itemClass={EFFORT_ITEM} className="max-w-full" />
    )
  }

  return (
    <div className="space-y-2.5">
      {chooseActivity && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {CARDIO_ACTIVITIES.map((x) => (
            <Chip key={x.id} active={value.activity === x.id} onClick={() => x.id !== value.activity && onChange({ ...value, activity: x.id, params: defaultCardioParams(x.id) })}>
              {x.label}
            </Chip>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <GlideSwitch options={BY_OPTIONS} value={t.by === 'kcal' ? 'kcal' : 'minutes'} onChange={pickBy} label={`${label} amount in`} itemClass={SWITCH_ITEM} />
        {t.by === 'kcal' ? (
          <IntField
            value={t.value}
            onValue={(v) => setTarget({ value: v })}
            aria-label={`${label} calories per session`}
            className={`w-14 ${inputCls}`}
          />
        ) : (
          <NumberWheel
            min={1} max={180} suffix=" min" start={20}
            value={t.value ?? ''} onValueChange={(v) => setTarget({ value: v === '' ? '' : Number(v) })}
            title="Minutes per session" aria-label={`${label} minutes per session`} className={`w-14 ${inputCls}`}
          />
        )}
        {other ? (
          <span className="text-[11px] text-text-light">
            ≈ {t.by === 'kcal' ? `${Math.round(other)} min` : `${Math.round(other / 5) * 5} cal`}
          </span>
        ) : null}
      </div>
      {settings && <div className="flex flex-wrap items-center gap-x-4 gap-y-2">{settings}</div>}
    </div>
  )
}

function splitClock(sec) {
  const s = Math.round(sec)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
