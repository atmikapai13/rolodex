// A photo's display size (small / medium / large) is saved right in its stored path, after a "#":
// "2007/abc.jpg#s=m". The part before the "#" is the real file; the browser never sends the "#".
export const SIZES = ['s', 'm', 'l']
export const SIZE_LABELS = { s: 'Small', m: 'Medium', l: 'Large' }
export const DEFAULT_SIZE = 'm'

export function parsePhoto(path) {
  const i = path.lastIndexOf('#s=')
  if (i < 0) return { base: path, size: null } // older photos: shown the way they always were
  const size = path.slice(i + 3)
  return { base: path.slice(0, i), size: SIZES.includes(size) ? size : null }
}

export const withSize = (base, size) => (size ? `${base}#s=${size}` : base)
