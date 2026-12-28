// the day something was written down (not the year it is about): "Dec 28, 2026", or "Dec 28" when
// `after`, the day before it in the list, already shows that year
export const formatAdded = (iso, after) => {
  const date = new Date(iso)
  const sameYear = after && new Date(after).getFullYear() === date.getFullYear()
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(!sameYear && { year: 'numeric' }) })
}
