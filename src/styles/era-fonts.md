# Era typefaces

The timeline's year labels use a typeface that evokes each era. This is a judgment call, not data:
boundaries are fuzzy, and the oldest eras had no type at all (they get carved-letter styles).

**The code that actually applies these is `src/utils/eraFont.js`** (edit the list there; keep this
table in step). All fonts are free Google Fonts, loaded in `index.html`.

| Years      | Typeface               | Style                          |
| ---------- | ---------------------- | ------------------------------ |
| before 500 | Cinzel                 | Roman carved capitals          |
| 500–1099   | Uncial Antiqua         | early medieval manuscripts     |
| 1100–1299  | Pirata One             | high medieval, early gothic    |
| 1300–1449  | UnifrakturCook         | blackletter                    |
| 1450–1599  | IM Fell English        | early printed type             |
| 1600–1749  | IM Fell DW Pica        | baroque printing               |
| 1750–1799  | Libre Baskerville      | Enlightenment                  |
| 1800–1839  | Bodoni Moda            | Regency, high-contrast         |
| 1840–1889  | Rye                    | Victorian wood type, Wild West |
| 1890–1919  | Abril Fatface          | late Victorian display         |
| 1920–1939  | Poiret One             | Art Deco                       |
| 1940–1949  | Special Elite          | wartime typewriter             |
| 1950–1964  | Righteous              | mid-century, atomic age        |
| 1965–1979  | Shrikhand              | groovy 60s and 70s             |
| 1980–1994  | Press Start 2P         | 80s arcade pixels              |
| 1995–2009  | VT323                  | early web, terminal            |
| 2010–2019  | Space Grotesk          | startup-era geometric grotesque |
| 2020 on    | Geist                  | clean, current sans of today's software |

Some faces look smaller or larger than others at the same size, so each has a `scale` in
`eraFont.js` to even them out (for example VT323 is scaled up, Press Start 2P down).
