// a speech bubble with a squiggle in it: marks a morpheme as slang, the way people actually talk
export default function SlangIcon({ size = 20 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4c5 0 9 3.1 9 7.2s-4 7.2-9 7.2c-1 0-2-.1-2.900-.4L4 20.500l1.400-4C3.900 15.200 3 13.300 3 11.200 3 7.100 7 4 12 4z" />
      <path d="M7.5 12c.75-1.800 2.250-1.800 3 0s2.250 1.800 3 0 2.250-1.800 3 0" />
    </svg>
  )
}
