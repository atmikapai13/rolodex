// Offline support for saving: changes that can't reach the server wait here, in order, until they can.
// Nothing in this file knows about Supabase or the browser; what it needs is handed to it.
//
// A change ("op") is { kind, id, value }. `kind` is 'body' (value '' deletes; add: true for a new one,
// whose id is a stand-in until the server gives it a real one), 'details', 'summary', 'source', 'slang',
// 'starred' or 'lookup'.

// The server couldn't be reached: try again later. Anything else thrown by `send` is a real refusal.
export class Unreachable extends Error {}

const when = (r) => Date.parse(r.looked_at ?? r.created_at) || 0

// The list as it will be once these changes arrive.
export function applyOps(rows, ops) {
  let out = rows
  for (const { kind, id, value, add, at } of ops) {
    const change = (fields) => (out = out.map((r) => (r.id === id ? { ...r, ...fields(r) } : r)))
    if (kind === 'body' && add) out = [...out.filter((r) => r.id !== id), { id, body: value, created_at: at }]
    else if (kind === 'body' && !value) out = out.filter((r) => r.id !== id)
    else if (kind === 'body') change((r) => (r.body === value ? {} : { body: value, summary: null, details: null }))
    else if (kind === 'lookup') change((r) => ({ lookups: (r.lookups ?? 1) + 1, looked_at: at }))
    else if (kind === 'summary') change((r) => ({ summary: value || r.details?.summary }))
    else if (kind === 'details') change((r) => ({ details: value, summary: !r.summary || r.summary === r.details?.summary ? value?.summary : r.summary }))
    else change(() => ({ [kind]: value }))
  }
  return [...out].sort((a, b) => when(a) - when(b)) // the sort keeps ties in order
}

// storage: getItem/setItem. send(op, password) -> the saved row for 'body'. find(text) -> an already
// saved row with exactly that text. sent(op) is told of every change the server has accepted.
export function createOutbox({ storage, send, find, sent, newId, now = () => new Date().toISOString(), lock = (fn) => fn() }) {
  const QUEUE = 'rolodex:morphemes:queue'
  const IDS = 'rolodex:morphemes:ids' // stand-in id -> the real one, for pages still holding the stand-in
  const read = (key, empty) => JSON.parse(storage.getItem(key) || empty)
  const queue = () => read(QUEUE, '[]')
  const listeners = new Set()
  const keep = (ops) => {
    storage.setItem(QUEUE, JSON.stringify(ops))
    listeners.forEach((fn) => fn(ops.length))
  }
  const real = (id) => read(IDS, '{}')[id] ?? id
  let flushing = null

  // Save one change now if possible, else queue it. Returns the row for a 'body' change.
  async function write(change, password) {
    const add = change.kind === 'body' && change.id === null
    const op = { ...change, id: add ? `new-${newId()}` : real(change.id), add, at: now(), uid: newId() }
    let tried = false
    // straight to the server only if nothing is waiting: changes must arrive in the order they were made
    if (queue().length === 0) {
      try {
        const row = await send(add ? { ...op, id: null } : op, password)
        await sent(add ? { ...op, id: row.id, row } : { ...op, row })
        return row
      } catch (e) {
        if (!(e instanceof Unreachable)) throw e
        tried = true // it may have arrived and only the answer got lost
      }
    }
    const ops = queue()
    // deleting something the server never saw: just forget everything about it
    if (op.kind === 'body' && !op.value && ops.some((o) => o.add && o.id === op.id && !o.tried)) {
      keep(ops.filter((o) => o.id !== op.id))
    } else keep([...ops, { ...op, tried }])
    return { id: op.id, body: op.value, created_at: op.at }
  }

  // Send what's waiting, oldest first. Returns the morphemes that were new, so they can be looked up.
  // Stops quietly if the server can't be reached, and throws if it refuses (the change stays queued).
  function flush(password) {
    flushing ??= lock(async () => {
      const added = []
      for (;;) {
        const op = queue()[0]
        if (!op) return added
        try {
          let row = op.add && op.tried ? await find(op.value) : null
          if (!row) {
            keep(queue().map((o) => (o.uid === op.uid ? { ...o, tried: true } : o)))
            row = await send(op.add ? { ...op, id: null } : op, password)
          }
          await sent({ ...op, id: op.add ? row.id : op.id, row })
          let rest = queue().filter((o) => o.uid !== op.uid)
          if (op.add) {
            storage.setItem(IDS, JSON.stringify({ ...read(IDS, '{}'), [op.id]: row.id }))
            rest = rest.map((o) => (o.id === op.id ? { ...o, id: row.id } : o))
            added.push({ id: op.id, body: op.value })
          }
          keep(rest)
        } catch (e) {
          if (e instanceof Unreachable) return added
          throw e
        }
      }
    }).finally(() => (flushing = null))
    return flushing
  }

  return {
    write,
    flush,
    pending: () => queue().length,
    // server rows with what's waiting laid over them
    view: (rows) => applyOps(rows, queue()),
    subscribe: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
  }
}
