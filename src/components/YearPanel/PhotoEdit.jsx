import { SIZES, SIZE_LABELS } from '../../utils/photo'

// A photo shown at the size it will have on the page, with a Small / Medium / Large toggle
// (and a remove button for photos that haven't been saved yet).
export default function PhotoEdit({ src, size, onSize, onRemove }) {
  return (
    <div className="photo-edit">
      <div className={`photo-edit__frame${size ? ` size-${size}` : ''}`}>
        <img src={src} alt="" />
        {onRemove && (
          <button type="button" className="photo-edit__remove" aria-label="Remove photo" onClick={onRemove}>
            ×
          </button>
        )}
      </div>
      <div className="photo-edit__sizes" role="group" aria-label="Photo size">
        {SIZES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={size === s}
            title={SIZE_LABELS[s]}
            className={size === s ? 'is-on' : undefined}
            onClick={() => onSize(s)}
          >
            {s.toUpperCase()}
          </button>
        ))}
      </div>
    </div>
  )
}
