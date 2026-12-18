// Which countries a note is about, for the timeline's little map.
//  - Automatic: the note's text is searched for country names (plus a few common alternate names,
//    demonyms, empires and capitals, listed below). Matching is case-sensitive on whole words, so
//    "Turkey" counts but "turkey" doesn't, and "Nigeria" never lights up "Niger".
//  - Manual: write {map: France, Algeria} anywhere in a note. The tag is hidden when the note is shown,
//    and it can name countries the text never mentions (or names that are too ambiguous to guess,
//    like Georgia or Jordan).
// Borders on the map are today's. A historical name highlights the modern countries it covered.

const SOVIET = ['Russia', 'Ukraine', 'Belarus', 'Moldova', 'Estonia', 'Latvia', 'Lithuania', 'Georgia', 'Armenia',
  'Azerbaijan', 'Kazakhstan', 'Uzbekistan', 'Turkmenistan', 'Tajikistan', 'Kyrgyzstan']
const YUGOSLAVIA = ['Serbia', 'Croatia', 'Slovenia', 'Bosnia and Herz.', 'Montenegro', 'Macedonia', 'Kosovo']
const AUSTRO_HUNGARY = ['Austria', 'Hungary', 'Czechia', 'Slovakia', 'Slovenia', 'Croatia', 'Bosnia and Herz.']
const OTTOMAN = ['Turkey', 'Greece', 'Bulgaria', 'Serbia', 'Syria', 'Iraq', 'Lebanon', 'Israel', 'Palestine', 'Jordan',
  'Egypt', 'Libya', 'Tunisia', 'Saudi Arabia']
const ROMAN = ['Italy', 'France', 'Spain', 'Portugal', 'Greece', 'Turkey', 'Egypt', 'United Kingdom', 'Tunisia', 'Libya', 'Syria']
const MONGOL = ['Mongolia', 'China', 'Russia', 'Kazakhstan', 'Iran', 'Iraq']
const BRITISH_INDIA = ['India', 'Pakistan', 'Bangladesh', 'Myanmar', 'Sri Lanka']

// text -> the map's country names it stands for
const ALIASES = {
  // names the map spells differently
  'United States': ['United States of America'], USA: ['United States of America'], US: ['United States of America'],
  'U.S.': ['United States of America'], America: ['United States of America'], American: ['United States of America'],
  Americans: ['United States of America'], Washington: ['United States of America'],
  'New York': ['United States of America'], NYC: ['United States of America'], Hollywood: ['United States of America'],
  Britain: ['United Kingdom'], British: ['United Kingdom'], UK: ['United Kingdom'], England: ['United Kingdom'],
  Scotland: ['United Kingdom'], Wales: ['United Kingdom'], London: ['United Kingdom'], 'Great Britain': ['United Kingdom'],
  Russian: ['Russia'], Moscow: ['Russia'], Russians: ['Russia'],
  Soviet: SOVIET, 'Soviet Union': SOVIET, USSR: SOVIET, 'Cold War': ['United States of America', ...SOVIET],
  Chinese: ['China'], Beijing: ['China'], Mao: ['China'],
  Japanese: ['Japan'], Tokyo: ['Japan'], Hiroshima: ['Japan'], Nagasaki: ['Japan'],
  German: ['Germany'], Germans: ['Germany'], Berlin: ['Germany'], Nazi: ['Germany'], Nazis: ['Germany'], Prussia: ['Germany', 'Poland'],
  French: ['France'], Paris: ['France'], Gaul: ['France'], Napoleon: ['France'],
  Italian: ['Italy'], Rome: ['Italy'], Roman: ROMAN, 'Roman Empire': ROMAN,
  Spanish: ['Spain'], Madrid: ['Spain'], Portuguese: ['Portugal'], Lisbon: ['Portugal'],
  Indian: ['India'], Delhi: ['India'], 'British India': BRITISH_INDIA, Raj: BRITISH_INDIA,
  Egyptian: ['Egypt'], Cairo: ['Egypt'], Greek: ['Greece'], Athens: ['Greece'],
  Turkish: ['Turkey'], Istanbul: ['Turkey'], Constantinople: ['Turkey'], Byzantine: ['Turkey', 'Greece'],
  Ottoman: OTTOMAN, 'Ottoman Empire': OTTOMAN,
  Persia: ['Iran'], Persian: ['Iran'], Iranian: ['Iran'], Mesopotamia: ['Iraq'], Iraqi: ['Iraq'], Baghdad: ['Iraq'],
  Israeli: ['Israel'], Palestinian: ['Palestine'], Gaza: ['Palestine'], 'West Bank': ['Palestine'],
  Mexican: ['Mexico'], Aztec: ['Mexico'], Aztecs: ['Mexico'], Maya: ['Mexico', 'Guatemala', 'Belize'], Inca: ['Peru', 'Ecuador', 'Bolivia', 'Chile'],
  Brazilian: ['Brazil'], Argentine: ['Argentina'], Argentinian: ['Argentina'], Cuban: ['Cuba'],
  Canadian: ['Canada'], Australian: ['Australia'], Irish: ['Ireland'], Dublin: ['Ireland'],
  Dutch: ['Netherlands'], Holland: ['Netherlands'], Swedish: ['Sweden'], Norwegian: ['Norway'], Danish: ['Denmark'],
  Polish: ['Poland'], Ukrainian: ['Ukraine'], Vietnamese: ['Vietnam'], 'Viet Nam': ['Vietnam'],
  Korea: ['South Korea', 'North Korea'], Korean: ['South Korea', 'North Korea'],
  Thai: ['Thailand'], Siam: ['Thailand'], Burma: ['Myanmar'], Cambodian: ['Cambodia'], Filipino: ['Philippines'],
  Pakistani: ['Pakistan'], Afghan: ['Afghanistan'], Saudi: ['Saudi Arabia'], Syrian: ['Syria'], Lebanese: ['Lebanon'],
  Kenyan: ['Kenya'], Nigerian: ['Nigeria'], Ethiopian: ['Ethiopia'], Congolese: ['Dem. Rep. Congo', 'Congo'],
  'South African': ['South Africa'], Zulu: ['South Africa'], Moroccan: ['Morocco'], Algerian: ['Algeria'], Libyan: ['Libya'],
  Swiss: ['Switzerland'], Austrian: ['Austria'], Hungarian: ['Hungary'], Czech: ['Czechia'], Bohemia: ['Czechia'],
  Czechoslovakia: ['Czechia', 'Slovakia'], Yugoslavia: YUGOSLAVIA, 'Austria-Hungary': AUSTRO_HUNGARY,
  'Holy Roman Empire': ['Germany', 'Austria', 'Czechia', 'Italy', 'Switzerland', 'Belgium', 'Netherlands'],
  'Mongol Empire': MONGOL, Mongol: MONGOL, Mongols: MONGOL, 'Genghis Khan': MONGOL,
  // names where the map and the text spell it differently
  'Bosnia': ['Bosnia and Herz.'], 'Congo': ['Dem. Rep. Congo', 'Congo'], 'Dominican Republic': ['Dominican Rep.'],
  'Central African Republic': ['Central African Rep.'], 'Ivory Coast': ["Côte d'Ivoire"], Eswatini: ['eSwatini'],
  'North Macedonia': ['Macedonia'], 'Czech Republic': ['Czechia'], Turkiye: ['Turkey'], Türkiye: ['Turkey'],
  'South Sudan': ['S. Sudan'], 'Western Sahara': ['W. Sahara'], 'Equatorial Guinea': ['Eq. Guinea'],
  'Solomon Islands': ['Solomon Is.'], 'Falkland Islands': ['Falkland Is.'],
}

// countries a plain mention of the name should NOT guess (too ambiguous); they work in {map: ...}
const MANUAL_ONLY = new Set(['Georgia', 'Jordan', 'Chad', 'Guinea'])

let table = null // [{ re, names }]
let byLower = null // lowercase alias or map name -> map names

function build(mapNames) {
  const entries = new Map() // alias -> names
  for (const n of mapNames) if (!MANUAL_ONLY.has(n)) entries.set(n, [n])
  for (const [alias, names] of Object.entries(ALIASES)) if (names.length) entries.set(alias, names)
  byLower = new Map()
  for (const n of mapNames) byLower.set(n.toLowerCase(), [n])
  for (const [alias, names] of Object.entries(ALIASES)) if (names.length) byLower.set(alias.toLowerCase(), names)
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // longest names first so "South Africa" wins over "Africa"-ish prefixes, "Niger" never matches inside "Nigeria"
  const aliases = [...entries.keys()].sort((a, b) => b.length - a.length)
  table = {
    re: new RegExp(`(?<![\\p{L}\\p{N}])(${aliases.map(esc).join('|')})(?![\\p{L}\\p{N}])`, 'gu'),
    entries,
  }
}

// a note's {map: ...} tag
export const MAP_TAG_RE = /\{map:\s*([^}]*)\}/gi

// the note's text without its {map: ...} tags (what gets shown)
export const stripMapTag = (text) =>
  text.includes('{') ? text.replace(MAP_TAG_RE, '').replace(/[ \t]+$/gm, '').trim() : text

// What gets saved with a note: the countries its text names ({map: ...} tags included), as an array.
// (The map's outlines load on demand, so this is async.)
export async function detectCountries(body) {
  const { default: map } = await import('../data/world-map.json')
  return [...countriesIn([body], Object.keys(map.countries))].sort()
}

// The countries to show for a list of notes: a note's saved `countries` (the map's names, or the usual
// alternates like "USA") if it has any, otherwise
// whatever its text names (so notes from before the column existed still work).
export function countriesOfEntries(entries, mapNames) {
  const found = new Set()
  for (const e of entries) {
    if (e.countries?.length) {
      if (!table) build(mapNames)
      // typed by hand, so accept the usual alternate names too ("USA", "Britain", "New York, USA")
      for (const raw of e.countries) {
        for (const part of String(raw).split(/[,;]/)) {
          for (const n of byLower.get(part.trim().toLowerCase()) ?? []) found.add(n)
        }
      }
    } else if (e.body) countriesIn([e.body], mapNames).forEach((c) => found.add(c))
  }
  return found
}

// The set of map country names the given notes' bodies are about. `mapNames` = the names on the map.
export function countriesIn(bodies, mapNames) {
  if (!table) build(mapNames)
  const found = new Set()
  for (const body of bodies) {
    for (const m of body.matchAll(MAP_TAG_RE)) {
      for (const raw of m[1].split(/[,;]/)) {
        const key = raw.trim().toLowerCase()
        for (const n of byLower.get(key) ?? []) found.add(n)
      }
    }
    const text = body.replace(MAP_TAG_RE, ' ')
    for (const m of text.matchAll(table.re)) for (const n of table.entries.get(m[1]) ?? []) found.add(n)
  }
  return found
}
