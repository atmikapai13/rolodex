// Exports every note (text and photo paths, not the photo files) from Supabase into backup/ (one file per decade, plus bc.json and deep-time.json).
// Also serves as the weekly request that keeps the free Supabase project from pausing.
// Usage: VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... node scripts/backup-entries.mjs

import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'

const URL = process.env.VITE_SUPABASE_URL
const KEY = process.env.VITE_SUPABASE_ANON_KEY
const OUT = process.env.BACKUP_DIR || 'backup'
const PAGE = 1000

if (!URL || !KEY) {
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY')
  process.exit(1)
}

// legacy anon keys are JWTs (send as Bearer too); newer publishable keys go in apikey only
const headers = { apikey: KEY, ...(KEY.startsWith('eyJ') ? { Authorization: `Bearer ${KEY}` } : {}) }

const all = []
for (let offset = 0; ; offset += PAGE) {
  const res = await fetch(
    `${URL}/rest/v1/entries?select=id,year,body,images,created_at&order=year.asc,created_at.asc,id.asc&limit=${PAGE}&offset=${offset}`,
    { headers },
  )
  if (!res.ok) {
    console.error(`Supabase responded ${res.status}: ${await res.text()}`)
    process.exit(1)
  }
  const rows = await res.json()
  all.push(...rows)
  if (rows.length < PAGE) break
}

// CE years -> one file per decade; BC years -> bc.json; before 10,000 BC -> deep-time.json
const fileFor = (year) =>
  year < -10000 ? 'deep-time' : year < 0 ? 'bc' : `${Math.floor(year / 10) * 10}s`
const byDecade = new Map()
for (const entry of all) {
  const name = fileFor(entry.year)
  if (!byDecade.has(name)) byDecade.set(name, [])
  byDecade.get(name).push(entry)
}

await mkdir(OUT, { recursive: true })
// remove stale decade files so deleted entries disappear from the backup
for (const file of await readdir(OUT)) {
  if (/^(\d+s|bc|deep-time)\.json$/.test(file)) await rm(`${OUT}/${file}`)
}
for (const [name, entries] of byDecade) {
  await writeFile(`${OUT}/${name}.json`, JSON.stringify(entries, null, 2) + '\n')
}
// always changes, so the weekly run leaves a commit and the repo stays "active"
await writeFile(`${OUT}/last-backup.txt`, new Date().toISOString() + '\n')

console.log(`Backed up ${all.length} entries into ${byDecade.size} file(s).`)
