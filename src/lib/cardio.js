// Cardio energy cost, shared by the Cardio calculator and the TDEE page's
// "burn more" box so both always quote the same minutes.
//
// Everything here is NET — calories above what you'd burn sitting still. Your
// resting burn is already in your TDEE, so counting gross calories would
// double-count it and flatter cardio by 15-30%.
//
// Where each number comes from:
//   Walking, running, cycling — the ACSM metabolic equations, which take speed,
//     incline and watts directly. Running outdoors adds 1% grade for air
//     resistance from 10.5 km/h (Jones & Doust 1996).
//   Stair climber — ACSM's cost of climbing (1.8 ml O2 per kg per metre, the
//     vertical term in both its walking and stepping equations) on a
//     StairMaster's 8-inch steps. It lands on the Compendium's 9.3 MET "stair
//     treadmill, general" at about 79 steps/min, so the two agree.
//   Rowing — Concept2's monitor formula, with their bodyweight adjustment.
//   Heart rate — Keytel et al. 2005, for any activity.
//   Everything else — MET values from the 2024 Adult Compendium of Physical
//     Activities (Herrmann et al.); a MET there is gross, so one MET (rest)
//     comes off.

const ML_O2_PER_MET = 3.5
const KCAL_PER_L_O2 = 5
const KGM_PER_WATT = 6.12 // kg·m/min per watt, for the cycling equation
const CLIMB_ML_O2_PER_KG_M = 1.8 // ACSM: oxygen per kg for each metre climbed
const KG_PER_LB = 0.453592
const KJ_PER_KCAL = 4.184

export const kmhToMs = (kmh) => kmh / 3.6
export const kmhToMph = (kmh) => kmh / 1.609344
export const mphToKmh = (mph) => mph * 1.609344

// What a person burns sitting still, per minute: one MET.
const restingKcalPerMin = (kg) => (ML_O2_PER_MET * kg * KCAL_PER_L_O2) / 1000

// Net VO2 (ml/kg/min) above rest. Speed in m/min, grade as a fraction.
const walkNetVO2 = (s, g) => 0.1 * s + CLIMB_ML_O2_PER_KG_M * s * g
const runNetVO2 = (s, g) => 0.2 * s + 0.9 * s * g
// The leg-cycling equation's extra 3.5 is the cost of pedalling with no load,
// which is real work above rest, so it stays.
const bikeNetVO2 = (watts, kg) => (1.8 * watts * KGM_PER_WATT) / kg + ML_O2_PER_MET

// Outdoors, air resistance starts to cost something a treadmill doesn't from
// about 10.5 km/h; 1% grade covers it from there to 18 km/h.
export const OUTDOOR_RUN_FROM_KMH = 10.5

// A stair climber's level is its speed, not a resistance — your bodyweight is
// the load. The cost is the climb itself: 1.8 ml O2 per kg per metre of rise.
const stairNetVO2 = (spm, stepM) => CLIMB_ML_O2_PER_KG_M * stepM * spm

// Concept2's monitor: kcal/h = 4 × 0.8604 × watts + 300, i.e. ~25% efficiency
// at the handle plus a 175 lb rower's cost of moving on the slide and resting.
// Their calorie calculator swaps that 300 for 1.714 kcal/h per lb of
// bodyweight. Gross, so the resting burn comes off afterwards.
const rowGrossKcalPerMin = (watts, kg) => (4 * 0.8604 * watts + 1.714 * (kg / KG_PER_LB)) / 60

// The monitor's split (seconds per 500 m) and its watts are the same number:
// watts = 2.80 / (seconds per metre)³.
export const splitToWatts = (secPer500) => 2.8 / Math.pow(secPer500 / 500, 3)
export const wattsToSplit = (watts) => 500 * Math.cbrt(2.8 / watts)

// `kind` picks the inputs an activity takes:
//   speed  — speed + incline (ACSM). Speed limits keep each equation inside
//            the range it was built for (walking 50-100 m/min, running above
//            ~130 m/min, with some overlap for brisk walkers and slow joggers).
//   watts  — power on the console (ACSM cycling)
//   row    — rower watts, or a split that converts to them (Concept2)
//   steps  — StairMaster level or steps/min. StepMill and Gauntlet both run
//            26-162 steps/min across levels 1-20 on 8-inch steps; the levels
//            are taken as evenly spaced across that range.
//   level  — one of the Compendium entries
//   stroke — a swimming stroke, then one of its Compendium entries
export const CARDIO_ACTIVITIES = [
  { id: 'walk', label: 'Walking', kind: 'speed', speedKmh: { min: 2.5, max: 7, default: 5.5 }, grade: { max: 15, default: 0 } },
  { id: 'run', label: 'Running', kind: 'speed', speedKmh: { min: 6, max: 20, default: 9 }, grade: { max: 10, default: 0 } },
  { id: 'bike', label: 'Stationary bike', kind: 'watts', watts: { min: 25, max: 400, default: 100 } },
  { id: 'row', label: 'Rowing machine', kind: 'row', watts: { min: 30, max: 500, default: 100 } },
  { id: 'elliptical', label: 'Elliptical', kind: 'level', levels: [
    { label: 'Moderate', sub: 'can talk in sentences', met: 5.0 },
    { label: 'Vigorous', sub: 'a few words at a time', met: 9.0 },
  ] },
  { id: 'stairs', label: 'Stair climber', kind: 'steps', stepM: 0.2032, level: { min: 1, max: 20, default: 6 }, spm: { min: 26, max: 162 } },
  { id: 'swim', label: 'Swimming laps', kind: 'stroke', strokes: [
    { id: 'free', label: 'Freestyle', levels: [
      { label: 'Easy', sub: 'slow, steady laps', met: 5.8 },
      { label: 'Hard', sub: 'fast, vigorous', met: 9.8 },
    ] },
    { id: 'back', label: 'Backstroke', levels: [
      { label: 'Easy', sub: 'recreational', met: 4.8 },
      { label: 'Hard', sub: 'training pace', met: 9.5 },
    ] },
    { id: 'breast', label: 'Breaststroke', levels: [
      { label: 'Easy', sub: 'recreational', met: 5.3 },
      { label: 'Hard', sub: 'training pace', met: 10.3 },
    ] },
    { id: 'fly', label: 'Butterfly', levels: [
      { label: 'General', sub: 'any pace', met: 13.8 },
    ] },
  ] },
  { id: 'rope', label: 'Jump rope', kind: 'level', levels: [
    { label: 'Slow', sub: 'under 100 skips/min', met: 8.3 },
    { label: 'Moderate', sub: '100–120 skips/min', met: 11.8 },
    { label: 'Fast', sub: '120–160 skips/min', met: 12.3 },
  ] },
]

export const activityById = Object.fromEntries(CARDIO_ACTIVITIES.map(a => [a.id, a]))

const stairs = activityById.stairs
export const stairLevelToSpm = (level) =>
  stairs.spm.min + ((level - stairs.level.min) * (stairs.spm.max - stairs.spm.min)) / (stairs.level.max - stairs.level.min)
export const stairSpmToLevel = (spm) =>
  stairs.level.min + ((spm - stairs.spm.min) * (stairs.level.max - stairs.level.min)) / (stairs.spm.max - stairs.spm.min)

export const strokeById = (a, id) => a.strokes.find(s => s.id === id) ?? a.strokes[0]

// Net calories per minute for one activity setting.
//   speed:  { speedKmh, gradePct, outdoors }
//   watts:  { watts }
//   row:    { watts }
//   steps:  { spm }, or { level } — the machine level, read as steps/min
//   level:  { level } — index into the activity's levels
//   stroke: { stroke, level } — a stroke id, then an index into its levels
export function netKcalPerMin(activityId, params, weightKg) {
  const a = activityById[activityId]
  if (a.kind === 'row') return rowGrossKcalPerMin(params.watts, weightKg) - restingKcalPerMin(weightKg)
  let netVO2
  if (a.kind === 'speed') {
    const s = (params.speedKmh * 1000) / 60
    let g = (params.gradePct || 0) / 100
    if (activityId === 'run' && params.outdoors && params.speedKmh >= OUTDOOR_RUN_FROM_KMH) g += 0.01
    netVO2 = activityId === 'run' ? runNetVO2(s, g) : walkNetVO2(s, g)
  } else if (a.kind === 'watts') {
    netVO2 = bikeNetVO2(params.watts, weightKg)
  } else if (a.kind === 'steps') {
    netVO2 = stairNetVO2(params.spm ?? stairLevelToSpm(params.level), a.stepM)
  } else {
    const levels = a.kind === 'stroke' ? strokeById(a, params.stroke).levels : a.levels
    netVO2 = (levels[params.level ?? 0].met - 1) * ML_O2_PER_MET
  }
  return (netVO2 * weightKg * KCAL_PER_L_O2) / 1000
}

// Heart rate, for any activity: Keytel et al. 2005, the version without a
// VO2max, one equation per sex. It predicts gross kJ/min and was built on
// steady exercise, so it only takes heart rates in a working range.
export const HR_BOUNDS = { min: 90, max: 190 }

export function netKcalPerMinFromHR({ hr, weightKg, age, sex }) {
  const kj = sex === 'female'
    ? -20.4022 + 0.4472 * hr - 0.1263 * weightKg + 0.074 * age
    : -55.0969 + 0.6309 * hr + 0.1988 * weightKg + 0.2017 * age
  return kj / KJ_PER_KCAL - restingKcalPerMin(weightKg)
}

// Minutes as people read them: "45 min" under an hour, "1:25 hr" from there.
export function durationParts(minutes) {
  const m = Math.round(minutes)
  if (m < 60) return { value: String(m), unit: 'min' }
  return { value: `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`, unit: 'hr' }
}

export const formatDuration = (minutes) => {
  const d = durationParts(minutes)
  return `${d.value} ${d.unit}`
}

// ---- Cardio in a split ----------------------------------------------------------
//
// A cardio row in a split says what to do and how much of it, per session:
//
//   cardio: { activity: 'walk', params: { speedKmh: 5, gradePct: 10 }, target: { by: 'minutes', value: 20 } }
//
// `params` are metric, in the shape netKcalPerMin takes — except that a stair
// climber keeps its machine LEVEL, since that's what people set. `target.by` is
// 'minutes' or 'kcal'; the other number is worked out from bodyweight wherever
// that's known. The generator's planner also stamps `plan: 'lifting' | 'rest'`
// on the rows it writes, so planning again replaces exactly those.

// The movement a split row names for each activity: the cardio entries in
// movements.js, so the picker, the logger and an imported text all agree.
const MOVEMENT_FOR = {
  walk: 'Walking', run: 'Running', bike: 'Cycling', row: 'Rowing',
  elliptical: 'Elliptical', stairs: 'Stair Climber', swim: 'Swimming', rope: 'Jump Rope',
}
const ACTIVITY_FOR = Object.fromEntries([
  ...Object.entries(MOVEMENT_FOR).map(([id, name]) => [name.toLowerCase(), id]),
  ['incline walk', 'walk'],
])

export const activityForMovement = (name) => ACTIVITY_FOR[(name || '').trim().toLowerCase()] || null

// Walking uphill is its own entry ("Incline Walk"), so the name follows the incline.
export function movementForCardio(activity, params = {}) {
  if (activity === 'walk' && Number(params.gradePct) > 0) return 'Incline Walk'
  return MOVEMENT_FOR[activity] || null
}

// Where a new row starts: the calculator's typical setting for the activity.
export function defaultCardioParams(activity, name = '') {
  const a = activityById[activity]
  if (!a) return {}
  switch (a.kind) {
    case 'speed':
      if (activity === 'run') return { speedKmh: a.speedKmh.default, gradePct: 0, outdoors: false }
      return /incline/i.test(name) ? { speedKmh: 5, gradePct: 10 } : { speedKmh: a.speedKmh.default, gradePct: 0 }
    case 'watts':
    case 'row': return { watts: a.watts.default }
    case 'steps': return { level: a.level.default }
    case 'stroke': return { stroke: a.strokes[0].id, level: 0 }
    default: return { level: 0 }
  }
}

export const DEFAULT_CARDIO_TARGET = { by: 'minutes', value: 20 }

// A row's prescription: its own, or the defaults its movement implies, so a
// cardio row added before rows carried one still reads (and edits) as one.
// Null for a cardio movement no activity covers.
export function cardioOf(row) {
  if (row?.cardio?.activity && activityById[row.cardio.activity]) return row.cardio
  const activity = activityForMovement(row?.name)
  if (!activity) return null
  return { activity, params: defaultCardioParams(activity, row.name), target: { ...(row?.cardio?.target || DEFAULT_CARDIO_TARGET) } }
}

// The same row re-pointed at another movement: the activity follows the name
// and its settings start over (a stair level means nothing on a rower), while
// how much to do stays. Null when the new movement has no activity.
export function retargetCardio(prev, name) {
  const activity = activityForMovement(name)
  if (!activity) return null
  if (prev?.activity === activity) return prev
  return {
    activity,
    params: defaultCardioParams(activity, name),
    target: { ...(prev?.target || DEFAULT_CARDIO_TARGET) },
    ...(prev?.plan ? { plan: prev.plan } : {}),
  }
}

// Net calories a minute for a prescription at this bodyweight; null when
// either is unknown.
export function cardioRate(c, weightKg) {
  if (!c?.activity || !activityById[c.activity] || !(weightKg > 0)) return null
  const rate = netKcalPerMin(c.activity, c.params || {}, weightKg)
  return Number.isFinite(rate) && rate > 0 ? rate : null
}

// One session's minutes and net calories — the one the target names, and the
// other worked out from bodyweight (null without it).
export function sessionMinutes(c, weightKg) {
  const v = Number(c?.target?.value)
  if (!(v > 0)) return null
  if (c.target.by !== 'kcal') return v
  const rate = cardioRate(c, weightKg)
  return rate ? v / rate : null
}

export function sessionKcal(c, weightKg) {
  const v = Number(c?.target?.value)
  if (!(v > 0)) return null
  if (c.target.by === 'kcal') return v
  const rate = cardioRate(c, weightKg)
  return rate ? v * rate : null
}

const isImperial = (unit) => unit === 'lbs' || unit === 'imperial'
const trimNum = (n) => String(Math.round(Number(n) * 10) / 10)
// Estimates are planning numbers, so calories go to the nearest 5.
const roundKcal = (k) => Math.round(k / 5) * 5

// The machine settings as they'd be written down: "5 km/h, 10% incline",
// "100 W", "level 8", "freestyle, hard". Speed in the unit's own system.
export function cardioSettingsText(c, unit = 'kg') {
  const a = activityById[c?.activity]
  if (!a) return ''
  const p = c.params || {}
  switch (a.kind) {
    case 'speed': {
      const bits = []
      if (Number(p.speedKmh) > 0) bits.push(isImperial(unit) ? `${trimNum(kmhToMph(p.speedKmh))} mph` : `${trimNum(p.speedKmh)} km/h`)
      if (Number(p.gradePct) > 0) bits.push(`${trimNum(p.gradePct)}% incline`)
      if (p.outdoors) bits.push('outdoors')
      return bits.join(', ')
    }
    case 'watts':
    case 'row': return Number(p.watts) > 0 ? `${Math.round(p.watts)} W` : ''
    case 'steps': return p.level != null && p.level !== '' ? `level ${trimNum(p.level)}` : Number(p.spm) > 0 ? `${Math.round(p.spm)} steps/min` : ''
    case 'stroke': {
      const s = strokeById(a, p.stroke)
      const l = s.levels[p.level ?? 0] || s.levels[0]
      return s.levels.length > 1 ? `${s.label.toLowerCase()}, ${l.label.toLowerCase()}` : s.label.toLowerCase()
    }
    default: return (a.levels[p.level ?? 0] || a.levels[0]).label.toLowerCase()
  }
}

// "20 min" or "250 cal".
export const cardioTargetText = (t) => `${trimNum(t.value)} ${t.by === 'kcal' ? 'cal' : 'min'}`

// The half the target doesn't name: "about 180 cal" for a time, "about 23 min"
// for calories. Empty without a bodyweight to work it out from.
export function cardioCounterpartText(c, weightKg) {
  if (c?.target?.by === 'kcal') {
    const m = sessionMinutes(c, weightKg)
    return m ? `about ${Math.round(m)} min` : ''
  }
  const k = sessionKcal(c, weightKg)
  return k ? `about ${roundKcal(k)} cal` : ''
}

// "20 min · 5 km/h, 10% incline · about 180 cal"
export function cardioLabel(c, unit, weightKg) {
  if (!c?.target) return ''
  return [cardioTargetText(c.target), cardioSettingsText(c, unit), cardioCounterpartText(c, weightKg)].filter(Boolean).join(' · ')
}

// ---- Cardio in the log ----------------------------------------------------------
//
// A logged cardio entry ("set") is minutes and distance, plus optional machine
// settings in the session's own units — the same blank-is-'' rule as every
// other logged field:
//
//   speed   km/h with kg, mph with lbs (speed activities)
//   incline %                          (speed activities)
//   watts                              (bike, rower)
//   level   machine level 1–20 on a stair climber; an index into the levels
//           on elliptical / jump rope / swimming
//   stroke  swimming stroke id
//   hr      average heart rate, any activity
//
// At finish each entry is stamped with `kcal` (net, whole) and `kcalKg`, the
// bodyweight it was worked out with, so editing the session months later
// recomputes at the weight you were then, not now.

export const LOGGED_SETTING_FIELDS = ['speed', 'incline', 'watts', 'level', 'stroke', 'hr']
export const speedUnitFor = (unit) => (isImperial(unit) ? 'mph' : 'km/h')

const blank = (v) => v === '' || v == null
const KM_PER_MI = 1.609344

// The activity behind a logged cardio exercise: the split's, else its name's.
export function loggedActivity(ex) {
  if (ex?.cardio?.activity && activityById[ex.cardio.activity]) return ex.cardio.activity
  return activityForMovement(ex?.name)
}

// A split prescription as a logged entry's settings, in `unit`.
export function loggedSettingsFromPlan(c, unit = 'kg') {
  const a = activityById[c?.activity]
  if (!a) return null
  const p = c.params || {}
  const out = {}
  if (a.kind === 'speed') {
    if (Number(p.speedKmh) > 0) out.speed = Math.round((isImperial(unit) ? kmhToMph(p.speedKmh) : Number(p.speedKmh)) * 10) / 10
    if (Number(p.gradePct) > 0) out.incline = Number(p.gradePct)
  } else if (a.kind === 'watts' || a.kind === 'row') {
    if (Number(p.watts) > 0) out.watts = Number(p.watts)
  } else if (a.kind === 'steps') {
    if (!blank(p.level)) out.level = Number(p.level)
  } else if (a.kind === 'stroke') {
    out.stroke = strokeById(a, p.stroke).id
    out.level = Number(p.level) || 0
  } else if (a.kind === 'level') {
    out.level = Number(p.level) || 0
  }
  return Object.keys(out).length ? out : null
}

// The settings of the last logged entry of this movement that had any,
// converted to `unit`. `sessions` newest first.
export function lastLoggedSettings(sessions, name, unit = 'kg') {
  const key = (name || '').trim().toLowerCase()
  if (!key) return null
  for (const s of sessions || []) {
    for (const ex of s.exercises || []) {
      if (ex.kind !== 'cardio' || (ex.name || '').trim().toLowerCase() !== key) continue
      for (let i = (ex.sets || []).length - 1; i >= 0; i--) {
        const set = ex.sets[i]
        const out = {}
        for (const f of LOGGED_SETTING_FIELDS) if (f !== 'hr' && !blank(set[f])) out[f] = set[f]
        if (!Object.keys(out).length) continue
        if (out.speed != null && isImperial(s.unit) !== isImperial(unit)) {
          const kmh = isImperial(s.unit) ? mphToKmh(Number(out.speed)) : Number(out.speed)
          out.speed = Math.round((isImperial(unit) ? kmhToMph(kmh) : kmh) * 10) / 10
        }
        return out
      }
    }
  }
  return null
}

// The speed an entry was done at, in km/h: typed, else worked out from its
// distance and minutes. Null when neither says.
export function loggedSpeedKmh(set, unit = 'kg', suggestion = null) {
  const typed = blank(set.speed) ? suggestion?.speed : set.speed
  if (Number(typed) > 0) return isImperial(unit) ? mphToKmh(Number(typed)) : Number(typed)
  const min = Number(set.duration)
  const dist = Number(set.distance)
  if (!(min > 0) || !(dist > 0)) return null
  return ((isImperial(unit) ? dist * KM_PER_MI : dist) * 60) / min
}

// Net calories for one logged entry, or null when it can't be told. Blank
// settings fall back to `suggestion` (the split's or last time's). A heart rate
// wins when age and sex are known (Keytel); otherwise the machine settings.
// Walking at 8 km/h or more is jogging, so it takes the running equation.
export function loggedKcal(set, activity, { weightKg, unit = 'kg', age = null, sex = null, suggestion = null } = {}) {
  const min = Number(set?.duration)
  if (!(min > 0) || !(weightKg > 0)) return null
  const val = (f) => (blank(set[f]) ? suggestion?.[f] : set[f])
  const hr = Number(set.hr)
  if (hr >= HR_BOUNDS.min && hr <= HR_BOUNDS.max && age > 0 && (sex === 'male' || sex === 'female')) {
    const rate = netKcalPerMinFromHR({ hr, weightKg, age, sex })
    if (rate >= 1) return Math.round(rate * min)
  }
  const a = activityById[activity]
  if (!a) return null
  let id = activity
  let params
  if (a.kind === 'speed') {
    const kmh = loggedSpeedKmh(set, unit, suggestion)
    if (!(kmh > 0) || kmh > 30) return null
    const grade = Math.min(40, Math.max(0, Number(val('incline')) || 0))
    if (id === 'walk' && kmh >= 8) id = 'run'
    params = { speedKmh: kmh, gradePct: grade }
  } else if (a.kind === 'watts' || a.kind === 'row') {
    const w = Number(val('watts'))
    if (!(w > 0) || w > 1000) return null
    params = { watts: w }
  } else if (a.kind === 'steps') {
    const lvl = Number(val('level'))
    if (!(lvl >= a.level.min && lvl <= a.level.max)) return null
    params = { level: lvl }
  } else if (a.kind === 'stroke') {
    const s = strokeById(a, val('stroke'))
    params = { stroke: s.id, level: Math.min(s.levels.length - 1, Math.max(0, Number(val('level')) || 0)) }
  } else {
    params = { level: Math.min(a.levels.length - 1, Math.max(0, Number(val('level')) || 0)) }
  }
  const rate = netKcalPerMin(id, params, weightKg)
  return Number.isFinite(rate) && rate > 0 ? Math.round(rate * min) : null
}

// An entry as it's saved: blank settings take the suggestion they were shown
// with, a blank distance is worked out from speed × time, and `kcal` is stamped
// (or dropped when it can't be told). Entries with no minutes are left alone.
export function finalizeLoggedEntry(set, activity, opts = {}) {
  if (!(Number(set?.duration) > 0)) return set
  const { suggestion = null } = opts
  const out = { ...set }
  for (const f of LOGGED_SETTING_FIELDS) {
    if (f !== 'hr' && blank(out[f]) && !blank(suggestion?.[f])) out[f] = suggestion[f]
  }
  // Chip activities with nothing picked were counted at the easiest option;
  // the record says so.
  const kind = activityById[activity]?.kind
  if (kind === 'stroke' && blank(out.stroke)) out.stroke = activityById[activity].strokes[0].id
  if ((kind === 'stroke' || kind === 'level') && blank(out.level)) out.level = 0
  if (blank(out.distance) && activityById[activity]?.kind === 'speed' && Number(out.speed) > 0) {
    out.distance = Math.round(((Number(out.speed) * Number(out.duration)) / 60) * 100) / 100
  }
  const weightKg = Number(set.kcalKg) > 0 ? Number(set.kcalKg) : opts.weightKg
  const kcal = loggedKcal(out, activity, { ...opts, weightKg, suggestion: null })
  if (kcal != null) {
    out.kcal = kcal
    out.kcalKg = Math.round(weightKg * 10) / 10
  } else {
    delete out.kcal
    delete out.kcalKg
  }
  return out
}

// "5 km/h · 10% incline · level 8 · 140 bpm" for one saved entry.
export function loggedSettingsText(set, activity, unit = 'kg') {
  const a = activityById[activity]
  const bits = []
  if (!blank(set.speed)) bits.push(`${trimNum(set.speed)} ${speedUnitFor(unit)}`)
  if (Number(set.incline) > 0) bits.push(`${trimNum(set.incline)}% incline`)
  if (!blank(set.watts)) bits.push(`${Math.round(set.watts)} W`)
  if (!blank(set.level) && a) {
    if (a.kind === 'steps') bits.push(`level ${trimNum(set.level)}`)
    else if (a.kind === 'stroke') {
      const s = strokeById(a, set.stroke)
      const l = s.levels[Number(set.level)] || s.levels[0]
      bits.push(s.levels.length > 1 ? `${s.label.toLowerCase()}, ${l.label.toLowerCase()}` : s.label.toLowerCase())
    } else if (a.kind === 'level') bits.push((a.levels[Number(set.level)] || a.levels[0]).label.toLowerCase())
  }
  if (!blank(set.hr)) bits.push(`${Math.round(set.hr)} bpm`)
  return bits.join(' · ')
}

// Steps. Flat walking's net cost per metre doesn't depend on speed (the ACSM
// walking equation is 0.1 ml O2 per kg per metre), so a step costs that times
// the step's length. Step length from height is the standard pedometer rule of
// thumb (0.415 × height for men, 0.413 for women).
const WALK_NET_KCAL_PER_KG_PER_M = (0.1 * KCAL_PER_L_O2) / 1000

export const stepLengthM = (heightCm, sex) => (heightCm / 100) * (sex === 'female' ? 0.413 : 0.415)

export const netKcalPerStep = (weightKg, heightCm, sex) =>
  WALK_NET_KCAL_PER_KG_PER_M * weightKg * stepLengthM(heightCm, sex)

// Ready-made settings for the TDEE page's box: one easy-to-picture option per
// common machine or habit, all moderate and low-fatigue enough to stack on
// top of lifting.
export const CARDIO_PRESETS = [
  { id: 'brisk-walk', label: 'Brisk walk', activity: 'walk', params: { speedKmh: 5.5, gradePct: 0 } },
  { id: 'incline-walk', label: 'Incline walk', activity: 'walk', params: { speedKmh: 5, gradePct: 10 } },
  { id: 'easy-run', label: 'Easy run', activity: 'run', params: { speedKmh: 8, gradePct: 0 } },
  { id: 'bike', label: 'Stationary bike', activity: 'bike', params: { watts: 100 } },
]
