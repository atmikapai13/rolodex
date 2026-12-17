import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { LINEAR_START, formatTime, formatTimeText, isDeep, parseTime } from '../../utils/time'
import './YearRolodex.css'

const ITEM_H = 60 // px of vertical space per card at the center
const MAX_ANGLE = 75 // degrees of arc swept from the selected year down to the bottom (keep under 90 so it never curls back)
const SELECTED_BOOST = 1.0 // extra scale on the selected year (it ends up at 1.35 + this)
const ARC_BOW = 130 // px the bottom of the arc sits left of the selected year (sets how wide the wheel is)
const PX_PER_STEP = ITEM_H * 0.8 // drag distance per step
const WHEEL_TRIGGER = 40 // wheel px (summed over a burst) needed to start a spin
const FLICK_VEL = 0.006 // steps/ms drag speed that counts as a flick
const CHAR_PX = 19 // rough width of one bold character at scale 1 (28px font)
const TOP_Y = 44 // px from the top: the selected year sits here, level with the first line of the notes
// phone layout (narrow screens): the wheel is a horizontal bowl along the top of the screen, the notes below it
const PHONE_QUERY = '(max-width: 700px)'
const PHONE_LIFT = 34 // px the selected year sits below the arc, so wide labels like "4930 BCE" don't touch the years beside it
const PHONE_TOP = 96 // px from the top of the strip to the selected year's center, before that drop
const PHONE_FIRST = 32 // degrees around the arch from the selected year to the card beside it
const PHONE_STEP = 19 // degrees between the cards after that
const PHONE_MAX = 104 // past this the cards stack up at the foot of the arch
const PHONE_DROP = 96 // how far the arc's outer cards rise above the selected year
const PHONE_BOOST = 0.6 // selected-year zoom on a phone (smaller than desktop so more years fit)
const RIGHT_ROOM = 100 // px right of the selected card's center line
const POINTS_KEY = 'rolodex:points' // deep-time moments you've typed in (remembered on this device)

// where the wheel should start so `value` is on it, with two more centuries below it so the
// arc is filled rather than ending right under the year
const startFor = (value) =>
  isDeep(value) ? value : Math.max(LINEAR_START, Math.floor(value / 100) * 100 - 200)

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi)
const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4)

const loadPoints = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(POINTS_KEY) || '[]')
    return raw.filter((v) => Number.isFinite(v) && v !== 0)
  } catch {
    return []
  }
}

// The wheel opens on the last couple of centuries (startYear..now). Everything earlier is
// there, buried, and gets unearthed when you ask for it:
//   - type an earlier year ("1500", "500 BC", "298,000 BCE", "4.3 billion years ago")
//   - keep spinning back past the earliest year (each pull reveals about twice as much)
//   - roll toward earlier years and land on an old note
// Layers: every year from 10,000 BC to now (no year 0), then deep time, which is only the
// moments that have notes (or that you typed in).
export default function YearRolodex({
  startYear = 1800,
  endYear = new Date().getFullYear(),
  initialYear = new Date().getFullYear(),
  entryYears,
  onChange,
}) {
  const [extraPoints, setExtraPoints] = useState(loadPoints)
  // earliest revealed value; moves back as you dig (and starts further back if we open on an old year)
  const [start, setStart] = useState(() => Math.min(startYear, startFor(initialYear)))

  // the wheel lists decades (1800, 1810, ...) and the current year; any year with a note, or
  // that you typed in, gets its own card too
  const decades = useMemo(() => {
    const list = []
    for (let y = LINEAR_START; y <= endYear; y += 10) if (y !== 0) list.push(y)
    return list
  }, [endYear])

  const all = useMemo(() => {
    const set = new Set([...decades, endYear, ...extraPoints])
    entryYears?.forEach((y) => set.add(y))
    return [...set].sort((a, b) => a - b)
  }, [extraPoints, entryYears, decades, endYear])
  const allSet = useMemo(() => new Set(all), [all])
  const items = useMemo(() => all.filter((v) => v >= start), [all, start])

  const indexOf = useMemo(() => new Map(items.map((v, i) => [v, i])), [items])
  const n = items.length

  const [pos, setPos] = useState(() => indexOf.get(initialYear) ?? n - 1) // fractional index at center
  const [height, setHeight] = useState(800)
  const [vw, setVw] = useState(390) // the wheel's width (phone layout)
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE_QUERY).matches)
  const phoneRef = useRef(phone)
  const skipBlurRef = useRef(false) // Enter/Esc already handled the edit
  phoneRef.current = phone
  const [editing, setEditing] = useState(null) // text while typing a year, else null
  const viewportRef = useRef(null)
  const posRef = useRef(pos)
  const itemsRef = useRef(items)
  const indexOfRef = useRef(indexOf)
  const prevItemsRef = useRef(items)
  const nRef = useRef(n)
  const entryYearsRef = useRef(entryYears)
  const editingRef = useRef(false)
  const selectAllRef = useRef(false)
  const pendingJump = useRef(null) // { value, spin }: finish once the card exists
  const startRef = useRef(start)
  const rafRef = useRef(null)
  const drag = useRef(null)
  const spinRef = useRef(false)
  const cooldownRef = useRef(0) // swallow trackpad inertia after a spin
  const wheelAcc = useRef({ sum: 0, t: 0 })
  const onChangeRef = useRef(onChange)
  itemsRef.current = items
  indexOfRef.current = indexOf
  nRef.current = n
  startRef.current = start
  entryYearsRef.current = entryYears
  editingRef.current = editing !== null
  onChangeRef.current = onChange

  // switch layouts when the window crosses the phone breakpoint
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY)
    const onChange = () => setPhone(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // fit the arc to the viewport
  useLayoutEffect(() => {
    const el = viewportRef.current
    const update = () => {
      setHeight(el.clientHeight)
      setVw(el.clientWidth)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Desktop: half an arc, the selected year at the top and earlier years curving away below it.
  // Phone: a horizontal arc, the selected year at top center, earlier years to the left, later to the right.
  const ARC_R = Math.max(height - TOP_Y - 24, 200) / Math.sin((MAX_ANGLE * Math.PI) / 180)
  const STEP = (Math.asin(Math.min(ITEM_H / ARC_R, 1)) * 180) / Math.PI
  const VISIBLE = phone ? Math.ceil((PHONE_MAX - PHONE_FIRST) / PHONE_STEP) + 1 : Math.ceil(MAX_ANGLE / STEP) + 1
  const ARC_RX = ARC_BOW / (1 - Math.cos((MAX_ANGLE * Math.PI) / 180)) // horizontal radius that gives exactly ARC_BOW
  // x of the selected card's center line; outer cards curve left from here
  const anchor = ARC_BOW + 40
  const width = anchor + RIGHT_ROOM

  const selectedIndex = clamp(Math.round(pos), 0, n - 1)
  const selectedValue = items[selectedIndex]

  const setPosition = (p) => {
    p = clamp(p, 0, nRef.current - 1) // the wheel stops at both ends, it doesn't wrap
    posRef.current = p
    setPos(p)
  }

  const stop = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
  }

  const animateTo = (target, duration) => {
    stop()
    const from = posRef.current
    const start = performance.now()
    const tick = (now) => {
      const t = Math.min((now - start) / duration, 1)
      setPosition(from + (target - from) * easeOutQuart(t))
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick)
      } else {
        rafRef.current = null
        const settled = clamp(target, 0, nRef.current - 1)
        setPosition(settled)
        spinRef.current = false
        cooldownRef.current = performance.now() + 400
        onChangeRef.current?.(itemsRef.current[settled])
      }
    }
    rafRef.current = requestAnimationFrame(tick)
  }

  useEffect(() => stop, [])

  // When cards are added (entries load, or you type a new deep-time moment) indexes shift:
  // keep the same card centered, then finish any jump that was waiting for the new card.
  useLayoutEffect(() => {
    const prev = prevItemsRef.current
    if (prev === items) return
    prevItemsRef.current = items
    const cur = prev[clamp(Math.round(posRef.current), 0, prev.length - 1)]
    const ni = indexOf.get(cur)
    if (ni !== undefined) {
      posRef.current = ni
      setPos(ni)
    }
    if (pendingJump.current !== null) {
      const { value, spin: slow } = pendingJump.current
      pendingJump.current = null
      const idx = indexOf.get(value)
      if (idx === undefined) {
        spinRef.current = false
      } else if (slow) {
        spinTo(idx)
      } else {
        jumpTo(idx)
      }
    }
  }, [items, indexOf])

  // every year that has a note is on the wheel from the start: reveal back to the oldest one
  // (the selection stays put while the older years are added)
  useEffect(() => {
    if (!entryYears?.size) return
    const earliest = Math.min(...entryYears)
    if (earliest < startRef.current) setStart(startFor(earliest))
  }, [entryYears])

  // dig further back: reveals about twice what's showing, down to 10,000 BC
  const growStart = (from) =>
    from > LINEAR_START ? Math.max(LINEAR_START, from - Math.max(100, endYear - from)) : from

  const spinTo = (idx) => {
    const distance = Math.abs(idx - posRef.current)
    if (distance < 0.5) {
      spinRef.current = false
      return
    }
    spinRef.current = true
    animateTo(idx, 1800 + Math.min(distance / nRef.current, 1) * 3200)
  }

  // slot-machine spin: lands on a random year that has notes (if there is one in that
  // direction), travelling in the given direction. Going back, it can land on an old note
  // that's still buried, and unearths it.
  // dir = 1 (scroll up -> later years) or -1 (earlier years)
  const spin = (dir = 1) => {
    if (spinRef.current) return
    const idx = Math.round(posRef.current)
    const cur = itemsRef.current[idx]
    const targets = []
    entryYearsRef.current?.forEach((y) => {
      if (dir > 0 ? y > cur : y < cur) targets.push(y)
    })

    if (targets.length) {
      const value = targets[Math.floor(Math.random() * targets.length)]
      if (value < startRef.current) {
        spinRef.current = true
        pendingJump.current = { value, spin: true }
        setStart(startFor(value))
      } else {
        spinTo(indexOfRef.current.get(value))
      }
      return
    }

    // nothing written that way: at the earliest year, dig back and land somewhere new
    if (dir < 0 && idx === 0) {
      const old = startRef.current
      const next = growStart(old)
      if (next >= old) return // nothing further back
      let value = next + Math.floor(Math.random() * (old - next))
      if (value === 0) value = -1
      spinRef.current = true
      pendingJump.current = { value, spin: true }
      setStart(next)
      return
    }

    // otherwise any year in that direction
    const room = dir > 0 ? nRef.current - 1 - idx : idx
    if (room < 1) return
    const distance = Math.max(1, Math.floor(room * (0.3 + Math.random() * 0.7)))
    spinTo(idx + dir * distance)
  }

  const goTo = (index) => {
    if (index < 0) {
      // past the earliest year: dig back one more layer and step onto the year before
      const old = startRef.current
      const next = growStart(old)
      if (next < old) {
        pendingJump.current = { value: old - 1 === 0 ? -1 : old - 1, spin: false }
        setStart(next)
      }
      return
    }
    animateTo(clamp(index, 0, nRef.current - 1), 500)
  }

  // long jumps (typing a year) are quick, not a slow spin
  const jumpTo = (idx) => {
    const distance = Math.abs(idx - posRef.current)
    if (distance < 0.5) return
    animateTo(idx, 600 + Math.min(distance / nRef.current, 1) * 900)
  }

  // ---- type a year / "500 BC" / "300,000 years ago" / "4.3 Ga" to jump straight there ----
  const startEdit = (text, selectAll) => {
    stop()
    spinRef.current = false
    selectAllRef.current = selectAll
    setEditing(text)
  }

  const commitEdit = (text) => {
    setEditing(null)
    const parsed = parseTime(text, endYear)
    if (parsed === null) return
    const value = Math.min(parsed, endYear)
    const newCard = !allSet.has(value)
    if (newCard) {
      // a year between decades (or a new deep-time moment): give it a card. Deep-time moments
      // are remembered on this device; other years last until you reload.
      if (isDeep(value)) {
        localStorage.setItem(POINTS_KEY, JSON.stringify([...new Set([...loadPoints(), value])]))
      }
      setExtraPoints((prev) => [...new Set([...prev, value])])
    }
    if (value < startRef.current || newCard) {
      // unearth it: reveal back to there, then jump once the card exists
      pendingJump.current = { value, spin: false }
      if (value < startRef.current) setStart(startFor(value))
      return
    }
    const idx = indexOfRef.current.get(value)
    if (idx !== undefined) jumpTo(idx)
  }

  // typing digits anywhere (not in a text field) starts typing a year
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !/^[0-9]$/.test(e.key)) return
      if (e.target.closest?.('input, textarea, [contenteditable]')) return
      e.preventDefault()
      startEdit(e.key, false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onPointerDown = (e) => {
    stop()
    spinRef.current = false
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { y: phone ? e.clientX : e.clientY, t: performance.now(), v: 0, moved: false }
  }

  const onPointerMove = (e) => {
    const d = drag.current
    if (!d) return
    const now = performance.now()
    const dy = (phone ? e.clientX : e.clientY) - d.y
    if (Math.abs(dy) > 2) d.moved = true
    const dt = Math.max(now - d.t, 1)
    // steps moved: dragging down = later years (desktop); dragging left = later years (phone)
    const steps = (phone ? -dy : dy) / (phone ? 48 : PX_PER_STEP)
    d.v = 0.8 * d.v + 0.2 * (steps / dt) // steps per ms
    d.y = phone ? e.clientX : e.clientY
    d.t = now
    setPosition(posRef.current + steps)
  }

  const onPointerUp = (e) => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (!d.moved) {
      // a tap: select the card under the finger, or edit it if it's already selected
      if (e.type === 'pointercancel') return
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-index]')
      if (!el) return
      const i = Number(el.dataset.index)
      if (i === selectedIndex) startEdit(formatTimeText(selectedValue), true)
      else goTo(i)
      return
    }
    if (Math.abs(d.v) > FLICK_VEL) spin(Math.sign(d.v))
    else animateTo(Math.round(posRef.current), 350) // slow drag: pick precisely
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') goTo(Math.round(posRef.current) + 1)
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') goTo(Math.round(posRef.current) - 1)
    else if (e.key === ' ' || e.key === 'Enter') spin(1)
    else return
    e.preventDefault()
  }

  // native listener so we can preventDefault (React's onWheel is passive)
  useEffect(() => {
    const el = viewportRef.current
    const handler = (e) => {
      e.preventDefault()
      if (editingRef.current) return
      const now = performance.now()
      if (spinRef.current || now < cooldownRef.current) {
        if (!spinRef.current) cooldownRef.current = now + 300
        return
      }
      const mode = e.deltaMode === 1 ? 16 : 1
      // phone layout: swiping left (or scrolling down) = later years; desktop: scrolling up = later
      const sideways = phoneRef.current && Math.abs(e.deltaX) > Math.abs(e.deltaY)
      const px = sideways ? -e.deltaX * mode : e.deltaY * mode
      const acc = wheelAcc.current
      acc.sum = now - acc.t > 150 ? px : acc.sum + px
      acc.t = now
      if (Math.abs(acc.sum) >= WHEEL_TRIGGER) {
        spin(-Math.sign(acc.sum))
        acc.sum = 0
      }
    }
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [])

  const cards = []
  const lo = Math.max(0, Math.ceil(pos - VISIBLE))
  const hi = Math.min(n - 1, Math.floor(pos + VISIBLE))
  for (let i = lo; i <= hi; i++) {
    const value = items[i]
    const d = pos - i // later years sit above the selected one
    const active = i === selectedIndex
    // desktop: bows left and down from the selected card.
    // phone: along a flat oval; earlier years go left, later years right, both curving down.
    let x, y
    if (phone) {
      // a semi-ellipse: the legs curve in toward the bottom like an archway
      const ad = Math.abs(d)
      const t = (Math.min(ad < 1 ? ad * PHONE_FIRST : PHONE_FIRST + (ad - 1) * PHONE_STEP, PHONE_MAX) * Math.PI) / 180
      x = -Math.sign(d) * (vw / 2 - 22) * Math.sin(t)
      y = -PHONE_DROP * (1 - Math.cos(t)) + PHONE_LIFT * Math.max(0, 1 - ad) // the selected year sits below the arc, clear of its neighbors
    } else {
      const a = (d * STEP * Math.PI) / 180
      x = -ARC_RX * (1 - Math.cos(a))
      y = ARC_R * Math.sin(a)
    }
    const near = Math.max(0, 1 - Math.abs(d)) // 1 at the selected card, 0 one step away
    const { main, sub } = formatTime(value)
    // long labels ("298,000 BCE", "4.3 billion") shrink so they never run past the wheel's edge
    const maxScale = ((phone ? vw * 0.8 : 2 * RIGHT_ROOM - 16)) / (main.length * CHAR_PX)
    const side = phone ? Math.max(0.5, 0.74 - 0.1 * (Math.abs(d) - 1)) : Math.max(0.55, 1.05 - 0.3 * (Math.abs(d) - 1))
    const scale = Math.min(side + (phone ? PHONE_BOOST : SELECTED_BOOST) * near, maxScale)
    const style = {
      height: ITEM_H,
      top: phone ? PHONE_TOP : TOP_Y,
      marginTop: -ITEM_H / 2,
      // phone: the last cards at the foot of the arch fade out completely
      opacity:
        (phone ? Math.max(0, Math.min(1, (4.4 - Math.abs(d)) / 2.6)) : Math.max(0.15, 1 - Math.abs(d) / (VISIBLE + 1))) *
        (phone && editing !== null ? 0.2 : 1), // phone: the other years step back while you type
      left: phone ? vw / 2 : anchor,
      transform: `translate(${x}px, ${y}px) translateX(-50%) scale(${scale})`,
    }

    if (active && editing !== null) {
      cards.push(
        <div
          key={value}
          className="year-rolodex__item is-active is-editing"
          // same zoom as the selected year (shrunk only if the typed text outgrows the wheel),
          // so nothing jumps when you start typing
          style={{
            ...style,
            // phone: shrinks as the text gets longer, so it stays clear
            transform: `translate(${x}px, ${y}px) translateX(-50%) scale(${Math.min(
              scale,
              (phone ? vw - 48 : 2 * RIGHT_ROOM - 16) / (Math.max(editing.length, 4) * CHAR_PX),
            )})`,
          }}
        >
          <input
            autoFocus
            maxLength={30}
            style={{ width: `${Math.max(editing.length, 4) + 0.5}ch` }} // as wide as the text
            value={editing}
            aria-label="Type a year, e.g. 1111, 500 BC, 300,000 years ago, 4.3 billion years ago"
            onFocus={(e) => {
              skipBlurRef.current = false
              if (selectAllRef.current) e.target.select()
              else e.target.setSelectionRange(e.target.value.length, e.target.value.length)
            }}
            onChange={(e) => setEditing(e.target.value.replace(/[^0-9a-zA-Z .,]/g, ''))}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') {
                skipBlurRef.current = true
                commitEdit(editing)
              } else if (e.key === 'Escape') {
                skipBlurRef.current = true
                setEditing(null)
              }
            }}
            // on a phone the keyboard's ✓ (Done) just closes the keyboard, so that counts as confirming
            onBlur={(e) => {
              const skip = skipBlurRef.current
              skipBlurRef.current = false
              if (phoneRef.current && !skip) commitEdit(e.target.value)
              else setEditing(null)
            }}
          />
        </div>,
      )
      continue
    }

    cards.push(
      <button
        key={value}
        type="button"
        tabIndex={-1}
        data-index={i}
        className={`year-rolodex__item${active ? ' is-active' : ''}`}
        style={style}
      >
        {main}
        {sub && <small>{sub}</small>}
      </button>,
    )
  }

  return (
    <div className={`year-rolodex${phone ? ' is-phone' : ''}`}>
      <div
        ref={viewportRef}
        className="year-rolodex__viewport"
        style={phone ? undefined : { width }}
        tabIndex={0}
        role="slider"
        aria-label="Year"
        aria-valuemin={items[0]}
        aria-valuemax={endYear}
        aria-valuenow={selectedValue}
        aria-valuetext={formatTimeText(selectedValue)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <div className="year-rolodex__drum">{cards}</div>
      </div>
    </div>
  )
}
