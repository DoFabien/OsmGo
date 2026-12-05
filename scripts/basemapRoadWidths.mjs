// Road widths of the vector background. The OpenFreeMap "bright" style stops
// widening roads at zoom 20; like the Mapbox style of Osm Go 1, they keep
// growing up to zoom 22, closer to their width on the ground when mapping.
// Casings stay a little wider than the road so its outline is kept; bridges a
// little more, as in the source style.

/** `[zoom, width]` pairs, interpolated like the source style. */
const width = (...stops) => [
    'interpolate',
    ['exponential', 1.2],
    ['zoom'],
    ...stops.flat(),
]

/** One width for service roads and tracks, another for the other minor roads. */
const minorWidth = (minorStops, serviceStops) => [
    'interpolate',
    ['exponential', 1.2],
    ['zoom'],
    ...minorStops.flatMap(([zoom, minor], index) => [
        zoom,
        [
            'match',
            ['get', 'class'],
            ['service', 'track'],
            serviceStops[index][1],
            minor,
        ],
    ]),
]

const minor = [
    [13.5, 0],
    [14, 2.5],
    [18, 15],
    [22, 70],
]
const minorCasing = [
    [12, 0.5],
    [13, 1],
    [14, 4],
    [18, 17],
    [22, 74],
]
const minorBridgeCasing = [
    [12, 0.5],
    [13, 1],
    [14, 6],
    [18, 19],
    [22, 78],
]
const service = [
    [13.5, 0],
    [14, 2.5],
    [18, 10],
    [22, 40],
]
const serviceCasing = [
    [12, 0.5],
    [13, 1],
    [14, 4],
    [18, 12],
    [22, 44],
]
const serviceBridgeCasing = [
    [12, 0.5],
    [13, 1],
    [14, 6],
    [18, 14],
    [22, 48],
]
const link = width([12.5, 0], [13, 1.5], [14, 2.5], [18, 15], [22, 60])
const linkCasing = width([12, 1], [13, 3], [14, 4], [18, 17], [22, 64])
const linkBridgeCasing = width([12, 1], [13, 3], [14, 4], [18, 19], [22, 68])
const secondaryTertiary = width([6.5, 0], [8, 0.5], [18, 17], [22, 60])
const secondaryTertiaryCasing = width([8, 1.5], [18, 19], [22, 64])
const secondaryTertiaryBridgeCasing = width(
    [5, 0.4],
    [7, 0.6],
    [8, 1.5],
    [18, 21],
    [22, 68]
)
const major = width([6.5, 0], [7, 0.5], [18, 20], [22, 100])
const primary = width([8.5, 0], [9, 0.5], [18, 20], [22, 100])
const majorCasing = width([5, 0.4], [6, 0.6], [7, 1.5], [18, 22], [22, 104])
const primaryCasing = width([7, 0], [8, 0.6], [9, 1.5], [18, 22], [22, 104])
const trunkCasing = width([5, 0], [6, 0.6], [7, 1.5], [18, 22], [22, 104])
const motorwayCasing = width(
    [4, 0],
    [5, 0.4],
    [6, 0.6],
    [7, 1.5],
    [18, 22],
    [22, 104]
)
const majorBridgeCasing = width(
    [5, 0.4],
    [6, 0.6],
    [7, 1.5],
    [18, 26],
    [22, 110]
)

/** `line-width` of each road layer, by layer id. */
export const roadLineWidths = {
    'highway-minor': minorWidth(minor, service),
    'highway-minor-casing': minorWidth(minorCasing, serviceCasing),
    'bridge-minor': minorWidth(minor, service),
    'bridge-minor-casing': minorWidth(minorBridgeCasing, serviceBridgeCasing),
    'tunnel-minor': width(...minor),
    'tunnel-minor-casing': width(...minorCasing),
    'tunnel-service-track': width(...service),
    'tunnel-service-track-casing': width(...serviceCasing),

    'highway-link': link,
    'highway-link-casing': linkCasing,
    'highway-motorway-link': link,
    'highway-motorway-link-casing': linkCasing,
    'bridge-link': link,
    'bridge-link-casing': linkBridgeCasing,
    'bridge-motorway-link': link,
    'bridge-motorway-link-casing': linkBridgeCasing,
    'tunnel-link': link,
    'tunnel-link-casing': linkCasing,
    'tunnel-motorway-link': link,
    'tunnel-motorway-link-casing': linkCasing,

    'highway-secondary-tertiary': secondaryTertiary,
    'highway-secondary-tertiary-casing': secondaryTertiaryCasing,
    'bridge-secondary-tertiary': secondaryTertiary,
    'bridge-secondary-tertiary-casing': secondaryTertiaryBridgeCasing,
    'tunnel-secondary-tertiary': secondaryTertiary,
    'tunnel-secondary-tertiary-casing': secondaryTertiaryCasing,

    'highway-primary': primary,
    'highway-primary-casing': primaryCasing,
    'highway-trunk': major,
    'highway-trunk-casing': trunkCasing,
    'highway-motorway': major,
    'highway-motorway-casing': motorwayCasing,
    'bridge-trunk-primary': major,
    'bridge-trunk-primary-casing': majorBridgeCasing,
    'bridge-motorway': major,
    'bridge-motorway-casing': majorBridgeCasing,
    'tunnel-trunk-primary': major,
    'tunnel-trunk-primary-casing': majorCasing,
    'tunnel-motorway': major,
    'tunnel-motorway-casing': majorCasing,
}

/** Gives the road layers their widths; a layer renamed upstream is an error. */
export const applyRoadLineWidths = (layers) => {
    const missing = Object.keys(roadLineWidths).filter(
        (id) => !layers.some((layer) => layer.id === id)
    )
    if (missing.length > 0) {
        throw new Error(`Road layers not found: ${missing.join(', ')}`)
    }
    return layers.map((layer) =>
        roadLineWidths[layer.id]
            ? {
                  ...layer,
                  paint: {
                      ...layer.paint,
                      'line-width': roadLineWidths[layer.id],
                  },
              }
            : layer
    )
}
