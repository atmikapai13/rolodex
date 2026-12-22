import { useState } from 'react'
import { linkify } from '../../utils/linkify'

const LINK = /^(https?:\/\/|www\.)\S+$/i

// a lone link is shown as where it's from and what it's about: "theatlantic.com · the end of reading"
function labelOf(link) {
  try {
    const url = new URL(/^www\./i.test(link) ? `https://${link}` : link)
    const last = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() ?? '')
    const about = last.replace(/\.\w{2,5}$/, '').replace(/[-_]+/g, ' ').trim()
    const host = url.hostname.replace(/^www\./, '')
    return /[a-z]{3,} [a-z]{2,}/i.test(about) ? `${host} · ${about}` : host
  } catch {
    return link
  }
}

// a saved source: a lone link gets a readable label, anything else is shown as typed
export function SourceText({ value }) {
  if (!LINK.test(value)) return linkify(value)
  return (
    <a href={/^www\./i.test(value) ? `https://${value}` : value} target="_blank" rel="noopener noreferrer">
      {labelOf(value)}
    </a>
  )
}

// "rs pod. abt the kids" -> "rs pod": what comes after a period is a note about that one word. The
// period in an initial or a title ("J. K. Rowling", "Dr. Seuss") doesn't count, nor one inside a link.
export const sourceName = (source) =>
  source.split(/(?<!\b(?:[A-Za-z]|Dr|Mr|Mrs|Ms|Prof|St|vs))\.(?:\s|$)/)[0].trim()

// what a drag from another tab or window carries: a link, or some text
const droppedText = (e) =>
  (e.dataTransfer.getData('text/uri-list').split('\n').find((l) => l && !l.startsWith('#')) || e.dataTransfer.getData('text/plain')).trim()

// Where you learned a morpheme: a book, a person, a link. Optional, at the end of its details.
// Until there is one, the box is simply there to type in; double-click a saved one to change it.
// A link dragged onto it is saved straight away. Clicking into the empty box offers recent sources.
export default function Source({ value, onSave, passwordBox, recent = [] }) {
  const [draft, setDraft] = useState(null) // what's being typed, or null when untouched
  const [over, setOver] = useState(false)
  const [focused, setFocused] = useState(false)

  const typing = draft !== null || !value // otherwise the saved source is shown

  const save = async (text) => {
    if (text === (value ?? '') || (await onSave(text))) setDraft(null)
    else setDraft(text) // not saved: keep what was typed
  }

  // recent sources, narrowed by what's been typed; nothing once it matches exactly
  const typed = (draft ?? '').trim().toLowerCase()
  const offers = focused && !value ? recent.filter((r) => r.toLowerCase().includes(typed) && r.toLowerCase() !== typed) : []

  return (
    <div
      className={`source${over ? ' is-over' : ''}`}
      onFocus={() => setFocused(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFocused(false)}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) return // files aren't kept here
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false)
        const text = droppedText(e)
        if (!text) return
        e.preventDefault()
        save(value ? `${value} ${text}` : text)
      }}
    >
      {typing ? (
        <>
          <textarea
            rows={1}
            autoFocus={Boolean(value)} // only when you asked to change it
            className="source__input"
            aria-label="Where you learned it"
            placeholder="a book, a person, a link?"
            enterKeyHint="done"
            value={draft ?? ''}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setDraft(null)
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault() // a source is one line of text that wraps, not several
                if (draft !== null) save(draft.trim())
              }
            }}
            // clicking away from an untouched box closes it; typed text stays until Enter or Escape
            onBlur={() => draft === value && setDraft(null)}
          />
          {offers.length > 0 && (
            <ul className="source__recent" aria-label="Recent sources">
              {offers.map((r) => (
                <li key={r}>
                  {/* preventDefault keeps the box focused, so the list is still there to be clicked */}
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => save(r)}>
                    {LINK.test(r) ? labelOf(r) : r}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {draft && passwordBox}
        </>
      ) : (
        <p title="Double-click to change" onDoubleClick={() => setDraft(value)}>
          — <SourceText value={value} />
        </p>
      )}
    </div>
  )
}
