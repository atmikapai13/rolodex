import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  SaveError,
  WrongPasswordError,
  forgetPassword,
  isRemote,
  listEntries,
  photoUrl,
  savePassword,
  savedPassword,
  updateEntry,
  deleteEntry,
} from '../../services/entries'
import { continueBullets, formatShortcut, indentBullets, linkify, typed } from '../../utils/linkify'
import { detectCountries } from '../../utils/countries'
import AddedDate from '../AddedDate/AddedDate'
import { glideIntoView } from '../../utils/glide'
import { compressImage } from '../../utils/image'
import { DEFAULT_SIZE, parsePhoto, withSize } from '../../utils/photo'
import { onUploaded } from '../../services/uploads'
import { whenBack } from '../../utils/whenBack'
import { useWaitingAdds, WaitingNote, WaitingStatus } from '../Waiting/Waiting'
import FormatBar from '../FormatBar/FormatBar'
import PhotoEdit from './PhotoEdit'
import { formatSpan } from '../../utils/time'
import Composer from './Composer'
import './YearPanel.css'

const sizeClass = (path) => {
  const { size } = parsePhoto(path)
  return size ? `size-${size}` : undefined
}

function Note({ entry, after, editable, onSaved, onDeleted }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [photos, setPhotos] = useState([]) // new photos to add to this note: { id, blob, url, size }
  const [country, setCountry] = useState('') // countries typed by hand (not just named in the text), comma-separated
  const [confirmDelete, setConfirmDelete] = useState(false) // the Delete button asks once more
  const [removed, setRemoved] = useState([]) // paths of photos already on this note that were crossed out
  const [sizes, setSizes] = useState({}) // sizes picked for the photos already on this note: path -> 's'|'m'|'l'
  const [dropping, setDropping] = useState(false) // an image is being dragged over the page
  const areaRef = useRef(null)
  const photosRef = useRef([])
  photosRef.current = photos
  const MAX_PHOTOS = 6

  const clearPhotos = () => {
    photosRef.current.forEach((p) => URL.revokeObjectURL(p.url))
    setPhotos([])
  }
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)), [])

  const addFiles = async (fileList) => {
    const files = [...fileList].filter((f) => f.type.startsWith('image/'))
    if (!files.length) {
      if (fileList.length) setError("That doesn't look like an image")
      return
    }
    setError('')
    for (const file of files) {
      if ((entry.images?.length ?? 0) + photosRef.current.length >= MAX_PHOTOS) {
        setError(`Up to ${MAX_PHOTOS} photos per note`)
        break
      }
      try {
        const blob = await compressImage(file)
        const url = URL.createObjectURL(blob)
        photosRef.current = [...photosRef.current, { id: url, blob, url, size: DEFAULT_SIZE }]
        setPhotos(photosRef.current)
      } catch {
        setError("Couldn't read that image")
      }
    }
  }
  const addFilesRef = useRef(null)
  addFilesRef.current = addFiles

  // While this note is being edited, images dropped anywhere on the page are added to it.
  useEffect(() => {
    if (!editing || !editable) return
    let depth = 0
    const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files')
    const enter = (e) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth++
      setDropping(true)
    }
    const over = (e) => hasFiles(e) && e.preventDefault()
    const leave = (e) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (!depth) setDropping(false)
    }
    const drop = (e) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDropping(false)
      addFilesRef.current?.(e.dataTransfer.files)
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
      setDropping(false)
    }
  }, [editing, editable])

  // the timeline is view-only: an edit box left open in the wheel closes as soon as the view changes
  const [wasEditable, setWasEditable] = useState(editable)
  if (wasEditable !== editable) {
    setWasEditable(editable)
    if (!editable) {
      setEditing(false)
      clearPhotos()
      setPassword('')
      setError('')
    }
  }

  // grow the box to fit the text
  useEffect(() => {
    const el = areaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [text, editing])

  // opened for editing, it glides into full view (once its box and buttons are drawn)
  useLayoutEffect(() => {
    if (!editing) return
    areaRef.current?.focus({ preventScroll: true }) // autoFocus would jump there
    const frame = requestAnimationFrame(() => glideIntoView(areaRef.current?.closest('.composer')))
    return () => cancelAnimationFrame(frame)
  }, [editing])

  const startEdit = (e) => {
    e.stopPropagation() // don't let the page-wide click jump to the composer
    if (!editable || editing || e.target.closest('a, img, .yt-embed')) return
    if (window.getSelection()?.toString()) return // let people select text
    setText(indentBullets(entry.body || ''))
    setError('')
    clearPhotos()
    setSizes({})
    setRemoved([])
    setConfirmDelete(false)
    setCountry('')
    // fill the box with the countries that were typed in, not the ones the text itself names
    detectCountries(entry.body || '').then((found) =>
      setCountry((entry.countries ?? []).filter((c) => !found.includes(c)).join(', ')),
    )
    setPassword(savedPassword()) // the browser remembers the password once it has been entered
    setEditing(true)
  }

  const remove = async () => {
    if (busy || (isRemote && !password)) return
    setBusy(true)
    setError('')
    try {
      await deleteEntry(entry.id, password)
      if (isRemote) savePassword(password)
      onDeleted(entry)
    } catch (e) {
      setConfirmDelete(false)
      if (e instanceof WrongPasswordError) {
        forgetPassword()
        setPassword('')
        setError('Wrong password')
      } else {
        setError(e instanceof SaveError ? e.message : 'Could not delete')
      }
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    const hasImages = (entry.images ?? []).some((p) => !removed.includes(p))
    if (busy || (!text.trim() && !hasImages && !photos.length) || (isRemote && !password)) return
    setBusy(true)
    setError('')
    try {
      // photos already on the note: send them back only if one of their sizes was changed
      const kept = (entry.images ?? [])
        .filter((path) => !removed.includes(path))
        .map((path) => withSize(parsePhoto(path).base, sizes[path] ?? parsePhoto(path).size))
      const resized = removed.length > 0 || kept.some((path) => !entry.images.includes(path))
      const row = await updateEntry(entry.id, text, password, photos.map((p) => p.blob), {
        sizes: photos.map((p) => p.size),
        images: resized ? kept : null,
        typedCountries: country,
      })
      if (isRemote) savePassword(password)
      onSaved({ ...entry, body: row.body, images: row.images ?? entry.images, countries: row.countries ?? entry.countries })
      clearPhotos()
      setEditing(false)
    } catch (e) {
      if (e instanceof WrongPasswordError) {
        forgetPassword()
        setPassword('')
        setError('Wrong password')
      } else {
        setError(e instanceof SaveError ? e.message : 'Could not save the change')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`note${editable ? ' is-editable' : ''}`} onClick={startEdit}>
      {!(editing && editable) && entry.created_at && (
        <AddedDate at={entry.created_at} after={after} />
      )}
      {editing && editable ? (
        <div
          className={`composer note__edit${dropping ? ' is-dropping' : ''}`}
          onClick={(e) => e.stopPropagation()}
        >
          {entry.created_at && <AddedDate at={entry.created_at} after={after} />}
          <textarea
            ref={areaRef}
            rows={1}
            value={text}
            aria-label="Edit note"
            onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
            onChange={(e) => typed(e, setText)}
            onPaste={(e) => {
              const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
              if (files.length) {
                e.preventDefault()
                addFiles(files)
              }
            }}
            onKeyDown={(e) => {
              if (formatShortcut(e, setText) || continueBullets(e, setText)) return
              if (e.key === 'Escape') setEditing(false)
              else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save()
            }}
          />
          {((entry.images ?? []).some((p) => !removed.includes(p)) || photos.length > 0) && (
            <div className="composer__thumbs">
              {(entry.images ?? []).filter((path) => !removed.includes(path)).map((path) => (
                <PhotoEdit
                  key={path}
                  src={photoUrl(path)}
                  size={sizes[path] ?? parsePhoto(path).size}
                  onSize={(size) => setSizes((prev) => ({ ...prev, [path]: size }))}
                  onRemove={() => setRemoved((prev) => [...prev, path])}
                />
              ))}
              {photos.map((photo) => (
                <PhotoEdit
                  key={photo.id}
                  src={photo.url}
                  size={photo.size}
                  onSize={(size) => setPhotos((prev) => prev.map((p) => (p.id === photo.id ? { ...p, size } : p)))}
                  onRemove={() => {
                    URL.revokeObjectURL(photo.url)
                    setPhotos((prev) => prev.filter((p) => p.id !== photo.id))
                  }}
                />
              ))}
            </div>
          )}
          <div className="composer__bar">
            <button
              type="button"
              className={`note__delete${confirmDelete ? ' is-sure' : ''}`}
              disabled={busy}
              onClick={() => (confirmDelete ? remove() : setConfirmDelete(true))}
              onBlur={() => setConfirmDelete(false)}
            >
              {confirmDelete ? 'Really delete?' : 'Delete'}
            </button>
            <FormatBar areaRef={areaRef} value={text} setValue={setText} />
            <span className="composer__spacer" />
            {isRemote && !savedPassword() && (
              <input
                type="password"
                className="composer__password"
                value={password}
                placeholder="Password"
                autoComplete="current-password"
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && save()}
              />
            )}
            {error && <span className="composer__error">{error}</span>}
            <input
            type="text"
            className="composer__country"
            value={country}
            placeholder="Country"
            aria-label="Country"
            autoComplete="off"
            onChange={(e) => setCountry(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
          />
            <button type="button" className="note__cancel" onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button type="button" className="note__save" disabled={busy} onClick={save}>
              Save
            </button>
          </div>
        </div>
      ) : (
        <>
          {entry.end_year != null && <p className="note__span">{formatSpan(entry.year, entry.end_year)}</p>}
          {entry.body && <p>{linkify(entry.body)}</p>}
        </>
      )}
      {/* while editing, the photos are shown in the editor above (with their size toggles) */}
      {!(editing && editable) && entry.images?.length > 0 && (
        <div className="note__photos">
          {entry.images.map((path) => (
            <a key={path} href={photoUrl(path)} target="_blank" rel="noopener noreferrer">
              <img src={photoUrl(path)} alt="" loading="lazy" className={sizeClass(path)} />
            </a>
          ))}
        </div>
      )}
    </div>
  )
}

export default function YearPanel({ year, endYear = null, onClearSpan, onEntryAdded, onEntryEdited, readOnly = false }) {
  const [entries, setEntries] = useState([])
  const areaRef = useRef(null)

  const waiting = useWaitingAdds().filter((a) => a.kind === 'entry' && a.year === year) // written offline, not uploaded yet
  const [missing, setMissing] = useState(false) // the saved notes couldn't be loaded

  useEffect(() => {
    let current = true
    let stop = null // set while trying again
    setEntries([])
    setMissing(false)
    const load = () =>
      listEntries(year)
        .then((rows) => {
          stop?.()
          if (!current) return
          setMissing(false)
          // keep anything saved while they were loading
          setEntries((prev) => [...rows, ...prev.filter((x) => !rows.some((r) => r.id === x.id))])
        })
        .catch(() => {
          if (!current) return
          setMissing(true)
          stop ??= whenBack(load)
        })
    load()
    return () => {
      current = false
      stop?.()
    }
  }, [year])

  // one written offline has been uploaded: it takes its place among the saved ones
  useEffect(
    () =>
      onUploaded((kind, row) => {
        if (kind !== 'entry' || row.year !== year) return
        setEntries((prev) =>
          prev.some((x) => x.id === row.id) ? prev : [...prev, row].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)),
        )
      }),
    [year],
  )

  // the whole page is the note: click anywhere to start typing
  const focusComposer = (e) => {
    if (readOnly || e.target.closest('input, button, textarea, a, img')) return
    if (window.getSelection()?.toString()) return // let people select text
    const el = areaRef.current
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    el.scrollIntoView({ block: 'nearest' })
  }

  return (
    <div className="year-panel" onClick={focusComposer}>
      <div className="year-panel__page">
        {entries.map((entry, i) => (
          <Note
            key={entry.id}
            entry={entry}
            after={entries[i - 1]?.created_at}
            editable={!readOnly}
            onDeleted={(gone) => {
              setEntries((prev) => prev.filter((x) => x.id !== gone.id))
              onEntryEdited?.()
            }}
            onSaved={(updated) => {
              setEntries((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
              onEntryEdited?.()
            }}
          />
        ))}
        {waiting.map((a, i) => <WaitingNote key={a.key} add={a} after={waiting[i - 1]?.at ?? entries.at(-1)?.created_at} />)}
        {/* the cursor lives after the last note (or top-left on a blank year) */}
        {!readOnly && (
          <Composer
            key={year}
            year={year}
            after={waiting.at(-1)?.at ?? entries.at(-1)?.created_at}
            endYear={endYear}
            onClearSpan={onClearSpan}
            areaRef={areaRef}
            onAdded={(entry) => {
              if (!entry.waiting) setEntries((prev) => [...prev, entry]) // a waiting one shows from the queue
              onEntryAdded?.(year)
            }}
          />
        )}
        <WaitingStatus missing={missing && 'entries'} />
      </div>
    </div>
  )
}
