import { useEffect, useMemo, useState } from 'react'
import { countriesOfEntries } from '../../utils/countries'
import './WorldMap.css'

// A tiny black-and-white world outline in the bottom-left corner of the timeline. The countries that
// the decade's notes talk about are filled in. The outlines load on their own (they are ~100 KB).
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
    <svg className="world-map" viewBox={`0 0 ${map.w} ${map.h}`} role="img" aria-label={
      lit.size ? `Map: ${[...lit].join(', ')}` : 'World map'
    }>
      {Object.entries(map.countries).map(([name, d]) => (
        <path key={name} d={d} className={lit.has(name) ? 'is-lit' : undefined} />
      ))}
    </svg>
  )
}
