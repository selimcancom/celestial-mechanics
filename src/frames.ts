import {
  dot3,
  gmstIau2006Deg,
  localSiderealTimeDeg,
  meanObliquityIau2006Deg,
  multiplyMat3,
  multiplyMat3Vec3,
  norm3,
  normalize3,
  normalizeDegrees,
  radToDeg,
  transposeMat3,
  type Mat3,
  type Vec3,
} from "@selimcan/sky-geometry";
import {
  ARCSECONDS_PER_TURN,
  ARCSEC_TO_RAD,
  DAYS_PER_JULIAN_CENTURY,
  EARTH_ROTATION_RAD_PER_SEC,
  J2000_JD,
  MAS_TO_RAD,
  RAD_TO_ARCSEC,
  SPEED_OF_LIGHT_KM_PER_SEC,
  SUN_SCHWARZSCHILD_RADIUS_AU,
  TWO_PI,
  WGS84_A_KM,
  WGS84_ECCENTRICITY_SQ,
} from "./constants.js";
import type {
  EquationOfEquinoxesResult,
  FukushimaWilliamsAngles,
  GravitationalDeflectionOptions,
  NutationResult,
  ObserverSite,
  TopocentricObserverState,
} from "./types.js";

/**
 * Single lunisolar harmonic term in the published IAU 2000B nutation model
 * (McCarthy & Luzum 2003, Celestial Mechanics and Dynamical Astronomy 85, 37-49).
 *
 * Tuple layout: [nl, nlp, nf, nd, nom, ps, pst, pc, ec, ect, es]
 * where amplitudes are in units of 0.1 microarcseconds (and per Julian century for pst, ect).
 */
type NutationTermTuple = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

/**
 * The 77 published lunisolar terms of the IAU 2000B abridged nutation series
 * (McCarthy & Luzum 2003; IERS Conventions 2003/2010).
 */
export const IAU2000B_NUTATION_TERMS: readonly NutationTermTuple[] = [
  // 1-10
  [0, 0, 0, 0, 1, -172064161.0, -174666.0, 33386.0, 92052331.0, 9086.0, 15377.0],
  [0, 0, 2, -2, 2, -13170906.0, -1675.0, -13696.0, 5730336.0, -3015.0, -4587.0],
  [0, 0, 2, 0, 2, -2276413.0, -234.0, 2796.0, 978459.0, -485.0, 1374.0],
  [0, 0, 0, 0, 2, 2074554.0, 207.0, -698.0, -897492.0, 470.0, -291.0],
  [0, 1, 0, 0, 0, 1475877.0, -3633.0, 11817.0, 73871.0, -184.0, -1924.0],
  [0, 1, 2, -2, 2, -516821.0, 1226.0, -524.0, 224386.0, -677.0, -174.0],
  [1, 0, 0, 0, 0, 711159.0, 73.0, -872.0, -6750.0, 0.0, 358.0],
  [0, 0, 2, 0, 1, -387298.0, -367.0, 380.0, 200728.0, 18.0, 318.0],
  [1, 0, 2, 0, 2, -301461.0, -36.0, 816.0, 129025.0, -63.0, 367.0],
  [0, -1, 2, -2, 2, 215829.0, -494.0, 111.0, -95929.0, 299.0, 132.0],
  // 11-20
  [0, 0, 2, -2, 1, 128227.0, 137.0, 181.0, -68982.0, -9.0, 39.0],
  [-1, 0, 2, 0, 2, 123457.0, 11.0, 19.0, -53311.0, 32.0, -4.0],
  [-1, 0, 0, 2, 0, 156994.0, 10.0, -168.0, -1235.0, 0.0, 82.0],
  [1, 0, 0, 0, 1, 63110.0, 63.0, 27.0, -33228.0, 0.0, -9.0],
  [-1, 0, 0, 0, 1, -57976.0, -63.0, -189.0, 31429.0, 0.0, -75.0],
  [-1, 0, 2, 2, 2, -59641.0, -11.0, 149.0, 25543.0, -11.0, 66.0],
  [1, 0, 2, 0, 1, -51613.0, -42.0, 129.0, 26366.0, 0.0, 78.0],
  [-2, 0, 2, 0, 1, 45893.0, 50.0, 31.0, -24236.0, -10.0, 20.0],
  [0, 0, 0, 2, 0, 63384.0, 11.0, -150.0, -1220.0, 0.0, 29.0],
  [0, 0, 2, 2, 2, -38571.0, -1.0, 158.0, 16452.0, -11.0, 68.0],
  // 21-30
  [0, -2, 2, -2, 2, 32481.0, 0.0, 0.0, -13870.0, 0.0, 0.0],
  [-2, 0, 0, 2, 0, -47722.0, 0.0, -18.0, 477.0, 0.0, -25.0],
  [2, 0, 2, 0, 2, -31046.0, -1.0, 131.0, 13238.0, -11.0, 59.0],
  [1, 0, 2, -2, 2, 28593.0, 0.0, -1.0, -12338.0, 10.0, -3.0],
  [-1, 0, 2, 0, 1, 20441.0, 21.0, 10.0, -10758.0, 0.0, -3.0],
  [2, 0, 0, 0, 0, 29243.0, 0.0, -74.0, -609.0, 0.0, 13.0],
  [0, 0, 2, 0, 0, 25887.0, 0.0, -66.0, -550.0, 0.0, 11.0],
  [0, 1, 0, 0, 1, -14053.0, -25.0, 79.0, 8551.0, -2.0, -45.0],
  [-1, 0, 0, 2, 1, 15164.0, 10.0, 11.0, -8001.0, 0.0, -1.0],
  [0, 2, 2, -2, 2, -15794.0, 72.0, -16.0, 6850.0, -42.0, -5.0],
  // 31-40
  [0, 0, -2, 2, 0, 21783.0, 0.0, 13.0, -167.0, 0.0, 13.0],
  [1, 0, 0, -2, 1, -12873.0, -10.0, -37.0, 6953.0, 0.0, -14.0],
  [0, -1, 0, 0, 1, -12654.0, 11.0, 63.0, 6415.0, 0.0, 26.0],
  [-1, 0, 2, 2, 1, -10204.0, 0.0, 25.0, 5222.0, 0.0, 15.0],
  [0, 2, 0, 0, 0, 16707.0, -85.0, -10.0, 168.0, -1.0, 10.0],
  [1, 0, 2, 2, 2, -7691.0, 0.0, 44.0, 3268.0, 0.0, 19.0],
  [-2, 0, 2, 0, 0, -11024.0, 0.0, -14.0, 104.0, 0.0, 2.0],
  [0, 1, 2, 0, 2, 7566.0, -21.0, -11.0, -3250.0, 0.0, -5.0],
  [0, 0, 2, 2, 1, -6637.0, -11.0, 25.0, 3353.0, 0.0, 14.0],
  [0, -1, 2, 0, 2, -7141.0, 21.0, 8.0, 3070.0, 0.0, 4.0],
  // 41-50
  [0, 0, 0, 2, 1, -6302.0, -11.0, 2.0, 3272.0, 0.0, 4.0],
  [1, 0, 2, -2, 1, 5800.0, 10.0, 2.0, -3045.0, 0.0, -1.0],
  [2, 0, 2, -2, 2, 6443.0, 0.0, -7.0, -2768.0, 0.0, -4.0],
  [-2, 0, 0, 2, 1, -5774.0, -11.0, -15.0, 3041.0, 0.0, -5.0],
  [2, 0, 2, 0, 1, -5350.0, 0.0, 21.0, 2695.0, 0.0, 12.0],
  [0, -1, 2, -2, 1, -4752.0, -11.0, -3.0, 2719.0, 0.0, -3.0],
  [0, 0, 0, -2, 1, -4940.0, -11.0, -21.0, 2720.0, 0.0, -9.0],
  [-1, -1, 0, 2, 0, 7350.0, 0.0, -8.0, -51.0, 0.0, 4.0],
  [2, 0, 0, -2, 1, 4065.0, 0.0, 6.0, -2206.0, 0.0, 1.0],
  [1, 0, 0, 2, 0, 6579.0, 0.0, -24.0, -199.0, 0.0, 2.0],
  // 51-60
  [0, 1, 2, -2, 1, 3579.0, 0.0, 5.0, -1900.0, 0.0, 1.0],
  [1, -1, 0, 0, 0, 4725.0, 0.0, -6.0, -41.0, 0.0, 3.0],
  [-2, 0, 2, 0, 2, -3075.0, 0.0, -2.0, 1313.0, 0.0, -1.0],
  [3, 0, 2, 0, 2, -2904.0, 0.0, 15.0, 1233.0, 0.0, 7.0],
  [0, -1, 0, 2, 0, 4348.0, 0.0, -10.0, -81.0, 0.0, 2.0],
  [1, -1, 2, 0, 2, -2878.0, 0.0, 8.0, 1232.0, 0.0, 4.0],
  [0, 0, 0, 1, 0, -4230.0, 0.0, 5.0, -20.0, 0.0, -2.0],
  [-1, -1, 2, 2, 2, -2819.0, 0.0, 7.0, 1207.0, 0.0, 3.0],
  [-1, 0, 2, 0, 0, -4056.0, 0.0, 5.0, 40.0, 0.0, -2.0],
  [0, -1, 2, 2, 2, -2647.0, 0.0, 11.0, 1129.0, 0.0, 5.0],
  // 61-70
  [-2, 0, 0, 0, 1, -2294.0, 0.0, -10.0, 1266.0, 0.0, -4.0],
  [1, 1, 2, 0, 2, 2481.0, 0.0, -7.0, -1062.0, 0.0, -3.0],
  [2, 0, 0, 0, 1, 2179.0, 0.0, -2.0, -1129.0, 0.0, -2.0],
  [-1, 1, 0, 1, 0, 3276.0, 0.0, 1.0, -9.0, 0.0, 0.0],
  [1, 1, 0, 0, 0, -3389.0, 0.0, 5.0, 35.0, 0.0, -2.0],
  [1, 0, 2, 0, 0, 3339.0, 0.0, -13.0, -107.0, 0.0, 1.0],
  [-1, 0, 2, -2, 1, -1987.0, 0.0, -6.0, 1073.0, 0.0, -2.0],
  [1, 0, 0, 0, 2, -1981.0, 0.0, 0.0, 854.0, 0.0, 0.0],
  [-1, 0, 0, 1, 0, 4026.0, 0.0, -353.0, -553.0, 0.0, -139.0],
  [0, 0, 2, 1, 2, 1660.0, 0.0, -5.0, -710.0, 0.0, -2.0],
  // 71-77
  [-1, 0, 2, 4, 2, -1521.0, 0.0, 9.0, 647.0, 0.0, 4.0],
  [-1, 1, 0, 1, 1, 1314.0, 0.0, 0.0, -700.0, 0.0, 0.0],
  [0, -2, 2, -2, 1, -1283.0, 0.0, 0.0, 672.0, 0.0, 0.0],
  [1, 0, 2, 2, 1, -1331.0, 0.0, 8.0, 663.0, 0.0, 4.0],
  [-2, 0, 2, 2, 2, 1383.0, 0.0, -2.0, -594.0, 0.0, -2.0],
  [-1, 0, 0, 0, 2, 1405.0, 0.0, 4.0, -610.0, 0.0, 2.0],
  [1, 1, 2, -2, 2, 1290.0, 0.0, 0.0, -556.0, 0.0, 0.0],
];

/** Fixed planetary nutation offsets in radians for the IAU 2000B rigorous bias-precession-nutation path. */
const IAU2000B_PLANETARY_DPSI_RAD = -0.135 * MAS_TO_RAD;
const IAU2000B_PLANETARY_DEPS_RAD = 0.388 * MAS_TO_RAD;
const TENTH_MICROARCSEC_TO_RAD = ARCSEC_TO_RAD * 1e-7;

/** Leading IAU 2000 complementary terms for the equation of the equinoxes (arcseconds). */
const EQEQ_COMPLEMENTARY_TERMS: readonly (readonly [number, number, number, number, number])[] = [
  // [nF, nD, nOm, sinCoeffArcsec, sinRateArcsecPerCentury]
  [0, 0, 1, 0.002_640_96, -0.000_000_87],
  [0, 0, 2, 0.000_063_52, 0],
  [2, -2, 3, 0.000_011_75, 0],
  [2, -2, 1, 0.000_011_21, 0],
  [2, -2, 2, -0.000_004_55, 0],
  [2, 0, 3, 0.000_002_02, 0],
  [2, 0, 1, 0.000_001_98, 0],
  [0, 0, 3, -0.000_001_72, 0],
];

function assertFiniteNumber(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${label} must be a finite number, received ${String(value)}.`);
  }
}

function assertFiniteVec3(vec: Vec3, label: string): void {
  if (
    !Number.isFinite(vec[0]) ||
    !Number.isFinite(vec[1]) ||
    !Number.isFinite(vec[2])
  ) {
    throw new RangeError(`${label} must contain three finite numbers.`);
  }
}

function activeRotXRad(rad: number): Mat3 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [1, 0, 0, 0, c, -s, 0, s, c];
}

function activeRotZRad(rad: number): Mat3 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}

/**
 * Evaluates a polynomial in Horner form for Julian centuries `t`.
 */
function horner(t: number, coeffs: readonly number[]): number {
  let acc = 0;
  for (let i = coeffs.length - 1; i >= 0; i -= 1) {
    acc = acc * t + (coeffs[i] ?? 0);
  }
  return acc;
}

/**
 * Computes the four IAU 2006 Fukushima-Williams precession + frame-bias angles in radians
 * (Capitaine, Wallace & Chapront 2003, A&A 412, 567-586; Wallace & Capitaine 2006).
 */
export function fukushimaWilliamsAnglesIau2006(jdTt: number): FukushimaWilliamsAngles {
  assertFiniteNumber(jdTt, "jdTt");
  const t = (jdTt - J2000_JD) / DAYS_PER_JULIAN_CENTURY;

  const gambArcsec = horner(t, [
    -0.052_928,
    10.556_378,
    0.493_204_4,
    -0.000_312_38,
    -0.000_002_788,
    0.000_000_026_0,
  ]);
  const phibArcsec = horner(t, [
    84_381.412_819,
    -46.811_016,
    0.051_126_8,
    0.000_532_89,
    -0.000_000_440,
    -0.000_000_017_6,
  ]);
  const psibArcsec = horner(t, [
    -0.041_775,
    5_038.481_484,
    1.558_417_5,
    -0.000_185_22,
    -0.000_026_452,
    -0.000_000_014_8,
  ]);
  const epsaArcsec = horner(t, [
    84_381.406,
    -46.836_769,
    -0.000_183_1,
    0.002_003_40,
    -0.000_000_576,
    -0.000_000_043_4,
  ]);

  return {
    gambRad: gambArcsec * ARCSEC_TO_RAD,
    phibRad: phibArcsec * ARCSEC_TO_RAD,
    psibRad: psibArcsec * ARCSEC_TO_RAD,
    epsaRad: epsaArcsec * ARCSEC_TO_RAD,
  };
}

/**
 * Forms the proper orthogonal transformation matrix from the four Fukushima-Williams angles:
 * R = R_x(-eps) * R_z(-psi) * R_x(phib) * R_z(gamb) in passive notation, which equals
 * activeRotX(+eps) * activeRotZ(+psi) * activeRotX(-phib) * activeRotZ(-gamb).
 */
function fukushimaWilliamsMatrix(
  gambRad: number,
  phibRad: number,
  psiRad: number,
  epsRad: number,
): Mat3 {
  const m1 = multiplyMat3(activeRotXRad(-phibRad), activeRotZRad(-gambRad));
  const m2 = multiplyMat3(activeRotZRad(psiRad), m1);
  return multiplyMat3(activeRotXRad(epsRad), m2);
}

/**
 * Computes the constant IAU 2006 frame-bias matrix B mapping ICRF/GCRS vectors to the
 * J2000.0 mean dynamical equator and equinox.
 */
export function frameBiasMatrixIau2006(): Mat3 {
  const fw0 = fukushimaWilliamsAnglesIau2006(J2000_JD);
  return fukushimaWilliamsMatrix(fw0.gambRad, fw0.phibRad, fw0.psibRad, fw0.epsaRad);
}

const FRAME_BIAS_MATRIX_T = transposeMat3(frameBiasMatrixIau2006());

/**
 * Computes the IAU 2006 combined frame-bias + precession matrix PB mapping ICRF/GCRS
 * coordinates to Mean Equator and Equinox of Date at Terrestrial Time `jdTt`.
 */
export function icrfToMeanOfDateMatrix(jdTt: number): Mat3 {
  const fw = fukushimaWilliamsAnglesIau2006(jdTt);
  return fukushimaWilliamsMatrix(fw.gambRad, fw.phibRad, fw.psibRad, fw.epsaRad);
}

/**
 * Computes the pure IAU 2006 precession matrix P mapping Mean Equator and Equinox of
 * J2000.0 to Mean Equator and Equinox of Date at Terrestrial Time `jdTt`
 * (strictly identity at `jdTt === J2000_JD`, satisfying `icrfToMeanOfDateMatrix(t) = P(t) * B`).
 */
export function precessionMatrixIau2006(jdTt: number): Mat3 {
  const pb = icrfToMeanOfDateMatrix(jdTt);
  return multiplyMat3(pb, FRAME_BIAS_MATRIX_T);
}

function delaunayArgumentsRad(t: number): {
  readonly l: number;
  readonly lp: number;
  readonly f: number;
  readonly d: number;
  readonly om: number;
} {
  // Simon et al. (1994) linear fundamental arguments used in IAU 2000B.
  const l = ((485_868.249_036 + 1_717_915_923.217_8 * t) % ARCSECONDS_PER_TURN) * ARCSEC_TO_RAD;
  const lp = ((1_287_104.793_05 + 129_596_581.048_1 * t) % ARCSECONDS_PER_TURN) * ARCSEC_TO_RAD;
  const f = ((335_779.526_232 + 1_739_527_262.847_8 * t) % ARCSECONDS_PER_TURN) * ARCSEC_TO_RAD;
  const d = ((1_072_260.703_69 + 1_602_961_601.209_0 * t) % ARCSECONDS_PER_TURN) * ARCSEC_TO_RAD;
  const om = ((450_160.398_036 - 6_962_890.543_1 * t) % ARCSECONDS_PER_TURN) * ARCSEC_TO_RAD;
  return { l, lp, f, d, om };
}

/**
 * Computes IAU 2000B nutation in longitude (`dPsiRad`) and obliquity (`dEpsRad`) at
 * Terrestrial Time Julian Date `jdTt` using the 77-term McCarthy & Luzum (2003) series.
 * Achieves better than 1 milliarcsecond agreement with IAU 2000A over 1995 to 2050.
 */
export function nutationIau2000B(jdTt: number): NutationResult {
  assertFiniteNumber(jdTt, "jdTt");
  const t = (jdTt - J2000_JD) / DAYS_PER_JULIAN_CENTURY;
  const { l, lp, f, d, om } = delaunayArgumentsRad(t);

  let dp = 0;
  let de = 0;

  // Sum from smallest to largest terms for numerical stability.
  for (let i = IAU2000B_NUTATION_TERMS.length - 1; i >= 0; i -= 1) {
    const term = IAU2000B_NUTATION_TERMS[i]!;
    const arg =
      (term[0] * l + term[1] * lp + term[2] * f + term[3] * d + term[4] * om) % TWO_PI;
    const s = Math.sin(arg);
    const c = Math.cos(arg);
    dp += (term[5] + term[6] * t) * s + term[7] * c;
    de += (term[8] + term[9] * t) * c + term[10] * s;
  }

  const dPsiRad = dp * TENTH_MICROARCSEC_TO_RAD + IAU2000B_PLANETARY_DPSI_RAD;
  const dEpsRad = de * TENTH_MICROARCSEC_TO_RAD + IAU2000B_PLANETARY_DEPS_RAD;

  return {
    dPsiRad,
    dEpsRad,
    dPsiArcsec: dPsiRad * RAD_TO_ARCSEC,
    dEpsArcsec: dEpsRad * RAD_TO_ARCSEC,
    dPsiDeg: radToDeg(dPsiRad),
    dEpsDeg: radToDeg(dEpsRad),
  };
}

/**
 * Computes the IAU 2000B nutation matrix N mapping Mean Equator and Equinox of Date
 * to True Equator and Equinox of Date at Terrestrial Time `jdTt`.
 */
export function nutationMatrixIau2000B(jdTt: number): Mat3 {
  const fw = fukushimaWilliamsAnglesIau2006(jdTt);
  const nut = nutationIau2000B(jdTt);
  const m1 = multiplyMat3(activeRotZRad(nut.dPsiRad), activeRotXRad(-fw.epsaRad));
  return multiplyMat3(activeRotXRad(fw.epsaRad + nut.dEpsRad), m1);
}

/**
 * Computes the IAU 2006 / IAU 2000B combined bias-precession-nutation matrix NPB mapping
 * ICRF/GCRS coordinates to True Equator and Equinox of Date at Terrestrial Time `jdTt`.
 */
export function icrfToTrueOfDateMatrix(jdTt: number): Mat3 {
  const fw = fukushimaWilliamsAnglesIau2006(jdTt);
  const nut = nutationIau2000B(jdTt);
  return fukushimaWilliamsMatrix(
    fw.gambRad,
    fw.phibRad,
    fw.psibRad + nut.dPsiRad,
    fw.epsaRad + nut.dEpsRad,
  );
}

/**
 * Computes the orthogonal rotation matrix mapping ICRF/GCRS coordinates to
 * Mean Ecliptic and Equinox of Date at Terrestrial Time `jdTt`.
 */
export function icrfToMeanEclipticOfDateMatrix(jdTt: number): Mat3 {
  const fw = fukushimaWilliamsAnglesIau2006(jdTt);
  const pb = fukushimaWilliamsMatrix(fw.gambRad, fw.phibRad, fw.psibRad, fw.epsaRad);
  return multiplyMat3(activeRotXRad(-fw.epsaRad), pb);
}

/**
 * Computes the orthogonal rotation matrix mapping ICRF/GCRS coordinates to
 * True Ecliptic and Equinox of Date at Terrestrial Time `jdTt`.
 */
export function icrfToTrueEclipticOfDateMatrix(jdTt: number): Mat3 {
  const fw = fukushimaWilliamsAnglesIau2006(jdTt);
  const nut = nutationIau2000B(jdTt);
  const npb = fukushimaWilliamsMatrix(
    fw.gambRad,
    fw.phibRad,
    fw.psibRad + nut.dPsiRad,
    fw.epsaRad + nut.dEpsRad,
  );
  return multiplyMat3(activeRotXRad(-(fw.epsaRad + nut.dEpsRad)), npb);
}

/**
 * Computes the Equation of the Equinoxes (`GAST - GMST`) using IAU 2000B nutation
 * and the leading IAU 2000 complementary terms.
 */
export function equationOfEquinoxesIau2000B(jdTt: number): EquationOfEquinoxesResult {
  assertFiniteNumber(jdTt, "jdTt");
  const t = (jdTt - J2000_JD) / DAYS_PER_JULIAN_CENTURY;
  const nut = nutationIau2000B(jdTt);
  const epsaDeg = meanObliquityIau2006Deg(jdTt);
  const epsaRad = (epsaDeg * Math.PI) / 180;
  const { f, d, om } = delaunayArgumentsRad(t);

  let ctArcsec = 0;
  for (const term of EQEQ_COMPLEMENTARY_TERMS) {
    const arg = term[0] * f + term[1] * d + term[2] * om;
    ctArcsec += (term[3] + term[4] * t) * Math.sin(arg);
  }

  const eqEqRad = nut.dPsiRad * Math.cos(epsaRad) + ctArcsec * ARCSEC_TO_RAD;

  return {
    equationOfEquinoxesRad: eqEqRad,
    equationOfEquinoxesDeg: radToDeg(eqEqRad),
    equationOfEquinoxesArcsec: eqEqRad * RAD_TO_ARCSEC,
    dPsiRad: nut.dPsiRad,
    meanObliquityDeg: epsaDeg,
  };
}

/**
 * Computes Greenwich Apparent Sidereal Time (GAST) in degrees `[0, 360)` under the
 * IAU 2006 / IAU 2000B standard.
 */
export function gastIau2006Deg(jdUt1: number, jdTt?: number): number {
  assertFiniteNumber(jdUt1, "jdUt1");
  const effectiveJdTt = jdTt ?? jdUt1;
  assertFiniteNumber(effectiveJdTt, "jdTt");
  const gmstDeg = gmstIau2006Deg(jdUt1, effectiveJdTt);
  const eqEq = equationOfEquinoxesIau2000B(effectiveJdTt);
  return normalizeDegrees(gmstDeg + eqEq.equationOfEquinoxesDeg);
}

/**
 * Applies special-relativistic stellar aberration to an ICRF direction vector given
 * the observer's barycentric velocity vector in km/s (USNO Circular 179 eq. 3.25).
 */
export function applyAnnualAberration(
  unitDirIcrf: Vec3,
  observerBaryVelocityKmPerSec: Vec3,
): Vec3 {
  assertFiniteVec3(unitDirIcrf, "unitDirIcrf");
  assertFiniteVec3(observerBaryVelocityKmPerSec, "observerBaryVelocityKmPerSec");

  const p = normalize3(unitDirIcrf);
  const bx = observerBaryVelocityKmPerSec[0] / SPEED_OF_LIGHT_KM_PER_SEC;
  const by = observerBaryVelocityKmPerSec[1] / SPEED_OF_LIGHT_KM_PER_SEC;
  const bz = observerBaryVelocityKmPerSec[2] / SPEED_OF_LIGHT_KM_PER_SEC;
  const betaSq = bx * bx + by * by + bz * bz;

  if (betaSq >= 1) {
    throw new RangeError(
      `Observer speed must be strictly less than the speed of light (beta^2 = ${betaSq}).`,
    );
  }
  if (betaSq === 0) {
    return p;
  }

  const invGamma = Math.sqrt(1 - betaSq);
  const pDotBeta = p[0] * bx + p[1] * by + p[2] * bz;
  const w = 1 + pDotBeta / (1 + invGamma);
  const denom = 1 + pDotBeta;

  return normalize3([
    (invGamma * p[0] + w * bx) / denom,
    (invGamma * p[1] + w * by) / denom,
    (invGamma * p[2] + w * bz) / denom,
  ]);
}

/**
 * Applies weak-field general-relativistic (PPN gamma = 1) solar gravitational light
 * deflection to an ICRF observer-to-target direction vector (Klioner 2003; USNO Circular 179
 * eq. 3.21).
 *
 * - `targetDir`: observer-to-target unit vector in ICRF.
 * - `sunDir`: observer-to-Sun unit vector in ICRF.
 * - `sunDistAu`: observer-to-Sun distance in AU (must be > 0).
 * - `options.targetHeliocentricDir`: optional Sun-to-target unit vector for finite-distance
 *   Solar System bodies (omitted for stars at infinity).
 */
export function applyGravitationalDeflection(
  targetDir: Vec3,
  sunDir: Vec3,
  sunDistAu: number,
  options?: GravitationalDeflectionOptions,
): Vec3 {
  assertFiniteVec3(targetDir, "targetDir");
  assertFiniteVec3(sunDir, "sunDir");
  assertFiniteNumber(sunDistAu, "sunDistAu");
  if (sunDistAu <= 0) {
    throw new RangeError(`sunDistAu must be strictly positive, received ${sunDistAu}.`);
  }

  const u = normalize3(targetDir);
  const s = normalize3(sunDir);
  // e = unit vector from Sun to observer = -sunDir
  const e: Vec3 = [-s[0], -s[1], -s[2]];
  const q =
    options?.targetHeliocentricDir !== undefined
      ? (assertFiniteVec3(options.targetHeliocentricDir, "targetHeliocentricDir"),
        normalize3(options.targetHeliocentricDir))
      : u;

  const threshold = options?.solarDiskThreshold ?? 1e-10;
  const qDotE = dot3(q, e);
  const denom = 1 + qDotE;
  if (denom <= threshold) {
    return u;
  }

  const uDotQ = dot3(u, q);
  const uDotE = dot3(u, e);
  const factor = SUN_SCHWARZSCHILD_RADIUS_AU / (sunDistAu * denom);

  const dx = factor * (uDotQ * e[0] - uDotE * q[0]);
  const dy = factor * (uDotQ * e[1] - uDotE * q[1]);
  const dz = factor * (uDotQ * e[2] - uDotE * q[2]);

  return normalize3([u[0] + dx, u[1] + dy, u[2] + dz]);
}

/**
 * Validates a WGS-84 observer site and returns an error string if invalid, or `null` if valid.
 */
export function validateObserverSite(observer: ObserverSite): string | null {
  if (!Number.isFinite(observer.latitudeDeg) || observer.latitudeDeg < -90 || observer.latitudeDeg > 90) {
    return `Observer latitudeDeg must be in [-90, 90], received ${String(observer.latitudeDeg)}.`;
  }
  if (!Number.isFinite(observer.longitudeDeg) || observer.longitudeDeg < -180 || observer.longitudeDeg > 180) {
    return `Observer longitudeDeg must be in [-180, 180], received ${String(observer.longitudeDeg)}.`;
  }
  const elev = observer.elevationMeters ?? 0;
  if (!Number.isFinite(elev) || elev < -6_356_752 || elev > 100_000_000) {
    return `Observer elevationMeters must be finite and above Earth's center, received ${String(elev)}.`;
  }
  return null;
}

/**
 * Computes the geocentric position (km) and Earth-rotation velocity (km/s) of a WGS-84
 * surface observer rotated into the ICRF frame at `(jdUt1, jdTt)`.
 */
export function topocentricObserverState(
  observer: ObserverSite,
  jdUt1: number,
  jdTt: number,
): TopocentricObserverState {
  const err = validateObserverSite(observer);
  if (err !== null) {
    throw new RangeError(err);
  }
  assertFiniteNumber(jdUt1, "jdUt1");
  assertFiniteNumber(jdTt, "jdTt");

  const latRad = (observer.latitudeDeg * Math.PI) / 180;
  const lonRad = (observer.longitudeDeg * Math.PI) / 180;
  const elevKm = (observer.elevationMeters ?? 0) / 1_000;

  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const primeVerticalKm = WGS84_A_KM / Math.sqrt(1 - WGS84_ECCENTRICITY_SQ * sinLat * sinLat);
  const dxyKm = (primeVerticalKm + elevKm) * cosLat;
  const dzKm = (primeVerticalKm * (1 - WGS84_ECCENTRICITY_SQ) + elevKm) * sinLat;

  const positionItrfKm: Vec3 = [dxyKm * Math.cos(lonRad), dxyKm * Math.sin(lonRad), dzKm];

  const gastDeg = gastIau2006Deg(jdUt1, jdTt);
  const gastRad = (gastDeg * Math.PI) / 180;
  const lstDeg = localSiderealTimeDeg(gastDeg, observer.longitudeDeg);

  // Rotate Earth-fixed ITRF vector into True Equator and Equinox of Date (TETE) by +GAST.
  const rotItrfToTete = activeRotZRad(gastRad);
  const posTeteKm = multiplyMat3Vec3(rotItrfToTete, positionItrfKm);

  // Instantaneous velocity due to Earth rotation in TETE: omega x r_tete.
  const velTeteKmPerSec: Vec3 = [
    -EARTH_ROTATION_RAD_PER_SEC * posTeteKm[1],
    EARTH_ROTATION_RAD_PER_SEC * posTeteKm[0],
    0,
  ];

  // Rotate from True Equator and Equinox of Date back to ICRF via transpose(NPB).
  const teteToIcrf = transposeMat3(icrfToTrueOfDateMatrix(jdTt));
  const positionKm = multiplyMat3Vec3(teteToIcrf, posTeteKm);
  const velocityKmPerSec = multiplyMat3Vec3(teteToIcrf, velTeteKmPerSec);

  // Sanity guard against any non-finite intermediate.
  if (!Number.isFinite(norm3(positionKm)) || !Number.isFinite(norm3(velocityKmPerSec))) {
    throw new RangeError("Topocentric observer state produced non-finite coordinates.");
  }

  return {
    positionKm,
    velocityKmPerSec,
    positionItrfKm,
    gastDeg,
    localSiderealTimeDeg: lstDeg,
  };
}
