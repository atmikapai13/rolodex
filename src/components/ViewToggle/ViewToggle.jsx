import './ViewToggle.css'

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

// Fixed bottom-right switch between the rolodex and the timeline. Always visible.
export default function ViewToggle({ view, onChange }) {
  return (
    <div className="view-toggle" role="group" aria-label="View">
      <button
        type="button"
        title="Rolodex"
        aria-label="Rolodex view"
        aria-pressed={view === 'rolodex'}
        onClick={() => onChange('rolodex')}
      >
        <svg {...stroke}>
          <path d="M10 5h8M7 9.5h11M6 14h12M7 18.5h11" />
        </svg>
      </button>
      <button
        type="button"
        title="Timeline"
        aria-label="Timeline view"
        aria-pressed={view === 'timeline'}
        onClick={() => onChange('timeline')}
      >
        <svg {...stroke}>
          <path d="M3 12h18" />
          <circle cx="6.5" cy="12" r="2" fill="currentColor" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
          <circle cx="17.5" cy="12" r="2" fill="currentColor" />
        </svg>
      </button>
    </div>
  )
}
