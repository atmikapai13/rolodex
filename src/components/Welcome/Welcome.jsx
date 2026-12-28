import { useCallback, useEffect, useRef, useState } from 'react'
import { markWelcomed } from '../../utils/welcome'
import './Welcome.css'

// a pen line that draws itself; `n` is its turn
const Ink = ({ d, n = 0, ...rest }) => <path d={d} pathLength="1" className="ink" style={{ '--n': n }} {...rest} />
const Word = ({ n = 0, children, ...rest }) => <text fontSize="13" className="ink-word" style={{ '--n': n }} {...rest}>{children}</text>

// A drawing in parts, side by side; on a phone, where the blocks are tall, each part moves by its
// [x, y] to stand under the one before.
const Drawing = ({ wide, tall, parts }) => (
  <>
    <svg className="is-wide" viewBox={wide}>{parts.map(([part], i) => <g key={i}>{part}</g>)}</svg>
    <svg className="is-tall" viewBox={tall}>
      {parts.map(([part, x = 0, y = 0], i) => <g key={i} transform={`translate(${x} ${y})`}>{part}</g>)}
    </svg>
  </>
)

const YEARS = [1492, 1776, 1929, 2026]
const Ruler = () => (
  <>
    <svg className="is-wide" viewBox="0 0 300 80">
      <Ink d="M0 44C60 41 110 47 170 43S260 45 300 43" />
      {[24, 92, 176, 262].map((x, i) => (
        <g key={x}>
          <Ink n={i + 1} d={`M${x} 33l1 21`} />
          <Word n={i + 2} x={x} y="74" textAnchor="middle">{YEARS[i]}</Word>
        </g>
      ))}
      <Ink n={5} d="M176 28c-9-9-7-21 1-21s10 12-1 21M174 14h5" />
    </svg>
    <svg className="is-tall" viewBox="0 0 110 150">
      <Ink d="M44 0C41 30 47 60 43 90S46 130 44 150" />
      {[14, 50, 92, 134].map((y, i) => (
        <g key={y}>
          <Ink n={i + 1} d={`M34 ${y}l21 1`} />
          <Word n={i + 2} x="64" y={y + 6} fontSize="17">{YEARS[i]}</Word>
        </g>
      ))}
      <Ink n={5} d="M28 93c-9 9-21 7-21-1s12-10 21 1M14 90v5" />
    </svg>
  </>
)

const Wheel = () => (
  <Drawing wide="0 0 300 200" tall="0 0 170 310" parts={[
    [<>
      <Ink d="M20 6C96 40 96 160 20 194" />
      <Ink n={1} d="M8 24C66 54 66 146 8 176" />
      {[[62, 30, 13, 1969], [80, 64, 18, 1998], [88, 109, 30, 2026], [80, 146, 18, 2007], [62, 176, 13, 1950]].map(([x, y, size, year], i) => (
        <Word key={year} n={i + 1} x={x} y={y} fontSize={size}>{year}</Word>
      ))}
    </>],
    [<>
      <Ink n={3} d="M182 52l106-3 2 98-109 2z" />
      <Ink n={4} d="M196 72c14-5 22 4 36-1s26 2 42-1" />
      <Ink n={5} d="M196 91c18 3 30-4 46 0s20-2 30 0" />
      <Ink n={6} d="M196 110c12-4 24 3 40-1" />
    </>, -142, 158],
  ]} />
)

const Letter = () => (
  <Drawing wide="0 0 200 110" tall="0 0 100 165" parts={[
    [<>
      <Word n={1} x="4" y="66" fontSize="80">æ</Word>
      <Ink n={3} d="M6 84c22 6 46-4 70 1" />
    </>, 6, -10],
    [<>
      <Word n={2} x="92" y="34" fontSize="19">mor·pheme</Word>
      <Word n={3} x="92" y="54" fontSize="13" fontStyle="italic">noun</Word>
      <Ink n={4} d="M92 68c20-4 34 3 52-1s28 1 42-1" />
      <Ink n={5} d="M92 82c16 3 30-3 58 0" />
    </>, -90, 78],
  ]} />
)

const Quill = () => (
  <Drawing wide="0 0 200 110" tall="0 0 100 150" parts={[
    [<Word n={1} x="0" y="70" fontSize="90">“</Word>, 0, -8],
    [<>
      <Ink n={2} d="M50 28c12-7 18 5 30-1s22 3 34-2 16 3 24 0" />
      <Ink n={3} d="M50 48c16 4 24-5 40 0s18-3 30 0" />
      <Ink n={4} d="M50 68c10-5 22 4 34 0" />
    </>, -46, 30],
    [<>
      {/* a padlock */}
      <Ink n={4} d="M148 58l38-1 1 32-40 1z" />
      <Ink n={5} d="M156 57c-3-26 24-27 23 0M167 70l0 9" />
    </>, -92, 58],
  ]} />
)

const Dice = () => (
  <Drawing wide="0 0 200 110" tall="10 20 100 165" parts={[
    [<>
      <Ink n={1} d="M20 42l44-14 38 16-1 42-42 16-38-18z" />
      <Ink n={2} d="M20 42l40 17 42-15M60 59l-1 42" />
      <Ink n={3} d="M60 41l3 1M36 66l1 3M46 84l1 3M80 72l2-1" strokeWidth="5" />
    </>],
    [<>
      <Ink n={3} d="M126 60c-2-26 44-26 42-2-1 16-22 14-21 32" />
      <Ink n={5} d="M146 100l1 1" strokeWidth="5" />
    </>, -86, 80],
  ]} />
)

// The painting's blocks, each the way into a page. Two small ones belong to the timeline, beside them.
const BLOCKS = [
  { at: 'yellow', page: 'timeline' },
  { at: 'left', page: 'timeline' },
  { at: 'top', page: 'timeline', name: 'Timeline', about: 'To see your historical timeline', Sketch: Ruler },
  { at: 'blue', page: 'morpheme', name: 'Morpheme', about: 'To learn new words', Sketch: Letter },
  { at: 'red', page: 'rolodex', name: 'Rolodex', about: 'To note down what happened and when, as you would like to remember history', Sketch: Wheel },
  { at: 'middle', page: 'notes', name: 'Notes', about: 'Your own bric-a-brac of ideas, thoughts, and aphorisms', Sketch: Quill },
  { at: 'low', page: 'games', name: 'Games', Sketch: Dice },
]
const VIEWS = ['timeline', 'rolodex'] // these two share the home page, which opens on the one kept here

// The landing page (#/new): Mondrian's Composition II, the site's icon, filling the window
// (the icon has it upside down; phones get it the right way up, with red on top). Like the
// Marauder's Map, ink spreads from the pointer over a block and draws the page behind it.
// With no pointer to hover, the first touch reveals a block and the second one opens it.
// `only`: the one page that opens, for someone sent a link to it; its block reveals itself.
export default function Welcome({ only }) {
  const [shown, setShown] = useState(null)
  const root = useRef(null)
  const touched = useRef(false) // was the press a finger? (Safari's click doesn't say)

  // the ink spreads from this point, over every block of that page
  const reveal = useCallback((page, point) => {
    root.current.querySelectorAll(`[data-page="${page}"]`).forEach((el) => {
      const box = el.getBoundingClientRect()
      el.style.setProperty('--x', `${point ? point.clientX - box.left : box.width / 2}px`)
      el.style.setProperty('--y', `${point ? point.clientY - box.top : box.height / 2}px`)
    })
    setShown(page)
  }, [])

  useEffect(() => {
    if (!only) return
    const wait = setTimeout(() => reveal(only), 700) // a moment to see the painting first
    return () => clearTimeout(wait)
  }, [only, reveal])

  return (
    <nav ref={root} className="welcome" aria-label="Welcome to AP's Rolodex">
      {BLOCKS.map(({ at, page, name, about, Sketch }) => only && page !== only ? (
        <span key={at} className={`welcome__block welcome__block--${at}`} />
      ) : (
        <a
          key={at}
          href={VIEWS.includes(page) ? '#/' : `#/${page}`}
          data-page={page}
          className={`welcome__block welcome__block--${at}${shown === page ? ' is-shown' : ''}`}
          {...(!name && { tabIndex: -1, 'aria-hidden': true })}
          onPointerDown={(e) => { touched.current = e.pointerType === 'touch' }}
          onPointerEnter={(e) => e.pointerType !== 'touch' && shown !== page && reveal(page, e)}
          onPointerLeave={(e) => {
            if (only || e.pointerType === 'touch') return // the only one stays revealed
            if (e.relatedTarget?.closest?.('[data-page]')?.dataset.page !== page) setShown(null)
          }}
          onFocus={(e) => e.target.matches(':focus-visible') && reveal(page)}
          onBlur={() => !only && setShown(null)}
          onClick={(e) => {
            const tapped = touched.current
            touched.current = false // so a key press after it isn't taken for a tap
            if (tapped && shown !== page) {
              e.preventDefault()
              return reveal(page, e)
            }
            markWelcomed(VIEWS.includes(page) ? page : null)
          }}
        >
          <span className="welcome__map">
            {name && (
              <>
                <span className="welcome__name">{name}</span>
                {about && <span className="welcome__about">{about}</span>}
                <span className="welcome__sketch" aria-hidden="true"><Sketch /></span>
              </>
            )}
          </span>
        </a>
      ))}
    </nav>
  )
}
