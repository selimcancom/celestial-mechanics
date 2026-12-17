import { angularSeparationDeg, norm3 } from "@selimcan/sky-geometry";
import { describe, expect, it } from "vitest";
import {
  AU_KM,
  SECONDS_PER_DAY,
  SPEED_OF_LIGHT_KM_PER_SEC,
  apparentPosition,
  createAnalyticEphemerisProvider,
  createSpkEphemerisProvider,
  observeBody,
  searchPassages,
  stateVector,
  type ReferenceFrame,
} from "../src/index.js";
import { buildSyntheticSpkArchive } from "./synthetic-spk.js";

describe("stateVector, observeBody, apparentPosition, and searchPassages", () => {
  const analytic = createAnalyticEphemerisProvider();

  it("computes stateVector across all 5 reference frames while preserving Euclidean vector norms", async () => {
    const frames: readonly ReferenceFrame[] = [
      "icrf",
      "mean_equator_of_date",
      "true_equator_of_date",
      "mean_ecliptic_of_date",
      "true_ecliptic_of_date",
    ];
    const results = [];
    for (const frame of frames) {
      const res = await stateVector({
        target: "mars",
        center: "earth",
        epoch: "2025-01-01T00:00:00Z",
        frame,
        provider: analytic,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        results.push(res);
        expect(res.distanceAu).toBeCloseTo(res.distanceKm / AU_KM, 12);
        expect(res.lightTimeSeconds).toBeCloseTo(
          res.distanceKm / SPEED_OF_LIGHT_KM_PER_SEC,
          10,
        );
        expect(norm3(res.positionAu)).toBeCloseTo(res.distanceAu, 12);
        expect(norm3(res.velocityAuPerDay)).toBeCloseTo(
          (norm3(res.velocityKmPerSec) * SECONDS_PER_DAY) / AU_KM,
          12,
        );
      }
    }

    const baseDist = results[0]!.distanceKm;
    const baseSpeed = norm3(results[0]!.velocityKmPerSec);
    for (const r of results) {
      expect(r.distanceKm).toBeCloseTo(baseDist, 6);
      expect(norm3(r.velocityKmPerSec)).toBeCloseTo(baseSpeed, 9);
    }

    // Topocentric stateVector on Earth shifts Moon position by ~Earth radius (~6378 km)
    const geoMoon = await stateVector({
      target: "moon",
      center: "earth",
      epoch: "2025-06-21T09:00:00Z",
      provider: analytic,
    });
    const topoMoon = await stateVector({
      target: "moon",
      center: "earth",
      epoch: "2025-06-21T09:00:00Z",
      provider: analytic,
      observer: { latitudeDeg: 38.4237, longitudeDeg: 27.1428, elevationMeters: 0 },
    });
    expect(geoMoon.ok && topoMoon.ok).toBe(true);
    if (geoMoon.ok && topoMoon.ok) {
      const shiftKm = norm3([
        topoMoon.positionKm[0] - geoMoon.positionKm[0],
        topoMoon.positionKm[1] - geoMoon.positionKm[1],
        topoMoon.positionKm[2] - geoMoon.positionKm[2],
      ]);
      expect(shiftKm).toBeGreaterThan(6350);
      expect(shiftKm).toBeLessThan(6390);
      expect(topoMoon.metadata.topocentric).toBe(true);
    }
  });

  it("cleanly separates geometric, astrometric, and apparent reductions and toggles deflection/aberration", async () => {
    const epoch = { scale: "TT" as const, jd: 2_460_676.5 }; // 2025-Jan-01 00:00 TT
    const geo = await observeBody({
      target: "jupiter",
      epoch,
      provider: analytic,
      origin: "geocentric",
      corrections: "geometric",
    });
    const astro = await observeBody({
      target: "jupiter",
      epoch,
      provider: analytic,
      origin: "geocentric",
      corrections: "astrometric",
    });
    const app = await apparentPosition({
      target: "jupiter",
      epoch,
      provider: analytic,
      origin: "geocentric",
    });
    const appNoAb = await observeBody({
      target: "jupiter",
      epoch,
      provider: analytic,
      origin: "geocentric",
      corrections: "apparent",
      applyAberration: false,
      applyLightDeflection: false,
    });

    expect(geo.ok && astro.ok && app.ok && appNoAb.ok).toBe(true);
    if (!geo.ok || !astro.ok || !app.ok || !appNoAb.ok) {
      return;
    }

    expect(geo.frame).toBe("icrf");
    expect(astro.frame).toBe("icrf");
    expect(app.frame).toBe("true_equator_of_date");
    expect(geo.metadata.lightTimeIterations).toBe(0);
    expect(astro.metadata.lightTimeIterations).toBeGreaterThanOrEqual(2);
    expect(app.metadata.aberrationApplied).toBe(true);
    expect(app.metadata.lightDeflectionApplied).toBe(true);
    expect(appNoAb.metadata.aberrationApplied).toBe(false);
    expect(appNoAb.metadata.lightDeflectionApplied).toBe(false);

    // Light-time delay for Jupiter at ~4.19 AU is ~2091 s (~34.9 min), shifting Jupiter by ~12" along orbit
    expect(astro.lightTimeSeconds).toBeGreaterThan(2000);
    expect(astro.lightTimeSeconds).toBeLessThan(2200);
    const geoVsAstroArcsec =
      angularSeparationDeg(
        { raDeg: geo.raDeg, decDeg: geo.decDeg },
        { raDeg: astro.raDeg, decDeg: astro.decDeg },
      ) * 3600;
    expect(geoVsAstroArcsec).toBeGreaterThan(5);
    expect(geoVsAstroArcsec).toBeLessThan(25);

    // Aberration shifts apparent position by ~15" to 21"
    const appVsNoAbArcsec =
      angularSeparationDeg(
        { raDeg: app.raDeg, decDeg: app.decDeg },
        { raDeg: appNoAb.raDeg, decDeg: appNoAb.decDeg },
      ) * 3600;
    expect(appVsNoAbArcsec).toBeGreaterThan(10);
    expect(appVsNoAbArcsec).toBeLessThan(25);

    // Precession from J2000 to 2025 shifts RA by ~0.35 deg (~1300")
    const astroVsAppArcsec =
      angularSeparationDeg(
        { raDeg: astro.raDeg, decDeg: astro.decDeg },
        { raDeg: app.raDeg, decDeg: app.decDeg },
      ) * 3600;
    expect(astroVsAppArcsec).toBeGreaterThan(1000);

    // Elongation & phase angle are populated for planets, null for Sun & heliocentric origin
    expect(app.elongationDeg).not.toBeNull();
    expect(app.phaseAngleDeg).not.toBeNull();
    expect(app.illuminatedFraction).not.toBeNull();

    const sunObs = await apparentPosition({ target: "sun", epoch, provider: analytic });
    expect(sunObs.ok).toBe(true);
    if (sunObs.ok) {
      expect(sunObs.elongationDeg).toBeNull();
      expect(sunObs.phaseAngleDeg).toBeNull();
      expect(sunObs.illuminatedFraction).toBeNull();
    }

    const helioMars = await observeBody({
      target: "mars",
      epoch,
      provider: analytic,
      origin: "heliocentric",
      corrections: "apparent",
    });
    expect(helioMars.ok).toBe(true);
    if (helioMars.ok) {
      expect(helioMars.centerId).toBe(10);
      expect(helioMars.elongationDeg).toBeNull();
    }

    const baryEarth = await observeBody({
      target: "earth",
      epoch,
      provider: analytic,
      origin: "barycentric",
      corrections: "astrometric",
    });
    expect(baryEarth.ok).toBe(true);
    if (baryEarth.ok) {
      expect(baryEarth.centerId).toBe(0);
    }
  });

  it("reproduces realistic lunar topocentric parallax (~0.5 to 1.0 deg) and horizontal coordinates", async () => {
    const epoch = "2025-06-21T09:00:00Z";
    const geoMoon = await apparentPosition({
      target: "moon",
      epoch,
      provider: analytic,
      origin: "geocentric",
    });
    const topoMoon = await apparentPosition({
      target: "moon",
      epoch,
      provider: analytic,
      observer: { latitudeDeg: 38.4237, longitudeDeg: 27.1428, elevationMeters: 0 },
    });

    expect(geoMoon.ok && topoMoon.ok).toBe(true);
    if (!geoMoon.ok || !topoMoon.ok) {
      return;
    }

    // Moon horizontal parallax is ~0.95 deg; at ~47 deg elevation topocentric shift is ~0.65 deg!
    const parallaxDeg = angularSeparationDeg(
      { raDeg: geoMoon.raDeg, decDeg: geoMoon.decDeg },
      { raDeg: topoMoon.raDeg, decDeg: topoMoon.decDeg },
    );
    expect(parallaxDeg).toBeGreaterThan(0.5);
    expect(parallaxDeg).toBeLessThan(1.0);

    // Geocentric has null horizontal fields; topocentric populates all horizontal fields
    expect(geoMoon.altitudeDeg).toBeNull();
    expect(geoMoon.azimuthDeg).toBeNull();
    expect(topoMoon.altitudeDeg).not.toBeNull();
    expect(topoMoon.apparentAltitudeDeg).not.toBeNull();
    expect(topoMoon.refractionDeg).not.toBeNull();
    expect(topoMoon.azimuthDeg).not.toBeNull();
    expect(topoMoon.localSiderealTimeDeg).not.toBeNull();
    expect(topoMoon.apparentAltitudeDeg!).toBeCloseTo(47.05, 1);
    expect(topoMoon.azimuthDeg!).toBeCloseTo(249.81, 1);
  });

  it("finds vernal equinox, Mars retrograde triple crossing, RA wrap-around, and Moon elongation via searchPassages", async () => {
    // 1. Solar Vernal Equinox 2025 (eclipticLonDeg = 0, true date ~2025-03-20T09:01Z)
    const equinox = await searchPassages({
      target: "sun",
      quantity: "eclipticLonDeg",
      targetValueDeg: 0,
      startEpoch: "2025-03-18T00:00:00Z",
      endEpoch: "2025-03-22T00:00:00Z",
      provider: analytic,
      stepDays: 0.5,
      toleranceSeconds: 0.1,
    });
    expect(equinox.ok).toBe(true);
    if (equinox.ok) {
      expect(equinox.passages.length).toBe(1);
      const p = equinox.passages[0]!;
      expect(p.direction).toBe("increasing");
      expect(Math.abs(p.residualDeg)).toBeLessThan(1e-4);
      // Standish Keplerian EMB omits ~10-15" planetary perturbations (~4-6 min on equinox timing)
      expect(p.epochUtcIso).toMatch(/^2025-03-20T0[89]:/);
      const equinoxMs = Date.parse(p.epochUtcIso!);
      const trueEquinoxMs = Date.parse("2025-03-20T09:01:25Z");
      expect(Math.abs(equinoxMs - trueEquinoxMs)).toBeLessThan(10 * 60 * 1000);
    }

    // 2. Mars 2024-2025 retrograde loop across ecliptic longitude 120 deg -> THREE crossings!
    // Prograde (Nov 2024), Retrograde (Jan 2025), Prograde (Apr 2025)
    const marsRetro = await searchPassages({
      target: "mars",
      quantity: "eclipticLonDeg",
      targetValueDeg: 120,
      startEpoch: "2024-10-01T00:00:00Z",
      endEpoch: "2025-06-01T00:00:00Z",
      provider: analytic,
      stepDays: 2,
      toleranceSeconds: 1,
    });
    expect(marsRetro.ok).toBe(true);
    if (marsRetro.ok) {
      expect(marsRetro.passages.length).toBe(3);
      expect(marsRetro.passages.map((p) => p.direction)).toEqual([
        "increasing",
        "decreasing",
        "increasing",
      ]);
      for (const p of marsRetro.passages) {
        expect(Math.abs(p.residualDeg)).toBeLessThan(1e-3);
      }
    }

    // 3. RA wrap-around at 0 deg AND ensure NO antipodal false root at RA=180 deg!
    const moonRa0 = await searchPassages({
      target: "moon",
      quantity: "raDeg",
      targetValueDeg: 0,
      startEpoch: "2025-01-01T00:00:00Z",
      endEpoch: "2025-01-29T00:00:00Z",
      provider: analytic,
      stepDays: 0.5,
      toleranceSeconds: 1,
    });
    expect(moonRa0.ok).toBe(true);
    if (moonRa0.ok) {
      // Sidereal lunar month is 27.32 days -> 1 crossing of RA=0, NOT 2 (antipode RA=180 rejected!)
      expect(moonRa0.passages.length).toBe(1);
      const val = moonRa0.passages[0]!.valueDeg;
      expect(Math.min(val, 360 - val)).toBeLessThan(1e-2);
    }

    // 4. Moon solar elongation 90 deg (First Quarter + Last Quarter -> 2 crossings in 30 days)
    const moonQuad = await searchPassages({
      target: "moon",
      quantity: "elongationDeg",
      targetValueDeg: 90,
      startEpoch: "2025-01-01T00:00:00Z",
      endEpoch: "2025-01-31T00:00:00Z",
      provider: analytic,
      stepDays: 0.5,
      toleranceSeconds: 1,
      maxPassages: 2,
    });
    expect(moonQuad.ok).toBe(true);
    if (moonQuad.ok) {
      expect(moonQuad.passages.length).toBe(2);
      expect(moonQuad.passages.map((p) => p.direction)).toEqual(["increasing", "decreasing"]);
    }
  });

  it("handles minimal SPK archive without SSB (0) gracefully with warning", async () => {
    const moonOnlyArchive = await buildSyntheticSpkArchive("MOON_ONLY", [
      {
        name: "MOON_WRT_EARTH",
        targetId: 301,
        centerId: 399,
        startEpochTdbSeconds: -86_400,
        endEpochTdbSeconds: 86_400,
        midPositionKm: [384_400, 0, 0],
        velocityKmPerSec: [0, 1.02, 0],
      },
    ]);
    const moonOnlyProvider = createSpkEphemerisProvider(moonOnlyArchive);
    const res = await observeBody({
      target: "moon",
      epoch: { jdTdb: 2_451_545.0 },
      provider: moonOnlyProvider,
      origin: "geocentric",
      corrections: "astrometric",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.metadata.warnings.some((w) => w.includes("Barycenter"))).toBe(true);
      expect(res.elongationDeg).toBeNull();
    }
  });

  it("returns structured errors for all invalid inputs, non-convergence, and unsupported models", async () => {
    const epoch = "2025-01-01T00:00:00Z";

    // same_target_and_center
    const sameSv = await stateVector({ target: "earth", center: "earth", epoch, provider: analytic });
    expect(!sameSv.ok && sameSv.code === "same_target_and_center").toBe(true);

    const sameObs = await observeBody({
      target: "earth",
      epoch,
      provider: analytic,
      origin: "geocentric",
    });
    expect(!sameObs.ok && sameObs.code === "same_target_and_center").toBe(true);

    // unknown_body
    const unk = await stateVector({ target: "2099 ZZ999", center: "earth", epoch, provider: analytic });
    expect(!unk.ok && unk.code === "unknown_body").toBe(true);

    // unsupported_model (bad frame, non-Earth topocentric, bad origin, bad corrections, bad passage quantity)
    const badFrame = await stateVector({
      target: "mars",
      center: "earth",
      epoch,
      frame: "b1950" as ReferenceFrame,
      provider: analytic,
    });
    expect(!badFrame.ok && badFrame.code === "unsupported_model").toBe(true);

    const marsTopo = await stateVector({
      target: "sun",
      center: "mars",
      epoch,
      observer: { latitudeDeg: 0, longitudeDeg: 0 },
      provider: analytic,
    });
    expect(!marsTopo.ok && marsTopo.code === "unsupported_model").toBe(true);

    const badOrigin = await observeBody({
      target: "mars",
      epoch,
      provider: analytic,
      origin: "selenocentric" as "geocentric",
    });
    expect(!badOrigin.ok && badOrigin.code === "unsupported_model").toBe(true);

    const badCorr = await observeBody({
      target: "mars",
      epoch,
      provider: analytic,
      corrections: "magic" as "apparent",
    });
    expect(!badCorr.ok && badCorr.code === "unsupported_model").toBe(true);

    const badQty = await searchPassages({
      target: "sun",
      quantity: "altitudeDeg" as "raDeg",
      targetValueDeg: 0,
      startEpoch: "2025-01-01T00:00:00Z",
      endEpoch: "2025-01-02T00:00:00Z",
      provider: analytic,
    });
    expect(!badQty.ok && badQty.code === "unsupported_model").toBe(true);

    // invalid_input (missing observer for topocentric, observer for geocentric, bad epoch, end <= start, elongation > 180, Sun elongation)
    const missingObs = await observeBody({
      target: "moon",
      epoch,
      provider: analytic,
      origin: "topocentric",
    });
    expect(!missingObs.ok && missingObs.code === "invalid_input").toBe(true);

    const extraObs = await observeBody({
      target: "moon",
      epoch,
      provider: analytic,
      origin: "geocentric",
      observer: { latitudeDeg: 0, longitudeDeg: 0 },
    });
    expect(!extraObs.ok && extraObs.code === "invalid_input").toBe(true);

    const badEpoch = await stateVector({
      target: "mars",
      center: "earth",
      epoch: "not-a-date",
      provider: analytic,
    });
    expect(!badEpoch.ok && badEpoch.code === "invalid_input").toBe(true);

    const badSpan = await searchPassages({
      target: "sun",
      quantity: "eclipticLonDeg",
      targetValueDeg: 0,
      startEpoch: "2025-03-22T00:00:00Z",
      endEpoch: "2025-03-18T00:00:00Z",
      provider: analytic,
    });
    expect(!badSpan.ok && badSpan.code === "invalid_input").toBe(true);

    const badElongTarget = await searchPassages({
      target: "moon",
      quantity: "elongationDeg",
      targetValueDeg: 200,
      startEpoch: "2025-01-01T00:00:00Z",
      endEpoch: "2025-01-10T00:00:00Z",
      provider: analytic,
    });
    expect(!badElongTarget.ok && badElongTarget.code === "invalid_input").toBe(true);

    const sunElong = await searchPassages({
      target: "sun",
      quantity: "elongationDeg",
      targetValueDeg: 45,
      startEpoch: "2025-01-01T00:00:00Z",
      endEpoch: "2025-01-05T00:00:00Z",
      provider: analytic,
    });
    expect(!sunElong.ok && sunElong.code === "invalid_input").toBe(true);

    // non_convergence: light-time with maxLightTimeIterations=1 on Jupiter
    const ltFail = await observeBody({
      target: "jupiter",
      epoch,
      provider: analytic,
      corrections: "astrometric",
      maxLightTimeIterations: 1,
      lightTimeToleranceSeconds: 1e-12,
    });
    expect(!ltFail.ok && ltFail.code === "non_convergence").toBe(true);

    // non_convergence: searchPassages exceeding maxSteps budget
    const stepBudgetFail = await searchPassages({
      target: "sun",
      quantity: "eclipticLonDeg",
      targetValueDeg: 0,
      startEpoch: "2025-01-01T00:00:00Z",
      endEpoch: "2025-12-31T00:00:00Z",
      provider: analytic,
      stepDays: 0.1,
      maxSteps: 100,
    });
    expect(!stepBudgetFail.ok && stepBudgetFail.code === "non_convergence").toBe(true);

    // non_convergence: Brent solver exhausted in 1 iteration
    const brentFail = await searchPassages({
      target: "sun",
      quantity: "eclipticLonDeg",
      targetValueDeg: 0,
      startEpoch: "2025-03-19T00:00:00Z",
      endEpoch: "2025-03-21T00:00:00Z",
      provider: analytic,
      stepDays: 2,
      maxBrentIterations: 1,
      toleranceSeconds: 1e-6,
    });
    expect(!brentFail.ok && brentFail.code === "non_convergence").toBe(true);
  });

  it("satisfies randomized property invariants (antisymmetry, finiteness, range bounds)", async () => {
    let seed = 98_765;
    const nextRand = (): number => {
      seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
      return seed / 4_294_967_296;
    };

    const bodies = [10, 199, 299, 301, 399, 499, 599, 699, 799, 899];
    for (let trial = 0; trial < 40; trial += 1) {
      const jdTdb = 2_451_545.0 + (nextRand() - 0.5) * 36_525; // 1950 to 2050
      const iA = Math.floor(nextRand() * bodies.length);
      const iB = (iA + 1 + Math.floor(nextRand() * (bodies.length - 1))) % bodies.length;
      const a = bodies[iA]!;
      const b = bodies[iB]!;

      const ab = await stateVector({ target: a, center: b, epoch: { jdTdb }, provider: analytic });
      const ba = await stateVector({ target: b, center: a, epoch: { jdTdb }, provider: analytic });
      expect(ab.ok && ba.ok).toBe(true);
      if (ab.ok && ba.ok) {
        expect(ab.positionKm[0]).toBeCloseTo(-ba.positionKm[0], 6);
        expect(ab.positionKm[1]).toBeCloseTo(-ba.positionKm[1], 6);
        expect(ab.positionKm[2]).toBeCloseTo(-ba.positionKm[2], 6);
        expect(ab.distanceKm).toBeCloseTo(ba.distanceKm, 6);
        expect(Number.isFinite(ab.lightTimeSeconds)).toBe(true);
        expect(ab.lightTimeSeconds).toBeGreaterThan(0);
      }
    }
  });
});
