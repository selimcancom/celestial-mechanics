import {
  degToRad,
  multiplyMat3Vec3,
  rotateX,
  transposeMat3,
  type Vec3,
} from "@selimcan/sky-geometry";
import {
  AU_KM,
  DAYS_PER_JULIAN_CENTURY,
  EARTH_MOON_MASS_RATIO,
  J2000_JD,
  SECONDS_PER_DAY,
} from "./constants.js";
import { icrfToMeanOfDateMatrix } from "./frames.js";
import type {
  AnalyticEphemerisProviderOptions,
  EphemerisBodyCoverage,
  EphemerisProvider,
  EphemerisStateResult,
} from "./types.js";

/**
 * Standish & Williams (1992) J2000 ecliptic Keplerian elements and centennial rates.
 * Source: NASA/JPL Solar System Dynamics, "Keplerian Elements for Approximate Positions
 * of the Major Planets" (https://ssd.jpl.nasa.gov/planets/approx_pos.html).
 */
interface StandishElements {
  readonly a0: number;
  readonly da: number;
  readonly e0: number;
  readonly de: number;
  readonly i0: number;
  readonly di: number;
  readonly l0: number;
  readonly dl: number;
  readonly lp0: number;
  readonly dlp: number;
  readonly om0: number;
  readonly dom: number;
  /** Optional Table 2b long-period mean anomaly corrections (degrees) for Jupiter..Neptune. */
  readonly extra?: {
    readonly b: number;
    readonly c: number;
    readonly s: number;
    readonly f: number;
  };
}

/** Table 1: valid 1800-01-01 to 2050-12-31 CE. */
const STANDISH_TABLE_1: Readonly<Record<number, StandishElements>> = {
  1: {
    a0: 0.38709927,
    da: 0.00000037,
    e0: 0.20563593,
    de: 0.00001906,
    i0: 7.00497902,
    di: -0.00594749,
    l0: 252.2503235,
    dl: 149472.67411175,
    lp0: 77.45779628,
    dlp: 0.16047689,
    om0: 48.33076593,
    dom: -0.12534081,
  },
  2: {
    a0: 0.72333566,
    da: 0.0000039,
    e0: 0.00677672,
    de: -0.00004107,
    i0: 3.39467605,
    di: -0.0007889,
    l0: 181.9790995,
    dl: 58517.81538729,
    lp0: 131.60246718,
    dlp: 0.00268329,
    om0: 76.67984255,
    dom: -0.27769418,
  },
  3: {
    a0: 1.00000261,
    da: 0.00000562,
    e0: 0.01671123,
    de: -0.00004392,
    i0: -0.00001531,
    di: -0.01294668,
    l0: 100.46457166,
    dl: 35999.37244981,
    lp0: 102.93768193,
    dlp: 0.32327364,
    om0: 0.0,
    dom: 0.0,
  },
  4: {
    a0: 1.52371034,
    da: 0.00001847,
    e0: 0.0933941,
    de: 0.00007882,
    i0: 1.84969142,
    di: -0.00813131,
    l0: -4.55343205,
    dl: 19140.30268499,
    lp0: -23.94362959,
    dlp: 0.44441088,
    om0: 49.55953891,
    dom: -0.29257343,
  },
  5: {
    a0: 5.202887,
    da: -0.00011607,
    e0: 0.04838624,
    de: -0.00013253,
    i0: 1.30439695,
    di: -0.00183714,
    l0: 34.39644051,
    dl: 3034.74612775,
    lp0: 14.72847983,
    dlp: 0.21252668,
    om0: 100.47390909,
    dom: 0.20469106,
  },
  6: {
    a0: 9.53667594,
    da: -0.0012506,
    e0: 0.05386179,
    de: -0.00050991,
    i0: 2.48599187,
    di: 0.00193609,
    l0: 49.95424423,
    dl: 1222.49362201,
    lp0: 92.59887831,
    dlp: -0.41897216,
    om0: 113.66242448,
    dom: -0.28867794,
  },
  7: {
    a0: 19.18916464,
    da: -0.00196176,
    e0: 0.04725744,
    de: -0.00004397,
    i0: 0.77263783,
    di: -0.00242939,
    l0: 313.23810451,
    dl: 428.48202785,
    lp0: 170.9542763,
    dlp: 0.40805281,
    om0: 74.01692503,
    dom: 0.04240589,
  },
  8: {
    a0: 30.06992276,
    da: 0.00026291,
    e0: 0.00859048,
    de: 0.00005105,
    i0: 1.77004347,
    di: 0.00035372,
    l0: -55.12002969,
    dl: 218.45945325,
    lp0: 44.96476227,
    dlp: -0.32241464,
    om0: 131.78422574,
    dom: -0.00508664,
  },
  9: {
    a0: 39.48211675,
    da: -0.00031596,
    e0: 0.2488273,
    de: 0.0000517,
    i0: 17.14001206,
    di: 0.00004818,
    l0: 238.92903833,
    dl: 145.20780515,
    lp0: 224.06891629,
    dlp: -0.04062942,
    om0: 110.30393684,
    dom: -0.01183482,
  },
};

/** Table 2a + 2b: valid 3000 BCE to 3000 CE for Mercury through Neptune. */
const STANDISH_TABLE_2: Readonly<Record<number, StandishElements>> = {
  1: {
    a0: 0.38709843,
    da: 0.0,
    e0: 0.20563661,
    de: 0.00002123,
    i0: 7.00559432,
    di: -0.00590158,
    l0: 252.25166724,
    dl: 149472.67486623,
    lp0: 77.45771895,
    dlp: 0.15940013,
    om0: 48.33961819,
    dom: -0.12214182,
  },
  2: {
    a0: 0.72332102,
    da: -0.00000026,
    e0: 0.00676399,
    de: -0.00005107,
    i0: 3.39777545,
    di: 0.00043494,
    l0: 181.9797085,
    dl: 58517.8156026,
    lp0: 131.76755713,
    dlp: 0.05679648,
    om0: 76.67261496,
    dom: -0.27274174,
  },
  3: {
    a0: 1.00000018,
    da: -0.00000003,
    e0: 0.01673163,
    de: -0.00003661,
    i0: -0.00054346,
    di: -0.01337178,
    l0: 100.46691572,
    dl: 35999.37306329,
    lp0: 102.93005885,
    dlp: 0.3179526,
    om0: -5.11260389,
    dom: -0.24123856,
  },
  4: {
    a0: 1.52371243,
    da: 0.00000097,
    e0: 0.09336511,
    de: 0.00009149,
    i0: 1.85181869,
    di: -0.00724757,
    l0: -4.56813164,
    dl: 19140.29934243,
    lp0: -23.91744784,
    dlp: 0.45223625,
    om0: 49.71320984,
    dom: -0.26852431,
  },
  5: {
    a0: 5.20248019,
    da: -0.00002864,
    e0: 0.0485359,
    de: 0.00018026,
    i0: 1.29861416,
    di: -0.00322699,
    l0: 34.33479152,
    dl: 3034.90371757,
    lp0: 14.27495244,
    dlp: 0.18199196,
    om0: 100.29282654,
    dom: 0.13024619,
    extra: { b: -0.00012452, c: 0.0606406, s: -0.35635438, f: 38.35125 },
  },
  6: {
    a0: 9.54149883,
    da: -0.00003065,
    e0: 0.05550825,
    de: -0.00032044,
    i0: 2.49424102,
    di: 0.00451969,
    l0: 50.07571329,
    dl: 1222.11494724,
    lp0: 92.86136063,
    dlp: 0.54179478,
    om0: 113.63998702,
    dom: -0.25015002,
    extra: { b: 0.00025899, c: -0.13434469, s: 0.87320147, f: 38.35125 },
  },
  7: {
    a0: 19.18797948,
    da: -0.00020455,
    e0: 0.0468574,
    de: -0.0000155,
    i0: 0.77298127,
    di: -0.00180155,
    l0: 314.20276625,
    dl: 428.49512595,
    lp0: 172.43404441,
    dlp: 0.09266985,
    om0: 73.96250215,
    dom: 0.05739699,
    extra: { b: 0.00058331, c: -0.97731848, s: 0.17689245, f: 7.67025 },
  },
  8: {
    a0: 30.06952752,
    da: 0.00006447,
    e0: 0.00895439,
    de: 0.00000818,
    i0: 1.7700552,
    di: 0.000224,
    l0: 304.22289287,
    dl: 218.46515314,
    lp0: 46.68158724,
    dlp: 0.01009938,
    om0: 131.78635853,
    dom: -0.00606302,
    extra: { b: -0.00041348, c: 0.68346318, s: -0.10162547, f: 7.67025 },
  },
};

/**
 * Reciprocal planetary system masses (M_Sun / M_system) used for computing the
 * Solar System Barycenter reflex offset from the Sun (IAU 2009 / DE440).
 */
const PLANET_MASS_RATIO_TO_SUN: readonly (readonly [number, number])[] = [
  [1, 1 / 6_023_600],
  [2, 1 / 408_523.71],
  [3, 1 / 328_900.56],
  [4, 1 / 3_098_708],
  [5, 1 / 1_047.348_6],
  [6, 1 / 3_497.898],
  [7, 1 / 22_902.98],
  [8, 1 / 19_412.24],
];

const TOTAL_PLANET_MASS_RATIO = PLANET_MASS_RATIO_TO_SUN.reduce((acc, [, m]) => acc + m, 0);

/**
 * Single periodic term from Chapront-Touze & Chapront (1983) ELP-2000/82B main problem:
 * [iD, iM, iMp, iF, amplitude] where amplitude is in arcsec (longitude/latitude) or km (distance).
 */
type LunarTerm = readonly [number, number, number, number, number];

const ELP_LONGITUDE_TERMS: readonly LunarTerm[] = [
  [0, 0, 1, 0, 22639.55],
  [2, 0, -1, 0, 4586.43061],
  [2, 0, 0, 0, 2369.91227],
  [0, 0, 2, 0, 769.02326],
  [0, 1, 0, 0, -666.44186],
  [0, 0, 0, 2, -411.60287],
  [2, 0, -2, 0, 211.65487],
  [2, -1, -1, 0, 205.44315],
  [2, 0, 1, 0, 191.95575],
  [2, -1, 0, 0, 164.73458],
  [0, 1, -1, 0, -147.32654],
  [1, 0, 0, 0, -124.98806],
  [0, 1, 1, 0, -109.38419],
  [2, 0, 0, -2, 55.17801],
  [0, 0, 1, 2, -45.10032],
  [0, 0, 1, -2, 39.53393],
  [4, 0, -1, 0, 38.42974],
  [0, 0, 3, 0, 36.12364],
  [4, 0, -2, 0, 30.77247],
  [2, 1, -1, 0, -28.3981],
  [2, 1, 0, 0, -24.3591],
  [1, 0, -1, 0, -18.58467],
  [1, 1, 0, 0, 17.95512],
  [2, -1, 1, 0, 14.53078],
  [2, 0, 2, 0, 14.37964],
  [4, 0, 0, 0, 13.89903],
  [2, 0, -3, 0, 13.194],
  [0, 1, -2, 0, -9.67938],
  [2, 0, -1, 2, -9.36601],
  [2, -1, -2, 0, 8.60582],
  [1, 0, 1, 0, -8.45308],
  [2, -2, 0, 0, 8.05076],
  [0, 1, 2, 0, -7.63041],
  [0, 2, 0, 0, -7.44804],
  [2, -2, -1, 0, 7.37173],
  [2, 0, 1, -2, -6.38325],
  [2, 0, 0, 2, -5.7417],
  [4, -1, -1, 0, 4.37416],
  [0, 0, 2, 2, -3.99767],
  [3, 0, -1, 0, -3.20968],
  [2, 1, 1, 0, -2.91464],
  [4, -1, -2, 0, 2.73198],
  [0, 2, -1, 0, -2.56813],
  [2, 2, -1, 0, -2.52138],
  [2, 1, -2, 0, 2.48897],
  [2, -1, 0, -2, 2.14619],
  [4, 0, 1, 0, 1.97772],
  [0, 0, 4, 0, 1.93367],
  [4, -1, 0, 0, 1.87083],
  [1, 0, -2, 0, -1.75296],
  [2, 1, 0, -2, -1.43724],
  [0, 0, 2, -2, -1.37259],
  [1, 1, 1, 0, 1.26186],
  [3, 0, -2, 0, -1.22412],
  [4, 0, -3, 0, 1.18682],
  [2, -1, 2, 0, 1.17704],
  [0, 2, 1, 0, -1.16177],
  [1, 1, -1, 0, 1.07773],
  [2, 0, 3, 0, 1.05949],
  [2, 0, 1, 2, -0.99023],
];

const ELP_LATITUDE_TERMS: readonly LunarTerm[] = [
  [0, 0, 0, 1, 18461.4],
  [0, 0, 1, 1, 1010.1743],
  [0, 0, 1, -1, 999.70079],
  [2, 0, 0, -1, 623.65783],
  [2, 0, -1, 1, 199.48515],
  [2, 0, -1, -1, 166.57528],
  [2, 0, 0, 1, 117.26161],
  [0, 0, 2, 1, 61.91229],
  [2, 0, 1, -1, 33.35743],
  [0, 0, 2, -1, 31.75985],
  [2, -1, 0, -1, 29.57794],
  [2, 0, -2, -1, 15.56635],
  [2, 0, 1, 1, 15.12165],
  [2, 1, 0, -1, -12.0947],
  [2, -1, -1, 1, 8.86853],
  [2, -1, 0, 1, 7.95891],
  [2, -1, -1, -1, 7.43488],
  [0, 1, -1, -1, -6.73173],
  [4, 0, -1, -1, 6.57962],
  [0, 1, 0, 1, -6.46036],
  [0, 0, 0, 3, -6.29664],
  [0, 1, -1, 1, -5.6326],
  [1, 0, 0, 1, -5.36844],
  [0, 1, 1, 1, -5.31151],
  [0, 1, 1, -1, -5.07614],
  [0, 1, 0, -1, -4.83983],
  [1, 0, 0, -1, -4.80578],
  [0, 0, 3, 1, 3.98407],
  [4, 0, 0, -1, 3.67449],
  [4, 0, -1, 1, 2.9985],
  [0, 0, 1, -3, 2.79871],
  [4, 0, -2, 1, 2.41389],
  [2, 0, 0, -3, 2.18637],
  [2, 0, 2, -1, 2.14618],
  [2, -1, 1, -1, 1.76606],
  [2, 0, -2, 1, -1.62443],
  [0, 0, 3, -1, 1.58131],
  [2, 0, 2, 1, 1.51976],
  [2, 0, -3, -1, 1.51564],
  [2, 1, -1, 1, -1.31788],
  [2, 1, 0, 1, -1.26433],
  [4, 0, 0, 1, 1.19188],
  [2, -1, 1, 1, 1.13466],
  [2, -2, 0, -1, 1.08587],
  [0, 0, 1, 3, -1.01941],
  [2, 1, 1, -1, -0.82275],
  [1, 1, 0, -1, 0.80426],
  [1, 1, 0, 1, 0.80263],
  [0, 1, -2, -1, -0.79322],
  [2, 1, -1, -1, -0.79105],
  [1, 0, 1, 1, -0.66741],
  [2, -1, -2, -1, 0.65025],
  [0, 1, 2, 1, -0.63884],
  [4, 0, -2, -1, 0.63371],
  [4, -1, -1, -1, 0.5958],
  [1, 0, 1, -1, -0.58893],
  [4, 0, 1, -1, 0.47338],
  [1, 0, -1, -1, -0.42989],
  [4, -1, 0, -1, 0.41496],
  [2, -2, 0, 1, 0.38353],
];

const ELP_DISTANCE_TERMS: readonly LunarTerm[] = [
  [0, 0, 0, 0, 385000.52719],
  [0, 0, 1, 0, -20905.32206],
  [2, 0, -1, 0, -3699.10468],
  [2, 0, 0, 0, -2955.96651],
  [0, 0, 2, 0, -569.92332],
  [2, 0, -2, 0, 246.15768],
  [2, -1, 0, 0, -204.59357],
  [2, 0, 1, 0, -170.73274],
  [2, -1, -1, 0, -152.14314],
  [0, 1, -1, 0, -129.62476],
  [1, 0, 0, 0, 108.74265],
  [0, 1, 1, 0, 104.75896],
  [0, 0, 1, -2, 79.66183],
  [0, 1, 0, 0, 48.8901],
  [4, 0, -1, 0, -34.78245],
  [2, 1, 0, 0, 30.82498],
  [2, 1, -1, 0, 24.20935],
  [0, 0, 3, 0, -23.21032],
  [4, 0, -2, 0, -21.63627],
  [1, 1, 0, 0, -16.67533],
  [2, 0, -3, 0, 14.40262],
  [2, -1, 1, 0, -12.83185],
  [4, 0, 0, 0, -11.64993],
  [2, 0, 2, 0, -10.44472],
  [2, 0, 0, -2, 10.32129],
  [2, -1, -2, 0, 10.05654],
  [2, -2, 0, 0, -9.88519],
  [2, 0, -1, -2, 8.7517],
  [1, 0, -1, 0, -8.37909],
  [0, 1, -2, 0, -7.00293],
  [1, 0, 1, 0, 6.32199],
  [0, 1, 2, 0, 5.75105],
  [2, -2, -1, 0, -4.95049],
  [0, 0, 2, -2, -4.42124],
  [2, 0, 1, -2, 4.13118],
  [4, -1, -1, 0, -3.95812],
  [3, 0, -1, 0, 3.25823],
  [0, 0, 0, 2, -3.14837],
  [2, 1, 1, 0, 2.6165],
  [2, 2, -1, 0, 2.3538],
  [0, 2, -1, 0, -2.11728],
  [4, -1, -2, 0, -1.8971],
  [1, 0, -2, 0, -1.73852],
  [4, -1, 0, 0, -1.57145],
  [4, 0, 1, 0, -1.42255],
  [3, 0, 0, 0, -1.41893],
  [0, 2, 1, 0, 1.16562],
  [0, 0, 4, 0, -1.11693],
  [0, 2, 0, 0, 1.06575],
  [1, 1, 1, 0, -0.93335],
  [3, 0, -2, 0, 0.86243],
  [1, 1, -1, 0, 0.85127],
  [2, -1, 2, 0, -0.84883],
  [1, 0, 0, -2, -0.79564],
  [2, 0, -4, 0, 0.77854],
  [2, 0, -2, 2, 0.77405],
  [2, 0, 3, 0, -0.66968],
  [2, -2, 1, 0, -0.65758],
  [2, -1, 0, -2, 0.6571],
  [2, 0, -1, 2, 0.59633],
];

/** Coverage bounds in TDB seconds past J2000.0. */
// 1800-01-01 00:00:00 TDB = JD 2378496.5; 2050-12-31 24:00:00 TDB = JD 2470172.5
const TABLE_1_START_SECONDS = (2_378_496.5 - J2000_JD) * SECONDS_PER_DAY;
const TABLE_1_END_SECONDS = (2_470_172.5 - J2000_JD) * SECONDS_PER_DAY;

// -3000-01-01 = JD 625673.5; +3000-12-31 = JD 2816787.5
const TABLE_2_START_SECONDS = (625_673.5 - J2000_JD) * SECONDS_PER_DAY;
const TABLE_2_END_SECONDS = (2_816_787.5 - J2000_JD) * SECONDS_PER_DAY;

/** J2000 mean obliquity used by Standish (1992) ecliptic -> ICRF rotation (23.43928 deg). */
const J2000_ECLIPTIC_OBLIQUITY_DEG = 23.439_28;
const COS_EPS_J2000 = Math.cos(degToRad(J2000_ECLIPTIC_OBLIQUITY_DEG));
const SIN_EPS_J2000 = Math.sin(degToRad(J2000_ECLIPTIC_OBLIQUITY_DEG));

const SUPPORTED_ANALYTIC_BODIES: readonly number[] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 199, 299, 301, 399, 499, 599, 699, 799, 899, 999,
];

const SUPPORTED_ANALYTIC_SET = new Set<number>(SUPPORTED_ANALYTIC_BODIES);

function solveKeplerEquation(meanAnomalyRad: number, eccentricity: number): number {
  let eAnom = meanAnomalyRad + eccentricity * Math.sin(meanAnomalyRad);
  for (let i = 0; i < 16; i += 1) {
    const f = eAnom - eccentricity * Math.sin(eAnom) - meanAnomalyRad;
    const fp = 1 - eccentricity * Math.cos(eAnom);
    const delta = f / fp;
    eAnom -= delta;
    if (Math.abs(delta) < 1e-14) {
      break;
    }
  }
  return eAnom;
}

function evalPlanetHeliocentricIcrfKm(
  barycenterId: number,
  epochTdbSeconds: number,
  useTable2: boolean,
): Vec3 {
  const table = useTable2 && barycenterId !== 9 ? STANDISH_TABLE_2 : STANDISH_TABLE_1;
  const el = table[barycenterId]!;
  const t = epochTdbSeconds / (DAYS_PER_JULIAN_CENTURY * SECONDS_PER_DAY);

  const a = el.a0 + el.da * t;
  const e = el.e0 + el.de * t;
  const incRad = degToRad(el.i0 + el.di * t);
  const lDeg = el.l0 + el.dl * t;
  const lpDeg = el.lp0 + el.dlp * t;
  const omDeg = el.om0 + el.dom * t;
  const argPeriRad = degToRad(lpDeg - omDeg);
  const omRad = degToRad(omDeg);

  let mDeg = lDeg - lpDeg;
  if (el.extra !== undefined) {
    const fRad = degToRad(el.extra.f * t);
    mDeg += el.extra.b * t * t + el.extra.c * Math.cos(fRad) + el.extra.s * Math.sin(fRad);
  }
  const mWrappedDeg = ((((mDeg + 180) % 360) + 360) % 360) - 180;
  const mRad = degToRad(mWrappedDeg);
  const eccAnom = solveKeplerEquation(mRad, e);

  const xp = a * (Math.cos(eccAnom) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(eccAnom);

  const cw = Math.cos(argPeriRad);
  const sw = Math.sin(argPeriRad);
  const cO = Math.cos(omRad);
  const sO = Math.sin(omRad);
  const cI = Math.cos(incRad);
  const sI = Math.sin(incRad);

  const xEcl = (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp;
  const yEcl = (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp;
  const zEcl = sw * sI * xp + cw * sI * yp;

  // Rotate J2000 mean ecliptic -> ICRF equatorial via +eps_J2000 around X.
  return [
    xEcl * AU_KM,
    (COS_EPS_J2000 * yEcl - SIN_EPS_J2000 * zEcl) * AU_KM,
    (SIN_EPS_J2000 * yEcl + COS_EPS_J2000 * zEcl) * AU_KM,
  ];
}

/**
 * Evaluates geocentric Moon position (km) in ICRF using the top-60 ELP-2000/82B main
 * problem series + principal planetary/Earth-figure perturbations (Meeus Ch. 47).
 */
function evalMoonGeocentricIcrfKm(epochTdbSeconds: number): Vec3 {
  const jdTt = J2000_JD + epochTdbSeconds / SECONDS_PER_DAY;
  const t = epochTdbSeconds / (DAYS_PER_JULIAN_CENTURY * SECONDS_PER_DAY);
  const t2 = t * t;
  const t3 = t2 * t;
  const t4 = t3 * t;

  const lpDeg =
    218.3164477 + 481267.88123421 * t - 0.0015786 * t2 + t3 / 538841 - t4 / 65194000;
  const dDeg =
    297.8501921 + 445267.1114034 * t - 0.0018819 * t2 + t3 / 545868 - t4 / 113065000;
  const mDeg = 357.5291092 + 35999.0502909 * t - 0.0001536 * t2 + t3 / 24490000;
  const mpDeg =
    134.9633964 + 477198.8675055 * t + 0.0087414 * t2 + t3 / 69699 - t4 / 14712000;
  const fDeg =
    93.272095 + 483202.0175233 * t - 0.0036539 * t2 - t3 / 3526000 + t4 / 863310000;

  const a1Rad = degToRad(119.75 + 131.849 * t);
  const a2Rad = degToRad(53.09 + 479264.29 * t);
  const a3Rad = degToRad(313.45 + 481266.484 * t);

  const eFactor = 1 - 0.002516 * t - 0.0000074 * t2;
  const eFactorSq = eFactor * eFactor;

  const dRad = degToRad(dDeg);
  const mRad = degToRad(mDeg);
  const mpRad = degToRad(mpDeg);
  const fRad = degToRad(fDeg);
  const lpRad = degToRad(lpDeg);

  let sumLonArcsec = 0;
  for (const term of ELP_LONGITUDE_TERMS) {
    const absM = Math.abs(term[1]);
    const scale = absM === 1 ? eFactor : absM === 2 ? eFactorSq : 1;
    const arg = term[0] * dRad + term[1] * mRad + term[2] * mpRad + term[3] * fRad;
    sumLonArcsec += scale * term[4] * Math.sin(arg);
  }
  sumLonArcsec +=
    (3958 * Math.sin(a1Rad) + 1962 * Math.sin(lpRad - fRad) + 318 * Math.sin(a2Rad)) * 0.0036;

  let sumLatArcsec = 0;
  for (const term of ELP_LATITUDE_TERMS) {
    const absM = Math.abs(term[1]);
    const scale = absM === 1 ? eFactor : absM === 2 ? eFactorSq : 1;
    const arg = term[0] * dRad + term[1] * mRad + term[2] * mpRad + term[3] * fRad;
    sumLatArcsec += scale * term[4] * Math.sin(arg);
  }
  sumLatArcsec +=
    (-2235 * Math.sin(lpRad) +
      382 * Math.sin(a3Rad) +
      175 * Math.sin(a1Rad - fRad) +
      175 * Math.sin(a1Rad + fRad) +
      127 * Math.sin(lpRad - mpRad) -
      115 * Math.sin(lpRad + mpRad)) *
    0.0036;

  let distanceKm = 0;
  for (const term of ELP_DISTANCE_TERMS) {
    const absM = Math.abs(term[1]);
    const scale = absM === 1 ? eFactor : absM === 2 ? eFactorSq : 1;
    const arg = term[0] * dRad + term[1] * mRad + term[2] * mpRad + term[3] * fRad;
    distanceKm += scale * term[4] * Math.cos(arg);
  }

  const lonRad = degToRad(lpDeg + sumLonArcsec / 3600);
  const latRad = degToRad(sumLatArcsec / 3600);
  const cosLat = Math.cos(latRad);
  const vMeanEclOfDate: Vec3 = [
    distanceKm * cosLat * Math.cos(lonRad),
    distanceKm * cosLat * Math.sin(lonRad),
    distanceKm * Math.sin(latRad),
  ];

  // Mean ecliptic of date -> Mean equator of date -> ICRF.
  const meanObliquityDeg =
    (84_381.406 -
      46.836_769 * t -
      0.000_183_1 * t2 +
      0.002_003_4 * t3 -
      0.000_000_576 * t4) /
    3_600;
  const vMeanEqOfDate = multiplyMat3Vec3(rotateX(meanObliquityDeg), vMeanEclOfDate);
  const icrfFromMeanOfDate = transposeMat3(icrfToMeanOfDateMatrix(jdTt));
  return multiplyMat3Vec3(icrfFromMeanOfDate, vMeanEqOfDate);
}

function evalSsbOffsetFromSunIcrfKm(epochTdbSeconds: number, useTable2: boolean): Vec3 {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const [baryId, massRatio] of PLANET_MASS_RATIO_TO_SUN) {
    const pos = evalPlanetHeliocentricIcrfKm(baryId, epochTdbSeconds, useTable2);
    sx += massRatio * pos[0];
    sy += massRatio * pos[1];
    sz += massRatio * pos[2];
  }
  const denom = 1 + TOTAL_PLANET_MASS_RATIO;
  return [sx / denom, sy / denom, sz / denom];
}

function evalHeliocentricPositionKm(
  bodyId: number,
  epochTdbSeconds: number,
  useTable2: boolean,
): Vec3 {
  if (bodyId === 10) {
    return [0, 0, 0];
  }
  if (bodyId === 0) {
    return evalSsbOffsetFromSunIcrfKm(epochTdbSeconds, useTable2);
  }
  if (bodyId === 399 || bodyId === 301) {
    const emb = evalPlanetHeliocentricIcrfKm(3, epochTdbSeconds, useTable2);
    const moonFromEarth = evalMoonGeocentricIcrfKm(epochTdbSeconds);
    const muMoon = 1 / (1 + EARTH_MOON_MASS_RATIO);
    if (bodyId === 399) {
      return [
        emb[0] - muMoon * moonFromEarth[0],
        emb[1] - muMoon * moonFromEarth[1],
        emb[2] - muMoon * moonFromEarth[2],
      ];
    }
    const earthShare = 1 - muMoon;
    return [
      emb[0] + earthShare * moonFromEarth[0],
      emb[1] + earthShare * moonFromEarth[1],
      emb[2] + earthShare * moonFromEarth[2],
    ];
  }
  // Planet centers 199, 299, 499..999 share Standish barycenter elements in this analytic model.
  const baryId = bodyId >= 100 ? Math.floor(bodyId / 100) : bodyId;
  return evalPlanetHeliocentricIcrfKm(baryId, epochTdbSeconds, useTable2);
}

function evalRelativePositionKm(
  targetId: number,
  centerId: number,
  epochTdbSeconds: number,
  useTable2: boolean,
): Vec3 {
  if (targetId === 301 && centerId === 399) {
    return evalMoonGeocentricIcrfKm(epochTdbSeconds);
  }
  if (targetId === 399 && centerId === 301) {
    const m = evalMoonGeocentricIcrfKm(epochTdbSeconds);
    return [-m[0], -m[1], -m[2]];
  }
  const tPos = evalHeliocentricPositionKm(targetId, epochTdbSeconds, useTable2);
  const cPos = evalHeliocentricPositionKm(centerId, epochTdbSeconds, useTable2);
  return [tPos[0] - cPos[0], tPos[1] - cPos[1], tPos[2] - cPos[2]];
}

/**
 * Creates a self-contained offline analytic ephemeris provider built on Standish (1992)
 * J2000 Keplerian + secular elements for Mercury through Pluto, Earth-Moon Barycenter
 * separation with the top-60 ELP-2000/82B lunar series, and Sun/SSB reflex motion.
 *
 * Nominal accuracy over 1800 to 2050 CE: ~1 to 5 arcmin for planets, ~10 arcsec for
 * the Moon, and < 5 arcsec for the Sun.
 */
export function createAnalyticEphemerisProvider(
  options?: AnalyticEphemerisProviderOptions,
): EphemerisProvider {
  const providerName = options?.name ?? "analytic-keplerian-j2000";
  const extendedRange = options?.extendedRange ?? false;
  const minSeconds = extendedRange ? TABLE_2_START_SECONDS : TABLE_1_START_SECONDS;
  const maxSeconds = extendedRange ? TABLE_2_END_SECONDS : TABLE_1_END_SECONDS;
  const accuracySummary = extendedRange
    ? "~1 to 5 arcmin planets (1800-2050 CE), ~5 to 20 arcmin extended (-3000 to +3000 CE), ~10 arcsec Moon, < 5 arcsec Sun"
    : "~1 to 5 arcmin (major planets), ~10 arcsec (Moon), < 5 arcsec (Sun) over 1800-2050 CE";

  function bodyBounds(bodyId: number): readonly [number, number] | null {
    if (!SUPPORTED_ANALYTIC_SET.has(bodyId)) {
      return null;
    }
    if (bodyId === 9 || bodyId === 999) {
      return [TABLE_1_START_SECONDS, TABLE_1_END_SECONDS];
    }
    return [minSeconds, maxSeconds];
  }

  return {
    name: providerName,
    model: "analytic-keplerian-j2000",
    accuracySummary,
    supportedBodies: SUPPORTED_ANALYTIC_BODIES,
    coverageTdbSeconds: [minSeconds, maxSeconds],

    getCoverage(bodyId?: number): readonly EphemerisBodyCoverage[] {
      if (bodyId !== undefined) {
        const bounds = bodyBounds(bodyId);
        return bounds === null ? [] : [{ bodyId, intervalsTdbSeconds: [bounds] }];
      }
      return SUPPORTED_ANALYTIC_BODIES.map((id) => ({
        bodyId: id,
        intervalsTdbSeconds: [bodyBounds(id)!],
      }));
    },

    getStateIcrf(
      targetId: number,
      centerId: number,
      epochTdbSeconds: number,
    ): EphemerisStateResult {
      if (!Number.isSafeInteger(targetId) || !Number.isSafeInteger(centerId)) {
        return {
          ok: false,
          code: "invalid_input",
          message: "targetId and centerId must be safe integers.",
        };
      }
      if (!Number.isFinite(epochTdbSeconds)) {
        return {
          ok: false,
          code: "invalid_input",
          message: `epochTdbSeconds must be finite, received ${String(epochTdbSeconds)}.`,
        };
      }

      const targetBounds = bodyBounds(targetId);
      if (targetBounds === null) {
        return {
          ok: false,
          code: "out_of_coverage",
          message: `Body ${targetId} is not covered by analytic-keplerian-j2000 (supports major planets, barycenters, Sun, Earth, and Moon). Load an SPK archive for small bodies or planetary satellites.`,
          details: { targetId, centerId, epochTdbSeconds, availableCoverageTdbSeconds: [] },
        };
      }
      const centerBounds = bodyBounds(centerId);
      if (centerBounds === null) {
        return {
          ok: false,
          code: "out_of_coverage",
          message: `Center body ${centerId} is not covered by analytic-keplerian-j2000.`,
          details: { targetId, centerId, epochTdbSeconds, availableCoverageTdbSeconds: [] },
        };
      }

      const effStart = Math.max(targetBounds[0], centerBounds[0]);
      const effEnd = Math.min(targetBounds[1], centerBounds[1]);
      if (epochTdbSeconds < effStart || epochTdbSeconds > effEnd) {
        return {
          ok: false,
          code: "out_of_coverage",
          message: `Epoch ${epochTdbSeconds} TDB s is outside analytic-keplerian-j2000 coverage [${effStart}, ${effEnd}] for bodies (${targetId}, ${centerId}).`,
          details: {
            targetId,
            centerId,
            epochTdbSeconds,
            availableCoverageTdbSeconds: [[effStart, effEnd]],
          },
        };
      }

      const useTable2 =
        extendedRange &&
        (epochTdbSeconds < TABLE_1_START_SECONDS || epochTdbSeconds > TABLE_1_END_SECONDS);

      if (targetId === centerId) {
        return {
          ok: true,
          positionKm: [0, 0, 0],
          velocityKmPerSec: [0, 0, 0],
          targetId,
          centerId,
          evaluatedTargetId: targetId,
          evaluatedCenterId: centerId,
          epochTdbSeconds,
          metadata: {
            providerName,
            model: "analytic-keplerian-j2000",
            accuracySummary,
            usedBarycenterFallback: false,
            segmentsUsed: [],
            internalNames: [],
            warnings: [],
          },
        };
      }

      const positionKm = evalRelativePositionKm(targetId, centerId, epochTdbSeconds, useTable2);
      const dt =
        targetId === 301 || centerId === 301 || targetId === 399 || centerId === 399 ? 60 : 300;
      const posPlus = evalRelativePositionKm(targetId, centerId, epochTdbSeconds + dt, useTable2);
      const posMinus = evalRelativePositionKm(targetId, centerId, epochTdbSeconds - dt, useTable2);
      const inv2Dt = 1 / (2 * dt);
      const velocityKmPerSec: Vec3 = [
        (posPlus[0] - posMinus[0]) * inv2Dt,
        (posPlus[1] - posMinus[1]) * inv2Dt,
        (posPlus[2] - posMinus[2]) * inv2Dt,
      ];

      const warnings: string[] = [];
      if (useTable2) {
        warnings.push(
          "Epoch falls outside 1800-2050 CE; evaluated with Standish Table 2a/2b (-3000 to +3000 CE) extended elements.",
        );
      }

      return {
        ok: true,
        positionKm,
        velocityKmPerSec,
        targetId,
        centerId,
        evaluatedTargetId: targetId,
        evaluatedCenterId: centerId,
        epochTdbSeconds,
        metadata: {
          providerName,
          model: "analytic-keplerian-j2000",
          accuracySummary,
          usedBarycenterFallback: false,
          segmentsUsed: [],
          internalNames: [],
          warnings,
        },
      };
    },
  };
}
