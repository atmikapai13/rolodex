// Vocabulary morphemes: in Supabase when configured, otherwise in this browser's localStorage (like notes).
// Reading is public; saving needs the same password as the notes (checked on the server).

// With no internet, the page reads the copy kept on this device, and changes wait in a queue (outbox.js).

import { readCopy, writeCopy } from './deviceCopy'
import { headers, isRemote, SaveError, WrongPasswordError } from './entries'
import { applyOps, createOutbox, Unreachable } from './outbox'

const URL = import.meta.env.VITE_SUPABASE_URL
const LOCAL_KEY = 'rolodex:morphemes'
const NOT_SET_UP = 'Morphemes need the database update: run supabase/setup.sql again'

const readLocal = () => JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]')

// a request that fails to get through, or hangs, or meets a server that's down, is worth trying later
async function request(path, options = {}) {
  let res
  try {
    res = await fetch(`${URL}/rest/v1/${path}`, { headers, signal: AbortSignal.timeout(15000), ...options })
  } catch {
    throw new Unreachable('No connection')
  }
  if (res.status >= 500) throw new Unreachable('The server is unavailable')
  return res
}

// the database function for each kind of change, the name it gives the value, and what to say if it fails
const RPC = {
  body: ['save_morpheme', 'p_body', 'Could not save. Try again.'],
  details: ['save_morpheme_details', 'p_details', 'Could not save the definition'],
  summary: ['save_morpheme_summary', 'p_summary', 'Could not save your definition'],
  slang: ['save_morpheme_slang', 'p_slang', 'Could not mark it as slang'],
  starred: ['save_morpheme_starred', 'p_starred', 'Could not star it'],
  source: ['save_morpheme_source', 'p_source', 'Could not save where you learned it'],
  lookup: ['save_morpheme_lookup', null, 'Could not count that look-up'],
}

async function send({ kind, id, value }, password) {
  const [name, argument, failed] = RPC[kind]
  const res = await request(`rpc/${name}`, {
    method: 'POST',
    body: JSON.stringify({ p_id: id, ...(argument && { [argument]: value }), p_password: password }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    if (err.message === 'wrong_password') throw new WrongPasswordError()
    throw new SaveError(res.status === 404 ? NOT_SET_UP : failed)
  }
  return kind === 'body' ? res.json() : null
}

// the newest saved morpheme with exactly this text: did an add whose answer got lost arrive after all?
async function find(text) {
  const res = await request(`morphemes?select=id,body,created_at&body=eq.${encodeURIComponent(text)}&order=id.desc&limit=1`)
  return res.ok ? (await res.json()).find((r) => r.body === text) : null
}

// the device's copy follows every change the server accepts; one at a time, so none overwrites another
let copying = Promise.resolve()
function sent(op) {
  copying = copying.then(async () => {
    const rows = await readCopy()
    if (rows) await writeCopy(applyOps(rows, [op]))
  })
  return copying
}

const outbox = isRemote
  ? createOutbox({
      storage: localStorage,
      send,
      find,
      sent,
      newId: () => crypto.randomUUID(),
      // two open tabs mustn't send the same queue at once
      lock: (fn) => (navigator.locks ? navigator.locks.request('rolodex-outbox', fn) : fn()),
    })
  : null

export const pendingChanges = () => outbox?.pending() ?? 0
export const onPendingChanges = (fn) => outbox?.subscribe(fn) ?? (() => {})
// send what's waiting; returns the morphemes that were new, so they can be looked up
export const uploadPending = async (password) => (outbox ? outbox.flush(password) : [])

// Every morpheme, the one you added or looked up longest ago first.
export async function listMorphemes() {
  if (!isRemote) return readLocal()
  try {
    const rows = await fetchAll()
    await writeCopy(rows)
    return outbox.view(rows)
  } catch (e) {
    if (!(e instanceof Unreachable)) throw e
    const copy = await readCopy()
    if (!copy && !outbox.pending()) throw new SaveError('You’re offline, and this device has no copy yet. Open this page once with internet.')
    return outbox.view(copy ?? [])
  }
}

async function fetchAll() {
  const out = []
  const PAGE = 1000
  for (let offset = 0; ; offset += PAGE) {
    const query = (cols) =>
      request(`morphemes?select=${cols}&order=created_at.asc,id.asc&limit=${PAGE}&offset=${offset}`)
    let res = await query('id,body,details,summary,source,slang,starred,lookups,looked_at,created_at')
    if (res.status === 400) res = await query('id,body,details,summary,source,slang,starred') // nor lookup counts yet
    if (res.status === 400) res = await query('id,body,details,summary,source,slang') // the starred column isn't set up yet
    if (res.status === 400) res = await query('id,body,details,summary,source') // the slang column isn't set up yet
    if (res.status === 400) res = await query('id,body,details,summary') // the source column isn't set up yet
    if (res.status === 400) res = await query('id,body,details') // the summary column isn't set up yet
    if (res.status === 400) res = await query('id,body') // nor the details column
    if (!res.ok) throw new SaveError(res.status === 404 ? NOT_SET_UP : 'Could not load morphemes')
    const rows = await res.json()
    out.push(...rows)
    if (rows.length < PAGE) break
  }
  // one looked up again counts from then, not from when it was added (the sort keeps ties in order)
  const when = (r) => Date.parse(r.looked_at ?? r.created_at) || 0
  return out.sort((a, b) => when(a) - when(b))
}

// id null adds a morpheme; an id changes that morpheme; an empty body deletes it.
export async function saveMorpheme(id, body, password) {
  const text = body.trim()
  if (!isRemote) {
    const rows = readLocal()
    const morpheme = { ...rows.find((r) => r.id === id), id: id ?? crypto.randomUUID(), body: text }
    const next = !text
      ? rows.filter((r) => r.id !== id)
      : id === null
        ? [...rows, morpheme]
        : rows.map((r) => (r.id === id ? morpheme : r))
    localStorage.setItem(LOCAL_KEY, JSON.stringify(next))
    return morpheme
  }
  return outbox.write({ kind: 'body', id, value: text }, password)
}

// Keep a morpheme's dictionary details (null clears them), so it is only looked up once.
export async function saveDetails(id, details, password) {
  if (!isRemote) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(readLocal().map((r) => (r.id === id ? { ...r, details } : r))))
    return
  }
  await outbox.write({ kind: 'details', id, value: details }, password)
}

// Your own words for the grey text; null goes back to the dictionary's.
export async function saveSummary(id, summary, password) {
  if (!isRemote) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(readLocal().map((r) => (r.id === id ? { ...r, summary } : r))))
    return
  }
  await outbox.write({ kind: 'summary', id, value: summary }, password)
}

// Mark a morpheme as slang, or unmark it.
export async function saveSlang(id, slang, password) {
  if (!isRemote) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(readLocal().map((r) => (r.id === id ? { ...r, slang } : r))))
    return
  }
  await outbox.write({ kind: 'slang', id, value: slang }, password)
}

// You looked this one up again: add to its tally and move it to the newest end.
export async function saveLookup(id, password) {
  if (!isRemote) {
    const rows = readLocal()
    const row = rows.find((r) => r.id === id)
    localStorage.setItem(LOCAL_KEY, JSON.stringify([...rows.filter((r) => r.id !== id), { ...row, lookups: (row.lookups ?? 1) + 1 }]))
    return
  }
  await outbox.write({ kind: 'lookup', id }, password)
}

// Star a morpheme as a favourite, or unstar it.
export async function saveStarred(id, starred, password) {
  if (!isRemote) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(readLocal().map((r) => (r.id === id ? { ...r, starred } : r))))
    return
  }
  await outbox.write({ kind: 'starred', id, value: starred }, password)
}

// Where you learned it (a note or a link); '' removes it.
export async function saveSource(id, source, password) {
  if (!isRemote) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(readLocal().map((r) => (r.id === id ? { ...r, source } : r))))
    return
  }
  await outbox.write({ kind: 'source', id, value: source }, password)
}
