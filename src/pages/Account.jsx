import { useState, useEffect, useRef } from 'react'
import Toggle from '../components/Toggle'
import { motion } from 'framer-motion'
import { Link, useLocation } from 'react-router-dom'
import { ArrowLeftRight, ChevronRight, LogOut } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { fetchProfile, saveProfile } from '../lib/profile'
import { validateNickname, nicknameError, NICKNAME_MAX, mayBeLeon } from '../lib/nickname'
import {
  GOALS, EXPERIENCE_LEVELS, EQUIPMENT_PRESETS, HEIGHT_BOUNDS, AGE_BOUNDS, cleanFocus,
  WRIST_BOUNDS, ANKLE_BOUNDS, BODY_FAT_BOUNDS, STEPS_BOUNDS, DIETS, MAX_TRAINING_YEARS,
} from '../lib/profileFields'
import { nearestBodyFatLabel } from '../lib/bodyFat'
import BodyFatChart from '../components/BodyFatChart'
import { convertMassText, convertLengthText } from '../lib/units'
import { trainingYearsFromStart } from '../lib/profilePrefill'
import FocusPicker from '../components/FocusPicker'
import DashboardSettings from '../components/DashboardSettings'
import ToolsSettings from '../components/ToolsSettings'
import ThemePicker from '../components/ThemePicker'
import ProfileSection from '../components/ProfileSection'
import UnitHelp from '../components/UnitHelp'
import ToolSwitch, { SexSwitch } from '../components/ToolSwitch'
import { REST_TIMER_ON } from '../lib/choices'
import { useStoredState } from '../lib/useStoredState'
import { logBodyFatThisWeek } from '../lib/useWeeklyLog'
import NumberWheel from '../components/NumberWheel'
import BodyweightWheel from '../components/BodyweightWheel'
import StepsField from '../components/StepsField'
import HeightField from '../components/HeightField'
import { useCoachAccess } from '../lib/useClientsState'
import { useMyCoach } from '../lib/useMyCoach'
import AuthModal from '../components/AuthModal'
import SwitchAccountModal from '../components/SwitchAccountModal'
import CoachSection from '../components/CoachSection'
import SaveButton from '../components/SaveButton'
import HoldToDelete from '../components/HoldToDelete'
import { useBlockSlide } from '../lib/swipeLayers'
import BackButton from '../components/BackButton'
import VersionHistory from '../components/VersionHistory'
import { STAGE, VERSION } from '../lib/version'

const NOW_YEAR = new Date().getFullYear()
const MIN_BIRTH_YEAR = NOW_YEAR - AGE_BOUNDS.max
const MAX_BIRTH_YEAR = NOW_YEAR - AGE_BOUNDS.min
const MIN_START_YEAR = NOW_YEAR - MAX_TRAINING_YEARS


// Whether an optional field's typed value is unusable: blank is fine, anything
// else has to be a number within the bounds.
const outOfBounds = (v, b) => v !== '' && !(Number.isFinite(Number(v)) && Number(v) >= b.min && Number(v) <= b.max)

const UNIT_OPTIONS = [{ value: 'kg', label: 'Metric (kg/cm)' }, { value: 'lbs', label: 'Imperial (lbs/in)' }]

export default function Account() {
  const { user, profile, nickname: savedNickname, signOut, deleteAccount, setNickname: setAuthNickname, refreshProfile } = useAuth()
  const { isCoach, underOwner } = useCoachAccess()
  const [deleteError, setDeleteError] = useState('')
  async function removeAccount() {
    setDeleteError('')
    try {
      await deleteAccount()
    } catch {
      setDeleteError("Couldn't delete your account. Check your connection and try again.")
    }
  }
  // The coach this account is linked to, if any (null for nearly everyone).
  const { coach, stopCoaching } = useMyCoach()
  const [loading, setLoading] = useState(true)
  const [authOpen, setAuthOpen] = useState(false)
  const [switchOpen, setSwitchOpen] = useState(false)
  const [versionsOpen, setVersionsOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  // Changed since it was loaded or saved: the slide back is off until it's saved.
  const [unsaved, setUnsaved] = useState(false)
  useBlockSlide(unsaved)
  const [error, setError] = useState('')
  // Whether the profile row failed to load. Saving is blocked while it's true:
  // this form posts every field at once, so saving from a form that fell back to
  // blank defaults would overwrite the real row with nulls — silently wiping the
  // nickname, sex, bodyweight and training answers.
  const [loadFailed, setLoadFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  // About you
  const [nickname, setNickname] = useState('')
  const [sex, setSex] = useState('')
  const [birthYear, setBirthYear] = useState('')
  const [unit, setUnit] = useState('kg')
  const [bodyweight, setBodyweight] = useState('')
  const [height, setHeight] = useState('')
  const [bodyFat, setBodyFat] = useState('')
  // The body fat as last loaded or saved, so only a changed one is logged.
  const savedBodyFat = useRef(null)
  const [wrist, setWrist] = useState('')
  const [ankle, setAnkle] = useState('')
  const [showBfChart, setShowBfChart] = useState(false)

  // Activity & diet
  const [dailySteps, setDailySteps] = useState('')
  const [diet, setDiet] = useState('')

  // Your training
  const [goal, setGoal] = useState('')
  const [experience, setExperience] = useState('')
  const [trainingStart, setTrainingStart] = useState('')
  const [equipment, setEquipment] = useState('')
  const [focusMuscles, setFocusMuscles] = useState([])

  // Preferences
  const [shareData, setShareData] = useState(false)
  const [coachingStatus, setCoachingStatus] = useState('none')

  // Device-local, and saved the instant it changes — unlike everything else on
  // this page, which waits for Save. Whether you time your rests is a property
  // of how you train rather than of your account, so it lives on the device
  // next to the unit picker and the theme, and works logged out.
  const [restTimerOn, setRestTimerOn] = useStoredState(REST_TIMER_ON, true)

  // The dashboard's and the Tools page's links arrive with
  // #dashboard / #tools — both pickers live in the "Dashboard & tools" section.
  // The router doesn't scroll to a hash by itself, and the section only exists
  // once loading ends.
  const location = useLocation()
  const linkedAnchor = ['#dashboard', '#tools'].includes(location.hash) ? location.hash.slice(1) : null
  const linkedSection = linkedAnchor ? 'customize' : null

  // Which sections are open (components/ProfileSection.jsx). All start closed;
  // such a link opens its own.
  const [openSections, setOpenSections] = useState(() => new Set(linkedSection ? [linkedSection] : []))
  const openSection = (id) => setOpenSections((prev) => (prev.has(id) ? prev : new Set(prev).add(id)))
  const sec = (id) => ({
    open: openSections.has(id),
    onToggle: () => setOpenSections((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    }),
  })

  useEffect(() => {
    if (!linkedSection || (user && loading)) return
    openSection(linkedSection)
    // The picker renders on the next paint, once its section is open.
    requestAnimationFrame(() => document.getElementById(linkedAnchor)?.scrollIntoView({ block: 'start' }))
  }, [linkedSection, linkedAnchor, loading, user])

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (!user) { setLoading(false); return }
      try {
        const p = await fetchProfile(user.id)
        if (cancelled) return
        setLoadFailed(false)
        if (p) {
          setNickname(p.display_name || '')
          setSex(p.sex || '')
          setBirthYear(p.birth_year != null ? String(p.birth_year) : '')
          setUnit(p.unit || 'kg')
          setBodyweight(p.bodyweight != null ? String(p.bodyweight) : '')
          setHeight(p.height != null ? String(p.height) : '')
          setBodyFat(p.body_fat != null ? String(p.body_fat) : '')
          savedBodyFat.current = p.body_fat != null ? Number(p.body_fat) : null
          setWrist(p.wrist != null ? String(p.wrist) : '')
          setAnkle(p.ankle != null ? String(p.ankle) : '')
          setDailySteps(p.daily_steps != null ? String(p.daily_steps) : '')
          setDiet(p.diet || '')
          setGoal(p.goal || '')
          setExperience(p.experience_level || '')
          setTrainingStart(p.training_start_year != null ? String(p.training_start_year) : '')
          setEquipment(p.equipment || '')
          setFocusMuscles(cleanFocus(p.focus_muscles))
          setShareData(!!p.share_data)
          setCoachingStatus(p.coaching_status || 'none')
        }
      } catch (e) {
        // Keep the defaults on screen, but remember that they're placeholders
        // rather than the account's real answers (see `loadFailed`).
        if (!cancelled) setLoadFailed(true)
        console.warn('Profile load failed:', e?.message || e)
      }
      if (!cancelled) setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [user, reloadKey])

  function edited() {
    if (saved) setSaved(false)
    setUnsaved(true)
  }

  // Every number on this page is stored in the system the unit implies (kg + cm,
  // or lbs + inches), so switching unit converts them rather than relabelling
  // them — otherwise a saved 80 kg would quietly turn into 80 lbs.
  function switchUnit(next) {
    if (next === unit) return
    const toImperial = next === 'lbs'
    const length = (v) => convertLengthText(v, toImperial)
    setBodyweight((v) => convertMassText(v, toImperial))
    setHeight(length)
    setWrist(length)
    setAnkle(length)
    setUnit(next)
  }

  async function save() {
    setError('')
    setSaved(false)
    if (loadFailed) {
      setError("Your profile couldn't be loaded, so saving is off — otherwise this would overwrite it with blanks. Try loading it again.")
      return
    }
    // One saved before a rule existed stays, or nothing else here would save.
    const same = nickname === savedNickname
    const nick = same ? { ok: true, value: nickname } : validateNickname(nickname, { owner: mayBeLeon(profile) })
    if (!nick.ok) { openSection('about'); setError(nick.error); return }
    if (birthYear !== '') {
      const y = Number(birthYear)
      if (!Number.isInteger(y) || y < MIN_BIRTH_YEAR || y > MAX_BIRTH_YEAR) {
        openSection('about'); setError(`Birth year should be between ${MIN_BIRTH_YEAR} and ${MAX_BIRTH_YEAR}.`); return
      }
    }
    if (height !== '') {
      const h = Number(height), b = HEIGHT_BOUNDS[unit] || HEIGHT_BOUNDS.kg
      if (!Number.isFinite(h) || h < b.min || h > b.max) {
        openSection('about'); setError(`Height should be between ${b.min} and ${b.max} ${b.label}.`); return
      }
    }
    if (outOfBounds(bodyFat, BODY_FAT_BOUNDS)) {
      openSection('about'); setError(`Body fat should be between ${BODY_FAT_BOUNDS.min} and ${BODY_FAT_BOUNDS.max}%.`); return
    }
    for (const [label, v, bounds] of [['Wrist', wrist, WRIST_BOUNDS], ['Ankle', ankle, ANKLE_BOUNDS]]) {
      const b = bounds[unit] || bounds.kg
      if (outOfBounds(v, b)) { openSection('about'); setError(`${label} should be between ${b.min} and ${b.max} ${b.label}.`); return }
    }
    if (outOfBounds(dailySteps, STEPS_BOUNDS)) {
      openSection('about'); setError(`Daily steps should be between ${STEPS_BOUNDS.min} and ${STEPS_BOUNDS.max.toLocaleString()}.`); return
    }
    if (trainingStart !== '') {
      const y = Number(trainingStart)
      if (!Number.isInteger(y) || y < MIN_START_YEAR || y > NOW_YEAR) {
        openSection('training'); setError(`The year you started training should be between ${MIN_START_YEAR} and ${NOW_YEAR}.`); return
      }
      if (birthYear !== '' && y < Number(birthYear)) {
        openSection('training'); setError('The year you started training is before your birth year.'); return
      }
    }
    setSaving(true)
    try {
      await saveProfile(user.id, {
        display_name: nick.value || null,
        sex: sex || null,
        birth_year: birthYear === '' ? null : Number(birthYear),
        unit,
        bodyweight: bodyweight === '' ? null : Number(bodyweight),
        height: height === '' ? null : Number(height),
        body_fat: bodyFat === '' ? null : Number(bodyFat),
        wrist: wrist === '' ? null : Number(wrist),
        ankle: ankle === '' ? null : Number(ankle),
        daily_steps: dailySteps === '' ? null : Number(dailySteps),
        diet: diet || null,
        goal: goal || null,
        experience_level: experience || null,
        training_start_year: trainingStart === '' ? null : Number(trainingStart),
        equipment: equipment || null,
        focus_muscles: focusMuscles.length ? focusMuscles : null,
        share_data: shareData,
      })
      setNickname(nick.value)
      setAuthNickname(nick.value)
      setSaved(true)
      setUnsaved(false)
      // A changed body fat is this week's measurement too — it joins the
      // Progress charts (lib/useWeeklyLog.js).
      const fat = bodyFat === '' ? null : Number(bodyFat)
      if (fat != null && fat !== savedBodyFat.current) logBodyFatThisWeek(user.id, fat).catch(() => {})
      savedBodyFat.current = fat
      // Re-read the shared profile so the anatomy map's sex default and the
      // calculators' prefill pick up this save without a reload.
      refreshProfile()
    } catch (err) {
      const problem = nicknameError(err)
      if (problem) openSection('about')
      setError(problem || 'Could not save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  // One of the goals: two rows on a phone, so separate buttons rather than a
  // gliding switch.
  const choice = (active, onClick, label) => (
    <button
      key={label}
      type="button"
      onClick={() => { onClick(); edited() }}
      className={`rounded-box px-2 py-3 text-[13px] font-medium border cursor-pointer transition-colors text-center leading-tight ${
        active ? 'bg-text-primary text-cream border-text-primary' : 'bg-white text-text-muted border-border hover:border-border-hover'
      }`}
    >
      {label}
    </button>
  )

  // Shown beside "Started training" — also blank while a year is half-typed.
  const startYears = trainingYearsFromStart(trainingStart)

  const labelCls = 'text-[11px] text-text-muted uppercase tracking-wider block mb-2'
  const inputCls = 'rounded-xl w-full bg-cream border border-border px-4 py-3 text-text-primary text-[13px] outline-none focus:border-text-primary transition-colors'

  const subHeadCls = 'font-heading text-base font-medium text-text-primary mb-1'
  const anchorStyle = { scrollMarginTop: 'calc(5rem + env(safe-area-inset-top, 0px))' }

  // Rendered in both branches below: signed out these live on this device only.
  // The dashboard's and Tools page's links land on #dashboard /
  // #tools inside it.
  const customizeSection = (
    <ProfileSection id="customize" title="Dashboard & tools" {...sec('customize')}>
      <div className="space-y-8">
        <div id="dashboard" style={anchorStyle}>
          <h3 className={`${subHeadCls} mb-2`}>Dashboard</h3>
          <DashboardSettings />
        </div>
        <div id="tools" className="border-t border-border pt-8" style={anchorStyle}>
          <h3 className={`${subHeadCls} mb-2`}>Tools</h3>
          <ToolsSettings />
        </div>
      </div>
    </ProfileSection>
  )

  // Theme, rest timer and the version. All work signed out, so both branches;
  // the first two follow the account when signed in.
  const settingsSection = (
    <ProfileSection id="settings" title="Settings" {...sec('settings')}>
      <div className="space-y-8">
        <div>
          <h3 className={`${subHeadCls} mb-4`}>Appearance</h3>
          <ThemePicker />
        </div>
        <div className="border-t border-border pt-8">
          <h3 className={`${subHeadCls} mb-4`}>Rest timer</h3>
          <label className="flex items-start gap-3 cursor-pointer">
            <Toggle checked={restTimerOn} onChange={(e) => setRestTimerOn(e.target.checked)} />
            <span className="text-[13px] text-text-secondary leading-relaxed">
              <span className="font-medium text-text-primary">Show the rest timer while I log.</span>{' '}
              Counts the time since your last set.
            </span>
          </label>
        </div>
        <button
          type="button"
          onClick={() => setVersionsOpen(true)}
          className="w-full flex items-center justify-between gap-3 border-0 border-t border-solid border-border pt-6 pb-1 bg-transparent cursor-pointer text-left"
        >
          <span className="font-heading text-base font-medium text-text-primary">Version {VERSION} {STAGE}</span>
          <span className="flex items-center gap-1 text-[13px] text-text-muted shrink-0">
            What&apos;s new <ChevronRight className="w-4 h-4" />
          </span>
        </button>
        {versionsOpen && <VersionHistory onClose={() => setVersionsOpen(false)} />}
      </div>
    </ProfileSection>
  )

  // Only for a linked client. Signed out it only ever shows the dev sample.
  const coachSection = coach && <CoachSection coach={coach} onStop={stopCoaching} sectionProps={sec('coach')} />

  return (
    <div className="pt-28 pb-24 px-6">
      <div className="max-w-2xl mx-auto">
        <BackButton />

        <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="font-heading text-4xl font-medium text-text-primary mb-3">Your profile</h1>

          {!user ? (
            <>
              <div className="flex items-center gap-3 mt-6 mb-10">
                <button
                  type="button"
                  onClick={() => setAuthOpen(true)}
                  className="rounded-full shrink-0 bg-text-primary text-cream font-medium px-6 py-3 border-none cursor-pointer text-[14px] hover:bg-accent-hover transition-colors"
                >
                  Log in
                </button>
                <span className="text-text-muted text-[15px]">to see your profile.</span>
              </div>
              <div className="space-y-3">
                {coachSection}
                {customizeSection}
                {settingsSection}
              </div>
            </>
          ) : loading ? (
            <p className="text-text-muted text-[13px] mt-6">Loading…</p>
          ) : (
            <>
              {(coach || coachingStatus === 'client') && (
                <span className="rounded-full inline-block text-[11px] font-medium text-cream bg-text-primary px-2 py-0.5">Coaching client</span>
              )}
              <div className="space-y-3 mt-5">
                {/* ---- Coach (linked clients only) ---------------------------------- */}
                {coachSection}

                {/* ---- About you: basics, body, daily life ------------------------ */}
                <ProfileSection id="about" title="About you" {...sec('about')}>
                  <div className="space-y-8">
                    <div className="space-y-7">
                      <div>
                        <label className={labelCls}>Nickname</label>
                        <input
                          type="text"
                          value={nickname}
                          maxLength={NICKNAME_MAX}
                          onChange={(e) => { setNickname(e.target.value); edited() }}
                          placeholder="What should we call you?"
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className={labelCls}>Sex</label>
                        <SexSwitch clearable value={sex} onChange={(v) => { setSex(v); edited() }} />
                      </div>

                      <div>
                        <label className={labelCls}>Birth year</label>
                        <NumberWheel
                          min={MIN_BIRTH_YEAR} max={MAX_BIRTH_YEAR} title="Birth year" aria-label="Birth year"
                          value={birthYear}
                          onValueChange={(v) => { setBirthYear(v); edited() }}
                          placeholder="1998"
                          className={`${inputCls} max-w-[140px]`}
                        />
                      </div>

                      <div>
                        <label className="text-[11px] text-text-muted uppercase tracking-wider mb-2 flex items-center gap-1.5">Preferred unit <UnitHelp /></label>
                        <ToolSwitch options={UNIT_OPTIONS} value={unit} onChange={(v) => { switchUnit(v); edited() }} label="Preferred unit" />
                      </div>
                    </div>

                    <div className="border-t border-border pt-8">
                      <h3 className={`${subHeadCls} mb-6`}>Body</h3>
                      <div className="space-y-7">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className={labelCls}>Bodyweight ({unit})</label>
                            <BodyweightWheel
                              imperial={unit === 'lbs'}
                              value={bodyweight}
                              onValueChange={(v) => { setBodyweight(v); edited() }}
                              placeholder={unit === 'kg' ? '80' : '176'}
                              className={inputCls}
                            />
                          </div>
                          <div>
                            <label className={labelCls}>Height ({unit === 'lbs' ? 'ft / in' : 'cm'})</label>
                            <HeightField
                              imperial={unit === 'lbs'}
                              value={height}
                              onValueChange={(v) => { setHeight(v); edited() }}
                              className={inputCls}
                            />
                          </div>
                        </div>

                        <div>
                          <label className={labelCls}>Body fat (%)</label>
                          <div className="flex items-center gap-3">
                            <NumberWheel
                              min={BODY_FAT_BOUNDS.min} max={BODY_FAT_BOUNDS.max} suffix="%" title="Body fat" aria-label="Body fat percent"
                              value={bodyFat}
                              onValueChange={(v) => { setBodyFat(v); edited() }}
                              placeholder={sex === 'female' ? '24' : '20'}
                              className={`${inputCls} max-w-[140px]`}
                            />
                            {bodyFat !== '' && !outOfBounds(bodyFat, BODY_FAT_BOUNDS) && (
                              <span className="text-[13px] text-text-muted">≈ {nearestBodyFatLabel(sex || 'male', Number(bodyFat))}</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowBfChart((v) => !v)}
                            aria-expanded={showBfChart}
                            className="mt-2 text-[12px] text-text-muted underline underline-offset-2 hover:text-text-primary bg-transparent border-none p-0 cursor-pointer"
                          >
                            {showBfChart ? 'Hide the chart' : 'Not sure? See the chart'}
                          </button>
                          {showBfChart && (
                            <BodyFatChart sex={sex} className="mt-3" />
                          )}
                        </div>

                        <div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label className={labelCls}>Wrist ({(WRIST_BOUNDS[unit] || WRIST_BOUNDS.kg).label})</label>
                              <NumberWheel
                                min={(WRIST_BOUNDS[unit] || WRIST_BOUNDS.kg).min} max={(WRIST_BOUNDS[unit] || WRIST_BOUNDS.kg).max} step={0.1}
                                suffix={` ${(WRIST_BOUNDS[unit] || WRIST_BOUNDS.kg).label}`} title="Wrist" aria-label="Wrist"
                                value={wrist}
                                onValueChange={(v) => { setWrist(v); edited() }}
                                placeholder={unit === 'kg' ? '17' : '6.7'}
                                className={inputCls}
                              />
                            </div>
                            <div>
                              <label className={labelCls}>Ankle ({(ANKLE_BOUNDS[unit] || ANKLE_BOUNDS.kg).label})</label>
                              <NumberWheel
                                min={(ANKLE_BOUNDS[unit] || ANKLE_BOUNDS.kg).min} max={(ANKLE_BOUNDS[unit] || ANKLE_BOUNDS.kg).max} step={0.1}
                                suffix={` ${(ANKLE_BOUNDS[unit] || ANKLE_BOUNDS.kg).label}`} title="Ankle" aria-label="Ankle"
                                value={ankle}
                                onValueChange={(v) => { setAnkle(v); edited() }}
                                placeholder={unit === 'kg' ? '22' : '8.7'}
                                className={inputCls}
                              />
                            </div>
                          </div>
                          <p className="text-[11px] text-text-light mt-1.5 leading-relaxed">
                            Wrist just past the bony bump, ankle at its narrowest.
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="border-t border-border pt-8">
                      <h3 className={`${subHeadCls} mb-6`}>Daily life</h3>
                      <div className="space-y-7">
                        <div>
                          <label className={labelCls}>Daily steps</label>
                          <StepsField
                            value={dailySteps}
                            onValueChange={(v) => { setDailySteps(v); edited() }}
                            className={`${inputCls} max-w-[140px]`}
                          />
                          <p className="text-[11px] text-text-light mt-1.5">Your usual day — check your phone or watch.</p>
                        </div>

                        <div>
                          <label className={labelCls}>Diet</label>
                          <ToolSwitch clearable options={DIETS} value={diet} onChange={(v) => { setDiet(v); edited() }} label="Diet" />
                        </div>
                      </div>
                    </div>
                  </div>
                </ProfileSection>

                {/* ---- Your training ----------------------------------------------- */}
                <ProfileSection id="training" title="Training" {...sec('training')}>
                  <div className="space-y-7">
                    <div>
                      <label className={labelCls}>Primary goal</label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {GOALS.map((g) => choice(goal === g.value, () => setGoal(goal === g.value ? '' : g.value), g.label))}
                      </div>
                    </div>

                    <div>
                      <label className={labelCls}>Training age</label>
                      <ToolSwitch snug clearable options={EXPERIENCE_LEVELS} value={experience} onChange={(v) => { setExperience(v); edited() }} label="Training age" />
                    </div>

                    <div>
                      <label className={labelCls}>Started training</label>
                      <div className="flex items-center gap-3">
                        <NumberWheel
                          min={MIN_START_YEAR} max={NOW_YEAR} title="Started training" aria-label="Year you started training"
                          value={trainingStart}
                          onValueChange={(v) => { setTrainingStart(v); edited() }}
                          placeholder={String(NOW_YEAR - 3)}
                          className={`${inputCls} max-w-[140px]`}
                        />
                        {startYears != null && (
                          <span className="text-[13px] text-text-muted">{startYears === 0 ? 'This year' : `${startYears} year${startYears === 1 ? '' : 's'}`}</span>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className={labelCls}>Equipment</label>
                      <ToolSwitch clearable options={EQUIPMENT_PRESETS} value={equipment} onChange={(v) => { setEquipment(v); edited() }} label="Equipment" />
                    </div>

                    <div>
                      <label className={labelCls}>Muscles to bring up</label>
                      <FocusPicker value={focusMuscles} onChange={(next) => { setFocusMuscles(next); edited() }} />
                    </div>
                  </div>
                </ProfileSection>

                {/* ---- Dashboard & tools, Settings --------------------------------- */}
                {customizeSection}
                {settingsSection}

                {/* ---- Privacy ----------------------------------------------------- */}
                <ProfileSection id="privacy" title="Privacy & account" {...sec('privacy')}>
                  <div>
                    <p className={labelCls}>Email</p>
                    <p className="text-[14px] text-text-primary break-words mb-6">{user.email}</p>
                    {/* Who sees what — a linked coach reads everything, the community only what's posted. */}
                    <ul className="space-y-1.5 m-0 p-0 list-none mb-5 text-[13px] text-text-secondary leading-relaxed">
                      <li>
                        {coach
                          ? coach.by_owner === false
                            ? <><span className="font-medium text-text-primary">You, {coach.coach_name}</span> (your coach) and Leon, who runs the app, see your data.</>
                            : <><span className="font-medium text-text-primary">You and {coach.coach_name}</span> (your coach) see your data.</>
                          : <><span className="font-medium text-text-primary">Only you</span> see your data.</>}
                      </li>
                      {coach && <li>In the community, others see only what you post, under your nickname.</li>}
                      <li>Never sold, never used for ads, never shared with other apps.</li>
                    </ul>
                    <label className="flex items-start gap-3 cursor-pointer">
                      <Toggle checked={shareData} onChange={(e) => { setShareData(e.target.checked); edited() }} />
                      <span className="text-[13px] text-text-secondary leading-relaxed">
                        <span className="font-medium text-text-primary">Help improve the strength standards.</span>{' '}
                        Share my lifts, bodyweight and sex — <span className="font-medium text-text-primary">anonymously</span>, no name or email.
                      </span>
                    </label>
                    <Link to="/privacy" className="inline-block mt-5 text-[13px] font-medium text-text-secondary hover:text-text-primary no-underline transition-colors">
                      Full privacy policy →
                    </Link>

                    {/* Not for a coach — deleting it would cut off every client. */}
                    {underOwner && (
                      <p className="border-t border-border mt-6 pt-6 text-[13px] text-text-muted leading-relaxed">
                        To delete your account, ask Leon to remove your coach access first.
                      </p>
                    )}
                    {!isCoach && (
                      <div className="border-t border-border mt-6 pt-6">
                        <p className="text-[13px] font-medium text-text-primary mb-1">Delete account</p>
                        <p className="text-[13px] text-text-muted leading-relaxed mb-4">
                          Removes your account and all its data for good. Can't be undone.
                        </p>
                        <HoldToDelete label="Hold to delete account" onConfirm={removeAccount} />
                        {deleteError && <p className="text-[13px] text-red-600 mt-3">{deleteError}</p>}
                      </div>
                    )}
                  </div>
                </ProfileSection>
              </div>

              {loadFailed && (
                <div className="rounded-card mt-8 border border-border bg-white p-4">
                  <p className="text-[13px] text-text-primary font-medium">We couldn't load your profile.</p>
                  <p className="text-[13px] text-text-muted mt-1 leading-relaxed">
                    Saving is off until it loads. Nothing has been lost.
                  </p>
                  <button
                    onClick={() => { setLoading(true); setReloadKey((k) => k + 1) }}
                    className="rounded-full mt-3 text-[13px] text-text-primary bg-white border border-border hover:border-border-hover px-4 py-2 cursor-pointer transition-colors"
                  >
                    Try again
                  </button>
                </div>
              )}

              {error && <p className="text-[13px] text-red-600 mt-6">{error}</p>}

              <div className="flex flex-wrap items-center gap-3 mt-8">
                <SaveButton onClick={save} saving={saving} saved={saved} disabled={loadFailed} />
                <div className="flex gap-3">
                  <button
                    onClick={() => setSwitchOpen(true)}
                    className="rounded-full inline-flex items-center gap-1.5 text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover px-4 py-3 cursor-pointer text-[13px] transition-colors"
                  >
                    <ArrowLeftRight className="w-4 h-4" /> Switch account
                  </button>
                  <button
                    onClick={async () => { setLeaving(true); await signOut(); setLeaving(false) }}
                    disabled={leaving}
                    className="rounded-full inline-flex items-center gap-1.5 text-text-muted hover:text-text-primary bg-white border border-border hover:border-border-hover px-4 py-3 cursor-pointer text-[13px] transition-colors disabled:opacity-50"
                  >
                    <LogOut className="w-4 h-4" /> {leaving ? 'Logging out…' : 'Log out'}
                  </button>
                </div>
              </div>
            </>
          )}
        </motion.div>
      </div>
      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}
      {switchOpen && (
        <SwitchAccountModal
          onClose={() => setSwitchOpen(false)}
          onAdd={() => { setSwitchOpen(false); setAuthOpen(true) }}
        />
      )}
    </div>
  )
}
