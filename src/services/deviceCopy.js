// The last list the server sent, kept on this device (IndexedDB: the definitions are too big for
// localStorage to be safe) so it can be read with no internet. If the browser won't store it, offline
// reading is simply unavailable: none of this may get in the way of using the page online.

const open = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open('rolodex', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('copies')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

async function run(mode, act) {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('copies', mode)
      const req = act(tx.objectStore('copies'))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export const readCopy = () => run('readonly', (s) => s.get('morphemes')).catch(() => undefined)
export const writeCopy = (rows) => run('readwrite', (s) => s.put(rows, 'morphemes')).catch(() => {})
