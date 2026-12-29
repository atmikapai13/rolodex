// Scrolls smoothly until all of `box` (a note being edited) shows, clear of the corner icons and of a
// phone's keyboard. If it's taller than the screen, its end shows, where the cursor starts.
export function glideIntoView(box) {
  const scroller = box?.closest('.phrases-page, .home__panel')
  if (!scroller) return
  const view = window.visualViewport
  const area = scroller.getBoundingClientRect()
  const top = Math.max(area.top, view?.offsetTop ?? 0) + 24
  const bottom = Math.min(area.bottom, view ? view.offsetTop + view.height : window.innerHeight) - 64
  const { top: from, bottom: to } = box.getBoundingClientRect()
  const text = box.querySelector('textarea')
  let by = 0
  if (to - from > bottom - top) {
    if (text && text.selectionEnd < text.value.length) return // writing in the middle of it: stay there
    by = to - bottom
  } else if (from < top) by = from - top
  else if (to > bottom) by = to - bottom
  if (Math.abs(by) < 2) return
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  scroller.scrollBy({ top: by, behavior: calm ? 'auto' : 'smooth' })
}

// For a note just unfolded (or folded) on the Notes page: glides until all of it shows, between the switch at
// the top and the corner icons. One taller than that goes to the top, to be read from its start.
export function glideToRead(note) {
  const scroller = note?.closest('.phrases-page')
  if (!scroller) return
  const area = scroller.getBoundingClientRect()
  const top = area.top + 56
  const bottom = area.bottom - 64
  const { top: from, bottom: to } = note.getBoundingClientRect()
  let by = 0
  if (from < top || to - from > bottom - top) by = from - top
  else if (to > bottom) by = to - bottom
  if (Math.abs(by) < 2) return
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  scroller.scrollBy({ top: by, behavior: calm ? 'auto' : 'smooth' })
}
