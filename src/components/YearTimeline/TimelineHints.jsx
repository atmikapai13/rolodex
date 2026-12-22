import { inline } from '../../utils/linkify'
import { formatTime } from '../../utils/time'
import './TimelineHints.css'

// Under the selected page: faded lines previewing the buckets that follow (decades, centuries...),
// each starting right under its own label on the ruler (left edges line up) and stepping down, so
// the entries read together. The further away, the lighter the grey. Click one to go to that bucket.
// Every note of every bucket whose label is on the ruler is listed (the page scrolls if they don't fit).
// A line that runs off the right edge wraps onto the next line.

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
  const rows = []
  ticks
    .filter((t) => snippets.get(t.year)?.length)
    .forEach((t, j) => snippets.get(t.year).forEach((s, k) => rows.push({ t, j, k, ...s })))

  if (!rows.length) return null
  return (
    <ol className="timeline-hints" aria-label="Following decades">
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
