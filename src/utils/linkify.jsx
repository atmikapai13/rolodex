import { Fragment } from 'react'
import { flushSync } from 'react-dom'
import YouTubeEmbed from '../components/YouTubeEmbed'
import { stripMapTag } from './countries'

// Turns a note's plain text into React nodes: http(s):// and www. links become clickable, and
// **bold**, *italic* and ***both*** are styled. The text is never treated as HTML, and only
// http/https links are made. (Link text is left alone, so a * inside a URL is never styling.)
const URL_RE = /((?:https?:\/\/|www\.)[^\s<>"]+)/gi
const STYLE_RE = /(\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g

function styled(text, keyBase) {
  return text.split(STYLE_RE).map((part, i) => {
    const key = `${keyBase}-${i}`
    if (i % 2 === 0) return part
    if (part.startsWith('***')) return <strong key={key}><em>{part.slice(3, -3)}</em></strong>
    if (part.startsWith('**')) return <strong key={key}>{part.slice(2, -2)}</strong>
    return <em key={key}>{part.slice(1, -1)}</em>
  })
}

// [words](https://link): words that link somewhere (made with Cmd/Ctrl+K)
const MD_LINK_RE = /\[([^\]\n]+)\]\(((?:https?:\/\/|www\.)[^\s)]+)\)/gi

// Lines that start with a bullet or a dash are bullet points: indented, with what wraps lined up under their text. Extra spaces
// around the bullet make it a point within the one above.
const POINT_RE = /^( *)([•-])( +)(.*)$/

export function linkify(text) {
  const out = []
  let plain = [] // the ordinary lines since the last bullet point
  const flush = (more) => {
    // a bullet point is a block of its own, which swallows one line break before it: keep empty lines
    const text = plain.join('\n') + (more && plain.at(-1) === '' ? '\n' : '')
    if (plain.length) out.push(<Fragment key={out.length}>{linkifyLines(text)}</Fragment>)
    plain = []
  }
  // {map: ...} tags are for the timeline's map, not for reading
  for (const line of stripMapTag(text).split('\n')) {
    const point = line.match(POINT_RE)
    if (!point) {
      plain.push(line)
      continue
    }
    flush(true)
    const [, before, mark, after, body] = point
    const extra = Math.max(0, before.length - (mark === '•' ? INDENT.length : 0)) + after.length - 1
    out.push(
      <span key={out.length} className="bullet" style={{ '--level': extra < 2 ? 1 : extra < 8 ? 2 : 3 }}>
        {linkifyLines(body)}
      </span>,
    )
  }
  flush()
  return out
}

function linkifyLines(text) {
  // split() with two capture groups gives: text, label, url, text, label, url, ...text
  const parts = text.split(MD_LINK_RE)
  const out = []
  for (let i = 0; i < parts.length; i += 3) {
    out.push(<Fragment key={`t${i}`}>{linkifyPlain(parts[i])}</Fragment>)
    if (i + 2 < parts.length) {
      const url = parts[i + 2]
      const href = /^www\./i.test(url) ? `https://${url}` : url
      out.push(
        <a key={`l${i}`} href={href} target="_blank" rel="noopener noreferrer">
          {styled(parts[i + 1], `l${i}`)}
        </a>,
      )
    }
  }
  return out
}

// A YouTube link -> { id, start (seconds) }, or null. Handles watch?v=, youtu.be/, /shorts/, /embed/, /live/.
function youtubeOf(href) {
  let u
  try {
    u = new URL(href)
  } catch {
    return null
  }
  const host = u.hostname.replace(/^(www|m|music)\./, '')
  let id = null
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0]
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v')
    else id = u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1] ?? null
  }
  if (!id || !/^[\w-]{11}$/.test(id)) return null
  const t = u.searchParams.get('t') ?? u.searchParams.get('start') ?? ''
  const hms = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/)
  const start = hms && t ? Number(hms[1] ?? 0) * 3600 + Number(hms[2] ?? 0) * 60 + Number(hms[3] ?? 0) : 0
  return { id, start }
}

function linkifyPlain(text) {
  return text.split(URL_RE).map((part, i) => {
    if (i % 2 === 0) return <Fragment key={i}>{styled(part, i)}</Fragment> // odd entries are the matched links
    const link = part.replace(/[.,;:!?)\]}'"]+$/, '') // trailing punctuation isn't part of the link
    const rest = part.slice(link.length)
    const href = /^www\./i.test(link) ? `https://${link}` : link
    const video = youtubeOf(href)
    return (
      <Fragment key={i}>
        <a href={href} target="_blank" rel="noopener noreferrer">
          {link}
        </a>
        {rest}
        {video && <YouTubeEmbed id={video.id} start={video.start} />}
      </Fragment>
    )
  })
}

// bold/italic styling only, for short previews that are themselves clickable: [words](url) shows just
// its words, and bare links stay plain text
export const inline = (text) => styled(stripMapTag(text).replace(MD_LINK_RE, '$1'), 'p')

// plain text with the styling marks removed
export const stripMarks = (text) =>
  stripMapTag(text).replace(MD_LINK_RE, '$1').replace(/\*{1,3}([^*\n]+)\*{1,3}/g, '$1')

// Cmd/Ctrl+B and Cmd/Ctrl+I in a note's text box, Cmd/Ctrl+K for links, and Tab / Shift+Tab to indent a
// bullet point and back (anywhere else Tab moves on, as usual).
// Returns true when the key was a shortcut (the caller then does nothing more with it).
export function formatShortcut(e, setValue) {
  if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    const { value, selectionStart: at } = e.target
    if (!BULLET_RE.test(value.slice(value.lastIndexOf('\n', at - 1) + 1).split('\n', 1)[0])) return false
    e.preventDefault()
    shiftBullets(e.target, setValue, e.shiftKey ? -1 : 1)
    return true
  }
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return false
  const k = e.key.toLowerCase()
  if (k === 'k') return linkShortcut(e, setValue)
  const mark = k === 'b' ? '**' : k === 'i' ? '*' : null
  if (!mark) return false
  e.preventDefault()
  toggleMark(e.target, setValue, mark)
  return true
}

// put new text in the box and the selection back, at once: whatever is typed next must land in the right place
function put(el, setValue, next, from, to = from) {
  flushSync(() => setValue(next))
  el.setSelectionRange(from, to)
}

// Wrap the selection in ** (bold) or * (italic), or take the marks off if it already has them. With
// nothing selected it drops in an empty pair to type between; again, and you're past the closing one.
export function toggleMark(el, setValue, mark) {
  const { value } = el
  let { selectionStart: a, selectionEnd: b } = el
  while (a < b && /\s/.test(value[a])) a++ // a double-tapped word often brings its space along
  while (b > a && /\s/.test(value[b - 1])) b--
  const n = mark.length
  // how many stars touch the selection on each side: 2 is bold, 1 italic, 3 both
  const before = value.slice(0, a).match(/\**$/)[0].length
  const after = value.slice(b).match(/^\**/)[0].length
  const has = (stars) => (n === 2 ? stars >= 2 : stars === 1 || stars >= 3)
  if (has(Math.min(before, after))) {
    put(el, setValue, value.slice(0, a - n) + value.slice(a, b) + value.slice(b + n), a - n, b - n)
  } else if (a === b && has(after)) {
    el.setSelectionRange(b + n, b + n)
  } else {
    put(el, setValue, value.slice(0, a) + mark + value.slice(a, b) + mark + value.slice(b), a + n, b + n)
  }
}

const BULLET_RE = /^(\s*)[•-] /
const INDENT = '   ' // what sets a bullet in from the edge in the text box, which can't be styled

// a saved note's bullets, set in again for editing (and dashes made into bullets)
export const indentBullets = (text) => text.replace(/^•(?= )/gm, `${INDENT}•`).replace(/^( *)-(?= )/gm, `${INDENT}$1•`)

// For a text box's onChange: a dash and a space typed at the start of a line become a bullet point.
export function typed(e, setValue) {
  const { value, selectionStart: at } = e.target
  const start = value.lastIndexOf('\n', at - 1) + 1
  const dash = value.slice(start, at).match(/^( *)- $/)
  if (!dash || !e.nativeEvent.inputType?.startsWith('insert')) return setValue(value)
  const marker = `${INDENT}${dash[1]}• `
  put(e.target, setValue, value.slice(0, start) + marker + value.slice(at), start + marker.length)
}

// Make the selected lines bullet points, or plain again if they all are already.
export function toggleBullets(el, setValue) {
  const { selectionStart: a, selectionEnd: b, value } = el
  const start = value.lastIndexOf('\n', a - 1) + 1
  const newline = value.indexOf('\n', b)
  const end = newline === -1 ? value.length : newline
  const lines = value.slice(start, end).split('\n')
  const filled = lines.filter((l) => l.trim())
  const off = filled.length > 0 && filled.every((l) => BULLET_RE.test(l))
  const block = lines
    .map((l) => (off ? l.replace(/^ {0,3}(\s*)[•-] /, '$1') : BULLET_RE.test(l) || (!l.trim() && lines.length > 1) ? l : `${INDENT}• ${l}`))
    .join('\n')
  const next = value.slice(0, start) + block + value.slice(end)
  const grown = next.length - value.length
  if (a === b) put(el, setValue, next, Math.max(start, a + grown))
  else put(el, setValue, next, start, start + block.length)
}

// Move the selected bullet points one level in (by = 1) or out (by = -1). There are three levels, and the
// first line of a note stays put: it has no point above to sit within.
const STEP = 4 // spaces per level (linkify reads them back)
export function shiftBullets(el, setValue, by) {
  const { selectionStart: a, selectionEnd: b, value } = el
  const start = value.lastIndexOf('\n', a - 1) + 1
  const newline = value.indexOf('\n', b)
  const end = newline === -1 ? value.length : newline
  const lines = value.slice(start, end).split('\n')
  const moved = lines.map((l, i) => {
    const spaces = l.match(BULLET_RE)?.[1].length
    if (spaces === undefined || (start === 0 && i === 0)) return l
    const to = Math.min(INDENT.length + 2 * STEP, Math.max(INDENT.length, spaces + by * STEP))
    return ' '.repeat(to) + l.slice(spaces)
  })
  const block = moved.join('\n')
  const next = value.slice(0, start) + block + value.slice(end)
  if (next === value) return
  if (a === b) put(el, setValue, next, Math.max(start, a + next.length - value.length))
  else put(el, setValue, next, start, start + block.length)
}

// Enter on a bullet point starts the next one; on an empty one it ends the list instead.
// Returns true if it did either.
export function continueBullets(e, setValue) {
  if (e.key !== 'Enter' || e.shiftKey || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return false
  const el = e.target
  const { selectionStart: a, selectionEnd: b, value } = el
  const start = value.lastIndexOf('\n', a - 1) + 1
  const line = value.slice(start).split('\n', 1)[0]
  const marker = line.match(BULLET_RE)?.[0]
  if (!marker || a < start + marker.length) return false
  e.preventDefault()
  if (line.trim().length === 1) put(el, setValue, value.slice(0, start) + value.slice(start + line.length), start)
  else put(el, setValue, `${value.slice(0, a)}\n${marker}${value.slice(b)}`, a + 1 + marker.length)
  return true
}

// Cmd/Ctrl+K: turn the selected words into [words](url) and select "url" so you can type or paste the
// link straight over it. With nothing selected it drops in [](url) with the cursor between the brackets.
function linkShortcut(e, setValue) {
  e.preventDefault()
  const el = e.target
  const { selectionStart: a, selectionEnd: b, value } = el
  const label = value.slice(a, b)
  const next = `${value.slice(0, a)}[${label}](url)${value.slice(b)}`
  setValue(next)
  const urlStart = a + label.length + 3 // after "[label]("
  requestAnimationFrame(() => {
    if (label) el.setSelectionRange(urlStart, urlStart + 3)
    else el.setSelectionRange(a + 1, a + 1)
  })
  return true
}
