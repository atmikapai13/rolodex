// Builds src/data/world-map.json: every country as one projected SVG path, for the timeline's tiny map.
// Run with `node scripts/build-map.mjs` (only needed if you change the map; the result is committed).
import { readFileSync, writeFileSync } from 'node:fs'
import { geoNaturalEarth1, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'

const topo = JSON.parse(readFileSync('node_modules/world-atlas/countries-110m.json', 'utf8'))
const countries = feature(topo, topo.objects.countries).features.filter((f) => f.properties.name !== 'Antarctica')

const W = 240
const projection = geoNaturalEarth1()
projection.fitWidth(W, { type: 'FeatureCollection', features: countries })
const path = geoPath(projection).digits(1)
const H = Math.ceil(path.bounds({ type: 'FeatureCollection', features: countries })[1][1])

const out = { w: W, h: H, countries: {} }
for (const f of countries) out.countries[f.properties.name] = path(f)
writeFileSync('src/data/world-map.json', JSON.stringify(out))
console.log(Object.keys(out.countries).length, 'countries,', Math.round(JSON.stringify(out).length / 1024), 'KB, size', W, 'x', H)
console.log(Object.keys(out.countries).sort().join(' | '))
