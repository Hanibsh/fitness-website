// Bringing two copies of the coach's client list together. The account holds
// the whole list in one row, so a device that saved its own copy over it wiped
// whatever another device had saved since. Instead every save compares three
// lists: `base` (what this device and the account last agreed on), `mine` (the
// list here) and `theirs` (what the account holds now). Only what changed since
// `base` counts as a change, so an edit on each side keeps both.
//
// Pure data, no storage and no network (see clientsSync.js and
// useClientsState.js for those).
import { normalizeClient } from './clients'

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

// Equal by value. Key order doesn't count (the database doesn't keep it), and
// neither does a key that's there but undefined (JSON drops it).
export function sameValue(a, b) {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => sameValue(v, b[i]))
  if (!isObject(a) || !isObject(b)) return false
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => sameValue(a[k], b[k]))
}

// The timestamps say when, not what: they never make two cards different.
function content(card) {
  const { createdAt, updatedAt, ...rest } = normalizeClient(card) // eslint-disable-line no-unused-vars
  return rest
}
const sameCard = (a, b) => a === b || (!!a && !!b && sameValue(content(a), content(b)))

export function sameClients(a, b) {
  return a === b || (a.length === b.length && a.every((c, i) => c.id === b[i].id && sameCard(c, b[i])))
}

const newer = (a, b) => ((a?.updatedAt || 0) >= (b?.updatedAt || 0) ? a : b)

// Free text changed on both sides: keep all of it. Two additions to the same
// text go one under the other; anything else keeps both versions.
function mergeText(base = '', mine = '', theirs = '') {
  if (mine.startsWith(base) && theirs.startsWith(base)) {
    const added = theirs.slice(base.length)
    return mine + (mine && added && !added.startsWith('\n') ? '\n' : '') + added
  }
  if (mine.includes(theirs)) return mine
  if (theirs.includes(mine)) return theirs
  return `${mine}\n\n${theirs}`
}

// Three-way merge of one value: whichever side changed it, or `clash` if both did.
function pick(base, mine, theirs, clash) {
  if (sameValue(mine, theirs) || sameValue(theirs, base)) return mine
  if (sameValue(mine, base)) return theirs
  return clash()
}

function mergeKeys(base, mine, theirs, clash) {
  const out = {}
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const v = pick(base?.[k], mine[k], theirs[k], () => clash(k))
    if (v !== undefined) out[k] = v
  }
  return out
}

// Lists of things with an id. Something missing on one side was deleted there
// if `base` had it, and is new on the other side if not. Deleted on one side
// but edited on the other: the edit is kept.
function mergeById(base, mine, theirs, same, mergeOne) {
  const byId = (list) => new Map((list || []).map((x) => [x.id, x]))
  const [b, m, t] = [byId(base), byId(mine), byId(theirs)]
  // The account's order, unless the order was changed here.
  const shared = (list, other) => list.filter((x) => other.has(x.id)).map((x) => x.id).join()
  const reordered = !!base && shared(mine, b) !== shared(base, m)
  const ids = new Set(reordered ? [...m.keys(), ...t.keys()] : [...t.keys(), ...m.keys()])
  const out = []
  for (const id of ids) {
    const [was, here, there] = [b.get(id), m.get(id), t.get(id)]
    if (here && there) out.push(same(here, there) ? here : mergeOne(was, here, there))
    else {
      const left = here || there
      if (!was || !same(left, was)) out.push(left)
    }
  }
  return out
}

function mergeCard(base, mine, theirs) {
  // `mine` first, so everything that didn't change stays the same object.
  const latest = newer(mine, theirs)
  const merged = mergeKeys(base, mine, theirs, (k) => {
    if (k === 'updatedAt') return latest.updatedAt
    if (k === 'notes' || k === 'injuries') return mergeText(base?.[k], mine[k], theirs[k])
    if (k === 'profile') return mergeKeys(base?.profile, mine.profile || {}, theirs.profile || {}, (key) => latest.profile?.[key])
    if (k === 'programs') {
      // One split edited on both sides: the last one saved, whole. Half of each
      // would be a split nobody wrote.
      return mergeById(base?.programs, mine.programs || [], theirs.programs || [], sameValue, (was, a, c) => pick(was, a, c, () => newer(a, c)))
    }
    return latest[k]
  })
  return sameCard(merged, mine) ? mine : merged
}

// `base` null: this device never recorded what it last agreed on, so nothing
// can be read as a deletion — both lists are kept, the later edit winning.
// Returns `mine` itself when there's nothing to bring in.
export function mergeClients(base, mine, theirs) {
  const merged = mergeById(base, mine, theirs, sameCard, mergeCard).map((c) => (mine.includes(c) ? c : normalizeClient(c)))
  return merged.length === mine.length && merged.every((c, i) => c === mine[i]) ? mine : merged
}
