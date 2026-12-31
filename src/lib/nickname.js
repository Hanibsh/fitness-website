// Nickname validation + a best-effort inappropriate-name filter.
//
// The nickname is optional and stored in profiles.display_name. It greets you on
// the dashboard, and it's the name friends, the community and the coach see. The
// check here is for a quick answer: the one that counts is its twin in the
// database (supabase/schema.sql, nickname_problem), since anyone can skip this
// one. Change a rule or a list in BOTH; scripts/test-limits-sql.mjs compares them.
// The filter is deliberately moderate: it normalises leetspeak/separators and checks a
// blocklist, using substring matches only for unambiguous terms and
// whole-word matches for short/ambiguous ones — so "class", "analysis",
// "Cassandra" etc. pass while "cl4ss-hole" style evasions are caught.

export const NICKNAME_MIN = 2
export const NICKNAME_MAX = 20

// Common character-substitution ("leet") tricks, mapped back to letters.
const LEET = {
  0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g',
  '@': 'a', '$': 's', '!': 'i', '+': 't', '€': 'e', '£': 'l',
}

// Unambiguous terms — blocked wherever they appear, even inside other text.
const SUBSTRING_BLOCK = [
  'fuck', 'shit', 'bitch', 'whore', 'slut', 'bastard',
  'asshole', 'dickhead', 'motherfuck', 'bullshit', 'dumbass', 'jackass',
  'nigger', 'nigga', 'faggot', 'wetback', 'beaner', 'tranny',
  'blowjob', 'handjob', 'cumshot', 'jizz', 'dildo', 'penis', 'vagina',
  'pedophile', 'molest', 'hitler', 'porn',
]

// Ambiguous/short terms — only blocked as a standalone word, so ordinary
// names and words that merely contain them ("class", "chick", "homophone",
// "Sexton" is a casualty we accept) don't get flagged.
// Includes 'cunt' and 'rapist' as whole words only, so real words that merely
// contain them (Scunthorpe, therapist) aren't caught — the classic false-
// positive trap.
const WORD_BLOCK = [
  'ass', 'arse', 'anal', 'anus', 'cum', 'sex', 'tit', 'tits', 'boob', 'boobs',
  'cock', 'dick', 'prick', 'twat', 'wank', 'wanker', 'fag', 'fags', 'coon',
  'nazi', 'pedo', 'pussy', 'homo', 'hoe', 'thot', 'milf', 'cunt',
  'rape', 'raped', 'rapes', 'rapist', 'retard', 'spic', 'chink', 'kike', 'kys',
]

// Letters from other alphabets that look like ours, so "Lеon" with a Russian е
// reads as "Leon". Accents and wide letters are undone by NFKD below.
const LOOK_FROM = [...'АЕОРСУХІЈЅԀӀΟΑΕΙаеорсухіјѕԁɡӏοαει']
const LOOK_TO = [...'aeopcyxijsdloaeiaeopcyxijsdgloaei']
const LOOKALIKE = Object.fromEntries(LOOK_FROM.map((ch, i) => [ch, LOOK_TO[i]]))

function plain(s) {
  return mapLeet([...s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')].map((ch) => LOOKALIKE[ch] ?? ch).join('').toLowerCase())
}

// The coach's name, so nobody can pass for him where names are shown, doubled
// letters ("Leeon") or not. "Leon K" is fine: plenty of people are called Leon.
// In a name with our letters in it, any other letter counts as the one it
// stands in for ("Leoո" with an Armenian letter): those arrive here as "?".
const RESERVED = /^(the|real|of+icial|coach(ing)?)*[li?]+[e?]+[o?]+(n+|[?])(coach(ing)?|lifts|fitnes+|of+icial)*$/

function isReserved(value) {
  let shape = plain(value)
  if (/[A-Za-z]/.test(value)) shape = shape.replace(/[^ -~]/gu, '?')
  return RESERVED.test(shape.replace(/[^a-z?]/g, ''))
}

// Letters that take up no visible space: a name made of them looks empty.
const INVISIBLE = /[\u115f\u1160\u3164\uffa0]/

function mapLeet(s) {
  return [...s].map((ch) => LEET[ch] ?? ch).join('')
}

function isBlocked(raw) {
  const lowered = plain(raw)
  // Variant 1: separators become spaces → for whole-word checks.
  const words = lowered.replace(/[^a-z]+/g, ' ').trim()
  // Variant 2: everything squashed together → for substring checks (catches
  // "f.u.c.k" / "f u c k").
  const solid = lowered.replace(/[^a-z]/g, '')
  // Variant 3: repeated letters collapsed → catches "fuuuuck".
  const collapsed = solid.replace(/(.)\1+/g, '$1')

  for (const term of SUBSTRING_BLOCK) {
    if (solid.includes(term) || collapsed.includes(term)) return true
  }
  const tokens = words.split(' ')
  for (const term of WORD_BLOCK) {
    if (tokens.includes(term)) return true
  }
  return false
}

const MESSAGES = {
  short: `Nickname needs at least ${NICKNAME_MIN} characters.`,
  long: `Nickname can be at most ${NICKNAME_MAX} characters.`,
  characters: "Only letters, numbers, spaces and . _ - ' are allowed.",
  blocked: "That nickname isn't allowed — try another one.",
  reserved: 'Leon is taken. Add an initial, like Leon K.',
}

// What the database said when it turned a nickname down (nickname_problem), as
// a message to show; null for any other failure.
export function nicknameError(err) {
  return MESSAGES[/^nickname_(\w+)$/.exec(err?.message || '')?.[1]] || null
}

// Whether this account may be called Leon: the owner. A profile from before the
// owner column existed only says who the coach is.
export const mayBeLeon = (profile) => (profile?.is_owner ?? profile?.is_coach) === true

// Returns { ok: true, value } with the cleaned value ('' means "clear it"),
// or { ok: false, error } with a user-facing message. `owner`: the owner's
// account, which may be called Leon.
export function validateNickname(input, { owner = false } = {}) {
  const value = (input || '').trim().replace(/\s+/g, ' ')
  if (!value) return { ok: true, value: '' } // optional — empty clears it
  if (value.length < NICKNAME_MIN) return { ok: false, error: MESSAGES.short }
  if (value.length > NICKNAME_MAX) return { ok: false, error: MESSAGES.long }
  if (!/^[\p{L}\p{N} ._'-]+$/u.test(value) || INVISIBLE.test(value)) return { ok: false, error: MESSAGES.characters }
  if (isBlocked(value)) return { ok: false, error: MESSAGES.blocked }
  if (!owner && isReserved(value)) return { ok: false, error: MESSAGES.reserved }
  return { ok: true, value }
}
