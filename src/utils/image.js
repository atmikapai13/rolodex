const MAX_SIDE = 1600 // longest edge, px
const MAX_GIF_BYTES = 5 * 1024 * 1024

// Shrinks a photo in the browser before upload: ~1600px JPEG, usually a few hundred KB.
// (Photos from phones are 3-10 MB; this keeps free storage going a long way.)
export async function compressImage(file) {
  if (file.type === 'image/gif') {
    if (file.size > MAX_GIF_BYTES) throw new Error('That GIF is over 5 MB')
    return file // keep animation
  }
  let bitmap
  try {
    bitmap = await createImageBitmap(file) // applies the photo's rotation
  } catch {
    throw new Error("Couldn't read that image")
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff' // transparent PNGs become white, not black
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close?.()
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82))
  if (!blob) throw new Error("Couldn't read that image")
  return blob
}
