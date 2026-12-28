// New notes and phrases written with no internet wait here (in IndexedDB, which can hold photos too)
// until they can be uploaded: see uploads.js. Only additions wait; changes to saved ones need internet.
//
// What waits ("add") is { key, kind: 'entry' | 'phrase', at, body, ... }; `at` is when it was written.

const open = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open('rolodex-adds', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('adds', { keyPath: 'key', autoIncrement: true })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

async function run(mode, act) {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('adds', mode)
      const req = act(tx.objectStore('adds'))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

let waiting = [] // oldest first
const listeners = new Set()
export const waitingAdds = () => waiting
export const onWaitingAdds = (fn) => (listeners.add(fn), () => listeners.delete(fn))

// look again at what's stored (another tab may have changed it)
export async function refreshAdds() {
  const next = await run('readonly', (s) => s.getAll())
  if (next.length || waiting.length) {
    waiting = next
    listeners.forEach((fn) => fn())
  }
  return next
}

// Throws if this browser can't store it, so the text is never thought safe when it isn't.
export async function queueAdd(add) {
  const at = new Date().toISOString()
  const key = await run('readwrite', (s) => s.add({ ...add, at }))
  navigator.storage?.persist?.().catch(() => {}) // ask the browser not to clear it to save space
  await refreshAdds()
  return { waiting: true, key }
}

export async function forgetAdd(key) {
  await run('readwrite', (s) => s.delete(key))
  return refreshAdds()
}
