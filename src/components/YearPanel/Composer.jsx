import { useEffect, useRef, useState } from 'react'
import {
  addEntry,
  forgetPassword,
  isRemote,
  savePassword,
  savedPassword,
  SaveError,
  WrongPasswordError,
} from '../../services/entries'
import { compressImage } from '../../utils/image'
import { log, logError } from '../../utils/log'
import { continueBullets, formatShortcut, typed } from '../../utils/linkify'
import { DEFAULT_SIZE } from '../../utils/photo'
import { formatSpan } from '../../utils/time'
import AddedDate from '../AddedDate/AddedDate'
import FormatBar from '../FormatBar/FormatBar'
import PhotoEdit from './PhotoEdit'

const MAX_PHOTOS = 6

export default function Composer({ year, after, endYear = null, onClearSpan, onAdded, areaRef }) {
  const [text, setText] = useState('')
  const [photos, setPhotos] = useState([]) // { id, blob, url, size }
  const [country, setCountry] = useState('') // typed by hand, comma-separated
  const [password, setPassword] = useState(savedPassword())
  const [needsPassword, setNeedsPassword] = useState(isRemote && !savedPassword())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [focused, setFocused] = useState(false)
  const [dropping, setDropping] = useState(false) // an image is being dragged over the page
  const fileRef = useRef(null)
  const urlsRef = useRef([])

  // auto-grow like the Notes app
  useEffect(() => {
    const el = areaRef.current
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [text, areaRef])

  // free the photo previews when this note goes away
  useEffect(() => () => urlsRef.current.forEach((u) => URL.revokeObjectURL(u)), [])

  // Drop images anywhere on the page (not just on the note box). The page has to say it accepts the
  // drop, or the browser would open the image in the tab instead.
  const addFilesRef = useRef(null)
  useEffect(() => {
    let depth = 0
    const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files')
    const enter = (e) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      if (document.querySelector('.note__edit')) return // an old note is being edited: it takes the drop
      depth++
      setDropping(true)
    }
    const over = (e) => {
      if (hasFiles(e)) e.preventDefault()
    }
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
      if (document.querySelector('.note__edit')) return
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
    }
  }, [])

  const addFiles = async (fileList) => {
    const files = [...fileList].filter((f) => f.type.startsWith('image/'))
    log('photo picker returned', {
      picked: fileList.length,
      images: files.length,
      types: [...fileList].map((f) => f.type || 'unknown'),
    })
    if (!files.length) {
      if (fileList.length) setError("That doesn't look like an image")
      return
    }
    setError('')
    for (const file of files) {
      if (urlsRef.current.length >= MAX_PHOTOS) {
        setError(`Up to ${MAX_PHOTOS} photos per note`)
        break
      }
      try {
        const blob = await compressImage(file)
        const url = URL.createObjectURL(blob)
        urlsRef.current.push(url)
        setPhotos((prev) => [...prev, { id: url, blob, url, size: DEFAULT_SIZE }])
        log('photo ready', { name: file.name, from: file.size, to: blob.size })
      } catch (e) {
        logError('photo failed', e, { name: file.name, type: file.type, size: file.size })
        setError(e.message)
      }
    }
  }

  const removePhoto = (photo) => {
    URL.revokeObjectURL(photo.url)
    urlsRef.current = urlsRef.current.filter((u) => u !== photo.url)
    setPhotos((prev) => prev.filter((p) => p.id !== photo.id))
  }

  const hasContent = Boolean(text.trim() || photos.length)
  const canSubmit = hasContent && (!needsPassword || password) && !busy

  const submit = async () => {
    if (!canSubmit) return
    setBusy(true)
    setError('')
    try {
      const entry = await addEntry(year, text, password, photos.map((p) => p.blob), photos.map((p) => p.size), endYear, country)
      if (isRemote) savePassword(password)
      setNeedsPassword(false)
      setText('')
      setCountry('')
      photos.forEach((p) => URL.revokeObjectURL(p.url))
      urlsRef.current = []
      setPhotos([])
      onAdded(entry)
      areaRef.current?.focus() // keep writing
    } catch (e) {
      logError('saving note failed', e, { year, photos: photos.length })
      if (e instanceof WrongPasswordError) {
        forgetPassword()
        setPassword('')
        setNeedsPassword(true)
        setError('Wrong password')
      } else if (e instanceof SaveError) {
        setError(e.message)
      } else {
        setError('Could not save. Try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  addFilesRef.current = addFiles

  // the toolbar stays while you're in the note (so the photo button is reachable) or have a draft
  const showBar = focused || hasContent || error || endYear !== null

  return (
    <div
      className={`composer${dropping ? ' is-dropping' : ''}`}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false)
      }}
    >
      {/* today's date appears with the first letter; its place is kept, so nothing moves */}
      <AddedDate at={new Date().toISOString()} after={after} hidden={!hasContent} />
      <textarea
        ref={areaRef}
        rows={1}
        value={text}
        aria-label={`New note for ${year}`}
        onChange={(e) => typed(e, setText)}
        onKeyDown={(e) => {
          if (formatShortcut(e, setText) || continueBullets(e, setText)) return
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit()
        }}
        onPaste={(e) => {
          const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
          if (files.length) {
            e.preventDefault()
            addFiles(files)
          }
        }}
      />

      {/* outside the toolbar on purpose: the toolbar hides when the file dialog steals focus */}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          addFiles(e.target.files)
          e.target.value = ''
        }}
      />

      {photos.length > 0 && (
        <div className="composer__thumbs">
          {photos.map((photo) => (
            <PhotoEdit
              key={photo.id}
              src={photo.url}
              size={photo.size}
              onSize={(size) => setPhotos((prev) => prev.map((p) => (p.id === photo.id ? { ...p, size } : p)))}
              onRemove={() => removePhoto(photo)}
            />
          ))}
        </div>
      )}

      {showBar && (
        <div className="composer__bar">
          <FormatBar areaRef={areaRef} value={text} setValue={setText} />
          <span className="composer__spacer" />
          {endYear !== null && (
            <span className="composer__span">
              Span {formatSpan(year, endYear)}
              <button type="button" aria-label="Make this a single year" onClick={onClearSpan}>
                ×
              </button>
            </span>
          )}
          {needsPassword && (
            <input
              type="password"
              className="composer__password"
              value={password}
              placeholder="Password"
              autoComplete="current-password"
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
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
            onKeyDown={(e) => e.key === 'Enter' && submit()}
          />
          <button
            type="button"
            className="composer__photo"
            aria-label="Add photos"
            onClick={() => fileRef.current.click()}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="3" />
              <circle cx="9" cy="10" r="1.6" />
              <path d="M21 16l-5-5-8 8" />
            </svg>
          </button>
          <button
            type="button"
            className="composer__submit"
            onClick={submit}
            disabled={!canSubmit}
            aria-label="Add note"
          >
            ↑
          </button>
        </div>
      )}
    </div>
  )
}
