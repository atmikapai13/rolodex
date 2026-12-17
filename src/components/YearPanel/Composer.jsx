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

const MAX_PHOTOS = 6

export default function Composer({ year, onAdded, areaRef }) {
  const [text, setText] = useState('')
  const [photos, setPhotos] = useState([]) // { id, blob, url }
  const [password, setPassword] = useState(savedPassword())
  const [needsPassword, setNeedsPassword] = useState(isRemote && !savedPassword())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [focused, setFocused] = useState(false)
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
        setPhotos((prev) => [...prev, { id: url, blob, url }])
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

  const hasContent = text.trim() || photos.length
  const canSubmit = hasContent && (!needsPassword || password) && !busy

  const submit = async () => {
    if (!canSubmit) return
    setBusy(true)
    setError('')
    try {
      const entry = await addEntry(year, text, password, photos.map((p) => p.blob))
      if (isRemote) savePassword(password)
      setNeedsPassword(false)
      setText('')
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

  // the toolbar stays while you're in the note (so the photo button is reachable) or have a draft
  const showBar = focused || hasContent || error

  return (
    <div
      className="composer"
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false)
      }}
    >
      <textarea
        ref={areaRef}
        rows={1}
        value={text}
        aria-label={`New note for ${year}`}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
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
            <div key={photo.id} className="composer__thumb">
              <img src={photo.url} alt="" />
              <button type="button" aria-label="Remove photo" onClick={() => removePhoto(photo)}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {showBar && (
        <div className="composer__bar">
          <span className="composer__spacer" />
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
