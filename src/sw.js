// Service worker: the site's own files (and its fonts) are kept on the device, so it opens offline.
// vite.config.js fills in the two placeholders when the site is built. Your data is not handled here.
const CACHE = 'rolodex-__VERSION__'
const FONTS = 'rolodex-fonts'
const FILES = __FILES__

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('rolodex-') && k !== CACHE && k !== FONTS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

// ignoreVary: the page asks for its scripts with different headers from the ones they were stored with,
// and a server's "Vary: Origin" would then hide the kept copy just when there's nothing else
const match = (request) => caches.match(request, { ignoreVary: true })

const keptOrFetched = async (request, name) => {
  const kept = await match(request)
  if (kept) return kept
  const res = await fetch(request)
  if (name && (res.ok || res.type === 'opaque')) (await caches.open(name)).put(request, res.clone())
  return res
}

self.addEventListener('fetch', (e) => {
  const { request } = e
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(keptOrFetched(request, FONTS))
  } else if (url.origin !== self.location.origin) {
    return // the database, the dictionary: straight to the internet
  } else if (request.mode === 'navigate') {
    // the newest page when there's a connection, the kept one when there isn't (or it's crawling)
    e.respondWith(fetch(request, { signal: AbortSignal.timeout(4000) }).catch(() => match('./')))
  } else {
    e.respondWith(keptOrFetched(request))
  }
})
