import { useEffect, useRef, useState } from 'react'
import { SaveError, WrongPasswordError, isRemote, listEntries, photoUrl, updateEntry } from '../../services/entries'
import { linkify } from '../../utils/linkify'
import Composer from './Composer'
import './YearPanel.css'

function Note({ entry, editable, onSaved }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const areaRef = useRef(null)

  // grow the box to fit the text
  useEffect(() => {
    const el = areaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [text, editing])

  const startEdit = (e) => {
    e.stopPropagation() // don't let the page-wide click jump to the composer
    if (!editable || editing || e.target.closest('a, img')) return
    if (window.getSelection()?.toString()) return // let people select text
    setText(entry.body || '')
    setError('')
    setPassword('') // editing always asks for the password; it is never saved or prefilled
    setEditing(true)
  }

  const save = async () => {
    const hasImages = entry.images?.length > 0
    if (busy || (!text.trim() && !hasImages) || (isRemote && !password)) return
    setBusy(true)
    setError('')
    try {
      const row = await updateEntry(entry.id, text, password)
      onSaved({ ...entry, body: row.body })
      setEditing(false)
    } catch (e) {
      if (e instanceof WrongPasswordError) {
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
      {editing ? (
        <div className="composer note__edit" onClick={(e) => e.stopPropagation()}>
          <textarea
            ref={areaRef}
            autoFocus
            rows={1}
            value={text}
            aria-label="Edit note"
            onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setEditing(false)
              else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save()
            }}
          />
          <div className="composer__bar">
            <span className="composer__spacer" />
            {isRemote && (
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
            <button type="button" className="note__cancel" onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button type="button" className="note__save" disabled={busy} onClick={save}>
              Save
            </button>
          </div>
        </div>
      ) : (
        entry.body && <p>{linkify(entry.body)}</p>
      )}
      {entry.images?.length > 0 && (
        <div className="note__photos">
          {entry.images.map((path) => (
            <a key={path} href={photoUrl(path)} target="_blank" rel="noopener noreferrer">
              <img src={photoUrl(path)} alt="" loading="lazy" />
            </a>
          ))}
        </div>
      )}
    </div>
  )
}

export default function YearPanel({ year, onEntryAdded, readOnly = false }) {
  const [entries, setEntries] = useState([])
  const areaRef = useRef(null)

  useEffect(() => {
    let current = true
    setEntries([])
    listEntries(year)
      .then((rows) => current && setEntries(rows))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [year])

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
        {entries.map((entry) => (
          <Note
            key={entry.id}
            entry={entry}
            editable={!readOnly}
            onSaved={(updated) => setEntries((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))}
          />
        ))}
        {/* the cursor lives after the last note (or top-left on a blank year) */}
        {!readOnly && (
          <Composer
            key={year}
            year={year}
            areaRef={areaRef}
            onAdded={(entry) => {
              setEntries((prev) => [...prev, entry])
              onEntryAdded?.(year)
            }}
          />
        )}
      </div>
    </div>
  )
}
