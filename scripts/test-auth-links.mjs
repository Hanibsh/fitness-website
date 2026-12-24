// Checks what the app reads from an email link's address, and the wording of
// login errors. node scripts/test-auth-links.mjs
import { readAuthLink } from '../src/lib/authLink.js'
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
