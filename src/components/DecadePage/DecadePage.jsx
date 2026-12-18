import { useEffect, useState } from 'react'
import WorldMap from '../WorldMap/WorldMap'
import { listEntriesRange, photoUrl } from '../../services/entries'
import { linkify } from '../../utils/linkify'
import { parsePhoto } from '../../utils/photo'
import { formatSpan, formatTime } from '../../utils/time'
import '../YearPanel/YearPanel.css'
import './DecadePage.css'

// The timeline's page for one bucket (a decade, a century...): every note in it, read-only, in year
// order. Each year's first note starts with the year ("1927: ..."); more notes in that same year sit
// indented underneath it.
export default function DecadePage({ bucket }) {
  const [entries, setEntries] = useState([])
  const { start, end } = bucket

  useEffect(() => {
    let current = true
    listEntriesRange(start, end)
      .then((rows) => current && setEntries(rows))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [start, end])

  const labelOf = (e) => (e.end_year != null ? formatSpan(e.year, e.end_year) : formatTime(e.year).main)
  const labels = entries.map((e, i) => (i > 0 && entries[i - 1].year === e.year ? '' : `${labelOf(e)}:`))
  const widest = Math.max(0, ...labels.map((l) => l.length))

  return (
    <div className="year-panel">
      <div className="year-panel__page decade-page" style={{ '--year-col': `${widest + 0.5}ch` }}>
        {entries.map((e, i) => (
          <div key={e.id} className="note decade-note" data-year={e.year}>
            <span className="decade-note__year">{labels[i]}</span>
            <div className="decade-note__body">
              {e.body && <p>{linkify(e.body)}</p>}
              {e.images?.length > 0 && (
                <div className="note__photos">
                  {e.images.map((path) => (
                    <a key={path} href={photoUrl(path)} target="_blank" rel="noopener noreferrer">
                      <img
                        src={photoUrl(path)}
                        alt=""
                        loading="lazy"
                        className={parsePhoto(path).size ? `size-${parsePhoto(path).size}` : undefined}
                      />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <WorldMap entries={entries} />
    </div>
  )
}
