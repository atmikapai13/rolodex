import { useEffect, useMemo, useState } from 'react'
import { countriesOfEntries } from '../../utils/countries'
import './WorldMap.css'

// A tiny black-and-white world outline in the top-right corner of the timeline. The countries that
// the decade's notes talk about are filled in. The outlines load on their own (they are ~100 KB).
// Click the map to open it nearly full screen, like a pop-up; the X in its corner (or Escape, or a
// click on the empty space around it) closes it again.
// Hovering a filled-in country shows its name in a small label that follows the pointer.
function Outline({ map, lit }) {
  const [tip, setTip] = useState(null) // { name, x, y }
  const show = (name) => (e) => setTip({ name, x: e.clientX, y: e.clientY })
  return (
    <>
      <svg viewBox={`0 0 ${map.w} ${map.h}`} role="img" aria-label={lit.size ? `Map: ${[...lit].join(', ')}` : 'World map'}>
        {Object.entries(map.countries).map(([name, d]) =>
          lit.has(name) ? (
            <path key={name} d={d} className="is-lit" onPointerMove={show(name)} onPointerLeave={() => setTip(null)} />
          ) : (
            <path key={name} d={d} />
          ),
        )}
      </svg>
      {tip && (
        <span className="world-map-tip" style={{ left: tip.x + 12, top: tip.y + 16 }}>
          {tip.name}
        </span>
      )}
    </>
  )
}

export default function WorldMap({ entries }) {
  const [map, setMap] = useState(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (window.matchMedia('(max-width: 700px)').matches) return // desktop only: phones don't load the map
    let alive = true
    import('../../data/world-map.json').then((m) => alive && setMap(m.default))
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const lit = useMemo(() => (map ? countriesOfEntries(entries, Object.keys(map.countries)) : new Set()), [map, entries])
  if (!map) return null

  return (
    <>
      <button type="button" className="world-map" title="Enlarge the map" onClick={() => setOpen(true)}>
        <Outline map={map} lit={lit} />
      </button>
      {open && (
        <div className="world-map-modal" role="dialog" aria-modal="true" aria-label="World map" onClick={() => setOpen(false)}>
          <button
            type="button"
            className="world-map-modal__close"
            aria-label="Close the map"
            autoFocus
            onClick={() => setOpen(false)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
          <div className="world-map-modal__map" onClick={(e) => e.stopPropagation()}>
            <Outline map={map} lit={lit} />
          </div>
        </div>
      )}
    </>
  )
}
