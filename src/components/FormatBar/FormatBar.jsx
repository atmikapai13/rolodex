import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { glideIntoView } from '../../utils/glide'
import { shiftBullets, toggleBullets, toggleMark } from '../../utils/linkify'
import './FormatBar.css'

const phones = window.matchMedia('(max-width: 700px)')
const subscribePhone = (fn) => {
  phones.addEventListener('change', fn)
  return () => phones.removeEventListener('change', fn)
}

// Bold, italic, bullet-point, outdent and indent buttons for the text box in `areaRef`, shown while you're writing in
// it. On a phone they float just above the keyboard; otherwise they sit where this is placed.
// `onSave` adds a save button, for boxes that have none of their own.
export default function FormatBar({ areaRef, value, setValue, onSave }) {
  const phone = useSyncExternalStore(subscribePhone, () => phones.matches)
  const [focused, setFocused] = useState(false)
  const barRef = useRef(null)
  const written = useRef(value) // the text when the bar was last placed

  useEffect(() => {
    const el = areaRef.current
    const update = () => setFocused(document.activeElement === el)
    update()
    el.addEventListener('focus', update)
    el.addEventListener('blur', update)
    return () => {
      el.removeEventListener('focus', update)
      el.removeEventListener('blur', update)
    }
  }, [areaRef])

  // On a phone the keyboard covers the page without shrinking it: keep the bar on the part that's still
  // visible, give the page room to scroll past the keyboard, and keep the cursor clear of the bar.
  const floating = phone && focused
  useLayoutEffect(() => {
    if (!floating) return
    const view = window.visualViewport
    const root = document.documentElement
    const place = () => {
      const bar = barRef.current
      if (!bar || !view) return
      const keyboard = Math.max(0, window.innerHeight - view.height)
      root.style.setProperty('--keyboard', `${keyboard}px`)
      bar.classList.toggle('is-low', keyboard < 100) // no keyboard: level with the corner icons
      const top = view.offsetTop + view.height - bar.offsetHeight - (keyboard < 100 ? 14 : 4)
      bar.style.top = `${top}px`
      const el = areaRef.current
      if (written.current === value) return // only while writing
      written.current = value
      if (el.selectionEnd < el.value.length) return // writing in the middle: the browser follows the cursor
      const under = el.getBoundingClientRect().bottom + 8 - top
      if (under > 0) el.closest('.phrases-page__writing, .phrases-page, .home__panel')?.scrollBy(0, under)
    }
    // the keyboard came up (or went): bring the whole note back into view
    const resized = () => {
      place()
      glideIntoView(areaRef.current?.closest('.composer'))
    }
    place()
    view?.addEventListener('resize', resized)
    view?.addEventListener('scroll', place)
    return () => {
      view?.removeEventListener('resize', resized)
      view?.removeEventListener('scroll', place)
      root.style.removeProperty('--keyboard')
    }
  }, [floating, value, areaRef])

  if (!focused || (!phone && !value)) return null
  // drawn like the page icons in the corner
  const button = (label, icon, act, className) => (
    <button type="button" className={className} aria-label={label} title={label} onClick={act}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {icon}
      </svg>
    </button>
  )
  const bar = (
    <div
      ref={barRef}
      className={`format-bar${phone ? ' is-floating' : ''}`}
      role="toolbar"
      aria-label="Formatting"
      onMouseDown={(e) => e.preventDefault()} // the box keeps its cursor (and the phone its keyboard)
    >
      {button('Bold', <path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" strokeWidth="2.4" />, () => toggleMark(areaRef.current, setValue, '**'))}
      {button('Italic', <path d="M10 5h7M7 19h7M14 5l-4 14" />, () => toggleMark(areaRef.current, setValue, '*'))}
      {button('Bullet points', <path d="M10 6h10M10 12h10M10 18h10M4.5 6h.01M4.5 12h.01M4.5 18h.01" />, () => toggleBullets(areaRef.current, setValue))}
      {button('Outdent', <path d="M11 6h9M11 12h9M11 18h9M7 8l-4 4 4 4" />, () => shiftBullets(areaRef.current, setValue, -1))}
      {button('Indent', <path d="M11 6h9M11 12h9M11 18h9M3 8l4 4-4 4" />, () => shiftBullets(areaRef.current, setValue, 1))}
      {onSave && value.trim() && button('Save', <path d="M12 19V5M6 11l6-6 6 6" />, onSave, 'format-bar__save')}
    </div>
  )
  return phone ? createPortal(bar, document.body) : bar
}
