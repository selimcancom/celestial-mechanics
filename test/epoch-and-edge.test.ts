import { describe, expect, it } from "vitest";
import {
  J2000_JD,
  createAnalyticEphemerisProvider,
  createCompositeEphemerisProvider,
  createSpkEphemerisProvider,
  observeBody,
  resolveEpoch,
  searchPassages,
  stateVector,
  tdbJdToUtcIso,
  type EphemerisProvider,
} from "../src/index.js";
import { buildSyntheticSpkArchive } from "./synthetic-spk.js";

describe("epoch resolution, provider edge paths, and exhaustive error coverage", () => {
  const analytic = createAnalyticEphemerisProvider();

  it("handles all EpochInput forms, strictCoverage errors, and pre-1972 UTC formatting", () => {
    const fromTt = resolveEpoch({ jdTt: J2000_JD });
    expect(fromTt.ok).toBe(true);
    if (fromTt.ok) {
      expect(fromTt.epoch.jdTt).toBeCloseTo(J2000_JD, 10);
    }

    const fromTdb = resolveEpoch({ jdTdb: J2000_JD });
    expect(fromTdb.ok).toBe(true);

    const fromTimeScale = resolveEpoch({
      scale: "TT",
      dateTime: { year: 2025, month: 1, day: 1 },
    });
    expect(fromTimeScale.ok).toBe(true);

    const invalidShape = resolveEpoch(null as unknown as string);
    expect(!invalidShape.ok && invalidShape.code === "invalid_input").toBe(true);

    const invalidObj = resolveEpoch({} as unknown as string);
    expect(!invalidObj.ok && invalidObj.code === "invalid_input").toBe(true);

    const nonFinite = resolveEpoch({ jdTdb: Number.NaN });
    expect(!nonFinite.ok && nonFinite.code === "invalid_input").toBe(true);

    const strictFuture = resolveEpoch("2099-01-01T00:00:00Z", { strictCoverage: true });
    expect(!strictFuture.ok && strictFuture.code === "out_of_coverage").toBe(true);

    // Pre-1972 UTC cannot be represented without approximation -> tdbJdToUtcIso returns null
    expect(tdbJdToUtcIso(2_415_020.5)).toBeNull();
    expect(tdbJdToUtcIso(2_460_676.5)).toMatch(/^2024-12-31T23:58:50/);
  });

  it("covers analytic and SPK provider edge cases including center fallback and error propagation", async () => {
    // Analytic direct edge checks
    expect((await analytic.getStateIcrf(1.5, 0, 0)).ok).toBe(false);
    expect((await analytic.getStateIcrf(10, 0, Number.NaN)).ok).toBe(false);
    expect((await analytic.getStateIcrf(10, 2_000_001, 0)).ok).toBe(false);

    const selfState = await analytic.getStateIcrf(399, 399, 0);
    expect(selfState.ok && selfState.positionKm[0] === 0).toBe(true);

    // Earth relative to Moon (direct inverse branch in analytic.ts)
    const earthFromMoon = await analytic.getStateIcrf(399, 301, 0);
    const moonFromEarth = await analytic.getStateIcrf(301, 399, 0);
    expect(earthFromMoon.ok && moonFromEarth.ok).toBe(true);
    if (earthFromMoon.ok && moonFromEarth.ok) {
      expect(earthFromMoon.positionKm[0]).toBeCloseTo(-moonFromEarth.positionKm[0], 6);
    }

    // SPK provider validation & center barycenter fallback (599 as center)
    const arch = await buildSyntheticSpkArchive("CENTER_FALLBACK", [
      {
        name: "JUP_BARY_A",
        targetId: 5,
        centerId: 0,
        startEpochTdbSeconds: 0,
        endEpochTdbSeconds: 1000,
        midPositionKm: [7.8e8, 0, 0],
        velocityKmPerSec: [0, 13, 0],
      },
      {
        name: "JUP_BARY_B",
        targetId: 5,
        centerId: 0,
        startEpochTdbSeconds: 500,
        endEpochTdbSeconds: 2000,
        midPositionKm: [7.8e8, 1000, 0],
        velocityKmPerSec: [0, 13, 0],
      },
      {
        name: "SUN_SSB",
        targetId: 10,
        centerId: 0,
        startEpochTdbSeconds: 0,
        endEpochTdbSeconds: 2000,
        midPositionKm: [0, 0, 0],
        velocityKmPerSec: [0, 0, 0],
      },
    ]);
    const spkFallback = createSpkEphemerisProvider(arch, {
      fallbackBarycenterForOuterPlanets: true,
    });
    expect((await spkFallback.getStateIcrf(1.2, 0, 500)).ok).toBe(false);
    expect((await spkFallback.getStateIcrf(5, 0, Number.POSITIVE_INFINITY)).ok).toBe(false);

    // Merged overlapping coverage intervals for body 5 -> [0, 2000]
    expect(spkFallback.getCoverage?.(5)).toEqual([
      { bodyId: 5, intervalsTdbSeconds: [[0, 2000]] },
    ]);

    // Center fallback: Sun relative to Jupiter center (599 -> 5)
    const sunFromJup = await spkFallback.getStateIcrf(10, 599, 1000);
    expect(sunFromJup.ok).toBe(true);
    if (sunFromJup.ok) {
      expect(sunFromJup.metadata.usedBarycenterFallback).toBe(true);
      expect(sunFromJup.metadata.warnings.some((w) => w.includes("599"))).toBe(true);
    }

    // Composite provider error propagation & full coverage aggregation
    const failingProvider: EphemerisProvider = {
      name: "broken",
      model: "broken",
      accuracySummary: "n/a",
      getStateIcrf() {
        return { ok: false, code: "provider_error", message: "simulated I/O failure" };
      },
    };
    const compFail = createCompositeEphemerisProvider([failingProvider, analytic]);
    const compErr = await compFail.getStateIcrf(10, 399, 0);
    expect(!compErr.ok && compErr.code === "provider_error").toBe(true);

    const compAllMiss = createCompositeEphemerisProvider([spkFallback, analytic]);
    const allMiss = await compAllMiss.getStateIcrf(999_999, 0, 0);
    expect(!allMiss.ok && allMiss.code === "out_of_coverage").toBe(true);
    expect((compAllMiss.getCoverage?.() ?? []).length).toBeGreaterThan(10);
  });

  it("covers remaining validation branches in stateVector, observeBody, and searchPassages", async () => {
    const badProvider = null as unknown as EphemerisProvider;
    expect(
      (await stateVector({ target: "mars", center: "earth", epoch: "2025-01-01T00:00:00Z", provider: badProvider }))
        .ok,
    ).toBe(false);
    expect(
      (await observeBody({ target: "mars", epoch: "2025-01-01T00:00:00Z", provider: badProvider }))
        .ok,
    ).toBe(false);
    expect(
      (
        await searchPassages({
          target: "sun",
          quantity: "eclipticLonDeg",
          targetValueDeg: 0,
          startEpoch: "2025-01-01T00:00:00Z",
          endEpoch: "2025-01-02T00:00:00Z",
          provider: badProvider,
        })
      ).ok,
    ).toBe(false);

    // Invalid observer in stateVector and observeBody
    expect(
      (
        await stateVector({
          target: "moon",
          center: "earth",
          epoch: "2025-01-01T00:00:00Z",
          observer: { latitudeDeg: 100, longitudeDeg: 0 },
          provider: analytic,
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await observeBody({
          target: "moon",
          epoch: "2025-01-01T00:00:00Z",
          observer: { latitudeDeg: 0, longitudeDeg: 200 },
          provider: analytic,
        })
      ).ok,
    ).toBe(false);

    // Invalid light-time params
    expect(
      (
        await observeBody({
          target: "mars",
          epoch: "2025-01-01T00:00:00Z",
          provider: analytic,
          maxLightTimeIterations: 0,
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await observeBody({
          target: "mars",
          epoch: "2025-01-01T00:00:00Z",
          provider: analytic,
          lightTimeToleranceSeconds: -1,
        })
      ).ok,
    ).toBe(false);

    // Geometric topocentric observation (exercises topocentric geometric branch + horizon conversion)
    const geoTopo = await observeBody({
      target: "moon",
      epoch: "2025-06-21T09:00:00Z",
      provider: analytic,
      origin: "topocentric",
      corrections: "geometric",
      observer: { latitudeDeg: 38.4237, longitudeDeg: 27.1428, refraction: "none" },
    });
    expect(geoTopo.ok).toBe(true);
    if (geoTopo.ok) {
      expect(geoTopo.refractionDeg).toBe(0);
      expect(geoTopo.altitudeDeg).toBeCloseTo(geoTopo.apparentAltitudeDeg!, 12);
    }

    // searchPassages parameter validation and exact startEpoch hit + out_of_coverage propagation
    const baseSearch = {
      target: "sun",
      quantity: "eclipticLonDeg" as const,
      targetValueDeg: 0,
      startEpoch: "2025-03-19T00:00:00Z",
      endEpoch: "2025-03-21T00:00:00Z",
      provider: analytic,
    };
    expect((await searchPassages({ ...baseSearch, targetValueDeg: Number.NaN })).ok).toBe(false);
    expect((await searchPassages({ ...baseSearch, stepDays: 0 })).ok).toBe(false);
    expect((await searchPassages({ ...baseSearch, toleranceSeconds: 0 })).ok).toBe(false);
    expect((await searchPassages({ ...baseSearch, maxSteps: 0 })).ok).toBe(false);
    expect((await searchPassages({ ...baseSearch, maxBrentIterations: 0 })).ok).toBe(false);
    expect((await searchPassages({ ...baseSearch, maxPassages: 0 })).ok).toBe(false);
    expect(
      (
        await searchPassages({
          ...baseSearch,
          startEpoch: "2050-12-30T00:00:00Z",
          endEpoch: "2051-01-05T00:00:00Z",
        })
      ).ok,
    ).toBe(false);

    // Exact hit at startEpoch (targetValueDeg = exact Sun longitude at startEpoch)
    const startObs = await observeBody({
      target: "sun",
      epoch: "2025-03-20T00:00:00Z",
      provider: analytic,
    });
    expect(startObs.ok && startObs.eclipticLonDeg !== null).toBe(true);
    if (startObs.ok && startObs.eclipticLonDeg !== null) {
      const exactHit = await searchPassages({
        target: "sun",
        quantity: "eclipticLonDeg",
        targetValueDeg: startObs.eclipticLonDeg,
        startEpoch: "2025-03-20T00:00:00Z",
        endEpoch: "2025-03-21T00:00:00Z",
        provider: analytic,
        stepDays: 0.5,
      });
      expect(exactHit.ok).toBe(true);
      if (exactHit.ok) {
        expect(exactHit.passages.length).toBe(1);
        expect(exactHit.passages[0]!.iterations).toBe(0);
      }
    }

    // Provider returning zero displacement vector triggers provider_error
    const zeroProvider: EphemerisProvider = {
      name: "zero",
      model: "zero",
      accuracySummary: "n/a",
      getStateIcrf(targetId, centerId, epochTdbSeconds) {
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
            providerName: "zero",
            model: "zero",
            accuracySummary: "n/a",
            usedBarycenterFallback: false,
            segmentsUsed: [],
            internalNames: [],
            warnings: [],
          },
        };
      },
    };
    const zeroGeo = await observeBody({
      target: "mars",
      epoch: "2025-01-01T00:00:00Z",
      provider: zeroProvider,
      corrections: "geometric",
    });
    expect(!zeroGeo.ok && zeroGeo.code === "provider_error").toBe(true);
    const zeroAstro = await observeBody({
      target: "mars",
      epoch: "2025-01-01T00:00:00Z",
      provider: zeroProvider,
      corrections: "astrometric",
    });
    expect(!zeroAstro.ok && zeroAstro.code === "provider_error").toBe(true);
  });
});
