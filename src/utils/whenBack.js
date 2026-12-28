// Calls fn whenever there may be a connection again: when the browser says so, when you come back to
// the page, and every half minute meanwhile. Returns a function that stops it.
export function whenBack(fn) {
  const go = () => document.visibilityState === 'visible' && navigator.onLine && fn()
  const timer = setInterval(go, 30000)
  window.addEventListener('online', go)
  document.addEventListener('visibilitychange', go)
  return () => {
    clearInterval(timer)
    window.removeEventListener('online', go)
    document.removeEventListener('visibilitychange', go)
  }
}
