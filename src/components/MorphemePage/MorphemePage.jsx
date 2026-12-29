import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { forgetPassword, isRemote, savePassword, savedPassword, SaveError, WrongPasswordError } from '../../services/entries'
import { DETAILS_VERSION, lookupMorpheme, splitNote, summaryOf, termOf } from '../../services/lookup'
import { listMorphemes, onPendingChanges, pendingChanges, uploadPending, saveDetails, saveLookup, saveMorpheme, saveSlang, saveSource, saveStarred, saveSummary } from '../../services/morphemes'
import Details from './Details'
import SlangIcon from './SlangIcon'
import StarIcon from './StarIcon'
import Tally from './Tally'
import Source, { sourceName, SourceText } from './Source'
import { logError } from '../../utils/log'
import './MorphemePage.css'

const Trash = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
  </svg>
)

// The page the letter icon in the bottom-right toggle opens (#/morpheme): a blank page with a flashing
// cursor. Type a morpheme and press Enter: it is saved, then looked up in the dictionary. Click a
// morpheme to see or hide its details. Double-click the word or its grey text to change it in place:
// Enter saves (an emptied word is deleted), Escape or clicking away cancels. "word: meaning" puts
// your meaning in grey beside the word.
// what a morpheme can be marked as, each with a button under its details and an icon before the word
const MARKS = [
  { field: 'starred', label: 'Favourite', Icon: StarIcon, save: saveStarred },
  { field: 'slang', label: 'Slang', Icon: SlangIcon, save: saveSlang },
]

export default function MorphemePage() {
  const [morphemes, setMorphemes] = useState([])
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(null) // { id, part: 'word' | 'note', value }
  const [password, setPassword] = useState(savedPassword())
  const [needsPassword, setNeedsPassword] = useState(isRemote && !savedPassword())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(null) // the id whose details are showing
  const [lookups, setLookups] = useState({}) // id -> 'looking' | 'none' | 'failed'
  const latest = useRef(new Map()) // id -> the newest lookup asked for, so a slow older one is ignored
  const areaRef = useRef(null)
  const pageRef = useRef(null)
  const [stuck, setStuck] = useState(false) // the new-word box has reached the top and is staying there
  const newRef = useRef(null)
  const [scrolled, setScrolled] = useState(false) // far enough down to offer the way back up (phones)
  const [asking, setAsking] = useState(null) // { id, field } of a mark waiting for the password
  const held = useRef(null) // { line, top }: the clicked line, and where it was on screen
  const reveal = useRef(null) // { id, entry }: just opened, to be scrolled into view
  const passwordRef = useRef(null)
  const [sure, setSure] = useState(null) // the id whose delete has been pressed once
  const clickTimer = useRef(0) // a single click waits a moment, in case it's the first of a double
  useEffect(() => () => clearTimeout(clickTimer.current), [])

  const [online, setOnline] = useState(() => navigator.onLine)
  const [pending, setPending] = useState(pendingChanges) // changes still to be uploaded
  const [refused, setRefused] = useState(false) // the upload stopped on a wrong password
  const syncRef = useRef(null) // the latest `sync`, for the listeners below
  useEffect(() => onPendingChanges(setPending), [])
  const fillInRef = useRef(null) // the latest `fillIn`, for loading and coming back

  useEffect(() => {
    listMorphemes()
      // keep anything saved while the list was still loading
      .then((list) => {
        setMorphemes((prev) => [...list, ...prev.filter((w) => !list.some((l) => l.id === w.id))])
        fillInRef.current?.(list)
      })
      .catch((e) => {
        logError('loading morphemes failed', e)
        setError(e instanceof SaveError ? e.message : 'Could not load morphemes')
      })
      .then(() => syncRef.current?.())
  }, [])

  // try uploading when the connection returns, when you come back to the page, and now and then
  useEffect(() => {
    const retry = () => {
      setOnline(navigator.onLine)
      if (document.visibilityState === 'visible') syncRef.current?.()
    }
    const timer = setInterval(retry, 30000)
    const events = [[window, 'online'], [window, 'offline'], [document, 'visibilitychange']]
    events.forEach(([on, name]) => on.addEventListener(name, retry))
    return () => {
      clearInterval(timer)
      events.forEach(([on, name]) => on.removeEventListener(name, retry))
    }
  }, [])

  // fills in a morpheme's details; the morpheme itself is already saved, whatever happens here
  const lookUp = async (id, body, password) => {
    const term = termOf(body)
    const ticket = Symbol()
    latest.current.set(id, ticket)
    const mark = (state) => setLookups((prev) => ({ ...prev, [id]: state }))
    mark(term ? 'looking' : 'none')
    let details = null
    try {
      if (term) details = await lookupMorpheme(term)
    } catch (e) {
      logError('lookup failed', e)
      if (latest.current.get(id) === ticket) mark('failed')
      return
    }
    if (latest.current.get(id) !== ticket) return
    mark(details ? undefined : 'none')
    setMorphemes((prev) =>
      prev.map((w) => {
        if (w.id !== id) return w
        const reworded = w.summary && w.summary !== w.details?.summary // by hand, in the database
        return { ...w, details, summary: reworded ? w.summary : details?.summary }
      }),
    )
    if (isRemote && !password) return // no password yet: shown now, kept once you've saved something
    try {
      await saveDetails(id, details, password)
    } catch (e) {
      logError('saving definition failed', e)
      setError(e instanceof SaveError ? e.message : 'Could not save the definition')
    }
  }

  // words added by the iPhone shortcut arrive with no definition: look up the newest of those
  const filled = useRef(new Set()) // ids already tried, so a word the dictionary lacks isn't asked for again and again
  const fillIn = async (list) => {
    const missing = list
      .filter((w) => !w.details && typeof w.id === 'number' && termOf(w.body) && !filled.current.has(w.id))
      .slice(-10)
    missing.forEach((w) => filled.current.add(w.id))
    for (const w of missing.reverse()) await lookUp(w.id, w.body, password)
  }

  // coming back to the page, show what was added elsewhere in the meantime
  const morphemesRef = useRef(morphemes)
  const refreshRef = useRef(null)
  const refresh = async () => {
    const before = morphemesRef.current
    try {
      const list = await listMorphemes()
      // if something changed here while loading, keep what's on screen: the next return will catch up
      if (morphemesRef.current !== before) return
      setMorphemes(list.map((w) => {
        const shown = before.find((b) => b.id === w.id && b.body === w.body)
        return !w.details && shown?.details ? { ...w, details: shown.details, summary: w.summary ?? shown.summary } : w
      }))
      fillInRef.current?.(list)
    } catch (e) {
      logError('refreshing morphemes failed', e)
    }
  }
  useEffect(() => {
    morphemesRef.current = morphemes
    refreshRef.current = refresh
    fillInRef.current = fillIn
  })
  useEffect(() => {
    const back = () => document.visibilityState === 'visible' && refreshRef.current?.()
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [])

  // upload what was changed offline, then look up the morphemes that were new
  const sync = async () => {
    if (!pendingChanges() || !password || refused) return
    await send(password)
  }
  const send = async (pw) => {
    try {
      const added = await uploadPending(pw)
      setRefused(false)
      setError('')
      for (const w of added) await lookUp(w.id, w.body, pw)
    } catch (e) {
      logError('uploading changes failed', e)
      if (e instanceof WrongPasswordError) {
        forgetPassword()
        setRefused(true)
        setPassword('')
        setNeedsPassword(true)
      }
      setError(e instanceof WrongPasswordError ? 'Wrong password' : e instanceof SaveError ? e.message : 'Could not upload. Try again.')
    }
  }
  useEffect(() => {
    syncRef.current = sync
  })

  // what scrolls: this layer, or on phones the whole page (so that Safari tucks its address bar away)
  const scroller = () => (getComputedStyle(pageRef.current).overflowY === 'visible' ? document.scrollingElement : pageRef.current)
  useEffect(() => {
    const onScroll = () => {
      setScrolled(scroller().scrollTop > 200)
      setStuck(newRef.current.getBoundingClientRect().top <= 1)
    }
    const targets = [window, pageRef.current]
    targets.forEach((t) => t.addEventListener('scroll', onScroll, { passive: true }))
    return () => targets.forEach((t) => t.removeEventListener('scroll', onScroll))
  }, [])

  // Opening one word closes another, which may be above it and long: scroll by the difference, so
  // the word you clicked doesn't move. (Before the screen is repainted, so there's no flicker.)
  useLayoutEffect(() => {
    if (!held.current) return
    const { line, top } = held.current
    held.current = null
    if (line.isConnected) scroller().scrollTop += line.getBoundingClientRect().top - top
  }, [open])

  // A word opened near the bottom glides up until all its details show (or its line reaches the top,
  // if they're taller than the screen). Waits for the dictionary if it is still looking.
  useEffect(() => {
    if (!reveal.current || lookups[open] === 'looking') return
    const { id, entry } = reveal.current
    reveal.current = null
    if (id !== open || !entry.isConnected) return
    const page = pageRef.current
    const box = entry.getBoundingClientRect()
    const hidden = box.bottom - (Math.min(page.getBoundingClientRect().bottom, window.innerHeight) - 64) // clear of the corner icons
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (hidden > 0) scroller().scrollBy({ top: Math.min(hidden, box.top - (getComputedStyle(newRef.current).position === 'sticky' ? newRef.current.offsetHeight : 24)), behavior: calm ? 'auto' : 'smooth' })
  }, [open, lookups])

  const toggle = (w, line) => {
    reveal.current = line && open !== w.id ? { id: w.id, entry: line.parentElement } : null
    if (line) held.current = { line, top: line.getBoundingClientRect().top }
    setSure(null)
    if (open === w.id) return setOpen(null)
    setOpen(w.id)
    // added before lookups existed, or the last try didn't get everything
    if ((w.details?.v !== DETAILS_VERSION || w.details.partial) && lookups[w.id] !== 'looking') lookUp(w.id, w.body, password)
  }

  // Returns true once saved. `note` is your own grey text ('' for the dictionary's).
  const save = async (id, term, note) => {
    if (busy) return false
    if (needsPassword && !password) {
      passwordRef.current?.focus()
      return false
    }
    setBusy(true)
    setError('')
    try {
      const before = morphemes.find((w) => w.id === id)
      const renamed = !before || before.body !== term
      let morpheme = await saveMorpheme(id, term, password)
      if (isRemote) savePassword(password)
      setNeedsPassword(false)
      if (!term) {
        setMorphemes((prev) => prev.filter((w) => w.id !== id))
        return true
      }

      // keep the grey text: unchanged, unless you typed something else there
      const shown = before ? summaryOf(before) : ''
      const ownWords = before?.summary && before.summary !== before.details?.summary
      let summary = renamed ? null : before.summary
      if (note !== shown || (renamed && note && ownWords)) {
        try {
          await saveSummary(morpheme.id, note || null, password)
          summary = note || before?.details?.summary
        } catch (e) {
          logError('saving your definition failed', e)
          morpheme = await saveMorpheme(morpheme.id, `${term}: ${note}`, password) // don't lose what you typed
          setError(e instanceof SaveError ? e.message : 'Could not save your definition')
        }
      }

      const details = renamed ? null : before.details
      const saved = { ...before, ...morpheme, summary, details }
      setMorphemes((prev) => (id === null ? [...prev, saved] : prev.map((w) => (w.id === id ? saved : w))))
      // look up a new morpheme, or one whose looked-up part changed
      if (!before || termOf(before.body) !== termOf(morpheme.body)) {
        setOpen(morpheme.id)
        lookUp(morpheme.id, morpheme.body, password)
      }
      return true
    } catch (e) {
      logError('saving morpheme failed', e)
      if (e instanceof WrongPasswordError) {
        forgetPassword()
        setPassword('')
        setNeedsPassword(true)
        setError('Wrong password')
      } else {
        setError(e instanceof SaveError ? e.message : 'Could not save. Try again.')
      }
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = async () => {
    const { term, note } = splitNote(text) // "word: meaning"
    if (!term) return
    // typing one you already have is looking it up again, not a new morpheme
    const known = morphemes.find((w) => splitNote(w.body).term.toLowerCase() === term.toLowerCase())
    if (known ? await lookUpAgain(known, note) : await save(null, term, note)) {
      setText('')
      areaRef.current?.focus()
    }
  }

  // the tally column only takes up room once something has been looked up twice
  const tallied = morphemes.some((w) => w.lookups > 1)

  // tally it, move it to the top and open it; anything typed after a colon becomes its grey text
  const lookUpAgain = async (w, note) => {
    if (busy) return false
    if (!(await saveMark(w.id, 'lookups', (w.lookups ?? 1) + 1, (id, _, pw) => saveLookup(id, pw)))) return false
    if (note) await saveMark(w.id, 'summary', note, saveSummary)
    setMorphemes((prev) => [...prev.filter((x) => x.id !== w.id), prev.find((x) => x.id === w.id)])
    setSure(null)
    setOpen(w.id)
    if (w.details?.v !== DETAILS_VERSION || w.details.partial) lookUp(w.id, w.body, password)
    return true
  }

  // where you learned it; returns true once saved
  const addSource = (id, source) => saveMark(id, 'source', source, saveSource)

  // save one thing noted about a morpheme (its source, its slang mark) and show it
  const saveMark = async (id, field, value, saver) => {
    if (needsPassword && !password) {
      passwordRef.current?.focus()
      return false
    }
    setError('')
    try {
      await saver(id, value, password)
      if (isRemote) savePassword(password)
      setNeedsPassword(false)
      setMorphemes((prev) => prev.map((w) => (w.id === id ? { ...w, [field]: value } : w)))
      return true
    } catch (e) {
      logError(`saving ${field} failed`, e)
      if (e instanceof WrongPasswordError) {
        forgetPassword()
        setPassword('')
        setNeedsPassword(true)
      }
      setError(e instanceof WrongPasswordError ? 'Wrong password' : e instanceof SaveError ? e.message : 'Could not save. Try again.')
      return false
    }
  }

  // sources to offer for a morpheme: the one added just before it first, then the most used ones
  // (equally used: the nearer first)
  const recentSources = (id) => {
    const at = morphemes.findIndex((w) => w.id === id) // the list is oldest first
    const nearest = [...morphemes.slice(0, at).reverse(), ...morphemes.slice(at + 1).reverse()]
    const names = new Map() // one of each, however it was capitalised
    for (const { source } of nearest) {
      const name = source && sourceName(source)
      if (!name) continue
      const seen = names.get(name.toLowerCase())
      if (seen) seen.uses++
      else names.set(name.toLowerCase(), { name, uses: 1 })
    }
    const [last, ...rest] = [...names.values()]
    return last ? [last, ...rest.sort((a, b) => b.uses - a.uses)].slice(0, 5).map((o) => o.name) : []
  }

  // Enter in the box being edited. Only a changed word is looked up again, not changed grey text.
  const finishEdit = async () => {
    const w = morphemes.find((m) => m.id === editing.id)
    const grey = summaryOf(w)
    const value = editing.value.trim()
    let term = w.body
    let note = value
    if (editing.part === 'word') {
      const typed = splitNote(value) // "word: meaning" also works here
      term = typed.term
      note = typed.note || grey
    }
    if (term === w.body && note === grey) return setEditing(null) // nothing changed
    if (await save(w.id, term, note)) {
      setEditing(null) // stay where you are: going back to the top box would scroll there
    }
  }

  // Enter saves, Shift+Enter starts a new line
  const onEnter = (action) => (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    action()
  }

  // one click shows or hides the details; two edit whichever of the word or grey text was clicked
  const onWordClick = (w) => (e) => {
    clearTimeout(clickTimer.current)
    const line = e.currentTarget.parentElement
    if (e.detail === 0) return toggle(w, line) // from the keyboard
    if (e.detail === 1) clickTimer.current = setTimeout(() => toggle(w, line), 250)
  }

  const onWordDoubleClick = (w) => (e) => {
    clearTimeout(clickTimer.current)
    const grey = summaryOf(w)
    const part = grey && e.target.closest('.morpheme-page__summary') ? 'note' : 'word'
    setSure(null)
    setEditing({ id: w.id, part, value: part === 'note' ? grey : w.body })
  }

  // deleting can't be undone, so it takes a second press
  const remove = async (id) => {
    if (sure !== id) return setSure(id)
    if (await save(id, '', '')) {
      setSure(null)
      setEditing(null) // stay where you are: going back to the top box would scroll there
    }
  }

  const editBox = (
    <input
      autoFocus
      className={`morpheme-page__field${editing?.part === 'note' ? ' morpheme-page__field--grey' : ''}`}
      aria-label={editing?.part === 'note' ? 'Grey text' : 'Word (empty it to delete)'}
      placeholder={editing?.part === 'note' ? '' : 'Enter to delete'}
      enterKeyHint="done"
      value={editing?.value ?? ''}
      onChange={(e) => setEditing({ ...editing, value: e.target.value })}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setEditing(null)
        else onEnter(finishEdit)(e)
      }}
    />
  )

  const passwordBox = (onKeyDown) => (
    <input
      ref={passwordRef}
      type="password"
      className="morpheme-page__password"
      value={password}
      placeholder="Password"
      aria-label="Password"
      autoComplete="current-password"
      onChange={(e) => setPassword(e.target.value)}
      onKeyDown={onKeyDown}
    />
  )

  return (
    <main
      ref={pageRef}
      className="morpheme-page"
      // a click on the empty page puts the cursor back
      onClick={(e) => {
        if (!e.target.closest('textarea, input, button, a, .details, .source, .morpheme-page__from')) areaRef.current?.focus({ preventScroll: true })
      }}
    >
      {scrolled && (
        <button
          type="button"
          className="morpheme-page__top"
          aria-label="Back to top"
          title="Back to top"
          onClick={() => {
            const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
            areaRef.current?.focus({ preventScroll: true })
            scroller().scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
          }}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 19V5M6 11l6-6 6 6" />
          </svg>
        </button>
      )}
      <div className="morpheme-page__page">
        <div ref={newRef} className={`morpheme-page__new${stuck ? ' is-stuck' : ''}`}>
          <textarea
            ref={areaRef}
            autoFocus
            rows={1}
            aria-label="New morpheme"
            enterKeyHint="done"
            value={text}
            placeholder="type a word…"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onEnter(add)}
          />
          {/* stands in for the real cursor while the box isn't focused, so it never stops flashing */}
          <span className="morpheme-page__caret" aria-hidden="true" />
        </div>
        {needsPassword && text && !editing && passwordBox(onEnter(add))}
        {error && <p className="morpheme-page__error" role="alert">{error}</p>}
        {(!online || pending > 0) && (
          <p className="morpheme-page__status" role="status">
            {[!online && 'offline', pending > 0 && `${pending} ${pending === 1 ? 'change' : 'changes'} waiting to upload`].filter(Boolean).join(' · ')}
          </p>
        )}
        {refused &&
          passwordBox(
            onEnter(() => {
              savePassword(password)
              setNeedsPassword(false)
              send(password)
            }),
          )}
        {/* newest first, under the cursor */}
        {[...morphemes].reverse().map((w) => (
          <div key={w.id} className={open === w.id ? 'morpheme-page__entry is-open' : 'morpheme-page__entry'}>
            {editing?.id === w.id ? (
              <div
                className="morpheme-page__row"
                // clicking away leaves it as it was
                onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setEditing(null)}
                onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}
              >
                {editing.part === 'word' ? (
                  <>
                    {editBox}
                    {summaryOf(w) && <span className="morpheme-page__summary">: {summaryOf(w)}</span>}
                  </>
                ) : (
                  <>
                    <span>{w.body}:</span>
                    {editBox}
                  </>
                )}
                <button
                  type="button"
                  className={`morpheme-page__delete${sure === w.id ? ' is-sure' : ''}`} aria-label={sure === w.id ? 'Press again to delete' : 'Delete'} title={sure === w.id ? 'Press again to delete' : 'Delete'}
                  disabled={busy}
                  onMouseDown={(e) => e.preventDefault()} // keep the cursor where it is
                  onClick={() => remove(w.id)}
                >
                  <Trash />
                </button>
                {needsPassword && passwordBox(onEnter(finishEdit))}
              </div>
            ) : (
              <div className="morpheme-page__line">
                <button
                  type="button"
                  className="morpheme-page__morpheme"
                  aria-expanded={open === w.id}
                  title="Double-click to edit"
                  onClick={onWordClick(w)}
                  onDoubleClick={onWordDoubleClick(w)}
                >
                  {MARKS.filter((m) => w[m.field]).map(({ field, label, Icon }) => (
                    <span key={field} className={`morpheme-page__mark morpheme-page__mark--${field}`} role="img" aria-label={label}>
                      <Icon size={15} />
                    </span>
                  ))}
                  <span className="morpheme-page__word">{w.body}</span>
                  {summaryOf(w) && <span className="morpheme-page__summary">: {summaryOf(w)}</span>}
                </button>
                {/* the second column: where you learned it, or delete while the word is open */}
                <span className={`morpheme-page__from${open === w.id ? ' is-open' : ''}`}>
                  {open === w.id ? (
                    <button type="button" className={`morpheme-page__delete${sure === w.id ? ' is-sure' : ''}`} aria-label={sure === w.id ? 'Press again to delete' : 'Delete'} title={sure === w.id ? 'Press again to delete' : 'Delete'} disabled={busy} onClick={() => remove(w.id)}>
                      <Trash />
                    </button>
                  ) : (
                    w.source && <SourceText value={w.source} />
                  )}
                </span>
                {tallied && <span className="morpheme-page__count">{w.lookups > 1 && <Tally count={w.lookups} />}</span>}
              </div>
            )}
            {open === w.id && (
              <>
                <Details
                  details={w.details}
                  state={lookups[w.id]}
                  onRetry={() => lookUp(w.id, w.body, password)}
                />
                {needsPassword && sure === w.id && !editing && passwordBox(onEnter(() => remove(w.id)))}
                <div className="morpheme-page__tail">
                  <div className="morpheme-page__marks">
                    {MARKS.map(({ field, label, Icon, save: saver }) => (
                      <button
                        key={field}
                        type="button"
                        className={`mark__button mark__button--${field}`}
                        aria-pressed={Boolean(w[field])}
                        aria-label={label}
                        title={w[field] ? `${label} (click to remove)` : `Mark as ${label.toLowerCase()}`}
                        onClick={() => {
                          if (needsPassword && !password) setAsking({ id: w.id, field })
                          else saveMark(w.id, field, !w[field], saver)
                        }}
                      >
                        <Icon />
                      </button>
                    ))}
                  </div>
                  <Source value={w.source} onSave={(source) => addSource(w.id, source)} passwordBox={needsPassword && passwordBox()} recent={recentSources(w.id)} />
                </div>
                {needsPassword &&
                  asking?.id === w.id &&
                  passwordBox(onEnter(() => saveMark(w.id, asking.field, !w[asking.field], MARKS.find((m) => m.field === asking.field).save)))}
              </>
            )}
          </div>
        ))}
      </div>
    </main>
  )
}
