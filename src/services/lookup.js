// Dictionary details for a morpheme, from free sources that need no key:
// freedictionaryapi.com (Wiktionary data: parts of speech, pronunciation, definitions, examples,
// synonyms), Wiktionary itself (origin) and Datamuse (synonyms, when Wiktionary lists none).

const MAX_SENSES = 3
const MAX_SYNONYMS = 8
const MAX_ORIGIN = 450
const MAX_QUOTE = 300
export const DETAILS_VERSION = 4 // saved details older than this are looked up again

const OWN_NOTE = /\n|\s[—–-]\s|:/ // "sonder — the feeling that..."

// "umbrage: take offense" -> the morpheme, and your own words for the grey text beside it
export function splitNote(input) {
  const match = input.trim().match(/^([^\n]*?)(?:\s*[—–]\s*|\s+-\s*|\s*:\s*|\n)([\s\S]*)$/)
  return match?.[1].trim() ? { term: match[1].trim(), note: match[2].trim() } : { term: input.trim(), note: '' }
}

// What to look up: a word or phrase, without any note of your own after it. Of two forms
// ("flâneur / flâneuse") the first. Longer than a phrase means it isn't a dictionary entry.
export function termOf(body) {
  const term = body.split(OWN_NOTE)[0].split(' / ')[0].trim()
  return term && term.length <= 80 && term.split(/\s+/).length <= 8 ? term : ''
}

async function getJson(url) {
  const res = await fetch(url)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Lookup failed (${res.status})`)
  return res.json()
}

const unique = (list) => [...new Set(list)]

function ipaOf(pronunciations = []) {
  const ipa = pronunciations.filter((p) => p.type === 'ipa' && !/^[/[]?-|-[/\]]?$/.test(p.text)) // skip fragments
  return (ipa.find((p) => p.tags?.includes('General American')) ?? ipa.find((p) => !p.tags?.length) ?? ipa[0])?.text ?? ''
}

// a sentence showing how the word is used, written for the dictionary
const exampleOf = (sense) =>
  (sense.examples ?? []).find((x) => !/^(near-)?(synonym|antonym|hypernym|hyponym|coordinate)/i.test(x)) ?? ''

const letters = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const keyOf = (text) => letters(text).slice(0, 60)

// the citation as Wiktionary gives it, without publishers, catalogue numbers and editors' notes
const creditOf = (reference) =>
  reference
    .replace(/“\(please specify[^”]*\)”,\s*|\s*\[…\]|:\s*$/g, '')
    .split(/,\s+/)
    .filter((part) => !/^(→|archived |published |printed )|^(London|New York|Boston|Edinburgh|Philadelphia)\b.*:/i.test(part))
    .join(', ')

// a quotation from a book or article: one with a link to its source if there is one, then the shortest
function quoteOf(sense, links) {
  const quotes = (sense.quotes ?? []).filter((q) => q.text.length <= MAX_QUOTE && q.reference)
  const linked = (q) => links.has(keyOf(q.text))
  const best = quotes.sort((a, b) => linked(b) - linked(a) || a.text.length - b.text.length)[0]
  if (!best) return null
  const text = best.text.replace(/^["“]+|["”]+$/g, '') // the page adds its own quote marks
  const search = `https://www.google.com/search?tbm=bks&q=${encodeURIComponent(`"${text.split(/\s+/).slice(0, 10).join(' ')}"`)}`
  return { text, credit: creditOf(best.reference), url: links.get(keyOf(best.text)) ?? search, searched: !linked(best) }
}

const DATED = /\b(obsolete|archaic|dated|historical|rare|poetic)\b/i
const isDated = (sense) => DATED.test(`${(sense.tags ?? []).join(' ')} ${(sense.def ?? sense.definition ?? '').match(/^\([^)]*\)/)?.[0] ?? ''}`)
const currentFirst = (senses) => [...senses].sort((a, b) => isDated(a) - isDated(b))

// a definition cut down to a few words: "(obsolete) One who ...; a servile flatterer." -> "a servile flatterer"
function brief(definition = '') {
  const clauses = definition.replace(/\([^)]*\)/g, '').split(/;|\.(\s|$)/).map((c) => c?.trim()).filter((c) => c?.length >= 8)
  const short = clauses.sort((a, b) => a.length - b.length)[0] ?? definition.trim()
  // too long: stop before the part that goes into detail ("... caused by", "... which")
  const phrase = short.length <= 45 ? short : short.split(/,? (?=(?:that|which|who|whose|caused|used|put|made|especially|such as|in order|by)\b)/)[0].replace(/ (through|in|of|by|to|on|with|for|from|at)$/, '')
  const fits = phrase.length >= 12 && phrase.length <= 50 ? phrase : `${short.slice(0, 50).replace(/\s+\S*$/, '')}…`
  // read like a gloss: no leading article, no capital, no full stop
  return fits.replace(/^(A|An|The) /, '').replace(/^[A-Z](?=[a-z ])/, (c) => c.toLowerCase()).replace(/\.$/, '')
}

const CRUDE = /ass|arse|shit|fuck|piss|cunt|dick|brown|suck/i

// One synonym to sit beside the word: preferably one both sources agree on, for its main meaning.
function synonymFor(details, similar = []) {
  const listed = (details.parts[0]?.synonyms ?? []).filter((s) => !CRUDE.test(s))
  return similar.find((s) => listed.includes(s)) ?? listed[0] ?? similar.find((s) => !CRUDE.test(s)) ?? details.synonyms?.[0]
}

// failing a synonym, a few words of its first current definition
const glossOf = (details, similar) =>
  synonymFor(details, similar) ?? brief(currentFirst(details.parts.flatMap((p) => p.senses))[0]?.def)

// What follows a morpheme on its line: the summary saved in the database (which can be reworded
// there), otherwise a synonym (or a short definition). Nothing if you wrote your own note.
export function summaryOf({ body, summary, details }) {
  if (OWN_NOTE.test(body.trim())) return ''
  if (summary) return summary
  if (!details) return ''
  return details.v === DETAILS_VERSION ? details.summary : glossOf(details)
}

// one group per part of speech (and pronunciation: "a REcord" / "to reCORD")
function groupsOf(entries, links) {
  const groups = new Map()
  for (const entry of entries) {
    const ipa = ipaOf(entry.pronunciations)
    const key = `${entry.partOfSpeech}|${ipa}`
    const group = groups.get(key) ?? { pos: entry.partOfSpeech, ipa, senses: [], synonyms: [] }
    const senses = currentFirst(entry.senses ?? []) // meanings still in use lead
    group.senses = [...group.senses, ...senses.slice(0, MAX_SENSES).map((s) => ({ def: s.definition, example: exampleOf(s), quote: quoteOf(s, links) }))].slice(
      0,
      MAX_SENSES,
    )
    group.synonyms = unique([
      ...group.synonyms,
      ...senses.slice(0, MAX_SENSES).flatMap((s) => s.synonyms ?? []),
      ...(entry.synonyms ?? []),
    ]).slice(0, MAX_SYNONYMS)
    groups.set(key, group)
  }
  // a part of speech that only has dated meanings goes last
  return [...groups.values()].sort((a, b) => a.senses.every(isDated) - b.senses.every(isDated))
}

// Where each quotation on the page comes from: Map of the quotation's start -> a web address.
function linksIn(page) {
  const links = new Map()
  for (const quote of page.querySelectorAll('.citation-whole')) {
    const passage = quote.querySelector('.cited-passage')
    const url = [...quote.querySelectorAll('.cited-source a[href^="http"]')]
      .map((a) => a.getAttribute('href'))
      .find((href) => !/wikipedia\.org|wiktionary\.org|wikisource\.org\/wiki\/Author|worldcat\.org|doi\.org\/?$/.test(href))
    if (passage && url) links.set(keyOf(passage.textContent), url)
  }
  return links
}

// The text of the first "Etymology" section under "English" on the word's Wiktionary page.
function originIn(page) {
  let english = false
  let inside = false
  const paragraphs = []
  for (const el of page.querySelector('.mw-parser-output')?.children ?? []) {
    const heading = el.matches('.mw-heading') ? el.querySelector('h2, h3, h4, h5') : null
    if (heading) {
      if (paragraphs.length) break
      if (heading.tagName === 'H2') english = heading.id === 'English'
      inside = english && heading.id.startsWith('Etymology')
    } else if (inside && el.tagName === 'P') {
      const text = el.textContent.replace(/\s+/g, ' ').trim()
      if (text) paragraphs.push(text)
    }
  }
  const text = paragraphs.join(' ').replace(/\s*(See|More at) [^.]*\bbelow\.|\s*See below\./g, '') // points at parts of the page we don't show
  if (text.length <= MAX_ORIGIN) return text
  const cut = text.slice(0, MAX_ORIGIN)
  const sentence = cut.lastIndexOf('. ')
  return sentence > 150 ? cut.slice(0, sentence + 1) : `${cut.replace(/\s+\S*$/, '')} …`
}

// What only the Wiktionary page itself has: the origin, and links to the quotations' sources.
async function pageOf(word) {
  const query = new URLSearchParams({ action: 'parse', page: word, prop: 'text', format: 'json', formatversion: '2', origin: '*' })
  const data = await getJson(`https://en.wiktionary.org/w/api.php?${query}`)
  if (data?.error && data.error.code !== 'missingtitle') throw new Error(data.error.code)
  const page = new DOMParser().parseFromString(data?.parse?.text ?? '', 'text/html') // parsed only: nothing in it runs
  page.querySelectorAll('sup, style').forEach((el) => el.remove())
  return { origin: originIn(page), links: linksIn(page) }
}

// Returns null if the dictionary doesn't have the word; throws if it couldn't be reached.
// `partial` marks a result whose Wiktionary page couldn't be fetched, so it is tried again later.
export async function lookupMorpheme(term) {
  for (const word of unique([term, term.toLowerCase()])) {
    const data = await getJson(`https://freedictionaryapi.com/api/v1/entries/en/${encodeURIComponent(word)}`)
    if (!data?.entries?.length) continue
    const page = await pageOf(word).catch(() => null)
    const details = { v: DETAILS_VERSION, word, parts: groupsOf(data.entries, page?.links ?? new Map()), origin: page?.origin ?? '' }
    if (!page) details.partial = true
    const found = await getJson(`https://api.datamuse.com/words?rel_syn=${encodeURIComponent(word)}&max=${MAX_SYNONYMS}`).catch(() => [])
    const similar = (found ?? []).map((s) => s.word)
    if (similar.length && details.parts.every((p) => !p.synonyms.length)) details.synonyms = similar
    details.summary = glossOf(details, similar)
    return details
  }
  return null
}
