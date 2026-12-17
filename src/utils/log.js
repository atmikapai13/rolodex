// Logs to the browser console and, while developing, to the `npm run dev` terminal too.
// Never pass passwords or note text in `details`.
function send(level, message, details) {
  console[level === 'error' ? 'error' : 'log'](`[rolodex] ${message}`, details ?? '')
  if (import.meta.env.DEV) {
    fetch('/__log', {
      method: 'POST',
      body: JSON.stringify({ level, message, details }),
    }).catch(() => {})
  }
}

export const log = (message, details) => send('info', message, details)
export const logError = (message, error, details) =>
  send('error', `${message}: ${error?.message ?? error}`, details)
