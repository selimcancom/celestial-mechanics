import {
  angularSeparationDeg,
  cartesianToSpherical,
  multiplyMat3,
  norm3,
  transposeMat3,
  type Mat3,
  type Vec3,
} from "@selimcan/sky-geometry";
import { describe, expect, it } from "vitest";
import {
  AU_KM,
  IAU2000B_NUTATION_TERMS,
  J2000_JD,
  RAD_TO_ARCSEC,
  SPEED_OF_LIGHT_KM_PER_SEC,
  SUN_RADIUS_KM,
  applyAnnualAberration,
  applyGravitationalDeflection,
  equationOfEquinoxesIau2000B,
  frameBiasMatrixIau2006,
  gastIau2006Deg,
  icrfToMeanEclipticOfDateMatrix,
  icrfToMeanOfDateMatrix,
  icrfToTrueEclipticOfDateMatrix,
  icrfToTrueOfDateMatrix,
  nutationIau2000B,
  nutationMatrixIau2000B,
  precessionMatrixIau2006,
  topocentricObserverState,
} from "../src/index.js";

function det3(m: Mat3): number {
  return (
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[1] * (m[3] * m[8] - m[5] * m[6]) +
    m[2] * (m[3] * m[7] - m[4] * m[6])
  );
}

function maxDiffFromIdentity(m: Mat3): number {
  const id: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let max = 0;
  for (let i = 0; i < 9; i += 1) {
    max = Math.max(max, Math.abs(m[i]! - id[i]!));
  }
  return max;
}

function maxMatDiff(a: Mat3, b: Mat3): number {
  let max = 0;
  for (let i = 0; i < 9; i += 1) {
    max = Math.max(max, Math.abs(a[i]! - b[i]!));
  }
  return max;
}

describe("IAU 2006 / IAU 2000B reference frames and relativistic reductions", () => {
  it("produces proper orthogonal rotation matrices (M^T M = I, det = +1) across multi-century epochs", () => {
    // Deterministic pseudo-random epochs across 1600 to 2400 CE
    let seed = 42_025;
    const nextRand = (): number => {
      seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
      return seed / 4_294_967_296;
    };

    const bias = frameBiasMatrixIau2006();
    expect(Math.abs(det3(bias) - 1)).toBeLessThan(1e-14);
    expect(maxDiffFromIdentity(multiplyMat3(transposeMat3(bias), bias))).toBeLessThan(1e-14);

    // Pure precession at J2000.0 is strictly the identity matrix
    const p0 = precessionMatrixIau2006(J2000_JD);
    expect(maxDiffFromIdentity(p0)).toBeLessThan(1e-14);

    for (let i = 0; i < 60; i += 1) {
      const jdTt = J2000_JD + (nextRand() - 0.5) * 800 * 365.25;
      const p = precessionMatrixIau2006(jdTt);
      const n = nutationMatrixIau2000B(jdTt);
      const pb = icrfToMeanOfDateMatrix(jdTt);
      const npb = icrfToTrueOfDateMatrix(jdTt);
      const meanEcl = icrfToMeanEclipticOfDateMatrix(jdTt);
      const trueEcl = icrfToTrueEclipticOfDateMatrix(jdTt);

      for (const m of [p, n, pb, npb, meanEcl, trueEcl]) {
        expect(Math.abs(det3(m) - 1)).toBeLessThan(1e-13);
        expect(maxDiffFromIdentity(multiplyMat3(transposeMat3(m), m))).toBeLessThan(1e-13);
      }

      // Algebraic consistency: PB = P * B and NPB = N * PB
      expect(maxMatDiff(pb, multiplyMat3(p, bias))).toBeLessThan(1e-13);
      expect(maxMatDiff(npb, multiplyMat3(n, pb))).toBeLessThan(1e-13);
    }
  });

  it("evaluates the full 77-term IAU 2000B nutation series and equation of equinoxes", () => {
    expect(IAU2000B_NUTATION_TERMS.length).toBe(77);

    // Sample over an 18.6-year lunar nodal cycle (2000 to 2020) and verify physical bounds
    let minPsi = Infinity;
    let maxPsi = -Infinity;
    let minEps = Infinity;
    let maxEps = -Infinity;
    for (let day = 0; day <= 6800; day += 50) {
      const jdTt = J2000_JD + day;
      const nut = nutationIau2000B(jdTt);
      minPsi = Math.min(minPsi, nut.dPsiArcsec);
      maxPsi = Math.max(maxPsi, nut.dPsiArcsec);
      minEps = Math.min(minEps, nut.dEpsArcsec);
      maxEps = Math.max(maxEps, nut.dEpsArcsec);

      const eqEq = equationOfEquinoxesIau2000B(jdTt);
      expect(Math.abs(eqEq.equationOfEquinoxesArcsec)).toBeLessThan(20);
      const gast = gastIau2006Deg(jdTt, jdTt);
      expect(gast).toBeGreaterThanOrEqual(0);
      expect(gast).toBeLessThan(360);
    }

    // Classic 18.6-year nodal nutation amplitude: ~17.2" in longitude, ~9.2" in obliquity
    expect(maxPsi).toBeGreaterThan(15);
    expect(minPsi).toBeLessThan(-15);
    expect(maxEps).toBeGreaterThan(8.5);
    expect(minEps).toBeLessThan(-8.5);

    // Verify default jdTt parameter on gastIau2006Deg
    expect(gastIau2006Deg(J2000_JD)).toBeCloseTo(gastIau2006Deg(J2000_JD, J2000_JD), 12);
  });

  it("applies special-relativistic annual aberration accurately", () => {
    // Zero velocity -> identity
    const u0: Vec3 = [0, 1, 0];
    const unchanged = applyAnnualAberration(u0, [0, 0, 0]);
    expect(unchanged[0]).toBeCloseTo(0, 15);
    expect(unchanged[1]).toBeCloseTo(1, 15);
    expect(unchanged[2]).toBeCloseTo(0, 15);

    // Earth mean orbital speed ~29.7847 km/s along +X shifts a star at +Y toward +X by ~20.4955"
    const vEarth: Vec3 = [29.7847, 0, 0];
    const shifted = applyAnnualAberration(u0, vEarth);
    expect(norm3(shifted)).toBeCloseTo(1, 14);
    expect(shifted[0]).toBeGreaterThan(0); // Shifted toward apex (+X)

    const sph0 = cartesianToSpherical(u0);
    const sph1 = cartesianToSpherical(shifted);
    const shiftArcsec = angularSeparationDeg(sph0, sph1) * 3600;
    expect(shiftArcsec).toBeCloseTo(20.4955, 2);

    // Guard superluminal velocity and non-finite inputs
    expect(() => applyAnnualAberration(u0, [SPEED_OF_LIGHT_KM_PER_SEC, 0, 0])).toThrow(RangeError);
    expect(() => applyAnnualAberration([Number.NaN, 0, 1], [0, 0, 0])).toThrow(RangeError);
  });

  it("applies general-relativistic solar gravitational light deflection accurately", () => {
    const sunDir: Vec3 = [1, 0, 0];

    // 1. Star grazing solar limb at 1 AU: deflection ~1.7512" AWAY from Sun
    const limbAngleRad = SUN_RADIUS_KM / AU_KM;
    const starAtLimb: Vec3 = [Math.cos(limbAngleRad), Math.sin(limbAngleRad), 0];
    const deflectedLimb = applyGravitationalDeflection(starAtLimb, sunDir, 1.0);
    expect(norm3(deflectedLimb)).toBeCloseTo(1, 14);
    expect(deflectedLimb[1]).toBeGreaterThan(starAtLimb[1]); // Pushed away from Sun
    const limbShiftArcsec =
      (Math.atan2(deflectedLimb[1], deflectedLimb[0]) - limbAngleRad) * RAD_TO_ARCSEC;
    expect(limbShiftArcsec).toBeCloseTo(1.7512, 3);

    // 2. Star at 90 deg elongation at 1 AU: deflection ~4.072 mas (0.004072")
    const star90: Vec3 = [0, 1, 0];
    const deflected90 = applyGravitationalDeflection(star90, sunDir, 1.0);
    const shift90Mas =
      (Math.atan2(deflected90[1], deflected90[0]) - Math.PI / 2) * RAD_TO_ARCSEC * 1000;
    expect(shift90Mas).toBeCloseTo(4.072, 2);

    // 3. Star opposite Sun (180 deg elongation): zero deflection
    const starOpp: Vec3 = [-1, 0, 0];
    const deflectedOpp = applyGravitationalDeflection(starOpp, sunDir, 1.0);
    expect(deflectedOpp[0]).toBeCloseTo(-1, 14);
    expect(Math.abs(deflectedOpp[1])).toBeLessThan(1e-14);

    // 4. Target directly on the Sun: safely clamped with zero NaN
    const onSun = applyGravitationalDeflection(sunDir, sunDir, 1.0);
    expect(onSun[0]).toBeCloseTo(1, 14);
    expect(Number.isFinite(onSun[0])).toBe(true);

    // 5. Finite-distance Moon directly in front of Sun: zero deflection
    const moonInFront = applyGravitationalDeflection(sunDir, sunDir, 1.0, {
      targetHeliocentricDir: [-1, 0, 0], // Sun -> Moon equals Sun -> Earth
    });
    expect(moonInFront[0]).toBeCloseTo(1, 14);

    // Guard invalid distance
    expect(() => applyGravitationalDeflection(star90, sunDir, 0)).toThrow(RangeError);
    expect(() => applyGravitationalDeflection(star90, sunDir, -1)).toThrow(RangeError);
  });

  it("computes WGS-84 topocentric observer position and Earth-rotation velocity in ICRF", () => {
    // Izmir geodetic coordinates matching JPL Horizons header (Dxy = 5003.337 km, Dz = 3942.397 km)
    const izmir = topocentricObserverState(
      { latitudeDeg: 38.4237, longitudeDeg: 27.1428, elevationMeters: 0 },
      2460847.875,
      2460847.8758,
    );
    const dxyKm = Math.hypot(izmir.positionItrfKm[0], izmir.positionItrfKm[1]);
    const dzKm = izmir.positionItrfKm[2];
    expect(dxyKm).toBeCloseTo(5003.33743, 2);
    expect(dzKm).toBeCloseTo(3942.39743, 2);
    expect(norm3(izmir.positionKm)).toBeCloseTo(norm3(izmir.positionItrfKm), 9);

    // Equator at sea level: speed ~0.465101 km/s
    const eq = topocentricObserverState(
      { latitudeDeg: 0, longitudeDeg: 0, elevationMeters: 0 },
      J2000_JD,
      J2000_JD,
    );
    expect(norm3(eq.positionKm)).toBeCloseTo(6378.137, 6);
    expect(norm3(eq.velocityKmPerSec)).toBeCloseTo(0.465101, 5);

    // North pole: zero rotational velocity, polar radius ~6356.752 km
    const pole = topocentricObserverState(
      { latitudeDeg: 90, longitudeDeg: 0, elevationMeters: 0 },
      J2000_JD,
      J2000_JD,
    );
    expect(norm3(pole.positionKm)).toBeCloseTo(6356.7523, 3);
    expect(norm3(pole.velocityKmPerSec)).toBeLessThan(1e-12);

    // Validation errors
    expect(() =>
      topocentricObserverState({ latitudeDeg: 95, longitudeDeg: 0 }, J2000_JD, J2000_JD),
    ).toThrow(RangeError);
    expect(() =>
      topocentricObserverState({ latitudeDeg: 0, longitudeDeg: 185 }, J2000_JD, J2000_JD),
    ).toThrow(RangeError);
    expect(() =>
      topocentricObserverState(
        { latitudeDeg: 0, longitudeDeg: 0, elevationMeters: -7_000_000 },
        J2000_JD,
        J2000_JD,
      ),
    ).toThrow(RangeError);
    expect(() => nutationIau2000B(Number.NaN)).toThrow(RangeError);
  });
});
