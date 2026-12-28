// Entries live in Supabase when configured; otherwise in this browser's localStorage
// (handy for developing the UI without a backend).

import { queueAdd } from './addQueue'
import { Unreachable } from './outbox'
import { log } from '../utils/log'
import { detectCountries } from '../utils/countries'
import { parsePhoto, withSize } from '../utils/photo'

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
export const headers = { ...authHeaders, 'Content-Type': 'application/json' }

const readLocal = () => JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]')

export const savedPassword = () => localStorage.getItem(PASSWORD_KEY) || ''
export const savePassword = (pw) => localStorage.setItem(PASSWORD_KEY, pw)
export const forgetPassword = () => localStorage.removeItem(PASSWORD_KEY)

// Where to load a stored photo from (local-mode photos are already data: URLs).
export const photoUrl = (path) => {
  const { base } = parsePhoto(path)
  return base.startsWith('data:') ? base : `${URL}/storage/v1/object/public/photos/${base}`
}

// The notes of one year, oldest first.
export const listEntries = (year) => fetchEntries(`year=eq.${year}`, 'created_at.asc', (e) => e.year === year)

// The notes of a range of years (both ends included), by year and then oldest first. Notes that are
// spans which began earlier but run into the range ("1933-1942" in the 1940s) come first.
export async function listEntriesRange(from, to) {
  const inside = await fetchEntries(
    `year=gte.${from}&year=lte.${to}`,
    'year.asc,created_at.asc',
    (e) => e.year >= from && e.year <= to,
  )
  const carried = await fetchEntries(
    `year=lt.${from}&end_year=gte.${from}`,
    'year.asc,created_at.asc',
    (e) => e.year < from && e.end_year != null && e.end_year >= from,
  ).catch(() => []) // no spans set up yet: nothing carries over
  return [...carried, ...inside]
}

async function fetchEntries(filter, order, keep) {
  if (!isRemote) {
    return readLocal()
      .filter(keep)
      .map((e) => ({ ...e, images: e.images ?? [] }))
      .sort((a, b) => a.year - b.year || a.created_at.localeCompare(b.created_at))
  }
  const query = (cols) =>
    fetch(`${URL}/rest/v1/entries?${filter}&select=${cols}&order=${order}`, { headers })
  let res = await query('id,year,end_year,countries,body,images,created_at')
  if (res.status === 400) res = await query('id,year,end_year,body,images,created_at') // countries not set up yet
  if (res.status === 400) res = await query('id,year,body,images,created_at') // spans not set up yet
  if (res.status === 400) {
    // the photos update to the database (supabase/setup.sql) hasn't been run yet: show text-only notes
    log('entries.images column missing: run supabase/setup.sql in the Supabase SQL Editor')
    res = await query('id,year,body,created_at')
  }
  if (!res.ok) throw new Error('Could not load entries')
  return (await res.json()).map((e) => ({ images: [], ...e }))
}

// Notes that are spans: a Map of start year -> its furthest end year (empty if none, or not set up yet).
export async function listEntrySpans() {
  const out = new Map()
  const add = (year, end) => end != null && out.set(year, Math.max(out.get(year) ?? end, end))
  if (!isRemote) {
    readLocal().forEach((e) => add(e.year, e.end_year))
    return out
  }
  const res = await fetch(`${URL}/rest/v1/entries?select=year,end_year&end_year=not.is.null`, { headers })
  if (!res.ok) return out // the end_year column isn't there yet: no spans
  ;(await res.json()).forEach((r) => add(r.year, r.end_year))
  return out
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

// A short glimpse of what is written in each year (a Map of year -> first line of its first note),
// so the timeline can hint at the years that follow the selected one.
export async function listSnippets() {
  const rows = []
  if (!isRemote) rows.push(...[...readLocal()].sort((a, b) => a.created_at.localeCompare(b.created_at)))
  else {
    const PAGE = 1000
    for (let offset = 0; ; offset += PAGE) {
      const res = await fetch(
        `${URL}/rest/v1/entries?select=year,body&order=created_at.asc&limit=${PAGE}&offset=${offset}`,
        { headers },
      )
      if (!res.ok) throw new Error('Could not load notes')
      const page = await res.json()
      rows.push(...page)
      if (page.length < PAGE) break
    }
  }
  const out = new Map()
  for (const r of rows) {
    // keep the line breaks: the first few lines of text (blank lines between them don't count)
    const MAX_LINES = 4
    const MAX_CHARS = 1000
    const lines = (r.body || '')
      .split('\n')
      .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    while (lines.length && !lines[0]) lines.shift()
    let kept = 0
    let end = lines.length
    for (let n = 0; n < lines.length; n++) {
      if (lines[n] && ++kept > MAX_LINES) {
        end = n
        break
      }
    }
    let cut = end < lines.length
    let text = lines.slice(0, end).join('\n').trim()
    if (text.length > MAX_CHARS) {
      text = text.slice(0, MAX_CHARS).replace(/\s+\S*$/, '') // cut at a word
      cut = true
    }
    if (cut) text += ' …' // so it's clear the preview isn't the whole note
    if (!text) continue // a photo with no words has nothing to show here
    if (!out.has(r.year)) out.set(r.year, [])
    out.get(r.year).push(text) // every note in the year, oldest first
  }
  return out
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

// "Could not save" plus the reason the server gave (a short code, and a database message if any)
const reasonOf = (res, err) =>
  `Could not save (${err.error ?? err.message ?? res.status}${err.detail ? `: ${String(err.detail).slice(0, 120)}` : ''})`

const FRIENDLY = {
  too_many_photos: 'Up to 6 photos per note',
  photo_too_big: 'A photo is over 5 MB',
  bad_photo_type: 'Photos must be JPEG, PNG, WebP or GIF',
  too_long: 'That note is too long',
}

// a request that fails to get through, or hangs, or meets a server that's down, is worth trying later
export async function reach(url, options) {
  let res
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(15000), ...options })
  } catch {
    throw new Unreachable('No connection')
  }
  if (res.status >= 500) throw new Unreachable('The server is unavailable')
  return res
}

// Sends a database-function call that may carry the newer `p_countries` argument; if the database
// hasn't been updated yet (supabase/setup.sql), the call is repeated without it.
async function callRpc(name, args, countries) {
  const post = (a) => reach(`${URL}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(a) })
  if (!countries) return post(args)
  const res = await post({ ...args, p_countries: countries })
  return res.status === 404 || res.status === 400 ? post(args) : res
}

// The countries to save: the ones the text names, plus any typed into the country box (comma-separated).
export async function countriesFor(body, typed = '') {
  const found = await detectCountries(body)
  const extra = String(typed).split(/[,;]/).map((c) => c.trim()).filter(Boolean)
  return [...new Set([...found, ...extra])].sort()
}

// Change the text of an existing note, and add photos to it if given (Blobs, already shrunk). Existing
// photos stay unless `images` lists the ones to keep (with their sizes): any left out are removed. The password is checked on the server.
export async function updateEntry(id, body, password, photos = [], { sizes = [], images = null, typedCountries = '' } = {}) {
  if (!isRemote) {
    const rows = readLocal()
    const row = rows.find((r) => r.id === id)
    if (!row) throw new SaveError('That note no longer exists')
    row.body = body.trim()
    row.countries = await countriesFor(row.body, typedCountries)
    if (images) row.images = images // the same photos, maybe with new sizes
    if (photos.length) {
      const added = await Promise.all(photos.map(toDataUrl))
      row.images = [...(row.images ?? []), ...added.map((u, i) => withSize(u, sizes[i]))]
    }
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(rows))
    } catch {
      throw new SaveError('Local storage is full (photos are big in local mode)')
    }
    return row
  }
  const countries = await countriesFor(body, typedCountries)
  if (photos.length || images) return updateEntryWithPhotos(id, body, password, photos, sizes, images, countries)
  const res = await callRpc('update_entry', { p_id: id, p_body: body, p_password: password }, countries)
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

// Delete a note (and its photos). The password is checked on the server, by the same function that edits.
export async function deleteEntry(id, password) {
  if (!isRemote) {
    writeLocalFilter(id)
    return
  }
  const form = new FormData()
  form.append('id', String(id))
  form.append('delete', '1')
  form.append('password', password)
  let res
  try {
    res = await fetch(`${URL}/functions/v1/update-entry`, { method: 'POST', headers: authHeaders, body: form })
  } catch {
    throw new SaveError("Couldn't reach the update function. Is update-entry deployed?")
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    if (err.error === 'wrong_password') throw new WrongPasswordError()
    if (err.error === 'not_found') return // already gone
    throw new SaveError(FRIENDLY[err.error] ?? reasonOf(res, err))
  }
}

function writeLocalFilter(id) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(readLocal().filter((r) => r.id !== id)))
}

// with new photos: the update-entry Edge Function checks the password, stores them, saves the note
async function updateEntryWithPhotos(id, body, password, photos, sizes, images, countries) {
  const form = new FormData()
  form.append('id', String(id))
  form.append('body', body)
  form.append('password', password)
  form.append('sizes', JSON.stringify(sizes))
  form.append('countries', JSON.stringify(countries)) // always sent on an edit, so clearing the box clears them
  if (images) form.append('images', JSON.stringify(images)) // existing photos, with their sizes
  photos.forEach((blob, i) => form.append('files', blob, `photo-${i}.${blob.type === 'image/gif' ? 'gif' : 'jpg'}`))
  let res
  try {
    res = await fetch(`${URL}/functions/v1/update-entry`, { method: 'POST', headers: authHeaders, body: form })
  } catch {
    log('update-entry request was blocked or failed: is the update-entry function deployed (with Verify JWT off)?')
    throw new SaveError("Couldn't reach the upload function. Is update-entry deployed?")
  }
  if (res.status === 404) {
    const err = await res.clone().json().catch(() => null)
    if (err?.error === 'not_found') throw new SaveError('That note no longer exists')
    log('update-entry function not found (404): deploy it in Supabase', { status: 404 })
    throw new SaveError('Adding photos to an old note is not set up yet (deploy update-entry)')
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    log('update-entry function failed', { status: res.status, error: err.error ?? err.message, detail: err.detail })
    if (err.error === 'wrong_password') throw new WrongPasswordError()
    throw new SaveError(FRIENDLY[err.error] ?? reasonOf(res, err))
  }
  return res.json()
}

// photos: array of Blobs (already shrunk by compressImage). With no connection the note waits on this device
// and { waiting: true } comes back instead of the saved note.
export async function addEntry(year, body, password, photos = [], sizes = [], endYear = null, typedCountries = '') {
  const countries = await countriesFor(body, typedCountries)
  if (!isRemote) {
    const images = (await Promise.all(photos.map(toDataUrl))).map((u, i) => withSize(u, sizes[i]))
    const entry = {
      id: crypto.randomUUID(),
      year,
      body: body.trim(),
      end_year: endYear,
      countries,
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

  const add = { kind: 'entry', year, endYear, body: body.trim(), countries, photos, sizes }
  try {
    return await sendEntry(add, password)
  } catch (e) {
    if (!(e instanceof Unreachable)) throw e
    if (add.body.length > 5000) throw new SaveError(FRIENDLY.too_long) // the server would refuse it later
    log('no connection: the note waits on this device')
    try {
      return await queueAdd(add)
    } catch {
      throw new SaveError('No connection, and this browser can’t keep it for later')
    }
  }
}

// an already saved note that is this one: did it arrive with only the answer lost?
export async function findEntry({ year, body, at }) {
  const since = new Date(Date.parse(at) - 10 * 60000).toISOString() // the attempt came just before `at`; clocks differ
  const res = await reach(
    `${URL}/rest/v1/entries?year=eq.${year}&created_at=gte.${encodeURIComponent(since)}&select=id,year,body,images,created_at`,
    { headers },
  )
  return res.ok ? (await res.json()).find((r) => r.body === body && body) : null
}

// Sends one note to the server; throws Unreachable if it can't be reached. `at` is when it was
// written, if that was earlier (offline).
export async function sendEntry({ year, endYear, body, countries, photos, sizes, at }, password) {
  // text only: the database function checks the password
  if (photos.length === 0) {
    const args = { p_year: year, p_body: body, p_password: password, ...(endYear !== null && { p_end_year: endYear }) }
    const send = (more) => callRpc('add_entry', { ...args, ...more }, countries.length ? countries : null)
    let res = await send(at && { p_created_at: at })
    if (at && res.status === 404) res = await send() // the database doesn't take a date yet: it gets today's
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      if (err.message === 'wrong_password') throw new WrongPasswordError()
      if (endYear !== null && (res.status === 404 || res.status === 400)) {
        throw new SaveError('Spans need the database update: run supabase/setup.sql again')
      }
      throw new Error('Could not save entry')
    }
    return { ...(await res.json()), images: [] }
  }

  // with photos: the add-entry Edge Function checks the password, stores the photos, saves the note
  const form = new FormData()
  form.append('year', String(year))
  form.append('body', body)
  form.append('password', password)
  form.append('sizes', JSON.stringify(sizes))
  if (countries.length) form.append('countries', JSON.stringify(countries)) // nothing to store: leave the column alone
  if (endYear !== null) form.append('end_year', String(endYear))
  if (at) form.append('created_at', at)
  photos.forEach((blob, i) => form.append('files', blob, `photo-${i}.${blob.type === 'image/gif' ? 'gif' : 'jpg'}`))
  let res
  try {
    res = await fetch(`${URL}/functions/v1/add-entry`, { method: 'POST', headers: authHeaders, body: form })
  } catch {
    await reach(`${URL}/rest/v1/entries?select=id&limit=1`, { headers }) // throws if there's simply no connection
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
    throw new SaveError(FRIENDLY[err.error] ?? reasonOf(res, err))
  }
  return res.json()
}
