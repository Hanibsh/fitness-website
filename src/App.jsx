import { lazy, Suspense, useEffect, useLayoutEffect } from 'react'
import { Routes, Route, Navigate, useParams, useNavigate, useLocation, useNavigationType } from 'react-router-dom'
import Navbar from './components/Navbar'
import PullToRefresh from './components/PullToRefresh'
import SwipeBack from './components/SwipeBack'
import Home from './pages/Home'
import AuthLinkHandler from './components/AuthLinkHandler'
import InstallPrompt from './components/InstallPrompt'
import QuickCalculator from './components/QuickCalculator'
import { useChoicesSync } from './lib/choicesSync'
import { useAuth } from './lib/auth'
import { isChat, useTrackTrail } from './lib/back'
import { pendingInvite, forgetInvite, invitePath } from './lib/pendingInvite'

// Every page except the landing page is lazy-loaded so first paint doesn't
// pay for calculators and the tracker up front.
// Lazy too: it needs the exercise library, and shows only mid-workout.
const WorkoutBubble = lazy(() => import('./components/WorkoutBubble'))
const Tools = lazy(() => import('./pages/Tools'))
const Programs = lazy(() => import('./pages/Programs'))
const Contact = lazy(() => import('./pages/Contact'))
const TDEECalculator = lazy(() => import('./pages/tools/TDEECalculator'))
const CardioCalculator = lazy(() => import('./pages/tools/CardioCalculator'))
const OneRepMax = lazy(() => import('./pages/tools/OneRepMax'))
const ProteinCalculator = lazy(() => import('./pages/tools/ProteinCalculator'))
const CreatineCalculator = lazy(() => import('./pages/tools/CreatineCalculator'))
const StrengthStandards = lazy(() => import('./pages/tools/StrengthStandards'))
const CalorieDeficit = lazy(() => import('./pages/tools/CalorieDeficit'))
const FFMICalculator = lazy(() => import('./pages/tools/FFMICalculator'))
const MuscleGainPotential = lazy(() => import('./pages/tools/MuscleGainPotential'))
const WorkoutTracker = lazy(() => import('./pages/WorkoutTracker'))
const SplitLayout = lazy(() => import('./pages/SplitLayout'))
const SplitOverview = lazy(() => import('./pages/SplitOverview'))
const SplitDay = lazy(() => import('./pages/SplitDay'))
const SplitStats = lazy(() => import('./pages/SplitStats'))
const ImportSplit = lazy(() => import('./pages/ImportSplit'))
const GenerateSplit = lazy(() => import('./pages/GenerateSplit'))
const SessionGenerator = lazy(() => import('./pages/SessionGenerator'))
// The coach's client area — only reachable on the coach's account (CoachLayout).
const CoachLayout = lazy(() => import('./pages/CoachLayout'))
const Clients = lazy(() => import('./pages/Clients'))
const CoachInbox = lazy(() => import('./pages/CoachInbox'))
const ClientDetail = lazy(() => import('./pages/ClientDetail'))
const ClientGenerate = lazy(() => import('./pages/ClientGenerate'))
const ClientSplitLayout = lazy(() => import('./pages/ClientSplitLayout'))
const ClientTraining = lazy(() => import('./pages/ClientTraining'))
const ClientMessages = lazy(() => import('./pages/ClientMessages'))
const OwnerLayout = lazy(() => import('./pages/OwnerLayout'))
const Coaches = lazy(() => import('./pages/Coaches'))
const CoachPage = lazy(() => import('./pages/CoachPage'))
const OwnerClient = lazy(() => import('./pages/OwnerClient'))
const Messages = lazy(() => import('./pages/Messages'))
const Progress = lazy(() => import('./pages/Progress'))
const Cardio = lazy(() => import('./pages/Cardio'))
const TrainingTime = lazy(() => import('./pages/TrainingTime'))
const Weight = lazy(() => import('./pages/Weight'))
const Records = lazy(() => import('./pages/Records'))
const Workouts = lazy(() => import('./pages/Workouts'))
const Community = lazy(() => import('./pages/Community'))
// A coach's invite: open it, sign in, accept.
const Join = lazy(() => import('./pages/Join'))
const Friends = lazy(() => import('./pages/Friends'))
const FriendJoin = lazy(() => import('./pages/FriendJoin'))
const FriendPage = lazy(() => import('./pages/FriendPage'))
const FriendChat = lazy(() => import('./pages/FriendChat'))

// The routine builder became the "Training split" tab of the log (2026-07).
// Old /routine URLs (bookmarks, synced devices mid-deploy) land on the new ones.
function LegacyRoutineRedirect() {
  const { id } = useParams()
  return <Navigate to={`/split/${id}`} replace />
}
const Account = lazy(() => import('./pages/Account'))
const Privacy = lazy(() => import('./pages/Privacy'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Exercises = lazy(() => import('./pages/Exercises'))
const ExerciseCategory = lazy(() => import('./pages/ExerciseCategory'))
const ExerciseDetail = lazy(() => import('./pages/ExerciseDetail'))
const CalendarPage = lazy(() => import('./pages/CalendarPage'))
const Injuries = lazy(() => import('./pages/Injuries'))

// Signing in from an invite leaves it (Google lands on the home page, an
// emailed confirmation opens a new tab) — once you're in, go back to it, once.
function useResumeInvite(user) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  useEffect(() => {
    if (!user) return
    const code = pendingInvite()
    if (!code) return
    forgetInvite()
    if (!/^\/(friends\/)?join\//.test(pathname)) navigate(invitePath(code), { replace: true })
  }, [user, pathname, navigate])
}

// Every page you open starts at the top (2026-12-20) — without this the
// browser kept the last page's offset, so "See all" from low on the dashboard
// opened Cardio near its bottom. Back/forward (POP) returns you to where you
// were (lib/back.js). Chats open at the newest message, and a link
// to a section (/account#dashboard) jumps there, so both are left alone. So is a
// switch that changes the page under it (state.keepScroll).
function useScrollTopOnNavigate() {
  const { pathname, hash, state } = useLocation()
  const type = useNavigationType()
  useLayoutEffect(() => {
    if (type === 'POP' || hash || state?.keepScroll || isChat(pathname)) return
    window.scrollTo(0, 0)
  }, [pathname]) // eslint-disable-line react-hooks/exhaustive-deps
}

function App() {
  const { user, loading } = useAuth()
  // Which page each step of the history was, so Back knows where to go.
  useTrackTrail(user?.id ?? null)
  useResumeInvite(user)
  // Card choices follow the account between phone and PC.
  useChoicesSync(user?.id ?? null)
  useScrollTopOnNavigate()
  const { pathname } = useLocation()
  // Logged-in users land on their dashboard; everyone else gets the marketing
  // home. While auth is resolving, show Home to avoid a flash of empty state.
  const homeElement = user && !loading ? <Dashboard /> : <Home />
  return (
    <div className="min-h-screen bg-cream pb-[var(--bubble-room,0px)]">
      <Navbar />
      <Suspense fallback={<div className="pt-28 px-6 text-center text-[13px] text-text-muted">Loading…</div>}>
      <Routes>
        <Route path="/" element={homeElement} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/tools" element={<Tools />} />
        <Route path="/exercises" element={<Exercises />} />
        <Route path="/exercises/group/:cat" element={<ExerciseCategory />} />
        <Route path="/exercises/group/:cat/:sub" element={<ExerciseCategory />} />
        <Route path="/exercises/:id" element={<ExerciseDetail />} />
        <Route path="/log" element={<WorkoutTracker />} />
        {/* The split list lives on Programs now (the log is sessions and
            injuries); its old address still lands there. */}
        <Route path="/log/split" element={<Navigate to="/programs" replace />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/injuries" element={<Injuries />} />
        <Route path="/injuries/:id" element={<Injuries />} />
        {/* One split, three levels: the list on /programs, this split's days as
            cards, then one day's exercises. Nested so SplitLayout holds the
            split's data across the transition instead of refetching per page. */}
        {/* Ahead of /split/:id on purpose — a static segment out-ranks the
            dynamic one, so "generate" never reaches SplitLayout the way "new"
            deliberately does. */}
        <Route path="/split/generate/:step?" element={<GenerateSplit />} />
        <Route path="/import" element={<ImportSplit />} />
        <Route path="/session/new" element={<SessionGenerator />} />
        <Route path="/split/:id" element={<SplitLayout />}>
          <Route index element={<SplitOverview />} />
          <Route path="day/:dayId" element={<SplitDay />} />
          <Route path="stats" element={<SplitStats />} />
        </Route>
        {/* The coach's clients: the list, one client, a program for them in the
            same split editor. CoachLayout gates it and holds the list. */}
        <Route path="/coach" element={<CoachLayout />}>
          <Route index element={<Clients />} />
          <Route path="messages" element={<CoachInbox />} />
          {/* The owner only: who's a coach, and their clients (read-only). */}
          <Route path="coaches" element={<OwnerLayout />}>
            <Route index element={<Coaches />} />
            <Route path=":coachId" element={<CoachPage />} />
            <Route path=":coachId/:clientId" element={<OwnerClient />} />
          </Route>
          <Route path=":clientId" element={<ClientDetail />} />
          <Route path=":clientId/generate/:step?" element={<ClientGenerate />} />
          <Route path=":clientId/training" element={<ClientTraining />} />
          <Route path=":clientId/messages" element={<ClientMessages />} />
          <Route path=":clientId/split/:id" element={<ClientSplitLayout />}>
            <Route index element={<SplitOverview />} />
            <Route path="day/:dayId" element={<SplitDay />} />
          </Route>
        </Route>
        <Route path="/join/:code" element={<Join />} />
        <Route path="/messages" element={<Messages />} />
        <Route path="/progress" element={<Progress />} />
        <Route path="/cardio" element={<Cardio />} />
        <Route path="/training-time" element={<TrainingTime />} />
        <Route path="/weight" element={<Weight />} />
        <Route path="/records" element={<Records />} />
        <Route path="/workouts" element={<Workouts />} />
        <Route path="/community" element={<Community />} />
        <Route path="/friends" element={<Friends />} />
        <Route path="/friends/join/:code" element={<FriendJoin />} />
        <Route path="/friends/:id" element={<FriendPage />} />
        <Route path="/friends/:id/chat" element={<FriendChat />} />
        <Route path="/routine" element={<Navigate to="/programs" replace />} />
        <Route path="/routine/:id" element={<LegacyRoutineRedirect />} />
        <Route path="/account" element={<Account />} />
        <Route path="/profile" element={<Account />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/programs" element={<Programs />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/tools/tdee" element={<TDEECalculator />} />
        <Route path="/tools/cardio" element={<CardioCalculator />} />
        <Route path="/tools/one-rep-max" element={<OneRepMax />} />
        <Route path="/tools/protein" element={<ProteinCalculator />} />
        <Route path="/tools/creatine" element={<CreatineCalculator />} />
        <Route path="/tools/strength-standards" element={<StrengthStandards />} />
        <Route path="/tools/calorie-deficit" element={<CalorieDeficit />} />
        <Route path="/tools/ffmi" element={<FFMICalculator />} />
        <Route path="/tools/muscle-potential" element={<MuscleGainPotential />} />
      </Routes>
      </Suspense>
      <AuthLinkHandler />
      <InstallPrompt />
      <PullToRefresh />
      <SwipeBack />
      {/* One calculator for the whole app: a corner bubble on the log, the
          navbar icon and the Tools card everywhere (lib/calculator.js). */}
      <QuickCalculator bubble={pathname === '/log'} />
      {/* Mid-workout on any other page: the way back to it. */}
      {pathname !== '/log' && <Suspense fallback={null}><WorkoutBubble /></Suspense>}
    </div>
  )
}

export default App
