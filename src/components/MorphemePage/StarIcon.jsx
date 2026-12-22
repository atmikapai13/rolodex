// a star: a favourite morpheme (filled in once starred, see the styles)
export default function StarIcon({ size = 20 }) {
  return (
    <svg className="star-icon" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3.5l2.6 5.400 5.900.8-4.300 4.100 1.050 5.850L12 16.850 6.750 19.650 7.800 13.800 3.500 9.700l5.900-.8z" />
    </svg>
  )
}
