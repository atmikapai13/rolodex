// Strokes as if daubed on a cave wall, but with clean edges: each is a solid shape that swells and
// tapers and leans its own way. Four upright ones, then the fifth slashed across them; the shapes
// repeat from group to group, so a count always looks the same.
const UPRIGHT = [
  'M2.9 1.6C4.4 1.2 4.9 2.6 4.5 4.4C3.8 8 3.9 11.800 3.3 16C3.1 17.200 2.1 17.100 2 16C1.800 11.600 1.700 7.800 1.8 4C1.850 2.600 2 1.900 2.900 1.600Z',
  'M8.3 2.4C9.200 1.300 10.600 1.800 10.400 3.400C10 7.500 10.200 12 9.700 17C9.550 18 8.700 18 8.600 17C8.300 12.500 7.900 8.500 7.700 4.600C7.700 3.700 7.800 3 8.300 2.400Z',
  'M15.200 1.200C16.600 1.100 16.700 2.600 16.300 4.200C15.400 8 15.100 11.500 14.500 15.200C14.300 16.400 13.200 16.300 13.200 15.200C13.300 11.200 13.600 7.200 14 3.600C14.150 2.200 14.400 1.300 15.200 1.200Z',
  'M19.600 2.200C20.700 1.400 21.900 2.200 21.600 3.800C21 7.700 21.500 12 21.400 16.600C21.350 17.700 20.300 17.800 20.100 16.700C19.400 12.400 19.200 8.400 19.100 4.400C19.100 3.300 19.100 2.600 19.600 2.200Z',
]
const SLASH = 'M0.600 13.900C5 10.600 13 7 22 3.400C23.800 2.800 24.400 4.400 22.800 5.400C16 8.600 8.500 12 1.800 15.200C0.400 15.800 -0.400 14.700 0.600 13.900Z'
const GROUP = 30

export default function Tally({ count }) {
  const full = Math.floor(count / 5)
  const rest = count % 5
  const width = full * GROUP + (rest ? rest * 5.6 + 1 : -5)
  return (
    <svg viewBox={`0 0 ${width} 19`} width={width} height="19" fill="currentColor" role="img" aria-label={`Looked up ${count} times`}>
      <title>{`Looked up ${count} times`}</title>
      {Array.from({ length: count }, (_, i) => (
        <path key={i} transform={`translate(${Math.floor(i / 5) * GROUP} 0)`} d={i % 5 === 4 ? SLASH : UPRIGHT[i % 5]} />
      ))}
    </svg>
  )
}
