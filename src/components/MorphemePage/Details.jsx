// What the dictionary says about a morpheme, under it on the page.

// read the word aloud with the computer's own voice
function say(word) {
  window.speechSynthesis.cancel()
  const speech = new SpeechSynthesisUtterance(word)
  speech.lang = 'en-US'
  window.speechSynthesis.speak(speech)
}

const Synonyms = ({ list }) => <p className="details__synonyms">synonyms: {list.join(', ')}</p>

export default function Details({ details, state, onRetry }) {
  return (
    <div className="details">
      {state === 'looking' && <p className="details__faint">Looking it up…</p>}
      {state === 'failed' && (
        <p className="details__faint">
          Couldn't reach the dictionary.{' '}
          <button type="button" onClick={onRetry}>
            Try again
          </button>
        </p>
      )}
      {state === 'none' && !details && <p className="details__faint">Not in the dictionary.</p>}

      {details?.parts.map((part) => (
        <section key={`${part.pos}|${part.ipa}`}>
          <p className="details__head">
            <em>{part.pos}</em>
            {'speechSynthesis' in window && (
              <button type="button" aria-label={`Hear ${details.word}`} title="Hear it" onClick={() => say(details.word)}>
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M11 5L6 9H3v6h3l5 4zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
                </svg>
              </button>
            )}
          </p>
          <ol>
            {part.senses.map((sense, i) => (
              <li key={i}>
                {sense.def}
                {sense.example && <q>{sense.example}</q>}
                {sense.quote && (
                  <blockquote>
                    <q>{sense.quote.text}</q>
                    <a href={sense.quote.url} target="_blank" rel="noopener noreferrer">
                      — {sense.quote.credit || 'source'}
                      {sense.quote.searched && ' (search)'}
                    </a>
                  </blockquote>
                )}
              </li>
            ))}
          </ol>
          {part.synonyms.length > 0 && <Synonyms list={part.synonyms} />}
        </section>
      ))}
      {details?.synonyms && <Synonyms list={details.synonyms} />}
      {details?.origin && (
        <section>
          <p className="details__head">
            <em>origin</em>
          </p>
          <p>{details.origin}</p>
        </section>
      )}

      {details && (
        <p className="details__faint">
          <a href={`https://en.wiktionary.org/wiki/${encodeURIComponent(details.word)}#English`} target="_blank" rel="noopener noreferrer">
            Wiktionary
          </a>
        </p>
      )}
    </div>
  )
}
