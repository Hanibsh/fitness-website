import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'

const sections = [
  {
    title: 'The short version',
    body: [
      "You can use every tool on this site — the calculators and the workout log — without an account and without giving me any personal information. If you don't log in, your data lives only in your own browser and never reaches my servers.",
      'An account is optional. It exists so your workouts sync across your devices. Sharing your data for research is separate, opt-in, and anonymous. I don\'t sell your data, run ads, or use third-party tracking.',
      'If I coach you, I see your training once you link your account.',
    ],
  },
  {
    title: 'What I collect',
    body: [
      'As a guest (no account): nothing leaves your device. Your workout log and any calculator inputs are saved in your browser\'s local storage only.',
      'If you create an account: your email address (or, if you sign in with Google, your Google account email). If you fill in your profile, your sex, bodyweight, and preferred units. And the workouts, weigh-ins and weekly food log (calories, protein, body fat) you add while signed in.',
      'If you opt in to sharing (a checkbox that is off by default): your lifts — exercise, weight, reps, and RIR — along with your bodyweight and sex, are saved without your name, email, or any identifier. This anonymized data is used only to improve the strength-standards tool.',
    ],
  },
  {
    title: 'How I use it',
    body: [
      'To provide the service: saving your workouts to your account and syncing them across your devices.',
      'To personalize the tools: your profile details make calculators and standards more accurate for you.',
      'To improve the strength standards: only if you opt in, and only using the anonymized data described above.',
      "I don't use your data for advertising, and I don't sell or rent it to anyone.",
    ],
  },
  {
    title: 'Coaching',
    body: [
      "If you're my coaching client, I can send you an invite to link your account. Only if you accept do I see your workout log (including what you logged before), your bodyweight, weekly food log (calories, protein, body fat), injuries, profile and weekly check-ins, plus the name you go by (your nickname, or the part of your email before the @). I can't change any of it.",
      "Messages, photos, videos, reactions and anything shared in our chat (a workout, a split, a check-in) are stored privately: only you and I can see them, and only while your account is linked to mine. Either of us can delete what we sent.",
      "The community is shared with me and my other current clients. They see only what you post there (a caption, a workout, a split or an exercise), your comments and reactions, and your nickname — never your email. You can delete any of it, and it's hidden if you stop coaching.",
      'You can stop sharing any time on your profile page. I stop seeing your data straight away.',
    ],
  },
  {
    title: 'Who processes your data',
    body: [
      'Supabase — provides the login and database where account data is stored.',
      'Vercel — hosts the website (a legacy mirror also exists on GitHub Pages).',
      'Google — only if you choose "Sign in with Google," which shares your Google email with this site to create your account.',
      'These providers process data on my behalf so the site can function. No other third parties receive your data.',
    ],
  },
  {
    title: 'Cookies & local storage',
    body: [
      'The site uses your browser\'s local storage to keep your workout log (and, when logged in, a secure session so you stay signed in). There are no advertising or tracking cookies.',
    ],
  },
  {
    title: 'Your choices and rights',
    body: [
      'You can use everything as a guest and share nothing.',
      'You can turn data-sharing on or off anytime on your account page.',
      'You can delete your account and all its data yourself, anytime: Profile → Privacy → Delete account.',
      'You can ask me to show you what account data I hold — just message me (contact below).',
    ],
  },
  {
    title: 'Data security & retention',
    body: [
      'Account data is protected so that each user can only access their own — your workouts are visible to you alone, unless you link your account to me for coaching. I keep your account data for as long as your account exists; delete your account and it\'s removed.',
    ],
  },
  {
    title: 'Children',
    body: [
      "This site isn't intended for anyone under 16. If you're under 16, please don't create an account.",
    ],
  },
  {
    title: 'Changes',
    body: [
      'If this policy changes, the updated version will be posted here with a new date.',
    ],
  },
  {
    title: 'Contact',
    body: [
      'Questions, or want your data shown or deleted? Reach me on WhatsApp at @luckybull.',
    ],
  },
]

export default function Privacy() {
  return (
    <div className="pt-28 pb-24 px-6">
      <div className="max-w-2xl mx-auto">
        <Link to="/" className="inline-flex items-center gap-1.5 text-text-muted hover:text-text-primary no-underline text-[13px] mb-10 transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" /> Back home
        </Link>

        <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="font-heading text-4xl font-medium text-text-primary mb-2">Privacy</h1>
          <p className="text-[12px] text-text-light mb-10">Last updated: December 2026</p>

          <div className="space-y-8">
            {sections.map((s) => (
              <section key={s.title}>
                <h2 className="font-heading text-lg font-medium text-text-primary mb-3">{s.title}</h2>
                <div className="space-y-3">
                  {s.body.map((p, i) => (
                    <p key={i} className="text-[14px] text-text-muted leading-relaxed">{p}</p>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </motion.div>
      </div>
    </div>
  )
}
