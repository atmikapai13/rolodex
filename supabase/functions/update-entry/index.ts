// Edge Function "update-entry": changes an existing note's text and/or adds photos to it.
// It checks the notes password, uploads the new photos to the "photos" bucket, then updates the note.
// Deploy it with the name "update-entry" and "Verify JWT" turned OFF (same as add-entry).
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
    const id = Number(form.get('id'))
    const body = String(form.get('body') ?? '').trim()
    const password = String(form.get('password') ?? '')
    const files = form.getAll('files').filter((f): f is File => f instanceof File)
    const sizes = parseSizes(form.get('sizes'))
    const countries = parseCountries(form.get('countries')) // null = leave as it is
    // existing photos sent back with new sizes (optional)
    let sent: string[] | null = null
    if (form.get('images') !== null) {
      try {
        const list = JSON.parse(String(form.get('images')))
        if (Array.isArray(list) && list.every((p) => typeof p === 'string')) sent = list
      } catch { /* handled below */ }
      if (!sent) return json({ error: 'bad_images' }, 400)
    }

    if (!Number.isInteger(id) || id <= 0) return json({ error: 'bad_id' }, 400)
    if (body.length > 5000) return json({ error: 'too_long' }, 400)
    for (const f of files) {
      if (!EXT[f.type]) return json({ error: 'bad_photo_type' }, 400)
      if (f.size > MAX_BYTES) return json({ error: 'photo_too_big' }, 400)
    }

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

    const { data: current, error: readError } = await supabase
      .from('entries')
      .select('year, images')
      .eq('id', id)
      .maybeSingle()
    if (readError) return json({ error: 'server_error', detail: readError.message }, 500)
    if (!current) return json({ error: 'not_found' }, 404)

    // delete the whole note, and the files of its photos
    if (form.get('delete') === '1') {
      const { error: delError } = await supabase.from('entries').delete().eq('id', id)
      if (delError) return json({ error: 'save_failed', detail: delError.message }, 500)
      const files = (current.images ?? []).map((p: string) => p.split('#s=')[0])
      if (files.length) await supabase.storage.from('photos').remove(files)
      return json({ deleted: true })
    }

    let existing: string[] = current.images ?? []
    let removed: string[] = []
    if (sent) {
      // the photos kept, with their sizes: each must already be on the note, and any left out are removed
      const base = (p: string) => p.split('#s=')[0]
      const have = existing.map(base)
      const keep = sent.map(base)
      if (new Set(keep).size !== keep.length || !keep.every((b) => have.includes(b))) {
        return json({ error: 'bad_images' }, 400)
      }
      removed = have.filter((b) => !keep.includes(b))
      existing = sent.map((p) => {
        const [b, s] = p.split('#s=')
        return withSize(b, SIZES.includes(s) ? s : null)
      })
    }
    if (existing.length + files.length > MAX_FILES) return json({ error: 'too_many_photos' }, 400)
    if (!body && existing.length + files.length === 0) return json({ error: 'empty' }, 400)

    const paths: string[] = []
    for (const file of files) {
      const path = `${current.year}/${crypto.randomUUID()}.${EXT[file.type]}`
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
      .update({
        body,
        images: [...existing, ...paths.map((p, i) => withSize(p, sizes[i]))],
        ...(countries !== null && { countries }),
      })
      .eq('id', id)
      .select()
      .single()
    if (error) {
      if (paths.length) await supabase.storage.from('photos').remove(paths)
      return json({ error: 'save_failed', detail: error.message }, 500)
    }
    // the note is saved: delete the files of photos that were taken off it
    if (removed.length) await supabase.storage.from('photos').remove(removed)
    return json(data)
  } catch (e) {
    return json({ error: 'server_error', detail: String(e) }, 500)
  }
})
