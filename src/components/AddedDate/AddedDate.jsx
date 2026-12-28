import { formatAdded } from '../../utils/date'

// The day a note or phrase was added: "Dec 28, 2026", or just "Dec 28" if the one before it on the page
// (added at `after`) is from the same year. `hidden` keeps its place without showing it.
export default function AddedDate({ at, after, hidden = false }) {
  return (
    <time className="note__date" dateTime={at} style={hidden ? { visibility: 'hidden' } : undefined}>
      {formatAdded(at, after)}
    </time>
  )
}
