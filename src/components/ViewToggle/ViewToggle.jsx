import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import './ViewToggle.css'

const subscribe = (cb) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}
const currentHash = () => window.location.hash

const stroke = {
  viewBox: '0 0 24 24',
  width: 18,
  height: 18,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
}

// Fixed bottom-right: the timeline, the wheel (rolodex), the morpheme page, the notes page, then the games page.
// Always visible, also on top of those pages (where either view icon takes you back). On a phone they
// are folded behind a menu button.
export default function ViewToggle({ view, onChange }) {
  const hash = useSyncExternalStore(subscribe, currentHash)
  const games = hash === '#/games'
  const morpheme = hash === '#/morpheme'
  const phrases = hash === '#/notes'
  const away = games || morpheme || phrases
  const [open, setOpen] = useState(false) // phones: are the icons unfolded?
  const root = useRef(null)
  // a touch anywhere else folds them away again
  useEffect(() => {
    if (!open) return
    const away = (e) => !root.current.contains(e.target) && setOpen(false)
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])
  const pick = (next) => {
    if (away) window.location.hash = '' // leave the page
    onChange(next)
  }
  return (
    <div
      ref={root}
      className={`view-toggle${open ? ' is-open' : ''}`}
      role="group"
      aria-label="View"
      // choosing one folds the menu away
      onClick={(e) => !e.target.closest('.view-toggle__menu') && setOpen(false)}
    >
      <button
        type="button"
        title="Timeline"
        aria-label="Timeline view"
        aria-pressed={!away && view === 'timeline'}
        onClick={() => pick('timeline')}
      >
        <svg {...stroke}>
          <path d="M3 12h18" />
          <circle cx="6.5" cy="12" r="2" fill="currentColor" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
          <circle cx="17.5" cy="12" r="2" fill="currentColor" />
        </svg>
      </button>
      <button
        type="button"
        title="Rolodex"
        aria-label="Rolodex view"
        aria-pressed={!away && view === 'rolodex'}
        onClick={() => pick('rolodex')}
      >
        <svg {...stroke}>
          <path d="M10 5h8M7 9.5h11M6 14h12M7 18.5h11" />
        </svg>
      </button>
      <a href="#/morpheme" title="Morpheme" aria-label="Morpheme" aria-current={morpheme ? 'page' : undefined}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
          <text x="12" y="18" textAnchor="middle" fontSize="23" fontFamily="'Times New Roman', Georgia, serif">
            æ
          </text>
        </svg>
      </a>
      <a href="#/notes" title="Notes" aria-label="Notes" aria-current={phrases ? 'page' : undefined}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
          <text x="12" y="34" textAnchor="middle" fontSize="42" fontFamily="'Times New Roman', Georgia, serif">
            “
          </text>
        </svg>
      </a>
      <a href="#/games" title="Games" aria-label="Games" aria-current={games ? 'page' : undefined}>
        <svg {...stroke}>
          <path d="M6 11h4M8 9v4M15 12h.01M18 10h.01" />
          <path d="M17.3 5H6.7a4 4 0 0 0-4 3.6C2.6 9.4 2 14.5 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.4-1.4A2 2 0 0 1 9.8 16h4.4a2 2 0 0 1 1.4.6L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.5-.6-6.6-.7-7.3A4 4 0 0 0 17.3 5Z" />
        </svg>
      </a>
      <button type="button" className="view-toggle__menu" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg {...stroke}>{open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}</svg>
      </button>
    </div>
  )
}
