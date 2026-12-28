import { useState } from 'react'
import { linkify } from '../../utils/linkify'
import './FoldedText.css'

const TITLE_RE = /^\*\*[^*\n]+\*\*/ // a line that starts in bold
const isLong = (lines) => lines.filter((l) => l.trim()).length > 3 || lines.join('').length > 280

// text -> [{ title, lines }]: a new part starts at each bold line (the first may have no title)
function partsOf(text) {
  const parts = [{ title: null, lines: [] }]
  for (const line of text.split('\n')) {
    if (TITLE_RE.test(line)) parts.push({ title: line, lines: [] })
    else parts.at(-1).lines.push(line)
  }
  return parts.filter((p) => p.title || p.lines.length)
}

function Fold({ title, children }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <span
        className="fold"
        onClick={(e) => {
          if (e.target.closest('a') || window.getSelection()?.toString()) return
          setOpen(!open)
        }}
      >
        {linkify(title)}
        <button type="button" className="fold__button" aria-expanded={open} aria-label={open ? 'Collapse' : 'Expand'}>
          {open ? '−' : '+'}
        </button>
      </span>
      {open && children}
    </>
  )
}

// A saved text in which whatever is long and has a bold title above it is folded away under that
// title, until you click it.
export default function FoldedText({ text }) {
  const parts = partsOf(text)
  return parts.map(({ title, lines }, i) => {
    // the title is a block of its own, which swallows one line break before it
    const body = lines.join('\n') + (lines.at(-1) === '' && i < parts.length - 1 ? '\n' : '')
    if (title && isLong(lines)) return <Fold key={i} title={title}>{linkify(body)}</Fold>
    return (
      <span key={i} className="fold__plain">
        {linkify(title === null ? body : [title, ...(lines.length ? [body] : [])].join('\n'))}
      </span>
    )
  })
}
