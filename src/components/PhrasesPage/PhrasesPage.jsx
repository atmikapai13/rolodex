import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { forgetPassword, isRemote, savePassword, savedPassword, SaveError, WrongPasswordError } from '../../services/entries'
import { Unreachable } from '../../services/outbox'
import { listPhrases, savePhrase } from '../../services/phrases'
import { onUploaded, uploadAdds } from '../../services/uploads'
import AddedDate from '../AddedDate/AddedDate'
import { continueBullets, formatShortcut, indentBullets, typed } from '../../utils/linkify'
import { logError } from '../../utils/log'
import { whenBack } from '../../utils/whenBack'
import FoldedText, { hasFold } from '../FoldedText/FoldedText'
import FormatBar from '../FormatBar/FormatBar'
import { useWaitingAdds, WaitingNote, WaitingStatus } from '../Waiting/Waiting'
import '../YearPanel/YearPanel.css' // phrases look like the notes: .note, .note__date, .composer
import './PhrasesPage.css'

// the note being written takes over the screen (PhrasesPage.css)
const onPhone = () => window.matchMedia('(max-width: 700px)').matches

// a text box as tall as its text, with its formatting buttons. Return starts a new line (or the next bullet
// point, if you're in a list). The arrow, Cmd/Ctrl+Enter or leaving the box saves: Escape on a keyboard,
// putting the keyboard away on a phone
function Box({ ref, value, onChange, onSave, ...rest }) {
  const own = useRef(null)
  const area = ref ?? own
  useLayoutEffect(() => {
    const el = area.current
    const scroller = el.closest('.phrases-page__writing, .phrases-page')
    const top = scroller.scrollTop
    // to measure it, it has to shrink to one line. A margin holds its place meanwhile, so the page never gets
    // shorter, which would send it back to the top
    el.style.marginBottom = `${el.offsetHeight}px`
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
    el.style.marginBottom = ''
    scroller.scrollTop = top
    // writing at the end, the page follows (on a phone FormatBar sees to that)
    if (onPhone() || document.activeElement !== el || el.selectionEnd < el.value.length) return
    const under = el.getBoundingClientRect().bottom + 72 - scroller.getBoundingClientRect().bottom // 72: the buttons
    if (under > 0) scroller.scrollBy(0, under)
  }, [area, value])
  return (
    <>
      <textarea
        ref={area}
        rows={1}
        autoComplete="off" // or an iPhone offers to fill in contact details and dates
        enterKeyHint="enter"
        value={value}
        onChange={(e) => typed(e, onChange)}
        onKeyDown={(e) => {
          if (formatShortcut(e, onChange)) return
          if (e.key === 'Escape') return e.target.blur() // which saves, like any way of leaving
          if (continueBullets(e, onChange)) return
          if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || e.nativeEvent.isComposing) return
          e.preventDefault()
          onSave()
        }}
        {...rest}
      />
      <FormatBar areaRef={area} value={value} setValue={onChange} onSave={onSave} />
    </>
  )
}

const LENGTHS = [['all', 'All'], ['short', 'Short'], ['long', 'Long']]

// The Notes page, which the quotation-mark icon opens (#/notes): a blank sheet of phrases, the oldest at the top,
// each with the day it was added. It opens at the bottom, where a flashing cursor waits for the next one:
// click it (or the blank page) to write.
// Double-click a phrase to change it (one tap on a phone). The note being written, new or old, is the whole
// screen, and leaving it saves it. Emptying one doesn't delete it: the bin at the top does. The switch at the
// top shows all of them, only the short ones (quick reads) or only the long ones (those with a +).
function Sheet({ onLock }) {
  const [phrases, setPhrases] = useState([])
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(null) // { id, value }
  const [password, setPassword] = useState(savedPassword())
  const [needsPassword, setNeedsPassword] = useState(isRemote && !savedPassword())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pageRef = useRef(null)
  const areaRef = useRef(null)
  const passwordRef = useRef(null)
  const adding = useRef(false) // so that leaving the box while it saves doesn't add it twice
  const [sure, setSure] = useState(false) // the open note's delete has been pressed once
  const waiting = useWaitingAdds().filter((a) => a.kind === 'phrase') // written offline, not uploaded yet
  const [missing, setMissing] = useState(false) // no connection, so the saved ones couldn't be loaded
  const toBottom = useRef(false) // the list just loaded or grew: go to its end
  const [length, setLength] = useState('all') // which notes show: all, short or long
  const fits = (body) => length === 'all' || hasFold(body) === (length === 'long')
  const shown = phrases.filter((p) => editing?.id === p.id || fits(p.body)) // the open one stays while you change it
  const queued = waiting.filter((a) => fits(a.body))

  useEffect(() => {
    let stop = null // set while trying again
    let left = false
    const load = () => listPhrases(savedPassword())
      .then((list) => {
        stop?.()
        if (left) return
        setMissing(false)
        toBottom.current = true
        // keep anything saved while the list was still loading
        setPhrases((prev) => [...list, ...prev.filter((p) => !list.some((l) => l.id === p.id))])
      })
      .catch((e) => {
        if (left) return
        if (e instanceof Unreachable) {
          setMissing(true)
          stop ??= whenBack(load)
          return
        }
        logError('loading phrases failed', e)
        if (e instanceof WrongPasswordError) {
          stop?.()
          forgetPassword()
          return onLock()
        }
        setError(e instanceof SaveError ? e.message : 'Could not load notes')
      })
    load()
    // back from another app: a note may have been added meanwhile (the iPhone shortcut)
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      listPhrases(savedPassword())
        .then((list) => {
          if (left) return
          setPhrases((prev) => {
            if (list.some((l) => !prev.some((p) => p.id === l.id))) toBottom.current = true
            return list
          })
        })
        .catch((e) => logError('refreshing phrases failed', e)) // what's showing stays
    }
    document.addEventListener('visibilitychange', refresh)
    return () => {
      left = true
      document.removeEventListener('visibilitychange', refresh)
      stop?.()
    }
  }, [onLock])

  // one written offline has been uploaded: it takes its place among the saved ones
  useEffect(
    () =>
      onUploaded((kind, row) => {
        if (kind !== 'phrase') return
        setPhrases((prev) =>
          prev.some((p) => p.id === row.id) ? prev : [...prev, row].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)),
        )
      }),
    [],
  )

  // before the screen is painted, so the page is never seen anywhere else first
  useLayoutEffect(() => {
    if (!toBottom.current) return
    toBottom.current = false
    pageRef.current.scrollTop = pageRef.current.scrollHeight
  }, [phrases, waiting.length, length])

  // a phrase opened for editing gets the cursor
  const editRef = useRef(null)
  const editingId = editing?.id
  useLayoutEffect(() => {
    if (editingId === undefined) return
    editRef.current?.querySelector('textarea')?.focus({ preventScroll: true }) // autoFocus would jump there
  }, [editingId])

  // Returns true once saved.
  const save = async (id, body) => {
    if (busy) return false
    if (needsPassword && !password) {
      passwordRef.current?.focus()
      return false
    }
    setBusy(true)
    setError('')
    try {
      const saved = await savePhrase(id, body, password)
      if (isRemote) savePassword(password)
      setNeedsPassword(false)
      toBottom.current = id === null
      if (id === null && !fits(body)) setLength('all') // or the new note would seem to vanish
      if (saved.waiting) return true // shown from the queue instead
      setPhrases((prev) =>
        id === null ? [...prev, saved] : body ? prev.map((p) => (p.id === id ? saved : p)) : prev.filter((p) => p.id !== id),
      )
      return true
    } catch (e) {
      logError('saving phrase failed', e)
      if (e instanceof WrongPasswordError) {
        forgetPassword()
        setPassword('')
        setNeedsPassword(true)
      }
      setError(e instanceof WrongPasswordError ? 'Wrong password' : e instanceof SaveError ? e.message : 'Could not save. Try again.')
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = async () => {
    const body = text.trim()
    if (!body || adding.current) return
    adding.current = true
    if (await save(null, body)) {
      setText((now) => (now.startsWith(text) ? now.slice(text.length).trimStart() : now)) // keep only what was typed while it was saving
      areaRef.current?.blur() // back to the list, to see it there
    }
    adding.current = false
  }

  const finishEdit = async () => {
    const value = editing.value.trim()
    if (value === indentBullets(phrases.find((p) => p.id === editing.id)?.body ?? '').trim() || (await save(editing.id, value))) setEditing(null)
  }

  const startEdit = (phrase) => (e) => {
    if (e.target.closest('a, .yt-embed')) return // links work as usual
    setSure(false)
    setEditing({ id: phrase.id, value: indentBullets(phrase.body) })
  }

  // deleting can't be undone, so it takes a second press
  const remove = async () => {
    if (!sure) return setSure(true)
    if (await save(editing.id, '')) setEditing(null)
  }

  const tapEdit = (phrase) => (e) => onPhone() && !e.target.closest('.fold') && startEdit(phrase)(e) // a folded title still unfolds

  // leaving the open note saves it (an emptied one stays as it was)
  const leaveEdit = () => {
    if (editing.value.trim()) finishEdit()
    else setEditing(null)
  }

  // has the writing screen been left? Not by switching to another window: the box keeps the cursor then
  const left = (e) => !e.currentTarget.contains(e.relatedTarget) && document.activeElement !== e.target && !busy

  // a click or tap on a blank part of the writing screen keeps the cursor (and keyboard) there. The very
  // right edge is the scrollbar's, which has to be left alone to be dragged
  const keepCursor = (e) => !e.target.closest('textarea, input, button, .format-bar') && e.clientX < window.innerWidth - 16 && e.preventDefault()

  const passwordBox = (action) => (
    <input
      ref={passwordRef}
      type="password"
      className="composer__password"
      value={password}
      placeholder="Password"
      aria-label="Password"
      autoComplete="current-password"
      onChange={(e) => setPassword(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && action()}
    />
  )

  return (
    <main
      ref={pageRef}
      className="phrases-page"
      // a click on the empty page puts the cursor back
      onClick={(e) => {
        if (e.target.closest('textarea, input, button, a, .note, .yt-embed') || window.getSelection()?.toString()) return
        areaRef.current?.focus()
      }}
    >
      <div className="phrases-page__lengths" role="group" aria-label="Which notes to show">
        {LENGTHS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={length === key}
            onClick={() => {
              if (length === key) return
              toBottom.current = true
              setLength(key)
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="phrases-page__sheet">
        {shown.map((p, i) =>
          editing?.id === p.id ? (
            <div
              key={p.id}
              ref={editRef}
              className="composer phrases-page__writing"
              onBlur={(e) => left(e) && leaveEdit()}
              onMouseDown={keepCursor}
            >
              {p.created_at && <AddedDate at={p.created_at} after={shown[i - 1]?.created_at} />}
              <button
                type="button"
                className={`phrases-page__delete${sure ? ' is-sure' : ''}`}
                aria-label={sure ? 'Press again to delete' : 'Delete note'}
                disabled={busy}
                onMouseDown={(e) => e.preventDefault()} // the box keeps its cursor
                onClick={remove}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
                </svg>
              </button>
              <Box
                aria-label="Edit note"
                value={editing.value}
                onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
                onChange={(next) => setEditing((was) => was && { ...was, value: typeof next === 'function' ? next(was.value) : next })}
                onSave={finishEdit}
              />
              {needsPassword && passwordBox(finishEdit)}
            </div>
          ) : (
            <div key={p.id} className="note is-editable" title="Double-click to edit" onClick={tapEdit(p)} onDoubleClick={startEdit(p)}>
              {p.created_at && <AddedDate at={p.created_at} after={shown[i - 1]?.created_at} />}
              <p><FoldedText text={p.body} /></p>
            </div>
          ),
        )}
        {queued.map((a, i) => <WaitingNote key={a.key} add={a} after={queued[i - 1]?.at ?? shown.at(-1)?.created_at} />)}
        <div
          className="composer phrases-page__new phrases-page__writing"
          onMouseDown={keepCursor}
          onBlur={(e) => left(e) && add()}
        >
          <AddedDate at={new Date().toISOString()} after={queued.at(-1)?.at ?? shown.at(-1)?.created_at} />
          <div className="phrases-page__box">
            <Box ref={areaRef} aria-label="New note" placeholder=" " value={text} onChange={setText} onSave={add} />
            {/* stands in for the real cursor while you aren't typing anywhere */}
            {!editing && <span className="phrases-page__caret" aria-hidden="true" />}
          </div>
          {needsPassword && text && !editing && passwordBox(add)}
        </div>
        {error && <p className="composer__error phrases-page__error" role="alert">{error}</p>}
        <WaitingStatus missing={missing && 'notes'} />
      </div>
    </main>
  )
}

// all there is to see until the password is typed in
function Lock({ onOpen }) {
  const inputRef = useRef(null)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const open = async (e) => {
    e.preventDefault()
    if (busy || !password) return
    setBusy(true)
    setError('')
    try {
      await listPhrases(password) // the server refuses if it's wrong
      savePassword(password)
      uploadAdds()
      onOpen()
    } catch (err) {
      logError('opening notes failed', err)
      if (err instanceof WrongPasswordError) setPassword('')
      setError(
        err instanceof WrongPasswordError ? 'Wrong password'
          : err instanceof Unreachable ? 'No connection: the password can’t be checked'
            : err instanceof SaveError ? err.message : 'Could not load notes',
      )
      setBusy(false)
    }
  }
  return (
    <main className="phrases-page phrases-page--locked" onClick={() => inputRef.current.focus()}>
      <form onSubmit={open}>
        <label htmlFor="notes-password">Password?</label>
        <div className="phrases-page__box">
          <input
            ref={inputRef}
            id="notes-password"
            type="password"
            autoFocus
            value={password}
            autoComplete="current-password"
            enterKeyHint="go"
            onChange={(e) => {
              setPassword(e.target.value)
              setError('')
            }}
          />
          {!password && <span className="phrases-page__caret" aria-hidden="true" />}
        </div>
        <p className="composer__error" role="alert">{error}</p>
      </form>
    </main>
  )
}

// The notes are private: the database gives them out only for the password, which this browser then remembers.
export default function PhrasesPage() {
  const [open, setOpen] = useState(!isRemote || Boolean(savedPassword()))
  const lock = useCallback(() => setOpen(false), [])
  return open ? <Sheet onLock={lock} /> : <Lock onOpen={() => setOpen(true)} />
}
