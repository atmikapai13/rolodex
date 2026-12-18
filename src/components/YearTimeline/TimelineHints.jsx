import { useLayoutEffect, useRef } from 'react'
import { inline } from '../../utils/linkify'
import { formatTime } from '../../utils/time'
import './TimelineHints.css'

// Under the selected page: faded lines previewing the buckets that follow (decades, centuries...),
// each starting right under its own label on the ruler (left edges line up) and stepping down, so
// the entries read together. The further away, the lighter the grey. Click one to go to that bucket.
// Only as many lines as fit the height of the screen are shown. A line that runs off the right
// edge wraps onto the next line.
const MAX_ROWS = 60

function Hint({ text, left, opacity, tight, onPick }) {
  return (
    // a line that is too long for the room to the right of its tick simply wraps
    <li className={tight ? 'is-same-year' : undefined} style={{ marginLeft: `min(${left}px, calc(100% - 14rem))`, opacity }}>
      <span
        role="button"
        tabIndex={0}
        title="Go to this decade"
        onClick={onPick}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onPick()}
      >
        {inline(text)}
      </span>
    </li>
  )
}

// snippets: Map of bucket start -> [{ year, text }]
export default function TimelineHints({ ticks, snippets, onPick }) {
  const listRef = useRef(null)
  const rows = []
  ticks
    .filter((t) => snippets.get(t.year)?.length)
    .forEach((t, j) => snippets.get(t.year).forEach((s, k) => rows.push({ t, j, k, ...s })))
  rows.splice(MAX_ROWS)

  // hide the lines that would run past the bottom of the screen
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const fit = () => {
      const limit = window.innerHeight - 24
      for (const li of list.children) li.hidden = false
      for (const li of list.children) li.hidden = li.getBoundingClientRect().bottom > limit
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  })

  if (!rows.length) return null
  return (
    <ol ref={listRef} className="timeline-hints" aria-label="Following decades">
      {rows.map(({ t, j, k, year, text }) => (
        <Hint
          key={`${t.year}-${k}`}
          text={`${formatTime(year).main}: ${text}`}
          left={Math.max(16, t.left)}
          tight={k > 0} // more notes from the same bucket sit close under the first
          opacity={Math.max(0.28, 0.9 - j * 0.14)}
          onPick={() => onPick?.(t.year)}
        />
      ))}
    </ol>
  )
}
