// Someone's first visit opens on the landing page (#/new); once they've picked a page, never again.
const KEY = 'rolodex:welcomed'
const VIEW_KEY = 'rolodex:view' // see Home.jsx

const isNew = () => ![KEY, VIEW_KEY, 'rolodex:password'].some((k) => localStorage.getItem(k))

// A newcomer with a link to a certain page (#/morpheme) starts there too, but only that page's block
// opens (#/new/morpheme).
export function welcomeNewcomers() {
  const page = window.location.hash.replace(/^#\/?/, '')
  if (!isNew()) return
  if (!page) window.location.replace('#/new')
  else if (['morpheme', 'notes', 'games'].includes(page)) window.location.replace(`#/new/${page}`)
}

// view: 'timeline' or 'rolodex', if that's what they picked
export function markWelcomed(view) {
  localStorage.setItem(KEY, '1')
  if (view) localStorage.setItem(VIEW_KEY, view)
}
