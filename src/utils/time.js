// Time values are signed calendar years (there is no year 0):
//   > 0                      CE          1977
//   -1 .. -10000             BCE         -500 = 500 BCE
//   < -10000 ("deep time")   BCE, rounded to 3 significant figures
//                            300,000 years ago -> -298000 (298,000 BCE), 4.3 billion years ago -> -4300000000
// Rounding keeps deep-time values stable as years pass, and means "300,000 years ago" and
// "298,000 BCE" land on the same card.

export const LINEAR_START = -10000 // earliest year the wheel steps through one at a time
export const MIN_VALUE = -13_800_000_000 // age of the universe

export const isDeep = (v) => v < LINEAR_START

const trim = (n) => String(Math.round(n * 100) / 100)

// Round a deep-time (negative) year to 3 significant figures: -297974 -> -298000
function quantize(v) {
  const n = -v
  const mag = 10 ** (Math.floor(Math.log10(n)) - 2)
  return -Math.round(n / mag) * mag
}

// How a value is shown on the wheel: { main, sub }
// Under a million years it's a BCE year; beyond that, "N million/billion years ago" reads better.
export function formatTime(v, currentYear = new Date().getFullYear()) {
  if (v > 0) return { main: String(v), sub: '' }
  if (v >= LINEAR_START) return { main: `${-v} BCE`, sub: '' }
  const n = -v
  const ago = n + currentYear
  if (ago < 1e6) return { main: `${n.toLocaleString('en-US')} BCE`, sub: '' }
  if (ago >= 1e9) return { main: `${trim(ago / 1e9)} billion`, sub: 'years ago' }
  return { main: `${trim(ago / 1e6)} million`, sub: 'years ago' }
}

export const formatTimeText = (v) => {
  const { main, sub } = formatTime(v)
  return sub ? `${main} ${sub}` : main
}

const UNITS = {
  k: 1e3, ka: 1e3, thousand: 1e3,
  m: 1e6, ma: 1e6, mya: 1e6, million: 1e6,
  b: 1e9, ga: 1e9, bya: 1e9, billion: 1e9,
}

// A "years ago" count -> calendar year. Far-back ones are rounded (see quantize).
function fromYearsAgo(n, currentYear) {
  n = Math.round(n)
  if (n <= 0) return currentYear
  const year = currentYear - n // may be <= 0
  if (year >= LINEAR_START + 1) return year <= 0 ? year - 1 : year // skip the missing year 0
  return quantize(Math.max(MIN_VALUE, year))
}

// Free text -> value, or null if it isn't understood.
//   "1111"  "500 BC"  "298,000 BCE"  "300,000 years ago"  "300 ka"  "4.3 billion years ago"  "4.3 Ga"
// A bare number bigger than the current year is read as "years ago".
export function parseTime(text, currentYear = new Date().getFullYear()) {
  const t = text.toLowerCase().replace(/[,_]/g, '').trim()
  const m = t.match(
    /^(\d+(?:\.\d+)?)\s*(?:(k|ka|thousand|m|ma|mya|million|b|ga|bya|billion)(?![a-z]))?\s*(bc|bce|ad|ce|bp|years?\s*ago|yrs?\s*ago|ya)?$/,
  )
  if (!m) return null
  const [, num, unit, suffix] = m
  const x = parseFloat(num) * (unit ? UNITS[unit] : 1)
  if (!(x > 0) || !Number.isFinite(x)) return null

  const ago = /ago|^ya$|^bp$/.test(suffix || '')
  if (/^(bc|bce)$/.test(suffix || '') && !unit) {
    return x > 10000 ? quantize(Math.max(MIN_VALUE, -Math.round(x))) : -Math.round(x)
  }
  if (ago || unit) return fromYearsAgo(x, currentYear)
  const y = Math.round(x)
  if (y <= currentYear) return Math.max(1, y)
  return fromYearsAgo(y, currentYear) // bigger than the current year: "years ago"
}

// "1929-1933", "1929 to 1933", "500-450 BC" -> { start, end } (start earlier than end), or null.
// (A single year is not a span: use parseTime for that.)
export function parseSpan(text, currentYear = new Date().getFullYear()) {
  const parts = text.trim().split(/\s*(?:–|—|-|\bto\b)\s*/i)
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null
  // "500-450 BC": the first number shares the era written after the second
  const era = parts[1].match(/\s*(bc|bce|ad|ce)\s*$/i)
  if (era && /^[\d,.\s]+$/.test(parts[0])) parts[0] += era[0]
  const start = parseTime(parts[0], currentYear)
  const end = parseTime(parts[1], currentYear)
  if (start === null || end === null || start >= end) return null
  return { start, end: Math.min(end, currentYear) }
}

// "1929–1933": the label for a span
export const formatSpan = (start, end) => `${formatTime(start).main}–${formatTime(end).main}`
