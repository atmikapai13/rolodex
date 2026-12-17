import { useEffect, useMemo, useState } from 'react'
import YearRolodex from '../components/YearRolodex'
import YearPanel from '../components/YearPanel'
import YearTimeline from '../components/YearTimeline/YearTimeline'
import ViewToggle from '../components/ViewToggle/ViewToggle'
import { listEntryYears } from '../services/entries'
import './Home.css'

const VIEW_KEY = 'rolodex:view'

// the year with notes closest to `year` (years is sorted ascending)
function nearest(years, year) {
  return years.reduce((best, y) => (Math.abs(y - year) < Math.abs(best - year) ? y : best), years[0])
}

export default function Home() {
  const [year, setYear] = useState(new Date().getFullYear())
  const [entryYears, setEntryYears] = useState(() => new Set())
  const [loaded, setLoaded] = useState(false) // the wheel waits for the list of years, so it opens on the right one
  const [view, setView] = useState(() =>
    localStorage.getItem(VIEW_KEY) === 'timeline' ? 'timeline' : 'rolodex',
  )

  // phone: while a note is being typed (keyboard up), the wheel is hidden entirely
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    let timer
    const inNotes = (el) => el?.closest?.('.home__panel') && el.matches('textarea, input')
    const onIn = (e) => {
      if (!inNotes(e.target)) return
      clearTimeout(timer)
      setTyping(true)
    }
    const onOut = () => {
      // wait a beat so tapping Save/Cancel isn't missed because the layout shifted under the finger
      clearTimeout(timer)
      timer = setTimeout(() => setTyping(inNotes(document.activeElement)), 350)
    }
    document.addEventListener('focusin', onIn)
    document.addEventListener('focusout', onOut)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('focusin', onIn)
      document.removeEventListener('focusout', onOut)
    }
  }, [])

  useEffect(() => {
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
      .catch(() => {})
      .finally(() => setLoaded(true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const sortedYears = useMemo(() => [...entryYears].sort((a, b) => a - b), [entryYears])

  // the timeline only has years with notes, so show the closest one if the current year has none
  const shownYear =
    view === 'timeline' && sortedYears.length && !entryYears.has(year)
      ? nearest(sortedYears, year)
      : year

  const changeView = (next) => {
    if (next === view) return
    setYear(shownYear) // carry the year you're looking at across views
    setView(next)
    localStorage.setItem(VIEW_KEY, next)
  }

  return (
    <div className={`home home--${view}${typing ? ' is-typing' : ''}`}>
      <ViewToggle view={view} onChange={changeView} />
      {view === 'timeline' && (
        <YearTimeline years={sortedYears} selected={shownYear} onSelect={setYear} />
      )}
      {view === 'rolodex' && loaded && <YearRolodex onChange={setYear} entryYears={entryYears} initialYear={year} />}
      <section className="home__panel">
        <YearPanel
          year={shownYear}
          readOnly={view === 'timeline'} // notes are only added from the wheel
          onEntryAdded={(y) => setEntryYears((prev) => new Set(prev).add(y))}
        />
      </section>
    </div>
  )
}
