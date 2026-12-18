import { LINEAR_START, formatTime } from './time'

// The timeline groups years into decades so one page can hold a lot of notes:
//   1920s        = 1920-1929                    (the same for every year, back to year 1)
//   300s BCE     = 309-300 BCE                  (named by its lowest BCE number; there is no year 0)
//   before 10,000 BCE: every year stands on its own (as on the wheel)
// A decade only appears on the timeline if some year inside it has a note.

// -> { start, end, main, sub }: `start` identifies the bucket; main/sub are its label (like formatTime's)
export function bucketOf(year) {
  if (year >= 1) {
    const base = Math.floor(year / 10) * 10
    const start = Math.max(base, 1) // the first decade is 1-9 (no year 0)
    return { start, end: base + 9, main: `${base}s`, sub: '' }
  }
  if (year >= LINEAR_START) {
    const base = Math.floor(-year / 10) * 10 // BCE number of the decade's most recent end, e.g. 300 for 300-309 BCE
    return { start: -(base + 9), end: Math.min(-base, -1), main: `${base}s`, sub: 'BCE' }
  }
  const { main, sub } = formatTime(year)
  return { start: year, end: year, main, sub }
}
