// Edge Function "add-entry": adds a note with photos.
// It checks the notes password, uploads the photos to the "photos" bucket, then saves the note.
// Deploy it with the name "add-entry" and "Verify JWT" turned OFF (the site uses a publishable
// key, which isn't a JWT; the password check below is what protects it).
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })

const MAX_FILES = 6
const MAX_BYTES = 5 * 1024 * 1024
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}


// A photo's display size is stored after a "#" in its path ("2007/abc.jpg#s=m")
const SIZES = ['s', 'm', 'l']
const parseSizes = (raw: FormDataEntryValue | null): (string | null)[] => {
  try {
    const list = JSON.parse(String(raw ?? '[]'))
    return Array.isArray(list) ? list.map((s) => (SIZES.includes(s) ? s : null)) : []
  } catch {
    return []
  }
}
const withSize = (path: string, size: string | null | undefined) => (size ? `${path}#s=${size}` : path)

// the map's country names a note is about (an array of short strings; optional)
const parseCountries = (raw: FormDataEntryValue | null): string[] | null => {
  if (raw === null) return null
  try {
    const list = JSON.parse(String(raw))
    if (!Array.isArray(list)) return null
    return list.filter((c) => typeof c === 'string' && c.length > 0 && c.length <= 60).slice(0, 80)
  } catch {
    return null
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  try {
    const form = await req.formData()
    const year = Number(form.get('year'))
    const body = String(form.get('body') ?? '').trim()
    const password = String(form.get('password') ?? '')
    const files = form.getAll('files').filter((f): f is File => f instanceof File)
    const sizes = parseSizes(form.get('sizes'))
    const countries = parseCountries(form.get('countries')) ?? []
    const endRaw = form.get('end_year')
    const endYear = endRaw === null || endRaw === '' ? null : Number(endRaw) // optional: the note is a span

    // when it was written, if it was written offline (never in the future)
    const at = Date.parse(String(form.get('created_at') ?? ''))
    const written = Number.isNaN(at) ? {} : { created_at: new Date(Math.min(at, Date.now())).toISOString() }

    if (!Number.isInteger(year) || year === 0 || year < -13_800_000_000 || year > 3000) {
      return json({ error: 'bad_year' }, 400)
    }
    if (endYear !== null && (!Number.isInteger(endYear) || endYear === 0 || endYear <= year || endYear > 3000)) {
      return json({ error: 'bad_year' }, 400)
    }
    if (!body && files.length === 0) return json({ error: 'empty' }, 400)
    if (body.length > 5000) return json({ error: 'too_long' }, 400)
    if (files.length > MAX_FILES) return json({ error: 'too_many_photos' }, 400)
    for (const f of files) {
      if (!EXT[f.type]) return json({ error: 'bad_photo_type' }, 400)
      if (f.size > MAX_BYTES) return json({ error: 'photo_too_big' }, 400)
    }

    // The service key is supplied by Supabase. (New projects may expose it as a "secret key".)
    const serviceKey =
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ??
      JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey, {
      auth: { persistSession: false },
    })

    const { data: ok, error: pwError } = await supabase.rpc('check_password', {
      p_password: password,
    })
    if (pwError) return json({ error: 'server_error', detail: pwError.message }, 500)
    if (!ok) return json({ error: 'wrong_password' }, 401)

    const paths: string[] = []
    for (const file of files) {
      const path = `${year}/${crypto.randomUUID()}.${EXT[file.type]}`
      const { error } = await supabase.storage
        .from('photos')
        .upload(path, file, { contentType: file.type, upsert: false })
      if (error) {
        if (paths.length) await supabase.storage.from('photos').remove(paths)
        return json({ error: 'upload_failed', detail: error.message }, 500)
      }
      paths.push(path)
    }

    const { data, error } = await supabase
      .from('entries')
      .insert({ ...written, year, end_year: endYear, countries, body, images: paths.map((p, i) => withSize(p, sizes[i])) })
      .select()
      .single()
    if (error) {
      if (paths.length) await supabase.storage.from('photos').remove(paths)
      return json({ error: 'save_failed', detail: error.message }, 500)
    }
    return json(data)
  } catch (e) {
    return json({ error: 'server_error', detail: String(e) }, 500)
  }
})
