// Entries live in Supabase when configured; otherwise in this browser's localStorage
// (handy for developing the UI without a backend).

import { log } from '../utils/log'

const URL = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
export const isRemote = Boolean(URL && KEY)

const LOCAL_KEY = 'rolodex:entries'
const PASSWORD_KEY = 'rolodex:password'

// Legacy "anon" keys are JWTs and go in both headers; newer "publishable" keys (sb_publishable_...)
// are not JWTs and go in apikey only.
const authHeaders = {
  apikey: KEY,
  ...(KEY?.startsWith('eyJ') ? { Authorization: `Bearer ${KEY}` } : {}),
}
const headers = { ...authHeaders, 'Content-Type': 'application/json' }

const readLocal = () => JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]')

export const savedPassword = () => localStorage.getItem(PASSWORD_KEY) || ''
export const savePassword = (pw) => localStorage.setItem(PASSWORD_KEY, pw)
export const forgetPassword = () => localStorage.removeItem(PASSWORD_KEY)

// Where to load a stored photo from (local-mode photos are already data: URLs).
export const photoUrl = (path) =>
  path.startsWith('data:') ? path : `${URL}/storage/v1/object/public/photos/${path}`

export async function listEntries(year) {
  if (!isRemote) {
    return readLocal()
      .filter((e) => e.year === year)
      .map((e) => ({ ...e, images: e.images ?? [] }))
      .sort((a, b) => a.created_at.localeCompare(b.created_at)) // oldest first
  }
  const query = (cols) =>
    fetch(`${URL}/rest/v1/entries?year=eq.${year}&select=${cols}&order=created_at.asc`, { headers })
  let res = await query('id,year,body,images,created_at')
  if (res.status === 400) {
    // the photos update to the database (supabase/setup.sql) hasn't been run yet: show text-only notes
    log('entries.images column missing: run supabase/setup.sql in the Supabase SQL Editor')
    res = await query('id,year,body,created_at')
  }
  if (!res.ok) throw new Error('Could not load entries')
  return (await res.json()).map((e) => ({ images: [], ...e }))
}

// Years that have at least one entry (a Set of numbers).
export async function listEntryYears() {
  if (!isRemote) return new Set(readLocal().map((e) => e.year))
  const years = new Set()
  const PAGE = 1000
  for (let offset = 0; ; offset += PAGE) {
    const res = await fetch(
      `${URL}/rest/v1/entry_years?select=year&order=year.asc&limit=${PAGE}&offset=${offset}`,
      { headers },
    )
    if (!res.ok) throw new Error('Could not load years')
    const rows = await res.json()
    rows.forEach((r) => years.add(r.year))
    if (rows.length < PAGE) break
  }
  return years
}

export class WrongPasswordError extends Error {}
// An error whose message is fine to show the person typing.
export class SaveError extends Error {}

const toDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

const FRIENDLY = {
  too_many_photos: 'Up to 6 photos per note',
  photo_too_big: 'A photo is over 5 MB',
  bad_photo_type: 'Photos must be JPEG, PNG, WebP or GIF',
  too_long: 'That note is too long',
}

// Change the text of an existing note (photos stay as they are). The password is checked every time.
export async function updateEntry(id, body, password) {
  if (!isRemote) {
    const rows = readLocal()
    const row = rows.find((r) => r.id === id)
    if (!row) throw new SaveError('That note no longer exists')
    row.body = body.trim()
    localStorage.setItem(LOCAL_KEY, JSON.stringify(rows))
    return row
  }
  const res = await fetch(`${URL}/rest/v1/rpc/update_entry`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_id: id, p_body: body, p_password: password }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    log('update_entry failed', { status: res.status, error: err.message || err.code })
    if (err.message === 'wrong_password') throw new WrongPasswordError()
    if (err.message === 'not_found') throw new SaveError('That note no longer exists')
    if (res.status === 404) throw new SaveError('Editing needs the update_entry function: run supabase/setup.sql again')
    throw new SaveError('Could not save the change')
  }
  return res.json()
}

// photos: array of Blobs (already shrunk by compressImage)
export async function addEntry(year, body, password, photos = []) {
  if (!isRemote) {
    const images = await Promise.all(photos.map(toDataUrl))
    const entry = {
      id: crypto.randomUUID(),
      year,
      body: body.trim(),
      images,
      created_at: new Date().toISOString(),
    }
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify([...readLocal(), entry]))
    } catch {
      throw new SaveError('Local storage is full (photos are big in local mode)')
    }
    return entry
  }

  // text only: the database function checks the password
  if (photos.length === 0) {
    const res = await fetch(`${URL}/rest/v1/rpc/add_entry`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_year: year, p_body: body, p_password: password }),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      if (err.message === 'wrong_password') throw new WrongPasswordError()
      throw new Error('Could not save entry')
    }
    return { ...(await res.json()), images: [] }
  }

  // with photos: the add-entry Edge Function checks the password, stores the photos, saves the note
  const form = new FormData()
  form.append('year', String(year))
  form.append('body', body)
  form.append('password', password)
  photos.forEach((blob, i) => form.append('files', blob, `photo-${i}.${blob.type === 'image/gif' ? 'gif' : 'jpg'}`))
  let res
  try {
    res = await fetch(`${URL}/functions/v1/add-entry`, { method: 'POST', headers: authHeaders, body: form })
  } catch {
    // a missing function also lands here: Supabase's 404 has no CORS headers, so the browser hides it
    log('add-entry request was blocked or failed: is the add-entry function deployed (with Verify JWT off)?')
    throw new SaveError("Couldn't reach the upload function. Is add-entry deployed?")
  }
  if (res.status === 404) {
    log('add-entry function not found (404): deploy it in Supabase', { status: 404 })
    throw new SaveError('Photo uploads are not set up yet')
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    log('add-entry function failed', {
      status: res.status,
      error: err.error ?? err.message ?? err.msg,
      detail: err.detail,
    })
    if (err.error === 'wrong_password') throw new WrongPasswordError()
    throw new SaveError(FRIENDLY[err.error] ?? 'Could not save. Try again.')
  }
  return res.json()
}
