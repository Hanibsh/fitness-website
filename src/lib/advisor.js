// Fatigue-management advisor — engine v3.
//
// Turns the engine's outputs (weekly volume, recovery, e1RM residuals,
// systemic strain) into at most a few concrete, targeted recommendations.
// House philosophy (per Hani): NO deloads, ever — when fatigue outruns
// recovery, trim sets from the specific exercise or muscle driving it and
// keep training everything else. Pure function over session history, same as
// the rest of the engine.

import exercisesDb from '../data/exercises.json'
import { withAliases } from '../data/exerciseAliases'
import { effectiveWeeklyVolume, muscleRecovery, personalizedModel, primaryMusclesFor } from './engine'
import { activeBlock } from './blocks'
import { muscleForExercise } from './dashboard'
import { exerciseIdForName, currentExerciseName } from './exerciseLibrary'
import { layoffContext, reasonLabel } from './dayLog'
import { openInjuries, injuryRisk, injuryWeight, riskTier, injuryTitle, daysSinceCheckin, daysSinceRehab } from './injuries'
import {
  SFR_RANK, ADVISOR_MIN_SESSIONS, ADVISOR_BLOCK_SLACK,
  ADVISOR_UNDERRECOVERED_MIN, ADVISOR_UNDERRECOVERED_WINDOW,
  ADVISOR_REGRESSION_STREAK, ADVISOR_REGRESSION_EPS,
  ADVISOR_LAYOFF_MIN_DAYS, ADVISOR_LAYOFF_RETURN_WINDOW_DAYS, ADVISOR_MAX_RECS,
  ADVISOR_INJURY_MIN_EXERCISES, ADVISOR_INJURY_STALE_DAYS, ADVISOR_REHAB_STALE_DAYS,
  ADVISOR_FAILURE_PER_SESSION, ADVISOR_FAILURE_MIN_SETS,
} from './engineConfig'

const DAY = 86400000
const DB_BY_ID = withAliases(new Map((exercisesDb.exercises || []).map((e) => [e.id, e])))
const dbFor = (ex) => {
  const id = ex.exerciseId || exerciseIdForName(ex.name)
  return id ? DB_BY_ID.get(id) : null
}

// The distinct resistance exercises logged in the last `days`, each with its
// DB entry (null for custom) and the engine muscles it primarily trains.
function recentExercises(sessions, days, now) {
  const cutoff = now - days * DAY
  const seen = new Map() // lower-cased name -> { name, db, muscles:Set }
  for (const s of sessions) {
    if (s.date < cutoff) continue
    for (const ex of s.exercises || []) {
      if (ex.kind === 'cardio') continue
      const name = currentExerciseName(ex)
      const key = name.toLowerCase()
      if (!seen.has(key)) seen.set(key, { name, db: dbFor(ex), muscles: primaryMusclesFor(ex) })
    }
  }
  return [...seen.values()]
}

// Working sets logged at 0 RIR in the last `days`, how many sessions they
// came from, and which exercises took the most. A unilateral set counts once,
// when either limb went to failure. Unlogged RIR is never assumed to be 0.
function failureSets(sessions, days, now) {
  const cutoff = now - days * DAY
  let sets = 0
  let sessionCount = 0
  const byExercise = new Map()
  for (const s of sessions) {
    if (s.date < cutoff) continue
    sessionCount++
    for (const ex of s.exercises || []) {
      if (ex.kind === 'cardio') continue
      for (const set of ex.sets || []) {
        if (set.type === 'warmup') continue
        const rirs = set.left ? [set.left?.rir, set.right?.rir] : [set.rir]
        if (!rirs.some((r) => r !== '' && r != null && Number(r) === 0)) continue
        sets++
        const name = ex.name.trim()
        byExercise.set(name, (byExercise.get(name) || 0) + 1)
      }
    }
  }
  const top = [...byExercise.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name)
  return { sets, sessions: sessionCount, top }
}

// Up to ADVISOR_MAX_RECS recommendations, worst first:
//   { id, severity: 'red'|'amber'|'green', title, detail }
// Empty array when there isn't enough history yet.
export function adviseTraining(sessions, { blocks = [], annotations = [], injuries = [], now = Date.now() } = {}) {
  if (!sessions || sessions.length < ADVISOR_MIN_SESSIONS) return []
  const model = personalizedModel(sessions)
  const volume = effectiveWeeklyVolume(sessions, { days: 7, now })
  const recovery = muscleRecovery(sessions, { now })
  const focus = new Set(activeBlock(blocks)?.focusMuscles || [])
  const week = recentExercises(sessions, 7, now)
  const fortnight = recentExercises(sessions, 14, now)
  const recs = []

  // R0 — layoff: still mid-break, or your latest session followed a gap of
  // ADVISOR_LAYOFF_MIN_DAYS+. Not a fatigue-management case (nothing to trim),
  // just context: ease back in and expect a temporary strength dip — normal,
  // and it comes back fast. Annotations (if any) explain why, in your words.
  const layoff = layoffContext(sessions, annotations, { now })
  const reasonSuffix = (reasons) => (reasons.length ? ` (${reasons.map(reasonLabel).join(', ').toLowerCase()})` : '')
  if (layoff && layoff.sinceLatest >= ADVISOR_LAYOFF_MIN_DAYS) {
    recs.push({
      id: 'layoff-ongoing',
      severity: 'amber',
      title: `${layoff.sinceLatest} days since your last session${reasonSuffix(layoff.ongoingReasons)}`,
      detail:
        `No rush — when you're ready to jump back in, go a bit lighter than your last numbers and let RIR guide you back up. ` +
        `A layoff this long usually costs a little strength at first, but it comes back fast.`,
    })
  } else if (
    layoff &&
    layoff.gapBeforeLatest != null &&
    layoff.gapBeforeLatest >= ADVISOR_LAYOFF_MIN_DAYS &&
    layoff.sinceLatest <= ADVISOR_LAYOFF_RETURN_WINDOW_DAYS
  ) {
    recs.push({
      id: 'layoff-returned',
      severity: 'amber',
      title: `Back after ${layoff.gapBeforeLatest} days off${reasonSuffix(layoff.priorReasons)}`,
      detail:
        `Ease into this first week back — go a bit lighter than before and let RIR guide you up rather than chasing your old numbers immediately. ` +
        `Strength dips after a layoff like this are normal and bounce back quickly.`,
    })
  }

  // R1 — past the point where sets stop paying for their recovery cost: trim the
  // worst stimulus-to-fatigue exercise feeding that muscle. NB this is an
  // EFFICIENCY call, not a "junk volume" one — Pelland et al. found no inverted-U,
  // so these sets aren't harmful, they're just a poor trade. Specialization-block
  // focus muscles get slack (pushing them is the point of the block).
  const overMuscles = new Set()
  for (const v of volume) {
    const ceiling = v.landmarks.high * (focus.has(v.muscle) ? ADVISOR_BLOCK_SLACK : 1)
    if (v.sets <= ceiling) continue
    overMuscles.add(v.muscle)
    const candidates = week.filter((e) => e.muscles.has(v.muscle) && e.db)
    // Worst SFR first; break ties toward the more fatiguing movement.
    candidates.sort((a, b) => (SFR_RANK[a.db.sfr] || 2) - (SFR_RANK[b.db.sfr] || 2) || b.db.fatigueScore - a.db.fatigueScore)
    const cut = candidates[0]
    const excess = Math.max(1, Math.ceil(v.sets - v.landmarks.high))
    recs.push({
      id: `over-${v.muscle}`,
      severity: 'amber',
      title: `${v.muscle} volume is past the efficient range`,
      detail:
        `${v.sets} effective sets this week vs ~${v.landmarks.high}, where each extra set starts costing far more fatigue than it returns. ` +
        `Not wasted — just a poor trade. ` +
        (cut
          ? `If you want that recovery back, trim ~${excess}, starting with ${cut.name} (the week's worst stimulus-to-fatigue ratio for ${v.muscle.toLowerCase()}).`
          : `If you want that recovery back, trim ~${excess} sets from your ${v.muscle.toLowerCase()} work.`),
    })
  }

  // R2 — chronically trained under-recovered: space it out or trim its most
  // fatiguing driver.
  const chronicMuscles = new Set()
  for (const [muscle, flags] of Object.entries(model.workedLow)) {
    const window = flags.slice(-ADVISOR_UNDERRECOVERED_WINDOW)
    const hits = window.filter(Boolean).length
    if (window.length < ADVISOR_UNDERRECOVERED_MIN || hits < ADVISOR_UNDERRECOVERED_MIN) continue
    chronicMuscles.add(muscle)
    const candidates = fortnight.filter((e) => e.muscles.has(muscle) && e.db)
    candidates.sort((a, b) => b.db.fatigueScore - a.db.fatigueScore)
    const driver = candidates[0]
    recs.push({
      id: `under-recovered-${muscle}`,
      severity: 'amber',
      title: `${muscle} keeps getting trained before it recovers`,
      detail:
        `Under the ready line in ${hits} of its last ${window.length} sessions. ` +
        `Give it one more day between hits${driver ? `, or trim a set from ${driver.name} (its most fatiguing driver)` : ''}.`,
    })
  }

  // R3 — performance regression where fatigue is the likely culprit: e1RM
  // below trend several sessions running AND the lift's muscles run hot.
  // Exactly the targeted per-exercise trim the app is built around.
  for (const [slot, p] of Object.entries(model.perf)) {
    if (p.residuals.length < ADVISOR_REGRESSION_STREAK) continue
    const recent = p.residuals.slice(-ADVISOR_REGRESSION_STREAK)
    if (!recent.every((r) => r < ADVISOR_REGRESSION_EPS)) continue
    const db = p.key.startsWith('name:') ? null : DB_BY_ID.get(p.key)
    const muscles = db ? primaryMusclesFor({ exerciseId: p.key, name: p.name }) : new Set([muscleForExercise(p.name)].filter(Boolean))
    const hot = [...muscles].find((m) => overMuscles.has(m) || chronicMuscles.has(m))
    if (!hot) continue // could be sleep/technique — stay quiet rather than guess
    // Each type has its own trend, so name which one slipped if the lift has both.
    const type = p.laterality ? ` (${p.laterality})` : ''
    recs.push({
      id: `regression-${slot}`,
      severity: 'red',
      title: `${p.name}${type} is trending down`,
      detail:
        `Estimated 1RM has been below trend ${ADVISOR_REGRESSION_STREAK} sessions running while ${hot} runs hot. ` +
        `Cut a set from ${p.name} specifically and see if the trend turns — everything else trains on as planned.`,
    })
  }

  // R4 — whole-body strain high while lifts slip: shave the costliest movers.
  if (recovery.systemic.level === 'high') {
    // Counted per lift: both types of one lift slipping is still one lift.
    const slipping = new Set(
      Object.values(model.perf)
        .filter((p) => p.residuals.length && p.residuals[p.residuals.length - 1] < 0)
        .map((p) => p.key)
    )
    if (slipping.size >= 2) {
      const costly = week
        .filter((e) => e.db)
        .sort(
          (a, b) =>
            b.db.fatigueScore * (b.db.axialLoading ? 1.3 : 1) - a.db.fatigueScore * (a.db.axialLoading ? 1.3 : 1)
        )
        .slice(0, 2)
        .map((e) => e.name)
      recs.push({
        id: 'systemic',
        severity: 'red',
        title: 'Whole-body strain is high and lifts are slipping',
        detail:
          `Systemic strain is at ${recovery.systemic.pct}% with several lifts under trend. ` +
          (costly.length
            ? `Shave one set off ${costly.join(' and ')} this week — the most systemically costly work — and keep the rest as planned.`
            : 'Shave a set off your heaviest compound lifts this week and keep the rest as planned.'),
      })
    }
  }

  // R5 — an open injury you keep training straight through. Not a fatigue case,
  // and the app deliberately doesn't stop you: the generator only down-ranks
  // what loads an injury, so anything already in your split stays loggable. That
  // makes saying it out loud the only check that exists.
  //
  // Names the specific movements rather than the area, because "careful with
  // your shoulder" is advice nobody can act on and "these three are the ones" is.
  for (const injury of openInjuries(injuries)) {
    const weight = injuryWeight(injury)
    if (weight <= 0) continue
    const loading = week
      .filter((e) => e.db)
      .map((e) => ({ name: e.name, risk: injuryRisk(e.db, injury) }))
      .filter((e) => riskTier(e.risk) === 'high')
      .sort((a, b) => b.risk - a.risk)
    const title = injuryTitle(injury)

    if (loading.length >= ADVISOR_INJURY_MIN_EXERCISES) {
      recs.push({
        id: `injury-loading-${injury.id}`,
        severity: 'red',
        title: `You’re still training into your ${title.toLowerCase()}`,
        detail:
          `${loading.slice(0, 3).map((e) => e.name).join(', ')} all load it hard, and you logged ${loading.length === 1 ? 'it' : 'them'} this week. ` +
          `Swap the worst one for something that doesn’t, or mark it as fine on the injury if it genuinely doesn’t bother you.`,
      })
      continue
    }

    // Rehab that started and then stopped. Deliberately only for someone who
    // logged some: telling a person who never started that they've lapsed is
    // inventing a commitment they never made.
    const rehabGap = daysSinceRehab(injury)
    if (rehabGap != null && rehabGap >= ADVISOR_REHAB_STALE_DAYS) {
      recs.push({
        id: `injury-rehab-${injury.id}`,
        severity: 'amber',
        title: `No rehab logged for your ${title.toLowerCase()} in ${rehabGap} days`,
        detail:
          `You were logging it, then stopped ${rehabGap} days ago. Whatever you were doing was the ` +
          `part that changes the outcome — the pain chart only reports on it.`,
      })
      continue
    }

    // Gone quiet. An injury nobody has rated in weeks is either healed and
    // still penalising your programming, or being ignored — both worth a nudge,
    // and both fixed by the same 10-second action.
    const since = daysSinceCheckin(injury)
    if (since == null || since >= ADVISOR_INJURY_STALE_DAYS) {
      recs.push({
        id: `injury-stale-${injury.id}`,
        severity: 'amber',
        title: `How’s the ${title.toLowerCase()}?`,
        detail:
          (since == null
            ? 'You haven’t rated it since you started tracking it. '
            : `Nothing logged for ${since} days. `) +
          'It’s still steering your exercise picks — rate it, or mark it resolved if it’s done.',
      })
    }
  }

  // R6 — failure as a habit rather than a finisher. The app's rule is to avoid
  // failure: it builds about the same muscle as 1–2 RIR and costs noticeably
  // more recovery. A finisher or two a session is fine; more than that, week
  // after week, is fatigue bought for nothing. Reads the RIR you LOGGED, so it
  // works with or without a split.
  const failure = failureSets(sessions, 7, now)
  if (
    failure.sessions > 0 &&
    failure.sets >= ADVISOR_FAILURE_MIN_SETS &&
    failure.sets > failure.sessions * ADVISOR_FAILURE_PER_SESSION
  ) {
    const perSession = Math.round((failure.sets / failure.sessions) * 10) / 10
    recs.push({
      id: 'failure-habit',
      severity: 'amber',
      title: `${failure.sets} sets to failure this week`,
      detail:
        `That’s about ${perSession} a session, mostly on ${failure.top.slice(0, 2).join(' and ')}. ` +
        `Failure builds about the same muscle as stopping 1–2 reps short, but costs noticeably more recovery. ` +
        `Keep it to one or two finishing sets a session, on isolations or machines, and leave a rep or two in the tank on the rest.`,
    })
  }

  if (!recs.length) {
    const lastResiduals = Object.values(model.perf).map((p) => p.residuals[p.residuals.length - 1])
    const trendingUp = lastResiduals.length > 0 && lastResiduals.filter((r) => r >= 0).length >= lastResiduals.length / 2
    return [
      {
        id: 'all-clear',
        severity: 'green',
        title: 'All systems go',
        detail: `Volume is in range and recovery is keeping up${trendingUp ? ' — and your lifts are trending up' : ''}. Keep doing what you're doing.`,
      },
    ]
  }

  const rank = { red: 0, amber: 1, green: 2 }
  return recs.sort((a, b) => rank[a.severity] - rank[b.severity]).slice(0, ADVISOR_MAX_RECS)
}
