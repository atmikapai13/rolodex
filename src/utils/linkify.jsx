import { Fragment } from 'react'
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

export function linkify(text) {
  text = stripMapTag(text) // {map: ...} tags are for the timeline's map, not for reading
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

// Cmd/Ctrl+B and Cmd/Ctrl+I in a note's text box: wrap the selection in ** or * (or take the marks
// off again if it's already wrapped). With nothing selected it drops in an empty pair to type between.
// Returns true when the key was a shortcut (the caller then calls preventDefault).
export function formatShortcut(e, setValue) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return false
  const k = e.key.toLowerCase()
  if (k === 'k') return linkShortcut(e, setValue)
  const mark = k === 'b' ? '**' : k === 'i' ? '*' : null
  if (!mark) return false
  e.preventDefault()
  const el = e.target
  const { selectionStart: a, selectionEnd: b, value } = el
  const n = mark.length
  let next, from, to
  if (value.slice(a - n, a) === mark && value.slice(b, b + n) === mark && a >= n) {
    // already wrapped (marks just outside the selection): unwrap
    next = value.slice(0, a - n) + value.slice(a, b) + value.slice(b + n)
    from = a - n
    to = b - n
  } else {
    next = value.slice(0, a) + mark + value.slice(a, b) + mark + value.slice(b)
    from = a + n
    to = b + n
  }
  setValue(next)
  // put the selection back once React has re-rendered the box
  requestAnimationFrame(() => el.setSelectionRange(from, to))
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
