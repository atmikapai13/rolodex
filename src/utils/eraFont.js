// A typeface that evokes each era, for the year labels on the timeline (the table is in src/styles/era-fonts.md). This is judgment, not data:
// the boundaries are fuzzy and the oldest eras had no type at all (they get carved-letter styles).
// All are free Google Fonts, loaded in index.html. `weight` is the weight the font actually has.
const ERAS = [
  { until: 500, family: '"Cinzel"', weight: 700 }, // Roman inscription capitals (and everything before)
  { until: 1100, family: '"Uncial Antiqua"', weight: 400, scale: 0.95 }, // early medieval manuscripts
  { until: 1300, family: '"Pirata One"', weight: 400, scale: 1.1 }, // high medieval, early gothic
  { until: 1450, family: '"UnifrakturCook"', weight: 700, scale: 1.1 }, // blackletter
  { until: 1600, family: '"IM Fell English"', weight: 400, scale: 1.15 }, // early printed type
  { until: 1750, family: '"IM Fell DW Pica"', weight: 400, scale: 1.15 }, // baroque printing
  { until: 1800, family: '"Libre Baskerville"', weight: 700 }, // Enlightenment
  { until: 1840, family: '"Bodoni Moda"', weight: 700 }, // Regency, high-contrast Didone
  { until: 1890, family: '"Rye"', weight: 400, scale: 0.95 }, // Victorian wood type, Wild West
  { until: 1920, family: '"Abril Fatface"', weight: 400 }, // late Victorian / Belle Epoque display
  { until: 1940, family: '"Poiret One"', weight: 400, scale: 1.1 }, // Art Deco
  { until: 1950, family: '"Special Elite"', weight: 400, scale: 0.95 }, // wartime typewriter
  { until: 1965, family: '"Righteous"', weight: 400 }, // mid-century, atomic age
  { until: 1980, family: '"Shrikhand"', weight: 400 }, // groovy 60s and 70s
  { until: 1995, family: '"Press Start 2P"', weight: 400, scale: 0.6 }, // 80s arcade pixels
  { until: 2010, family: '"VT323"', weight: 400, scale: 1.4 }, // early web, terminal
  { until: 2020, family: '"Space Grotesk"', weight: 600 }, // the 2010s: startup-era geometric grotesque
  { until: Infinity, family: '"Geist"', weight: 700 }, // the 2020s: clean, current sans of today's software
]

export function eraFont(year) {
  const era = ERAS.find((e) => year < e.until) ?? ERAS[ERAS.length - 1]
  // --era-scale evens out how big each face looks (some are small for their font-size)
  return {
    fontFamily: era.family ? `${era.family}, serif` : undefined, // (a null family means the page's own font)
    fontWeight: era.weight,
    '--era-scale': era.scale ?? 1,
  }
}
