import { useEffect, useMemo, useState } from 'react'
import { countriesOfEntries } from '../../utils/countries'
import './WorldMap.css'

// A tiny black-and-white world outline in the bottom-left corner of the timeline. The countries that
// the decade's notes talk about are filled in. The outlines load on their own (they are ~100 KB).
// Clicking the map opens the games page.
export default function WorldMap({ entries }) {
  const [map, setMap] = useState(null)
  useEffect(() => {
    let alive = true
    import('../../data/world-map.json').then((m) => alive && setMap(m.default))
    return () => {
      alive = false
    }
  }, [])

  const lit = useMemo(() => (map ? countriesOfEntries(entries, Object.keys(map.countries)) : new Set()), [map, entries])
  if (!map) return null

  return (
    <a className="world-map" href="#/games" title="Games">
      <svg viewBox={`0 0 ${map.w} ${map.h}`} role="img" aria-label={
        lit.size ? `Map: ${[...lit].join(', ')}. Opens the games page` : 'World map. Opens the games page'
      }>
        {Object.entries(map.countries).map(([name, d]) => (
          <path key={name} d={d} className={lit.has(name) ? 'is-lit' : undefined} />
        ))}
      </svg>
    </a>
  )
}
