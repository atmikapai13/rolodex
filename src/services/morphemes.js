// Vocabulary morphemes: in Supabase when configured, otherwise in this browser's localStorage (like notes).
// Reading is public; saving needs the same password as the notes (checked on the server).

import { headers, isRemote, SaveError, WrongPasswordError } from './entries'

const URL = import.meta.env.VITE_SUPABASE_URL
const LOCAL_KEY = 'rolodex:morphemes'
const NOT_SET_UP = 'Morphemes need the database update: run supabase/setup.sql again'

const readLocal = () => JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]')

// Every morpheme, the one you added or looked up longest ago first.
export async function listMorphemes() {
  if (!isRemote) return readLocal()
  const out = []
  const PAGE = 1000
  for (let offset = 0; ; offset += PAGE) {
    const query = (cols) =>
      fetch(`${URL}/rest/v1/morphemes?select=${cols}&order=created_at.asc,id.asc&limit=${PAGE}&offset=${offset}`, { headers })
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
  const res = await fetch(`${URL}/rest/v1/rpc/save_morpheme`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_id: id, p_body: text, p_password: password }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    if (err.message === 'wrong_password') throw new WrongPasswordError()
    throw new SaveError(res.status === 404 ? NOT_SET_UP : 'Could not save. Try again.')
  }
  return res.json()
}

// Keep a morpheme's dictionary details (null clears them), so it is only looked up once.
export async function saveDetails(id, details, password) {
  if (!isRemote) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(readLocal().map((r) => (r.id === id ? { ...r, details } : r))))
    return
  }
  const res = await fetch(`${URL}/rest/v1/rpc/save_morpheme_details`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_id: id, p_details: details, p_password: password }),
  })
  if (!res.ok) throw new SaveError(res.status === 404 ? NOT_SET_UP : 'Could not save the definition')
}

// Your own words for the grey text; null goes back to the dictionary's.
export async function saveSummary(id, summary, password) {
  if (!isRemote) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(readLocal().map((r) => (r.id === id ? { ...r, summary } : r))))
    return
  }
  const res = await fetch(`${URL}/rest/v1/rpc/save_morpheme_summary`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_id: id, p_summary: summary, p_password: password }),
  })
  if (!res.ok) throw new SaveError(res.status === 404 ? NOT_SET_UP : 'Could not save your definition')
}

// Mark a morpheme as slang, or unmark it.
export async function saveSlang(id, slang, password) {
  if (!isRemote) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(readLocal().map((r) => (r.id === id ? { ...r, slang } : r))))
    return
  }
  const res = await fetch(`${URL}/rest/v1/rpc/save_morpheme_slang`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_id: id, p_slang: slang, p_password: password }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    if (err.message === 'wrong_password') throw new WrongPasswordError()
    throw new SaveError(res.status === 404 ? NOT_SET_UP : 'Could not mark it as slang')
  }
}

// You looked this one up again: add to its tally and move it to the newest end.
export async function saveLookup(id, password) {
  if (!isRemote) {
    const rows = readLocal()
    const row = rows.find((r) => r.id === id)
    localStorage.setItem(LOCAL_KEY, JSON.stringify([...rows.filter((r) => r.id !== id), { ...row, lookups: (row.lookups ?? 1) + 1 }]))
    return
  }
  const res = await fetch(`${URL}/rest/v1/rpc/save_morpheme_lookup`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_id: id, p_password: password }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    if (err.message === 'wrong_password') throw new WrongPasswordError()
    throw new SaveError(res.status === 404 ? NOT_SET_UP : 'Could not count that look-up')
  }
}

// Star a morpheme as a favourite, or unstar it.
export async function saveStarred(id, starred, password) {
  if (!isRemote) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(readLocal().map((r) => (r.id === id ? { ...r, starred } : r))))
    return
  }
  const res = await fetch(`${URL}/rest/v1/rpc/save_morpheme_starred`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_id: id, p_starred: starred, p_password: password }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    if (err.message === 'wrong_password') throw new WrongPasswordError()
    throw new SaveError(res.status === 404 ? NOT_SET_UP : 'Could not star it')
  }
}

// Where you learned it (a note or a link); '' removes it.
export async function saveSource(id, source, password) {
  if (!isRemote) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(readLocal().map((r) => (r.id === id ? { ...r, source } : r))))
    return
  }
  const res = await fetch(`${URL}/rest/v1/rpc/save_morpheme_source`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_id: id, p_source: source, p_password: password }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    if (err.message === 'wrong_password') throw new WrongPasswordError()
    throw new SaveError(res.status === 404 ? NOT_SET_UP : 'Could not save where you learned it')
  }
}
