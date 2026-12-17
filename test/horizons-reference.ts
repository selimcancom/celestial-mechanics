/**
 * Independent reference ephemeris vectors and observer tables generated from the
 * NASA/JPL Horizons On-Line Ephemeris System (DE441 / mar099 / jup365_merged, public domain).
 *
 * Units:
 * - Cartesian positions: km (ICRF)
 * - Cartesian velocities: km/s (ICRF)
 * - Angles (RA, Dec, Ecliptic Lon/Lat, Azimuth, Elevation, Phase): degrees
 * - Range (delta): AU
 * - Range rate (deldot): km/s
 */

export interface HorizonsVectorRow {
  readonly label: string;
  readonly target: string;
  readonly center: string;
  readonly jdTdb: number;
  readonly positionKm: readonly [number, number, number];
  readonly velocityKmPerSec: readonly [number, number, number];
}

export interface HorizonsGeocentricObsRow {
  readonly label: string;
  readonly target: string;
  readonly jdTt: number;
  readonly raIcrfDeg: number;
  readonly decIcrfDeg: number;
  readonly raAppDeg: number;
  readonly decAppDeg: number;
  readonly deltaAu: number;
  readonly deldotKmPerSec: number;
  readonly obsEcLonDeg: number;
  readonly obsEcLatDeg: number;
  readonly phaseAngleDeg?: number;
  readonly illuminatedPercent?: number;
}

export interface HorizonsTopocentricObsRow {
  readonly label: string;
  readonly target: string;
  readonly isoUtc: string;
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
  readonly elevationMeters: number;
  readonly raRefractedAppDeg: number;
  readonly decRefractedAppDeg: number;
  readonly azimuthDeg: number;
  readonly refractedElevationDeg: number;
  readonly deltaAu: number;
  readonly deldotKmPerSec: number;
  readonly phaseAngleDeg?: number;
}

export const HORIZONS_VECTORS_2025: readonly HorizonsVectorRow[] = [
  {
    label: "Earth wrt SSB 2025-Jan-01 TDB",
    target: "earth",
    center: "ssb",
    jdTdb: 2460676.5,
    positionKm: [-2.758794880287251e7, 1.320400084949669e8, 5.726728822700958e7],
    velocityKmPerSec: [-29.77686364628585, -5.078932135616768, -2.202198388832036],
  },
  {
    label: "Earth wrt SSB 2025-Jul-01 TDB",
    target: "earth",
    center: "ssb",
    jdTdb: 2460857.5,
    positionKm: [2.334757097401442e7, -1.385380008819938e8, -6.00284088181838e7],
    velocityKmPerSec: [28.94800379726307, 4.21899198762078, 1.829592637885519],
  },
  {
    label: "Sun wrt Earth 2025-Jan-01 TDB",
    target: "sun",
    center: "earth",
    jdTdb: 2460676.5,
    positionKm: [2.673066229892559e7, -1.327246809685359e8, -5.753486058267201e7],
    velocityKmPerSec: [29.78926224268383, 5.073188593453443, 2.199486142320485],
  },
  {
    label: "Sun wrt Earth 2025-Jul-01 TDB",
    target: "sun",
    center: "earth",
    jdTdb: 2460857.5,
    positionKm: [-2.400825742134599e7, 1.377890812256956e8, 5.972930041537907e7],
    velocityKmPerSec: [-28.93534397789843, -4.22171283254495, -1.83102156017403],
  },
  {
    label: "Moon wrt Earth 2025-Jan-01 TDB",
    target: "moon",
    center: "earth",
    jdTdb: 2460676.5,
    positionKm: [1.520523605713538e5, -3.078236314310748e5, -1.668798858747519e5],
    velocityKmPerSec: [0.9326235215333673, 0.3943996002465365, 0.2127771994708945],
  },
  {
    label: "Moon wrt Earth 2025-Jul-01 TDB",
    target: "moon",
    center: "earth",
    jdTdb: 2460857.5,
    positionKm: [-3.869569259184093e5, 7.007467527785245e4, 3.167086475374909e4],
    velocityKmPerSec: [-0.2458801644099148, -0.8443502921704431, -0.4611821228650523],
  },
  {
    label: "Mars wrt Earth 2025-Jan-01 TDB",
    target: "mars",
    center: "earth",
    jdTdb: 2460676.5,
    positionKm: [-5.131243251395218e7, 7.395563972951464e7, 3.936954332707308e7],
    velocityKmPerSec: [7.779268790844085, -0.3973484497151238, 0.2839990146499576],
  },
  {
    label: "Mars wrt Earth 2025-Jul-01 TDB",
    target: "mars",
    center: "earth",
    jdTdb: 2460857.5,
    positionKm: [-2.65861399503177e8, 9.942247101229918e7, 4.865493865511945e7],
    velocityKmPerSec: [-24.11525894777055, -24.03026182313771, -11.04675926369888],
  },
  {
    label: "Jupiter Barycenter wrt SSB 2025-Jan-01 TDB",
    target: "jupiter_barycenter",
    center: "ssb",
    jdTdb: 2460676.5,
    positionKm: [1.571230830475357e8, 6.842987166165668e8, 2.89489418018569e8],
    velocityKmPerSec: [-12.93188826194745, 2.941866542612997, 1.575798717498155],
  },
  {
    label: "Jupiter Barycenter wrt SSB 2025-Jul-01 TDB",
    target: "jupiter_barycenter",
    center: "ssb",
    jdTdb: 2460857.5,
    positionKm: [-4.840004886865821e7, 7.049115459204429e8, 3.033281885546054e8],
    velocityKmPerSec: [-13.19178524503301, -0.3018525142142096, 0.191776099135514],
  },
];

export const HORIZONS_GEOCENTRIC_OBS_2025: readonly HorizonsGeocentricObsRow[] = [
  {
    label: "Sun geo 2025-Jan-01 TT",
    target: "sun",
    jdTt: 2460676.5,
    raIcrfDeg: 281.387001618,
    decIcrfDeg: -23.023427673,
    raAppDeg: 281.759209436,
    decAppDeg: -22.998274222,
    deltaAu: 0.98335316465569,
    deldotKmPerSec: -0.0244576,
    obsEcLonDeg: 280.8127836,
    obsEcLatDeg: -0.0001656,
  },
  {
    label: "Sun geo 2025-Jul-01 TT",
    target: "sun",
    jdTt: 2460857.5,
    raIcrfDeg: 99.883946461,
    decIcrfDeg: 23.124883628,
    raAppDeg: 100.265248335,
    decAppDeg: 23.102735815,
    deltaAu: 1.01662477776436,
    deldotKmPerSec: 0.0237748,
    obsEcLonDeg: 99.4341432,
    obsEcLatDeg: -0.0000846,
  },
  {
    label: "Moon geo 2025-Jan-01 TT",
    target: "moon",
    jdTt: 2460676.5,
    raIcrfDeg: 296.29343594,
    decIcrfDeg: -25.921613849,
    raAppDeg: 296.668637247,
    decAppDeg: -25.862762098,
    deltaAu: 0.00255182183118,
    deldotKmPerSec: -0.0394779,
    obsEcLonDeg: 293.9028307,
    obsEcLatDeg: -4.6102594,
    phaseAngleDeg: 166.0944,
    illuminatedPercent: 1.46535,
  },
  {
    label: "Moon geo 2025-Jul-01 TT",
    target: "moon",
    jdTt: 2460857.5,
    raIcrfDeg: 169.737070143,
    decIcrfDeg: 4.603754099,
    raAppDeg: 170.064864579,
    decAppDeg: 4.464886335,
    deltaAu: 0.00263747130788,
    deldotKmPerSec: 0.0542011,
    obsEcLonDeg: 169.1182475,
    obsEcLatDeg: 0.1722224,
    phaseAngleDeg: 110.1744,
    illuminatedPercent: 32.75605,
  },
  {
    label: "Venus geo 2025-Jan-01 TT",
    target: "venus",
    jdTt: 2460676.5,
    raIcrfDeg: 330.060171924,
    decIcrfDeg: -13.704930066,
    raAppDeg: 330.394022162,
    decAppDeg: -13.586740123,
    deltaAu: 0.75090515795698,
    deldotKmPerSec: -12.7588879,
    obsEcLonDeg: 327.7112389,
    obsEcLatDeg: -1.4053269,
  },
  {
    label: "Venus geo 2025-Jul-01 TT",
    target: "venus",
    jdTt: 2460857.5,
    raIcrfDeg: 53.96537644,
    decIcrfDeg: 16.61618081,
    raAppDeg: 54.322698457,
    decAppDeg: 16.700667612,
    deltaAu: 0.93653432362589,
    deldotKmPerSec: 13.3372355,
    obsEcLonDeg: 55.9990912,
    obsEcLatDeg: -2.6261499,
  },
  {
    label: "Mars geo 2025-Jan-01 TT",
    target: "mars",
    jdTt: 2460676.5,
    raIcrfDeg: 124.749542873,
    decIcrfDeg: 23.624294351,
    raAppDeg: 125.126014324,
    decAppDeg: 23.545138048,
    deltaAu: 0.65672244688142,
    deldotKmPerSec: -4.2470803,
    obsEcLonDeg: 121.918172,
    obsEcLatDeg: 3.9145941,
  },
  {
    label: "Mars geo 2025-Jul-01 TT",
    target: "mars",
    jdTt: 2460857.5,
    raIcrfDeg: 159.49276569,
    decIcrfDeg: 9.728171837,
    raAppDeg: 159.826249769,
    decAppDeg: 9.596780816,
    deltaAu: 1.9251324152568,
    deldotKmPerSec: 12.1000578,
    obsEcLonDeg: 157.7681067,
    obsEcLatDeg: 1.0142882,
  },
  {
    label: "Jupiter geo 2025-Jan-01 TT",
    target: "jupiter",
    jdTt: 2460676.5,
    raIcrfDeg: 71.504015518,
    decIcrfDeg: 21.740811685,
    raAppDeg: 71.882322151,
    decAppDeg: 21.787386926,
    deltaAu: 4.19074353783737,
    deldotKmPerSec: 13.4288197,
    obsEcLonDeg: 73.2155317,
    obsEcLatDeg: -0.6015698,
  },
  {
    label: "Jupiter geo 2025-Jul-01 TT",
    target: "jupiter",
    jdTt: 2460857.5,
    raIcrfDeg: 94.859398415,
    decIcrfDeg: 23.231361519,
    raAppDeg: 95.241620416,
    decAppDeg: 23.221410448,
    deltaAu: 6.1577271978123,
    deldotKmPerSec: -1.5056698,
    obsEcLonDeg: 94.8159515,
    obsEcLatDeg: -0.1293693,
  },
];

export const HORIZONS_TOPOCENTRIC_IZMIR_2025: readonly HorizonsTopocentricObsRow[] = [
  {
    label: "Sun Izmir 2025-Jun-21 09:00 UTC",
    target: "sun",
    isoUtc: "2025-06-21T09:00:00Z",
    latitudeDeg: 38.4237,
    longitudeDeg: 27.1428,
    elevationMeters: 0,
    raRefractedAppDeg: 90.268731179,
    decRefractedAppDeg: 23.442451334,
    azimuthDeg: 128.544255806,
    refractedElevationDeg: 68.375384761,
    deltaAu: 1.01618321855282,
    deldotKmPerSec: 0.0173074,
  },
  {
    label: "Sun Izmir 2025-Jun-21 10:00 UTC",
    target: "sun",
    isoUtc: "2025-06-21T10:00:00Z",
    latitudeDeg: 38.4237,
    longitudeDeg: 27.1428,
    elevationMeters: 0,
    raRefractedAppDeg: 90.315585545,
    decRefractedAppDeg: 23.441965333,
    azimuthDeg: 168.356938244,
    refractedElevationDeg: 74.753798897,
    deltaAu: 1.01618465131832,
    deldotKmPerSec: 0.1024841,
  },
  {
    label: "Moon Izmir 2025-Jun-21 09:00 UTC",
    target: "moon",
    isoUtc: "2025-06-21T09:00:00Z",
    latitudeDeg: 38.4237,
    longitudeDeg: 27.1428,
    elevationMeters: 0,
    raRefractedAppDeg: 30.33072533,
    decRefractedAppDeg: 15.70539372,
    azimuthDeg: 249.812738578,
    refractedElevationDeg: 47.051396183,
    deltaAu: 0.00241040340465,
    deldotKmPerSec: 0.195567,
    phaseAngleDeg: 123.2451,
  },
  {
    label: "Moon Izmir 2025-Jun-21 10:00 UTC",
    target: "moon",
    isoUtc: "2025-06-21T10:00:00Z",
    latitudeDeg: 38.4237,
    longitudeDeg: 27.1428,
    elevationMeters: 0,
    raRefractedAppDeg: 30.778841079,
    decRefractedAppDeg: 15.913874017,
    azimuthDeg: 261.63882291,
    refractedElevationDeg: 36.107107013,
    deltaAu: 0.0024158200985,
    deldotKmPerSec: 0.2518433,
    phaseAngleDeg: 123.6733,
  },
];
