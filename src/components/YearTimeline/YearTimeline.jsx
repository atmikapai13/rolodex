import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { formatTime } from '../../utils/time'
import './YearTimeline.css'

const PIN = 0.07 // the selected year is pinned this far across the page (a fraction of its width); the notes start on the same line
const PHONE_MAX_WIDTH = 700 // narrower than this the ruler is drawn at a tighter scale, so more years fit
// px between ticks (one tick = one year), and the closest two labelled years may sit (so labels never collide)
const SCALE = { desktop: { tick: 8, minEntry: 72 }, phone: { tick: 5, minEntry: 54 } }
const LINEAR_MAX_YEARS = 50 // gaps up to this are drawn year by year; bigger ones are compressed
const WHEEL_TRIGGER = 40 // scroll px (summed over a burst) needed to start a spin
const FLICK_VEL = 0.5 // px/ms drag speed that counts as a flick

const MINOR = '#c4c8cf'
const MID = '#9ca3af'
const MAJOR = '#6b7280'

const mod = (n, m) => ((n % m) + m) % m
const easeOut = (t) => 1 - Math.pow(1 - t, 3)

// how wide the stretch of ruler between two labelled years is, and how its ticks are spaced
function gapInfo(a, b, { tick: TICK, minEntry: MIN_ENTRY_PX }) {
  const years = b - a - (a < 0 && b > 0 ? 1 : 0) // there is no year 0
  if (years <= LINEAR_MAX_YEARS) {
    const ppy = Math.max(TICK, MIN_ENTRY_PX / years)
    return { px: years * ppy, ppy, exact: true, a }
  }
  // far apart (centuries, millennia, billions of years): squeeze it so the page stays usable
  const px = LINEAR_MAX_YEARS * TICK + 100 * Math.log10(years / LINEAR_MAX_YEARS)
  return { px, ppy: TICK, exact: false, a }
}

// a ruler drawn with background gradients: short tick every year, medium every 5, long every 10
function rulerStyle({ px, ppy, exact, a }) {
  const offMid = exact ? mod(5 - mod(a, 5), 5) * ppy : 0
  const offMajor = exact ? mod(10 - mod(a, 10), 10) * ppy : 0
  const tick = (color) => `linear-gradient(90deg, ${color} 0 1px, transparent 1px)`
  return {
    width: px,
    backgroundImage: [tick(MAJOR), tick(MID), tick(MINOR)].join(','),
    backgroundSize: `${10 * ppy}px 17px, ${5 * ppy}px 11px, ${ppy}px 6px`,
    backgroundPosition: `${offMajor}px 0, ${offMid}px 0, 0 0`,
    backgroundRepeat: 'repeat-x',
    opacity: exact ? 1 : 0.55, // fainter where the spacing is squeezed (not to scale)
  }
}

// Years that have notes, oldest on the left, laid out like a ruler. It moves like the wheel,
// sideways: scroll / swipe / flick spins to a random year with notes (later = to the right),
// a drag pans freely, click a year to select it (the ruler doesn't move), arrows step.
export default function YearTimeline({ years, selected, onSelect }) {
  const boxRef = useRef(null)
  const trackRef = useRef(null)
  const [width, setWidth] = useState(0)
  const [passing, setPassing] = useState(-1) // during a spin: the year currently passing by
  const [labelShift, setLabelShift] = useState(null) // px a too-wide selected year moves left of its tick (null = centered)

  useLayoutEffect(() => {
    const el = boxRef.current
    const update = () => setWidth(el.clientWidth)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // ruler before the first year (so it can sit at the pin) and after the last, so it always spans the page
  const { tick: TICK, minEntry } = width > 0 && width <= PHONE_MAX_WIDTH ? SCALE.phone : SCALE.desktop
  const leadTicks = Math.ceil((width * PIN) / TICK)
  const tailTicks = Math.ceil((width * (1 - PIN)) / TICK)
  const { gaps, xs, lead, tail } = useMemo(() => {
    if (!years.length) return { gaps: [], xs: [], lead: null, tail: null }
    const gs = years.slice(1).map((y, i) => gapInfo(years[i], y, { tick: TICK, minEntry }))
    const x = [leadTicks * TICK]
    gs.forEach((g, i) => x.push(x[i] + g.px))
    return {
      gaps: gs.map(rulerStyle),
      xs: x,
      lead: rulerStyle({ px: leadTicks * TICK, ppy: TICK, exact: true, a: years[0] - leadTicks }),
      tail: rulerStyle({ px: tailTicks * TICK, ppy: TICK, exact: true, a: years[years.length - 1] }),
    }
  }, [years, leadTicks, tailTicks, TICK, minEntry])

  // ---- motion: `cam` is how far the track is scrolled (px). The selected year rests at PIN. ----
  const cam = useRef(0)
  const raf = useRef(0)
  const spinning = useRef(false)
  const cooldown = useRef(0)
  const wheelAcc = useRef({ sum: 0, t: 0 })
  const drag = useRef(null)
  const live = useRef({})
  live.current = { years, xs, width, selected, onSelect, passing }
  const pin = () => live.current.width * PIN

  const nearest = (x) => {
    const { xs: list } = live.current
    let best = 0
    for (let i = 1; i < list.length; i++) if (Math.abs(list[i] - x) < Math.abs(list[best] - x)) best = i
    return best
  }

  // the first and last years can each reach the pin, and no further
  const clampCam = (x) => Math.max(0, Math.min(x, (live.current.xs[live.current.xs.length - 1] ?? 0) - pin()))

  const apply = (x) => {
    cam.current = clampCam(x)
    if (trackRef.current) trackRef.current.style.transform = `translateX(${-cam.current}px)`
    if (spinning.current) {
      const i = nearest(cam.current + pin())
      if (i !== live.current.passing) {
        live.current.passing = i
        setPassing(i)
      }
    }
  }

  // where the track sits when year i is the selected one
  const camFor = (i) => live.current.xs[i] - pin()

  // stop any motion; an interrupted spin must also drop its "passing" highlight
  const stop = () => {
    cancelAnimationFrame(raf.current)
    raf.current = 0
    spinning.current = false
    live.current.passing = -1
    setPassing(-1)
  }

  // glide to a pixel position; onDone runs when it lands
  const animateTo = (target, ms, onDone, isSpin = false) => {
    stop()
    spinning.current = isSpin
    const from = cam.current
    if (Math.abs(target - from) < 1) {
      apply(target)
      onDone?.()
      return
    }
    const t0 = performance.now()
    const step = (now) => {
      const t = Math.min((now - t0) / ms, 1)
      apply(from + (target - from) * easeOut(t))
      if (t < 1) raf.current = requestAnimationFrame(step)
      else {
        raf.current = 0
        onDone?.()
      }
    }
    raf.current = requestAnimationFrame(step)
  }

  const land = (i) => live.current.onSelect(live.current.years[i])

  // select year i; the ruler only pans if it's off screen
  const goTo = (i) => {
    const { years: ys } = live.current
    if (i < 0 || i >= ys.length) return
    stop()
    land(i)
    animateTo(camFor(i), 400)
  }

  // slot-machine spin: lands on a random year with notes in that direction (1 = later)
  const spin = (dir) => {
    if (spinning.current) return
    const { years: ys, selected: sel } = live.current
    const here = Math.max(0, ys.indexOf(sel))
    const pool = []
    for (let i = 0; i < ys.length; i++) if (dir > 0 ? i > here : i < here) pool.push(i)
    if (!pool.length) return
    const target = pool[Math.floor(Math.random() * pool.length)]
    const to = camFor(target)
    animateTo(to, 1500 + Math.min(Math.abs(to - cam.current) / 3000, 1) * 3000, () => {
      spinning.current = false
      setPassing(-1)
      land(target)
    }, true)
  }

  // first paint: show the selected year near the left, no sliding; afterwards the ruler stays
  // where you left it (just clamped if the window or the list of years changes)
  useLayoutEffect(() => {
    const i = years.indexOf(selected)
    if (!width || !xs.length) return
    if (!trackRef.current.dataset.placed && i >= 0) {
      trackRef.current.dataset.placed = '1'
      apply(xs[i] - width * PIN)
    } else if (i >= 0 && !spinning.current && !drag.current) {
      apply(xs[i] - width * PIN) // window resized or the list of years changed: stay pinned
    }
  }, [years, width, xs])

  useEffect(() => () => stop(), [])

  // The year is centered on the pin, so the notes start at the year's left edge and line up
  // exactly. A year too wide for the room on the left ("300,000 BCE") is nudged right to fit.
  useLayoutEffect(() => {
    if (passing >= 0 || !width) return
    const label = boxRef.current?.querySelector('.timeline__year.is-selected .timeline__label')
    if (!label) return
    const half = label.offsetWidth / 2
    const room = width * PIN - 16
    setLabelShift(half > room ? room : null)
    document.documentElement.style.setProperty('--note-left', `${width * PIN - Math.min(half, room)}px`)
  }, [selected, years, width, passing])
  useEffect(() => () => document.documentElement.style.removeProperty('--note-left'), [])

  // scroll wheel / trackpad swipe (either direction): spin like the wheel does
  useEffect(() => {
    const el = boxRef.current
    const handler = (e) => {
      e.preventDefault()
      const now = performance.now()
      if (spinning.current || now < cooldown.current) {
        if (!spinning.current) cooldown.current = now + 300
        return
      }
      const mode = e.deltaMode === 1 ? 16 : 1
      const dx = e.deltaX * mode
      const dy = e.deltaY * mode
      const px = Math.abs(dx) >= Math.abs(dy) ? dx : -dy // swipe left / scroll up = later (right)
      const acc = wheelAcc.current
      acc.sum = now - acc.t > 150 ? px : acc.sum + px
      acc.t = now
      if (Math.abs(acc.sum) >= WHEEL_TRIGGER) {
        spin(Math.sign(acc.sum))
        acc.sum = 0
      }
    }
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [])

  // arrow keys step, space / enter spin
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea, [contenteditable]')) return
      const i = Math.max(0, live.current.years.indexOf(live.current.selected))
      if (e.key === 'ArrowRight') goTo(i + 1)
      else if (e.key === 'ArrowLeft') goTo(i - 1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // drag: the ruler follows your finger; a flick spins, a slow drag snaps to the nearest year
  const onPointerDown = (e) => {
    stop()
    drag.current = { x: e.clientX, t: performance.now(), v: 0, moved: false, id: e.pointerId }
  }
  const onPointerMove = (e) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    if (!d.moved) {
      if (Math.abs(dx) < 4) return
      d.moved = true
      boxRef.current.setPointerCapture(d.id) // only once it's a real drag, so clicks still work
    }
    const now = performance.now()
    d.v = 0.8 * d.v + 0.2 * (dx / Math.max(now - d.t, 1)) // px/ms (drag left = later)
    d.x = e.clientX
    d.t = now
    apply(cam.current - dx)
  }
  const onPointerUp = () => {
    const d = drag.current
    drag.current = null
    if (!d?.moved) return
    if (Math.abs(d.v) > FLICK_VEL) spin(-Math.sign(d.v)) // a flick spins
    else goTo(nearest(cam.current + pin())) // a slow drag snaps to the nearest year
  }

  const dragged = useRef(false)

  return (
    <nav
      ref={boxRef}
      className="timeline"
      aria-label="Years with notes"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => {
        dragged.current = !!drag.current?.moved
        onPointerUp(e)
      }}
      onPointerCancel={onPointerUp}
    >
      <div ref={trackRef} className="timeline__track">
        {lead && <span className="timeline__ruler" style={lead} aria-hidden="true" />}
        {years.map((year, i) => {
          const { main, sub } = formatTime(year)
          const focus = passing >= 0 ? passing : years.indexOf(selected)
          const isFocus = i === focus
          const distance = Math.abs(i - focus)
          return (
            <span key={year} className="timeline__piece">
              {i > 0 && <span className="timeline__ruler" style={gaps[i - 1]} aria-hidden="true" />}
              <button
                type="button"
                className={`timeline__year${isFocus ? ' is-selected' : ''}`}
                style={{ opacity: isFocus ? 1 : Math.max(0.25, 1 - distance * 0.18) }}
                aria-current={year === selected ? 'true' : undefined}
                onClick={() => {
                  if (!dragged.current) goTo(i)
                  dragged.current = false
                }}
              >
                <span
                  className="timeline__label"
                  style={isFocus && labelShift !== null ? { transform: `translateX(-${labelShift}px)` } : undefined}
                >
                  {main}
                  {sub && <small>{sub}</small>}
                </span>
              </button>
            </span>
          )
        })}
        {tail && <span className="timeline__ruler" style={tail} aria-hidden="true" />}
      </div>
    </nav>
  )
}
