// Uploads the notes and phrases that were written offline (addQueue.js), oldest first.
import { forgetAdd, refreshAdds } from './addQueue'
import { findEntry, forgetPassword, isRemote, savedPassword, sendEntry, WrongPasswordError } from './entries'
import { Unreachable } from './outbox'
import { findPhrase, sendPhrase } from './phrases'
import { logError } from '../utils/log'

const KINDS = { entry: [sendEntry, findEntry], phrase: [sendPhrase, findPhrase] }

const listeners = new Set()
// fn(kind, row) is told of each one that has been uploaded
export const onUploaded = (fn) => (listeners.add(fn), () => listeners.delete(fn))

let problem = '' // why the upload stopped, if not for lack of a connection: 'password' or a message
const watchers = new Set()
export const uploadProblem = () => problem
export const onUploadProblem = (fn) => (watchers.add(fn), () => watchers.delete(fn))
const setProblem = (next) => {
  problem = next
  watchers.forEach((fn) => fn())
}

let running = null
// two open tabs mustn't upload the same ones at once
const lock = (fn) => (navigator.locks ? navigator.locks.request('rolodex-adds', fn) : fn())

export function uploadAdds() {
  if (!isRemote) return Promise.resolve()
  running ??= lock(upload)
    .catch((e) => logError('uploading failed', e))
    .finally(() => (running = null))
  return running
}

async function upload() {
  const adds = await refreshAdds()
  if (!adds.length) return setProblem('')
  const password = savedPassword()
  if (!password) return setProblem('password')
  let trouble = ''
  for (const add of adds) {
    const [send, find] = KINDS[add.kind]
    try {
      // it may have arrived before, with only the answer lost
      const row = (await find(add, password)) ?? (await send(add, password))
      await forgetAdd(add.key)
      listeners.forEach((fn) => fn(add.kind, row))
    } catch (e) {
      if (e instanceof Unreachable) break
      logError('uploading one failed', e)
      if (e instanceof WrongPasswordError) {
        forgetPassword()
        trouble = 'password'
        break
      }
      trouble = e.message // it stays waiting; the others needn't
    }
  }
  setProblem(trouble)
}
