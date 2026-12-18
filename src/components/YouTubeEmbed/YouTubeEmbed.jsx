import { useState } from 'react'
import './YouTubeEmbed.css'

// A YouTube link shown as its thumbnail with a play button. Nothing is loaded from YouTube's player
// until you click: then the thumbnail becomes the embedded player (youtube-nocookie.com) and plays.
// (The thumbnail picture itself comes from YouTube's servers.)
export default function YouTubeEmbed({ id, start = 0 }) {
  const [playing, setPlaying] = useState(false)
  const src =
    `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1` + (start ? `&start=${start}` : '')

  return (
    <span className="yt-embed">
      {playing ? (
        <iframe
          src={src}
          title="YouTube video"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <button type="button" className="yt-embed__thumb" aria-label="Play video" onClick={() => setPlaying(true)}>
          <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" />
          <span className="yt-embed__play" aria-hidden="true" />
        </button>
      )}
    </span>
  )
}
