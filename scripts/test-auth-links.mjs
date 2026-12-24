// Checks what the app reads from an email link's address, and the wording of
// login errors. node scripts/test-auth-links.mjs
import { askedFor, readAuthLink } from '../src/lib/authLink.js'
import { PASSWORD_MIN, friendlyAuthError, passwordProblem } from '../src/lib/password.js'

let failed = 0
let passed = 0
const check = (name, ok) => { if (ok) passed++; else { failed++; console.log(`FAIL  ${name}`) } }
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const token = `${b64({ alg: 'HS256' })}.${b64({ sub: 'user-1', name: 'é?>~' })}.sig`

check('a reset link names its account', readAuthLink(`#access_token=${token}&type=recovery&refresh_token=r`).reset === 'user-1')
check('a confirm link asks for no password', readAuthLink(`#access_token=${token}&type=signup`).reset === null)
check('a Google login neither', readAuthLink(`#access_token=${token}&token_type=bearer`).reset === null)
check('a broken token is ignored', readAuthLink('#access_token=nope&type=recovery').reset === null)
check('no token, no reset', readAuthLink('#type=recovery').reset === null)
check('an old link is noticed', readAuthLink('#error=access_denied&error_code=otp_expired&error_description=x').expired)
check('in the ? part too', readAuthLink('', '?error=access_denied&error_code=otp_expired').expired)
check('cancelling Google isn’t an old link', !readAuthLink('#error=access_denied').expired)
check('a page anchor is nothing', !readAuthLink('#dashboard').expired && readAuthLink('#dashboard').reset === null)

// A login in the address: straight through only if this device asked for it.
const MIN = 60_000
const now = 1_800_000_000_000
const mine = readAuthLink(`#access_token=${b64({})}.${b64({ sub: 'u1', email: 'Zoë@Example.test', exp: 5 })}.s&refresh_token=r&type=recovery`).login
check('the login is read whole', mine.id === 'u1' && mine.email === 'Zoë@Example.test' && mine.until === 5000 && mine.refresh_token === 'r' && mine.reset)
check('no login, nothing to ask', readAuthLink('#dashboard').login === null)
check('one nobody asked for is held', !askedFor(mine, {}, now) && !askedFor(mine, null, now) && !askedFor(mine, { emails: { 'other@example.test': now } }, now))
check('your own email goes through, any capitals', askedFor(mine, { emails: { 'zoë@example.test': now - 60 * MIN } }, now))
check('…for a week', !askedFor(mine, { emails: { 'zoë@example.test': now - 8 * 24 * 60 * MIN } }, now))
check('Google goes through for 15 minutes', askedFor(mine, { google: now - 5 * MIN }, now) && !askedFor(mine, { google: now - 16 * MIN }, now))
check('a login with no email is never "asked for"', !askedFor({ email: '' }, { emails: { '': now } }, now) && !askedFor({ email: 'constructor' }, { emails: {} }, now))

const says = (message, code) => friendlyAuthError({ message, code })
check('at least 10', PASSWORD_MIN === 10 && says('Password should be at least 10 characters.', 'weak_password').includes('10'))
check('9 is too short, 10 is fine', !!passwordProblem('123456789') && !passwordProblem('1234567890'))
check('bot check', /ad blocker/.test(says('captcha protection: request disallowed (no captcha_token found)', 'captcha_failed')))
check('wrong password', /Wrong email or password/.test(says('Invalid login credentials')))
check('too many tries', /Too many/.test(says('email rate limit exceeded')) && /Too many/.test(says('For security purposes, you can only request this after 42 seconds.')))
check('no signal', /No connection/.test(says('Failed to fetch')))
check('an unknown one is shown', says('Odd thing') === 'Odd thing' && !!friendlyAuthError(null))

console.log(`${passed} passed${failed ? `, ${failed} failed` : ''}`)
process.exit(failed ? 1 : 0)
