// ============================================================
// World geometry: features, projection, centroids, adjacency
// ============================================================
import { feature, neighbors as topoNeighbors } from 'topojson-client'
import { geoNaturalEarth1, geoPath } from 'd3-geo'
import topo from 'world-atlas/countries-110m.json'
import { SEA_LINKS } from './seaLinks.js'

const fc = feature(topo, topo.objects.countries)
export const FEATURES = fc.features

// Not playable territories (no meaningful data / no strategy value)
export const UNPLAYABLE = new Set(['Antarctica', 'Fr. S. Antarctic Lands'])

export const PLAYABLE_FEATURES = FEATURES.filter((f) => !UNPLAYABLE.has(f.properties.name))
export const ALL_NAMES = FEATURES.map((f) => f.properties.name)
export const PLAYABLE_NAMES = PLAYABLE_FEATURES.map((f) => f.properties.name)

export const MAP_W = 1000
export const MAP_H = 500

export const PROJECTION = geoNaturalEarth1().fitExtent(
  [
    [8, 8],
    [MAP_W - 8, MAP_H - 8],
  ],
  { type: 'Sphere' }
)
export const PATH = geoPath(PROJECTION)
export const SPHERE_PATH = PATH({ type: 'Sphere' })
export const GRATICULE_PATH = PATH(
  // thin reference grid every 30°
  { type: 'MultiLineString', coordinates: meridiansAndParallels() }
)

function meridiansAndParallels() {
  const lines = []
  for (let lon = -180; lon <= 180; lon += 30) {
    const line = []
    for (let lat = -80; lat <= 80; lat += 5) line.push([lon, lat])
    lines.push(line)
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const line = []
    for (let lon = -180; lon <= 180; lon += 5) line.push([lon, lat])
    lines.push(line)
  }
  return lines
}

const featureByName = Object.fromEntries(FEATURES.map((f) => [f.properties.name, f]))
/** TopoJSON map feature for a country name (`undefined` when the name is unknown). */
export function featureFor(name) {
  return featureByName[name]
}

// ------------------------------------------------------------
// Adjacency: shared land borders + curated sea crossings
// ------------------------------------------------------------
const neighborArrays = topoNeighbors(topo.objects.countries.geometries)
const adjacency = Object.fromEntries(ALL_NAMES.map((n) => [n, new Set()]))

for (let i = 0; i < ALL_NAMES.length; i++) {
  for (const j of neighborArrays[i]) {
    adjacency[ALL_NAMES[i]].add(ALL_NAMES[j])
  }
}
for (const [a, b] of SEA_LINKS) {
  if (adjacency[a] && adjacency[b]) {
    adjacency[a].add(b)
    adjacency[b].add(a)
  }
}

export const ADJACENCY = Object.fromEntries(
  Object.entries(adjacency).map(([k, v]) => [k, [...v].sort()])
)

/** Nations with no sea access — fleets cannot reach or fight there. */
const LANDLOCKED = new Set([
  'Afghanistan', 'Armenia', 'Austria', 'Belarus', 'Bhutan', 'Bolivia', 'Botswana',
  'Burkina Faso', 'Burundi', 'Central African Rep.', 'Chad', 'Czechia', 'Ethiopia',
  'Hungary', 'Kazakhstan', 'Kyrgyzstan', 'Kosovo', 'Laos', 'Lesotho', 'Macedonia',
  'Malawi', 'Mali', 'Moldova', 'Mongolia', 'Nepal', 'Niger', 'Paraguay', 'Rwanda',
  'Serbia', 'Slovakia', 'S. Sudan', 'eSwatini', 'Switzerland', 'Tajikistan',
  'Uganda', 'Uzbekistan', 'Zambia', 'Zimbabwe',
])

/**
 * Is this country landlocked? (fleets cannot reach it at all)
 * @param {string} name country name
 * @returns {boolean} true when the country has no coastline
 */
export function isLandlocked(name) {
  return LANDLOCKED.has(name)
}

/** Sorted neighbour names of a country (shared land borders plus curated sea crossings); empty array when the name is unknown. */
export function neighborsOf(name) {
  return ADJACENCY[name] || []
}

// ------------------------------------------------------------
// Badge positions: centroid of the LARGEST polygon so that
// overseas parts (France/US/Norway…) don't pull the marker away
// ------------------------------------------------------------
const centroidCache = {}

/**
 * Projected badge position for a country, computed once and cached: the centroid of its largest polygon, so overseas fragments never drag the marker off the mainland.
 * @param {string} name country name (unknown names fall back to the map centre)
 * @returns {Array<number>} `[x, y]` in map coordinates, with x clamped inside the visible map
 */
export function centroidFor(name) {
  if (centroidCache[name]) return centroidCache[name]
  const f = featureByName[name]
  let c = null
  if (f) {
    const g = f.geometry
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
    // Pick the largest polygon by PROJECTED area and take d3's own
    // centroid of it: geoPath clips at the antimeridian, so shapes
    // that wrap the seam (Russia, Fiji) come out correct, and small
    // overseas territories (French Guiana) never drag the point
    // away from the mainland. Hand-rolled shoelace maths got both
    // cases wrong (France → Spain, Russia → Siberia).
    let bestArea = -1
    for (const poly of polys) {
      if (!poly || !poly[0] || poly[0].length < 4) continue
      const area = Math.abs(PATH.area({ type: 'Polygon', coordinates: poly }))
      if (area > bestArea) {
        bestArea = area
        const cc = PATH.centroid({ type: 'Polygon', coordinates: poly })
        if (Number.isFinite(cc[0]) && Number.isFinite(cc[1])) c = cc
      }
    }
    if (!c) c = PATH.centroid(f)
  }
  if (!c) c = [MAP_W / 2, MAP_H / 2]
  // keep the badge/focus point on the visible map
  c = [Math.max(4, Math.min(MAP_W - 4, c[0])), c[1]]
  centroidCache[name] = c
  return c
}

/** Screen-space-ish label anchor: how big the country looks at zoom 1. */
export function featureArea(name) {
  const f = featureByName[name]
  return f ? PATH.area(f) : 0
}
