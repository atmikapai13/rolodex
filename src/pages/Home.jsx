import { useEffect, useMemo, useRef, useState } from 'react'
import YearRolodex from '../components/YearRolodex'
import TimelineHints from '../components/YearTimeline/TimelineHints'
import DecadePage from '../components/DecadePage'
import YearPanel from '../components/YearPanel'
import YearTimeline from '../components/YearTimeline/YearTimeline'
import ViewToggle from '../components/ViewToggle/ViewToggle'
import { bucketOf } from '../utils/bucket'
import { listEntrySpans, listEntryYears, listSnippets } from '../services/entries'
import { onUploaded } from '../services/uploads'
import { useWaitingAdds } from '../components/Waiting/Waiting'
import { whenBack } from '../utils/whenBack'
import './Home.css'

const VIEW_KEY = 'rolodex:view'

// the year with notes closest to `year` (years is sorted ascending)
function nearest(years, year) {
  return years.reduce((best, y) => (Math.abs(y - year) < Math.abs(best - year) ? y : best), years[0])
}

export default function Home() {
  const [year, setYear] = useState(new Date().getFullYear())
  const [savedYears, setEntryYears] = useState(() => new Set())
  const waiting = useWaitingAdds() // years with only a note written offline count too
  const entryYears = useMemo(
    () => new Set([...savedYears, ...waiting.filter((a) => a.kind === 'entry').map((a) => a.year)]),
    [savedYears, waiting],
  )
  const [snippets, setSnippets] = useState(() => new Map()) // year -> the text of each of its notes (those with words)
  const timelineRef = useRef(null)
  const [spinning, setSpinning] = useState(false) // timeline: the ruler is mid-spin
  const [ticks, setTicks] = useState([]) // timeline: where the following years' ticks sit on screen
  const [spans, setSpans] = useState(() => new Map()) // start year -> end year, for notes that are spans
  const [pendingSpan, setPendingSpan] = useState(null) // typed on the wheel ("1929-1933"): { start, end } for the next note
  const refreshSnippets = () => {
    listSnippets().then(setSnippets).catch(() => {})
    listEntrySpans().then(setSpans).catch(() => {})
  }
  const [loaded, setLoaded] = useState(false) // the wheel waits for the list of years, so it opens on the right one
  const [view, setView] = useState(() =>
    localStorage.getItem(VIEW_KEY) === 'timeline' ? 'timeline' : 'rolodex',
  )

  useEffect(() => {
    refreshSnippets()
    listEntryYears()
      .then((years) => {
        setEntryYears(years)
        // landing on the timeline, or on a phone: start on a random year with notes (not the current year)
        if (view === 'timeline' || window.matchMedia('(max-width: 700px)').matches) {
          const now = new Date().getFullYear()
          const others = [...years].filter((y) => y !== now)
          if (others.length) setYear(others[Math.floor(Math.random() * others.length)])
        }
      })
      .catch(() => {
        // no connection: open anyway, and fill in the years once there is one
        const stop = whenBack(() =>
          listEntryYears()
            .then((years) => {
              stop()
              setEntryYears((prev) => new Set([...prev, ...years]))
              refreshSnippets()
            })
            .catch(() => {}),
        )
      })
      .finally(() => setLoaded(true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(
    () =>
      onUploaded((kind, row) => {
        if (kind !== 'entry') return
        setEntryYears((prev) => new Set(prev).add(row.year))
        refreshSnippets()
      }),
    [],
  )

  // The timeline groups years into buckets (decades, centuries...); only buckets with a note appear.
  const { buckets, bucketYears, starts } = useMemo(() => {
    const byStart = new Map() // bucket start -> { start, end, main, sub }
    const years = new Map() // bucket start -> its years that have notes, ascending
    ;[...entryYears]
      .sort((a, b) => a - b)
      .forEach((y) => {
        const b = bucketOf(y)
        byStart.set(b.start, b)
        years.set(b.start, [...(years.get(b.start) ?? []), y])
      })
    return { buckets: byStart, bucketYears: years, starts: [...byStart.keys()].sort((a, b) => a - b) }
  }, [entryYears])

  // faded previews of the later buckets: bucket start -> [{ year, text }]
  const bucketSnippets = useMemo(() => {
    const out = new Map()
    ;[...snippets].sort((a, b) => a[0] - b[0]).forEach(([y, texts]) => {
      const start = bucketOf(y).start
      texts.forEach((text) => out.set(start, [...(out.get(start) ?? []), { year: y, text }]))
    })
    return out
  }, [snippets])

  // the timeline's selected bucket: the one holding `year`, or the closest one with notes
  const own = bucketOf(year).start
  const shownStart = view === 'timeline' && starts.length ? (buckets.has(own) ? own : nearest(starts, own)) : own
  // a year inside the shown bucket to carry over to the wheel
  const shownYear =
    view === 'timeline' && starts.length && bucketOf(year).start !== shownStart ? bucketYears.get(shownStart)[0] : year
  const labels = useMemo(() => new Map([...buckets].map(([s, b]) => [s, { main: b.main, sub: b.sub }])), [buckets])

  // only re-render when the ticks actually moved (the timeline reports them after every layout)
  const updateTicks = (next) =>
    setTicks((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))

  const changeView = (next, carry) => {
    if (next === view) return
    setYear(carry ?? shownYear) // carry the year you're looking at across views
    setSpinning(false)
    setView(next)
    localStorage.setItem(VIEW_KEY, next)
  }

  return (
    <div className={`home home--${view}`}>
      <ViewToggle view={view} onChange={changeView} />
      {view === 'timeline' && (
        <YearTimeline
          ref={timelineRef}
          spans={spans}
          years={starts}
          labels={labels}
          selected={shownStart}
          onSelect={(start) => setYear(bucketYears.get(start)?.[0] ?? start)}
          onTicks={updateTicks} onSpinning={setSpinning} onOpen={() => changeView('rolodex')} />
      )}
      {view === 'rolodex' && loaded && <YearRolodex
          onChange={setYear}
          onMoving={setSpinning}
          onSpan={setPendingSpan}
          entryYears={entryYears}
          initialYear={year}
        />}
      <section
        className={`home__panel${spinning ? ' is-spinning' : ''}`}
        // timeline view: double-click an entry to open its year in the wheel, where it can be edited
        onDoubleClick={(e) => {
          const note = view === 'timeline' && e.target.closest('.note')
          if (!note) return
          if (note.dataset.year) setYear(Number(note.dataset.year)) // the year of the note that was clicked
          changeView('rolodex', note.dataset.year ? Number(note.dataset.year) : undefined)
        }}
      >
        {view === 'timeline' && buckets.get(shownStart) && <DecadePage bucket={buckets.get(shownStart)} />}
        {view === 'rolodex' && <YearPanel
          year={shownYear}
          endYear={pendingSpan?.start === shownYear ? pendingSpan.end : null}
          onClearSpan={() => setPendingSpan(null)}
          readOnly={view === 'timeline'} // notes are only added from the wheel
          onEntryAdded={(y) => {
            setPendingSpan(null)
            setEntryYears((prev) => new Set(prev).add(y))
            refreshSnippets()
          }}
          onEntryEdited={refreshSnippets}
        />}
        {view === 'timeline' && <TimelineHints ticks={ticks} snippets={bucketSnippets} onPick={(y) => timelineRef.current?.goToYear(y)} />}
      </section>
    </div>
  )
}
