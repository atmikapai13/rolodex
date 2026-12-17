import { Fragment } from 'react'

// Turns http(s):// and www. links in plain text into clickable links.
// The text is never treated as HTML, and only http/https links are made.
const URL_RE = /((?:https?:\/\/|www\.)[^\s<>"]+)/gi

export function linkify(text) {
  return text.split(URL_RE).map((part, i) => {
    if (i % 2 === 0) return part // odd entries are the matched links
    const link = part.replace(/[.,;:!?)\]}'"]+$/, '') // trailing punctuation isn't part of the link
    const rest = part.slice(link.length)
    const href = /^www\./i.test(link) ? `https://${link}` : link
    return (
      <Fragment key={i}>
        <a href={href} target="_blank" rel="noopener noreferrer">
          {link}
        </a>
        {rest}
      </Fragment>
    )
  })
}
