// The Notes page's notes, called phrases throughout the code ("notes" there are the rolodex's, and the
// database table is `phrases`): things picked up from books, newspapers, films...: in Supabase when configured, otherwise in this
// browser's localStorage. Reading and saving both need the same password as the rolodex (checked on the server).

import { queueAdd } from './addQueue'
import { headers, isRemote, reach, SaveError, WrongPasswordError } from './entries'
import { Unreachable } from './outbox'

const URL = import.meta.env.VITE_SUPABASE_URL
const LOCAL_KEY = 'rolodex:phrases'
const NOT_SET_UP = 'Notes need the database update: run supabase/setup.sql again'

const readLocal = () => JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]')

const readRemote = async (query, password) => {
  const res = await reach(`${URL}/rest/v1/rpc/list_phrases?select=id,body,created_at&${query}`, {
    method: 'POST', // so the password is never part of an address
    headers,
    body: JSON.stringify({ p_password: password }),
  })
  if (res.ok) return res.json()
  const err = await res.json().catch(() => ({}))
  if (err.message === 'wrong_password') throw new WrongPasswordError()
  throw new SaveError(res.status === 404 ? NOT_SET_UP : 'Could not load notes')
}

// Every phrase, the oldest first.
export async function listPhrases(password) {
  if (!isRemote) return readLocal()
  const out = []
  const PAGE = 1000
  for (;;) {
    const rows = await readRemote(`order=created_at.asc,id.asc&limit=${PAGE}&offset=${out.length}`, password)
    out.push(...rows)
    if (rows.length < PAGE) return out
  }
}

// id null adds a phrase; an id changes that phrase (its date stays); an empty body deletes it.
// With no connection a new one waits on this device, and { waiting: true } comes back instead of the row.
export async function savePhrase(id, body, password) {
  const text = body.trim()
  if (!isRemote) {
    const rows = readLocal()
    const old = rows.find((r) => r.id === id)
    const phrase = { id: id ?? crypto.randomUUID(), created_at: old?.created_at ?? new Date().toISOString(), body: text }
    const next = !text
      ? rows.filter((r) => r.id !== id)
      : old
        ? rows.map((r) => (r.id === id ? phrase : r))
        : [...rows, phrase]
    localStorage.setItem(LOCAL_KEY, JSON.stringify(next))
    return phrase
  }
  try {
    return await sendPhrase({ id, body: text }, password)
  } catch (e) {
    if (!(e instanceof Unreachable)) throw e
    if (id !== null) throw new SaveError('No connection: changing a saved note needs internet')
    if (text.length > 20000) throw new SaveError('That note is too long') // the server would refuse it later
    try {
      return await queueAdd({ kind: 'phrase', body: text })
    } catch {
      throw new SaveError('No connection, and this browser can’t keep it for later')
    }
  }
}

// an already saved phrase that is this one: did it arrive with only the answer lost?
export async function findPhrase({ body, at }, password) {
  const since = new Date(Date.parse(at) - 10 * 60000).toISOString() // the attempt came just before `at`; clocks differ
  return (await readRemote(`created_at=gte.${encodeURIComponent(since)}`, password)).find((r) => r.body === body)
}

// Throws Unreachable if the server can't be reached. `at` is when it was written, if earlier (offline).
export async function sendPhrase({ id = null, body, at }, password) {
  const post = (more) =>
    reach(`${URL}/rest/v1/rpc/save_phrase`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_id: id, p_body: body, p_password: password, ...more }),
    })
  let res = await post(at && { p_created_at: at })
  if (at && res.status === 404) res = await post() // the database doesn't take a date yet: it gets today's
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    if (err.message === 'wrong_password') throw new WrongPasswordError()
    if (err.message === 'not_found') throw new SaveError('That note no longer exists')
    throw new SaveError(res.status === 404 ? NOT_SET_UP : 'Could not save. Try again.')
  }
  return res.json()
}
