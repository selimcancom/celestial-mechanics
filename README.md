# @selimcan/celestial-mechanics

Clean-room TypeScript ESM library for Solar System state vectors, NAIF SPK segment chaining, IAU 2006 / IAU 2000B reference frame reduction, geometric/astrometric/apparent celestial observations, topocentric parallax, and bracketed angular passage search.

Solves four concrete problems in astronomical software:

1. Separates **geometric**, **astrometric** (iterative BCRS light-time), and **apparent** (light-time, solar gravitational deflection, special-relativistic aberration, and IAU 2006/2000B frame bias, precession, and nutation) coordinates explicitly so frames and corrections are never mixed.
2. Separates **planetary centers** (`499` Mars, `599` Jupiter) from **planetary system barycenters** (`4`, `5`) and never silently conflates them unless explicitly opted in.
3. Chains multiple NAIF SPK archives across positive and reversed segments via shortest-path BFS (including numbered asteroids such as `1 Ceres -> 2000001` and registry-mapped provisional designations such as `2024 YR4 -> 54509621`), and ships a self-contained offline Standish (1992) + ELP-2000/82B analytic provider for tests and zero-download demos.
4. Locates angular crossings (`eclipticLonDeg`, `raDeg`, `elongationDeg`) over half-open intervals `[startEpoch, endEpoch)` using coarse bracketing and Brent's root-finder, including multiple crossings during retrograde loops and antipodal branch-cut rejection.

Pure and deterministic: zero hidden `Date.now()`, zero local machine timezone reads, zero `Math.random()`, zero DOM calls, zero filesystem calls in the root entrypoint, and zero network calls.

## Installation

```bash
npm install @selimcan/celestial-mechanics
```

Peer-free runtime dependencies (installed automatically):

- `@selimcan/astronomy-calendar` (UTC/TAI/TT/UT1/TDB two-part Julian Date conversions)
- `@selimcan/sky-geometry` (spherical/Cartesian/horizontal geometry and refraction)
- `@selimcan/spk-reader` (NAIF DAF/SPK Type 2 and Type 3 Chebyshev archive reader)

## Quick Start (Offline, Zero External Files)

```ts
import {
  apparentPosition,
  createAnalyticEphemerisProvider,
} from "@selimcan/celestial-mechanics";

const provider = createAnalyticEphemerisProvider();

const mars = await apparentPosition({
  target: "mars",
  epoch: "2025-01-01T00:00:00Z",
  provider,
  origin: "geocentric",
});

if (mars.ok) {
  console.log({
    frame: mars.frame,
    raDeg: Number(mars.raDeg?.toFixed(4)),
    decDeg: Number(mars.decDeg.toFixed(4)),
    eclipticLonDeg: Number(mars.eclipticLonDeg?.toFixed(4)),
    eclipticLatDeg: Number(mars.eclipticLatDeg.toFixed(4)),
    distanceAu: Number(mars.distanceAu.toFixed(6)),
    lightTimeSeconds: Number(mars.lightTimeSeconds.toFixed(2)),
    elongationDeg: Number(mars.elongationDeg?.toFixed(2)),
    phaseAngleDeg: Number(mars.phaseAngleDeg?.toFixed(2)),
  });
}
```

Verified output:

```js
{
  frame: "true_equator_of_date",
  raDeg: 125.134,
  decDeg: 23.5436,
  eclipticLonDeg: 121.9257,
  eclipticLatDeg: 3.9148,
  distanceAu: 0.656777,
  lightTimeSeconds: 327.73,
  elongationDeg: 158.55,
  phaseAngleDeg: 12.88
}
```

## Basic Usage

### Geometric, Astrometric, and Apparent Separation

```ts
import {
  createAnalyticEphemerisProvider,
  observeBody,
  stateVector,
} from "@selimcan/celestial-mechanics";

const provider = createAnalyticEphemerisProvider();
const epoch = { scale: "TT" as const, jd: 2_460_676.5 };

// 1. Instantaneous ICRF Cartesian state vector
const sv = await stateVector({
  target: "jupiter",
  center: "earth",
  epoch,
  frame: "icrf",
  provider,
});

// 2. Astrometric ICRF direction (retarded by light-time ~34.9 minutes for Jupiter)
const astrometric = await observeBody({
  target: "jupiter",
  epoch,
  provider,
  origin: "geocentric",
  corrections: "astrometric",
});

// 3. Apparent True Equator & True Ecliptic of Date (light-time + deflection + aberration + NPB)
const apparent = await observeBody({
  target: "jupiter",
  epoch,
  provider,
  origin: "geocentric",
  corrections: "apparent",
});
```

### Topocentric Observation (Parallax + Horizontal Coordinates)

```ts
import {
  apparentPosition,
  createAnalyticEphemerisProvider,
} from "@selimcan/celestial-mechanics";

const provider = createAnalyticEphemerisProvider();

const moonTopocentric = await apparentPosition({
  target: "moon",
  epoch: "2025-06-21T09:00:00Z",
  provider,
  observer: {
    latitudeDeg: 38.4237,
    longitudeDeg: 27.1428,
    elevationMeters: 0,
  },
  // Supply measured IERS Bulletin A DUT1 = UT1 - UTC when sub-arcsecond azimuth/altitude is needed.
  timeScaleOptions: { dut1Seconds: 0.05 },
});
```

## Advanced Usage

### Chaining High-Precision SPK Archives and Resolving Small Bodies

`createSpkEphemerisProvider` chains segments across one or more `SpkArchive` handles opened with `@selimcan/spk-reader` (including negative segment reversal and multi-archive chaining such as `Earth (399) -> EMB (3) -> SSB (0) -> Sun (10) -> 1 Ceres (2000001)`):

```ts
import { openSpk } from "@selimcan/spk-reader";
import {
  apparentPosition,
  createSpkEphemerisProvider,
  resolveBodyIdentifier,
} from "@selimcan/celestial-mechanics";

// Numbered asteroid resolution: "1", "(1)", "1 Ceres", or { asteroidNumber: 1 } -> 2000001
const ceresId = resolveBodyIdentifier("1 Ceres");

// Provisional designation resolution via explicit registry (never guesses unmapped IDs)
const yr4Id = resolveBodyIdentifier({
  provisionalDesignation: "2024 YR4",
  registry: { "2024 YR4": 54_509_621 },
});

// Load binary SPK buffers (ArrayBuffer, Uint8Array, or RandomAccessReader)
const de441 = await openSpk(de441Bytes);
const asteroids = await openSpk(smallBodyBytes);

if (de441.ok && asteroids.ok) {
  const spkProvider = createSpkEphemerisProvider([de441.archive, asteroids.archive], {
    // Default is false so outer planet centers (599) are not silently conflated with barycenters (5).
    fallbackBarycenterForOuterPlanets: false,
  });

  const ceresApparent = await apparentPosition({
    target: "1 Ceres",
    epoch: "2025-01-01T00:00:00Z",
    provider: spkProvider,
  });
}
```

### Searching Retrograde Crossings with `searchPassages`

```ts
import {
  createAnalyticEphemerisProvider,
  searchPassages,
} from "@selimcan/celestial-mechanics";

const provider = createAnalyticEphemerisProvider();

// Mars crosses ecliptic longitude 120 deg three times during its 2024-2025 retrograde loop.
const crossings = await searchPassages({
  target: "mars",
  quantity: "eclipticLonDeg",
  targetValueDeg: 120,
  startEpoch: "2024-10-01T00:00:00Z",
  endEpoch: "2025-06-01T00:00:00Z",
  provider,
  stepDays: 2,
  toleranceSeconds: 1,
});

if (crossings.ok) {
  console.log(
    crossings.passages.map((p) => ({
      direction: p.direction,
      utcDate: p.epochUtcIso?.slice(0, 10),
      valueDeg: Number(p.valueDeg.toFixed(4)),
    })),
  );
}
```

Verified output:

```js
[
  { direction: "increasing", utcDate: "2024-11-04", valueDeg: 120 },
  { direction: "decreasing", utcDate: "2025-01-06", valueDeg: 120 },
  { direction: "increasing", utcDate: "2025-04-18", valueDeg: 120 }
]
```

### Explicit Composite Providers

`createSpkEphemerisProvider` never falls back silently to the analytic model when out of coverage. When fallback behavior is wanted, compose providers explicitly in priority order:

```ts
import {
  createAnalyticEphemerisProvider,
  createCompositeEphemerisProvider,
} from "@selimcan/celestial-mechanics";

const composite = createCompositeEphemerisProvider([spkProvider, createAnalyticEphemerisProvider()]);
```

## Real-World Edge Cases

1. **Planetary centers vs planetary system barycenters in DE440/DE441**: Standard JPL planetary ephemerides (`de440.bsp`, `de441_part-2.bsp`) contain Earth (`399`), Moon (`301`), Mercury (`199`), Venus (`299`), Sun (`10`), and barycenters `1..9`, but omit centers `499..999` (which reside in planetary satellite kernels such as `mar099.bsp` and `jup365.bsp`). By default, querying `"jupiter"` (`599`) on a DE441-only provider returns `{ ok: false, code: "out_of_coverage" }` with a message identifying barycenter `5`. Either load a satellite kernel, query `"jupiter_barycenter"` (`5`), or opt into `{ fallbackBarycenterForOuterPlanets: true }` (which sets `metadata.usedBarycenterFallback = true` and never substitutes Earth `399` or Moon `301` with EMB `3`).
2. **Modern topocentric Earth rotation (`DUT1`)**: Converting a UTC timestamp to UT1 without `timeScaleOptions.dut1Seconds` uses the Espenak-Meeus (2006) quadratic Delta-T polynomial in `@selimcan/astronomy-calendar`. By 2025, that 2006 extrapolation differs from measured Earth rotation by ~5.6 seconds (~84 arcseconds in hour angle, and over 150 arcseconds in azimuth near zenith). Pass the measured IERS Bulletin A `timeScaleOptions: { dut1Seconds }` for sub-arcsecond topocentric azimuth and elevation.
3. **Unmapped provisional minor-planet designations**: Strings like `"2099 ZZ999"` or `{ provisionalDesignation: "2024 YR4", registry: {} }` return `{ ok: false, code: "unknown_body" }` instead of guessing an SPK ID or misparsing the year as a numbered asteroid.

## API Surface, Types, and Units

### Core Functions

- `resolveBodyIdentifier(identifier, options?)`: resolves canonical names, NAIF SPK IDs, numbered asteroids (`2000000 + n`), and registry-backed provisional designations.
- `getKnownBodies()`: lists all 21 canonical Solar System bodies and barycenters.
- `createSpkEphemerisProvider(archives, options?)`: wraps one or more `SpkArchive` instances with BFS segment chaining.
- `createAnalyticEphemerisProvider(options?)`: self-contained Standish (1992) + ELP-2000/82B provider (`model: "analytic-keplerian-j2000"`).
- `createCompositeEphemerisProvider(providers, options?)`: tries providers in explicit priority order.
- `stateVector(query)`: geometric Cartesian state vector in `"icrf"`, `"mean_equator_of_date"`, `"true_equator_of_date"`, `"mean_ecliptic_of_date"`, or `"true_ecliptic_of_date"`.
- `observeBody(query)`: geometric, astrometric, or apparent coordinates from `"geocentric"`, `"heliocentric"`, `"barycentric"`, or `"topocentric"` origins.
- `apparentPosition(query)`: wrapper over `observeBody` locked to `corrections: "apparent"`.
- `searchPassages(query)`: bracketed Brent root-finder over `[startEpoch, endEpoch)` for `"eclipticLonDeg"`, `"raDeg"`, or `"elongationDeg"`.

### Reference Frame & Reduction Primitives

- `fukushimaWilliamsAnglesIau2006(jdTt)`
- `frameBiasMatrixIau2006()`
- `precessionMatrixIau2006(jdTt)`
- `nutationIau2000B(jdTt)` (77-term McCarthy & Luzum 2003 series)
- `nutationMatrixIau2000B(jdTt)`
- `icrfToMeanOfDateMatrix(jdTt)`
- `icrfToTrueOfDateMatrix(jdTt)`
- `icrfToMeanEclipticOfDateMatrix(jdTt)`
- `icrfToTrueEclipticOfDateMatrix(jdTt)`
- `equationOfEquinoxesIau2000B(jdTt)`
- `gastIau2006Deg(jdUt1, jdTt?)`
- `applyAnnualAberration(unitDirIcrf, observerBaryVelocityKmPerSec)`
- `applyGravitationalDeflection(targetDir, sunDir, sunDistAu, options?)`
- `topocentricObserverState(observer, jdUt1, jdTt)`
- `resolveEpoch(epoch, options?)`, `tdbJdToUtcIso(jdTdb, options?)`

### Explicit Units and Conventions

| Field / Parameter | Unit / Range | Undefined / Singular Value |
| --- | --- | --- |
| `positionKm`, `distanceKm` | km | Never `NaN` or `Infinity` |
| `velocityKmPerSec`, `rangeRateKmPerSec` | km/s | Never `NaN` or `Infinity` |
| `positionAu`, `distanceAu` | AU (`149597870.7 km` exact) | Never `NaN` or `Infinity` |
| `velocityAuPerDay` | AU / Julian day (`86400 s`) | Never `NaN` or `Infinity` |
| `lightTimeSeconds` | seconds | Never `NaN` or `Infinity` |
| `raDeg`, `eclipticLonDeg` | degrees `[0, 360)` | `null` at exact poles |
| `decDeg`, `eclipticLatDeg` | degrees `[-90, 90]` | Never `NaN` |
| `elongationDeg`, `phaseAngleDeg` | degrees `[0, 180]` | `null` for Sun, heliocentric, or when Sun unavailable |
| `illuminatedFraction` | dimensionless `[0, 1]` | `null` when `phaseAngleDeg` is `null` |
| `latitudeDeg` | degrees `[-90, 90]`, North positive | Rejected with `invalid_input` outside range |
| `longitudeDeg` | degrees `[-180, 180]`, East positive | Rejected with `invalid_input` outside range |
| `elevationMeters` | meters above WGS-84 ellipsoid | Defaults to `0` |
| `altitudeDeg`, `apparentAltitudeDeg` | degrees `[-90, 90]` | `null` when not topocentric |
| `azimuthDeg` | degrees `[0, 360)` clockwise from North | `null` at zenith/nadir or when not topocentric |
| Search window `[startEpoch, endEpoch)` | half-open interval | Includes `startEpoch`, excludes `endEpoch` |

## Error Codes and Recovery

All query functions return discriminated union results (`{ ok: true, ... } | { ok: false, code, message }`) rather than throwing on expected domain failures.

| Code | Meaning | Recovery |
| --- | --- | --- |
| `same_target_and_center` | Target body and observation center resolved to the same SPK ID. | Choose distinct target and center/origin. |
| `out_of_coverage` | Requested epoch or body is outside loaded SPK or analytic bounds. | Load an SPK archive covering the body/epoch, pass `fallbackBarycenterForOuterPlanets: true` for DE440/DE441 outer planets, or query within `getCoverage()`. |
| `unknown_body` | Unrecognized name or unmapped provisional small-body designation. | Supply a canonical body name, numeric NAIF SPK ID, numbered asteroid string, or `registry` mapping. |
| `unsupported_model` | Unsupported SPK segment type (not Type 2/3), non-ICRF frame ID, invalid frame/origin/corrections/quantity, or topocentric observer on non-Earth center. | Use a Type 2/3 J2000 SPK kernel and Earth (`399`) center for WGS-84 topocentric reduction. |
| `invalid_input` | Malformed epoch, out-of-range coordinates, `endEpoch <= startEpoch`, missing/disallowed observer, or non-finite parameters. | Fix the flagged input field indicated in `message`. |
| `non_convergence` | Light-time iteration, Brent root-finder, or `maxSteps` budget did not finish within limits. | Increase `maxLightTimeIterations`, `maxBrentIterations`, `maxSteps`, or widen `stepDays` / `toleranceSeconds`. |
| `provider_error` | Underlying reader or custom provider returned corrupt or zero-distance state data. | Inspect the source SPK file or custom provider implementation. |

## Coverage and Verified Accuracy

Verified against independent NASA/JPL Horizons On-Line Ephemeris System reference vectors and observer tables (2025-Jan-01, 2025-Jun-21, and 2025-Jul-01):

| Provider / Path | Coverage | Verified Residual vs NASA/JPL Horizons |
| --- | --- | --- |
| `createAnalyticEphemerisProvider()` (Table 1 default) | 1800 to 2050 CE (21 major bodies/barycenters) | Sun: `4.60"` median (`4.90"` max); Moon: `0.49"` median (`0.52"` max; ~10" globally); Venus/Mars/Jupiter: `0.41'` median (`2.72'` max) |
| `createAnalyticEphemerisProvider({ extendedRange: true })` | -3000 to +3000 CE (Mercury to Neptune; Pluto remains 1800 to 2050 CE) | ~5 to 20 arcmin outside 1800 to 2050 CE per Standish Table 2a/2b |
| `createSpkEphemerisProvider(de441)` geometric ICRF vectors | Full kernel span | Position median `1.66e-8 km` (`16 um`), velocity median `3.83e-15 km/s` |
| `createSpkEphemerisProvider(de441)` geocentric astrometric & apparent (Sun, Moon, Venus, Mars, Jupiter) | Full kernel span | Astrometric median `0.0000"` (max `0.0172"`); apparent RA/Dec median `0.0479"` (max `0.0508"`); apparent EcLon max `0.0502"`; apparent EcLat max `0.0398"` |
| `createSpkEphemerisProvider(de441)` topocentric Izmir Sun & Moon (`dut1Seconds: 0.05`) | Full kernel span | Azimuth median `0.18"` (max `0.44"`); refracted elevation median `0.09"` (max `0.10"`); range max `2.2 m` |

The ~0.05 arcsecond apparent RA difference between IAU 2006/2000B and Horizons matches the published `-53 mas` equinox offset between the IAU 2006/2000A frame and Horizons' EOP-corrected IAU 1976/1980 of-date equinox.

## Runtime Support Matrix

| Runtime | Support | Notes |
| --- | --- | --- |
| Node.js `>= 20.0.0` | Full native ESM | Works with both analytic and `@selimcan/spk-reader` / `@selimcan/spk-reader/node`. |
| Modern Browsers | Full native ESM | Pure ES2022, zero Node built-ins in package entrypoint. |
| Cloudflare Workers | Full native ESM | Deterministic, zero filesystem/DOM/network calls. |
| Deno / Bun | Full native ESM | Explicit `.js` relative ESM imports compatible with NodeNext. |

## Data and Standards Maintenance

- **SPK Ephemerides**: Load updated NASA/JPL `.bsp` kernels (such as DE440, DE441, planetary satellite kernels, or Horizons small-body SPK files) at runtime through `@selimcan/spk-reader`. No library rebuild is needed.
- **Earth Rotation and Leap Seconds**: Pass current IERS Bulletin A `dut1Seconds` and custom `leapSecondProvider` / `deltaTProvider` through `timeScaleOptions` (backed by `@selimcan/astronomy-calendar`).
- **Small-Body Provisional Designations**: Pass a runtime `registry` (plain object or `Map<string, number>`) to `resolveBodyIdentifier`, `stateVector`, `observeBody`, `apparentPosition`, or `searchPassages` (`bodyRegistry`) whenever tracking newly discovered objects.

## License and Changelog

- License: [MIT](./LICENSE). Published scientific standard tables and public-domain data attributions are listed in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
- Release history: [CHANGELOG.md](./CHANGELOG.md).

## Related Packages

Part of the clean-room astronomy and timekeeping TypeScript library suite by Selimcan Yazilim:

| Package | Scope |
| --- | --- |
| [`@selimcan/historical-timezone`](https://github.com/selimcancom/historical-timezone) | Deterministic IANA historical timezone wall-clock resolver, TZif parser, offset/transition engine, and civil-day interval calculator. |
| [`@selimcan/astronomy-calendar`](https://github.com/selimcancom/astronomy-calendar) | Astronomical calendar conversions, two-part Julian Dates, explicit historical cutover policies, and UTC/TAI/TT/UT1/TDB time scale transforms. |
| [`@selimcan/sky-geometry`](https://github.com/selimcancom/sky-geometry) | Pure TypeScript astronomical coordinate transforms, atmospheric refraction models, and sky map projections. |
| [`@selimcan/spk-reader`](https://github.com/selimcancom/spk-reader) | Zero-dependency random-access reader for NAIF DAF/SPK Type 2 and Type 3 Chebyshev ephemeris kernels. |
| [`@selimcan/solar-ephemeris`](https://github.com/selimcancom/solar-ephemeris) | Offline solar position, sunrise/sunset, twilight, solar noon/nadir, and golden/blue hour light windows. |
| [`@selimcan/lunar-ephemeris`](https://github.com/selimcancom/lunar-ephemeris) | Offline lunar ephemeris (ELP-2000/82), WGS-84 topocentric parallax, phase root-finding, moonrise/moonset/transit events, and moonless windows. |
| [`@selimcan/eclipse-geometry`](https://github.com/selimcancom/eclipse-geometry) | Offline solar and lunar eclipse search, local Besselian contact calculations, visibility intervals, central path generation, and antimeridian-safe GeoJSON export. |

## Security and Contributing

- Security policy and vulnerability reporting: [SECURITY.md](https://github.com/selimcancom/celestial-mechanics/blob/main/SECURITY.md)
- Contribution guidelines: [CONTRIBUTING.md](https://github.com/selimcancom/celestial-mechanics/blob/main/CONTRIBUTING.md)
- Code of conduct: [CODE_OF_CONDUCT.md](https://github.com/selimcancom/celestial-mechanics/blob/main/CODE_OF_CONDUCT.md)
