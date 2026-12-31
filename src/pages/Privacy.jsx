import { motion } from 'framer-motion'
import BackButton from '../components/BackButton'

const sections = [
  {
    title: 'The short version',
    body: [
      "You can use every tool on this site — the calculators and the workout log — without an account and without giving me any personal information. If you don't log in, your data lives only in your own browser and never reaches my servers.",
      'An account is optional. It exists so your workouts sync across your devices. Sharing your data for research is separate, opt-in, and anonymous. I don\'t sell your data, run ads, or use third-party tracking.',
      'If you have a coach here, they see your training once you link your account, and so do I.',
    ],
  },
  {
    title: 'What I collect',
    body: [
      'As a guest (no account): nothing leaves your device. Your workout log and any calculator inputs are saved in your browser\'s local storage only.',
      'If you create an account: your email address (or, if you sign in with Google, your Google account email). If you fill in your profile, your sex, bodyweight, and preferred units. And the workouts, weigh-ins and weekly food log (calories, protein, body fat) you add while signed in.',
      "If you add photos to your dashboard: they're stored privately with your account. Nobody else can open them in the app: not me, not your coach. Removing one deletes it.",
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
      "I coach here, and so can people I give coach access to. A coach can send you an invite to link your account. Only if you accept do they see your workout log (including what you logged before), your bodyweight, weekly food log (calories, protein, body fat), injuries, profile and weekly check-ins, plus the name you go by (your nickname, or the part of your email before the @). They can't change any of it.",
      "I run the app, so if someone else coaches you I can see the same, plus the targets and comments they give you. The invite says so before you accept. I can't change any of it.",
      "Messages, photos, videos, reactions and anything shared in the chat with your coach (a workout, a split, a check-in) are stored privately: in the app only the two of you can see them, and only while your account is linked to theirs. Either of you can delete what you sent.",
      "The community is shared with your coach and their other current clients. They see only what you post there (a caption, a workout, a split or an exercise), your comments and reactions, and your nickname — never your email. A workout is shared without your notes, bodyweight, heart rate or calories. You can delete any of it, and it's hidden if you stop coaching.",
      'You can stop sharing any time on your profile page. Your coach and I stop seeing your data straight away.',
    ],
  },
  {
    title: 'Friends',
    body: [
      'Friends are people you add with a private link, and you confirm each one. They start by seeing only your nickname and your messages. For each friend you can switch on: the last day you trained and your streak, your workouts (exercises, sets, weights, cardio), your records, and your split.',
      'If you and a friend agree on a weekly goal, you each see how many days the other trained that week and how many weeks in a row you both made it, even with everything else off. A cardio goal shows your minutes of cardio that week in the same way, never your calories. Either of you can stop them any time.',
      "Friends never see your email, bodyweight, body fat, photos, food, notes, injuries, a split your coach sent, or anything between you and your coach. Switching something off, removing or blocking someone works straight away.",
      "Friend messages are private to the two of you, and I don't see them in the app, even if I coach you, and neither does your coach. They aren't end-to-end encrypted: they're stored in the database I run, so it's technically possible for me to read them there. I only would if I had to look into a report or a problem, or if the law required it.",
      'Removing or blocking a friend deletes the chat for both of you. For 30 days after, you can each still block or report the other, so the last 20 messages each of you sent are kept that long for a report. Nobody sees them unless one is sent. If you report someone, I receive your report and a copy of the last 20 messages they sent you.',
    ],
  },
  {
    title: 'Who processes your data',
    body: [
      'Supabase — provides the login and database where account data is stored.',
      'Vercel — hosts the website (a legacy mirror also exists on GitHub Pages).',
      'Google — only if you choose "Sign in with Google," which shares your Google email with this site to create your account.',
      'Cloudflare — checks that you’re a person, not a bot, when you log in, sign up, reset a password or share lifts as a guest.',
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
      'You can delete your account and all its data yourself, anytime: Profile → Privacy → Delete account. Coaches ask me to end their coach access first.',
      'You can ask me to show you what account data I hold — just message me (contact below).',
    ],
  },
  {
    title: 'Data security & retention',
    body: [
      'Account data is protected so that each user can only access their own — your workouts are visible to you alone, unless you link your account to a coach (then your coach and I see them) or share them with a friend. I keep your account data for as long as your account exists; delete your account and it\'s removed.',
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
        <BackButton />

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
