# Changelog

All notable changes to `@selimcan/celestial-mechanics` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
package adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-17

### Added

- Body and small-body identifier resolution (`resolveBodyIdentifier`, `getKnownBodies`,
  `CURATED_SMALL_BODY_REGISTRY`) with explicit separation between planetary centers
  (`199..999`) and planetary system barycenters (`1..9`), numbered asteroid resolution
  (`2000000 + n`), and explicit registry lookup for provisional designations without
  guessing unmapped SPK IDs.
- Pluggable `EphemerisProvider` abstraction with:
  - `createSpkEphemerisProvider` wrapping `@selimcan/spk-reader` archives with shortest-path
    BFS graph chaining across positive and reversed segments, NAIF precedence, optional
    explicit `fallbackBarycenterForOuterPlanets`, and strict coverage reporting.
  - `createAnalyticEphemerisProvider` implementing Standish & Williams (1992) J2000
    Keplerian + secular elements (Table 1 and optional Table 2a/2b extended range),
    top-60 ELP-2000/82B lunar series, and Sun-SSB reflex motion.
  - `createCompositeEphemerisProvider` for explicit caller-ordered multi-provider composition.
- Clean-room IAU 2006 / IAU 2000B reference frame and reduction primitives:
  `fukushimaWilliamsAnglesIau2006`, `frameBiasMatrixIau2006`, `precessionMatrixIau2006`,
  `nutationIau2000B` (77-term McCarthy & Luzum 2003 series), `nutationMatrixIau2000B`,
  `icrfToMeanOfDateMatrix`, `icrfToTrueOfDateMatrix`, `icrfToMeanEclipticOfDateMatrix`,
  `icrfToTrueEclipticOfDateMatrix`, `equationOfEquinoxesIau2000B`, `gastIau2006Deg`,
  `applyAnnualAberration`, `applyGravitationalDeflection`, and `topocentricObserverState`.
- Core astronomical calculation functions: `stateVector`, `observeBody`,
  `apparentPosition`, and bracketed Brent root-finder `searchPassages` supporting
  retrograde loops and antipodal branch-cut rejection.
- Offline unit, edge-case, property-based, README verification, and optional DE441 vs
  NASA/JPL Horizons reference test suites.
