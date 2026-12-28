import { useEffect, useState, useSyncExternalStore } from 'react'
import { onWaitingAdds, waitingAdds } from '../../services/addQueue'
import { savePassword } from '../../services/entries'
import { onUploadProblem, uploadAdds, uploadProblem } from '../../services/uploads'
import AddedDate from '../AddedDate/AddedDate'
import { linkify } from '../../utils/linkify'
import './Waiting.css'

// eslint-disable-next-line react-refresh/only-export-components
export const useWaitingAdds = () => useSyncExternalStore(onWaitingAdds, waitingAdds)

const subscribeOnline = (fn) => {
  window.addEventListener('online', fn)
  window.addEventListener('offline', fn)
  return () => {
    window.removeEventListener('online', fn)
    window.removeEventListener('offline', fn)
  }
}

function Photo({ blob }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return url && <img src={url} alt="" className="size-m" />
}

// a note or phrase written offline: like a saved one, but grey until it has been uploaded
export function WaitingNote({ add, after }) {
  return (
    <div className="note note--waiting" title="Waiting to upload">
      <AddedDate at={add.at} after={after} />
      {add.body && <p>{linkify(add.body)}</p>}
      {add.photos?.length > 0 && (
        <div className="note__photos">{add.photos.map((blob, i) => <Photo key={i} blob={blob} />)}</div>
      )}
    </div>
  )
}

// "offline · 2 waiting to upload", and the password box if that's what the upload needs.
// `missing` names what couldn't be loaded ("notes").
export function WaitingStatus({ missing }) {
  const count = useWaitingAdds().length
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine)
  const problem = useSyncExternalStore(onUploadProblem, uploadProblem)
  const [password, setPassword] = useState('')
  const parts = [
    (!online || missing) && 'offline',
    missing && `your saved ${missing} will show once you’re connected`,
    count > 0 && `${count} waiting to upload`,
  ].filter(Boolean)
  if (!parts.length) return null
  return (
    <div className="waiting-status">
      <p role="status">{parts.join(' · ')}</p>
      {online && count > 0 && problem && problem !== 'password' && <p className="composer__error">{problem}</p>}
      {online && count > 0 && problem === 'password' && (
        <input
          type="password"
          className="composer__password"
          value={password}
          placeholder="Password to upload"
          aria-label="Password to upload"
          autoComplete="current-password"
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || !password) return
            savePassword(password)
            setPassword('')
            uploadAdds()
          }}
        />
      )}
    </div>
  )
}
