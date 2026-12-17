import { angularSeparationDeg, norm3 } from "@selimcan/sky-geometry";
import { describe, expect, it } from "vitest";
import {
  createAnalyticEphemerisProvider,
  createCompositeEphemerisProvider,
  createSpkEphemerisProvider,
  observeBody,
  stateVector,
} from "../src/index.js";
import {
  HORIZONS_GEOCENTRIC_OBS_2025,
  HORIZONS_VECTORS_2025,
} from "./horizons-reference.js";
import { buildSyntheticSpkArchive } from "./synthetic-spk.js";

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) {
    return 0;
  }
  return sorted.length % 2 === 1 ? sorted[mid]! : 0.5 * (sorted[mid - 1]! + sorted[mid]!);
}

describe("createSpkEphemerisProvider (synthetic offline SPK archives)", () => {
  it("chains segments across positive/negative directions and multiple archives including asteroids", async () => {
    const t0 = 0;
    const t1 = 86_400 * 10;

    // Planetary archive: EMB (3) -> SSB (0), Earth (399) -> EMB (3), Mars Barycenter (4) -> SSB (0),
    // Mars (499) -> Mars Barycenter (4), Sun (10) -> SSB (0), Jupiter Barycenter (5) -> SSB (0)
    const planetaryArchive = await buildSyntheticSpkArchive("SYNTH_PLANETS", [
      {
        name: "EMB_WRT_SSB",
        targetId: 3,
        centerId: 0,
        startEpochTdbSeconds: t0,
        endEpochTdbSeconds: t1,
        midPositionKm: [1.5e8, 0, 0],
        velocityKmPerSec: [0, 30, 0],
      },
      {
        name: "EARTH_WRT_EMB",
        targetId: 399,
        centerId: 3,
        startEpochTdbSeconds: t0,
        endEpochTdbSeconds: t1,
        midPositionKm: [4_000, 0, 0],
        velocityKmPerSec: [0, 0.01, 0],
      },
      {
        name: "MARS_BARY_WRT_SSB",
        targetId: 4,
        centerId: 0,
        startEpochTdbSeconds: t0,
        endEpochTdbSeconds: t1,
        midPositionKm: [2.2e8, 1e7, 0],
        velocityKmPerSec: [-1, 24, 0],
      },
      {
        name: "MARS_WRT_MARS_BARY",
        targetId: 499,
        centerId: 4,
        startEpochTdbSeconds: t0,
        endEpochTdbSeconds: t1,
        midPositionKm: [10, -5, 2],
        velocityKmPerSec: [0.001, 0, 0],
      },
      {
        name: "JUPITER_BARY_WRT_SSB",
        targetId: 5,
        centerId: 0,
        startEpochTdbSeconds: t0,
        endEpochTdbSeconds: t1,
        midPositionKm: [7.8e8, 0, 0],
        velocityKmPerSec: [0, 13, 0],
      },
      {
        name: "SUN_WRT_SSB",
        targetId: 10,
        centerId: 0,
        startEpochTdbSeconds: t0,
        endEpochTdbSeconds: t1,
        midPositionKm: [-5e5, 0, 0],
        velocityKmPerSec: [0, -0.01, 0],
      },
    ]);

    // Separate small-body archive for 1 Ceres (2000001) and 2024 YR4 (54509621) relative to Sun (10)
    const smallBodyArchive = await buildSyntheticSpkArchive("SYNTH_ASTEROIDS", [
      {
        name: "CERES_WRT_SUN",
        targetId: 2_000_001,
        centerId: 10,
        startEpochTdbSeconds: t0,
        endEpochTdbSeconds: t1,
        midPositionKm: [4.1e8, 5e7, 1e7],
        velocityKmPerSec: [-2, 18, 1],
      },
      {
        name: "2024_YR4_WRT_SUN",
        targetId: 54_509_621,
        centerId: 10,
        startEpochTdbSeconds: t0,
        endEpochTdbSeconds: t1,
        midPositionKm: [1.6e8, 1e6, -5e5],
        velocityKmPerSec: [-5, 28, -2],
      },
    ]);

    const provider = createSpkEphemerisProvider([planetaryArchive, smallBodyArchive]);
    const midJdTdb = 2_451_545.0 + 5; // exact segment midpoint (5 days past J2000)

    // 1. 4-hop chain: 399 -> 3 -> 0 -> 4 -> 499
    const marsState = await stateVector({
      target: "mars",
      center: "earth",
      epoch: { jdTdb: midJdTdb },
      provider,
    });
    expect(marsState.ok).toBe(true);
    if (marsState.ok) {
      // Expected X = (2.2e8 + 10) - (1.5e8 + 4000) = 69,996,010 km
      expect(marsState.positionKm[0]).toBeCloseTo(69_996_010, 6);
      expect(marsState.positionKm[1]).toBeCloseTo(9_999_995, 6);
      expect(marsState.positionKm[2]).toBeCloseTo(2, 6);
      expect(marsState.velocityKmPerSec[0]).toBeCloseTo(-0.999, 6);
      expect(marsState.velocityKmPerSec[1]).toBeCloseTo(-6.01, 6);
      expect(marsState.metadata.segmentsUsed.length).toBe(4);
      expect(marsState.metadata.internalNames).toEqual(["SYNTH_PLANETS"]);
    }

    // 2. Multi-archive chain: "1 Ceres" -> 2000001 via 399 -> 3 -> 0 -> 10 -> 2000001
    const ceresState = await stateVector({
      target: "1 Ceres",
      center: "earth",
      epoch: { jdTdb: midJdTdb },
      provider,
    });
    expect(ceresState.ok).toBe(true);
    if (ceresState.ok) {
      expect(ceresState.targetId).toBe(2_000_001);
      // X = (-5e5 + 4.1e8) - (1.5e8 + 4000) = 259,496,000 km
      expect(ceresState.positionKm[0]).toBeCloseTo(259_496_000, 5);
      expect(ceresState.metadata.segmentsUsed.length).toBe(4);
      expect(ceresState.metadata.internalNames).toEqual(["SYNTH_PLANETS", "SYNTH_ASTEROIDS"]);
    }

    // 3. Provisional designation "2024 YR4" -> 54509621 via registry
    const yr4State = await stateVector({
      target: { provisionalDesignation: "2024 YR4", registry: { "2024 YR4": 54_509_621 } },
      center: "earth",
      epoch: { jdTdb: midJdTdb },
      provider,
    });
    expect(yr4State.ok).toBe(true);
    if (yr4State.ok) {
      expect(yr4State.targetId).toBe(54_509_621);
      expect(yr4State.positionKm[0]).toBeCloseTo(9_496_000, 5);
    }

    // 4. Strict barycenter vs planet center distinction: Jupiter center (599) MUST fail when only barycenter (5) exists!
    const jupStrict = await stateVector({
      target: "jupiter",
      center: "earth",
      epoch: { jdTdb: midJdTdb },
      provider,
    });
    expect(jupStrict.ok).toBe(false);
    if (!jupStrict.ok) {
      expect(jupStrict.code).toBe("out_of_coverage");
      expect(jupStrict.message).toContain("599");
      expect(jupStrict.message).toContain("barycenter 5");
    }

    // Querying "jupiter_barycenter" (5) explicitly succeeds
    const jupBary = await stateVector({
      target: "jupiter_barycenter",
      center: "earth",
      epoch: { jdTdb: midJdTdb },
      provider,
    });
    expect(jupBary.ok).toBe(true);
    if (jupBary.ok) {
      expect(jupBary.targetId).toBe(5);
      expect(jupBary.metadata.usedBarycenterFallback).toBe(false);
    }

    // 5. Explicit opt-in fallbackBarycenterForOuterPlanets: true maps 599 -> 5 with warning
    const providerWithFallback = createSpkEphemerisProvider([planetaryArchive], {
      fallbackBarycenterForOuterPlanets: true,
    });
    const jupOptIn = await stateVector({
      target: "jupiter",
      center: "earth",
      epoch: { jdTdb: midJdTdb },
      provider: providerWithFallback,
    });
    expect(jupOptIn.ok).toBe(true);
    if (jupOptIn.ok) {
      expect(jupOptIn.targetId).toBe(599);
      expect(jupOptIn.metadata.usedBarycenterFallback).toBe(true);
      expect(jupOptIn.metadata.warnings.length).toBeGreaterThan(0);
    }

    // 6. Out of time coverage returns out_of_coverage (NEVER silently falls back to analytic)
    const outOfTime = await stateVector({
      target: "mars",
      center: "earth",
      epoch: { jdTdb: 2_451_545.0 + 30 },
      provider,
    });
    expect(outOfTime.ok).toBe(false);
    if (!outOfTime.ok) {
      expect(outOfTime.code).toBe("out_of_coverage");
    }

    // Coverage inspection
    const covAll = provider.getCoverage?.() ?? [];
    expect(covAll.length).toBeGreaterThanOrEqual(8);
    const covCeres = provider.getCoverage?.(2_000_001) ?? [];
    expect(covCeres).toEqual([{ bodyId: 2_000_001, intervalsTdbSeconds: [[t0, t1]] }]);
    expect(provider.getCoverage?.(999_999)).toEqual([]);
  });

  it("enforces NAIF precedence, rejects unsupported segment types/frames, and never maps Earth 399 to EMB 3", async () => {
    const t0 = 0;
    const t1 = 86_400;

    // Two segments for identical (4, 0) -> later segment must win
    const precedenceArchive = await buildSyntheticSpkArchive("PRECEDENCE", [
      {
        name: "OLD_MARS",
        targetId: 4,
        centerId: 0,
        startEpochTdbSeconds: t0,
        endEpochTdbSeconds: t1,
        midPositionKm: [100, 0, 0],
        velocityKmPerSec: [0, 0, 0],
      },
      {
        name: "NEW_MARS",
        targetId: 4,
        centerId: 0,
        startEpochTdbSeconds: t0,
        endEpochTdbSeconds: t1,
        midPositionKm: [999, 0, 0],
        velocityKmPerSec: [0, 0, 0],
      },
      {
        name: "EMB_ONLY",
        targetId: 3,
        centerId: 0,
        startEpochTdbSeconds: t0,
        endEpochTdbSeconds: t1,
        midPositionKm: [1.5e8, 0, 0],
        velocityKmPerSec: [0, 0, 0],
      },
    ]);

    const provider = createSpkEphemerisProvider(precedenceArchive, {
      fallbackBarycenterForOuterPlanets: true,
    });
    const res = await provider.getStateIcrf(4, 0, 43_200);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.positionKm[0]).toBeCloseTo(999, 9);
    }

    // Even with fallbackBarycenterForOuterPlanets: true, Earth (399) must NEVER silently map to EMB (3)
    const earthRes = await provider.getStateIcrf(399, 0, 43_200);
    expect(earthRes.ok).toBe(false);
    if (!earthRes.ok) {
      expect(earthRes.code).toBe("out_of_coverage");
    }

    // Unsupported segment type (Type 17) and non-J2000 frameId (frameId=17) return unsupported_model
    const badTypeArchive = await buildSyntheticSpkArchive("BAD_TYPE", [
      {
        name: "TYPE_17",
        targetId: 6,
        centerId: 0,
        dataType: 17,
        startEpochTdbSeconds: t0,
        endEpochTdbSeconds: t1,
        midPositionKm: [1e9, 0, 0],
        velocityKmPerSec: [0, 0, 0],
      },
      {
        name: "NON_J2000_FRAME",
        targetId: 7,
        centerId: 0,
        frameId: 17,
        startEpochTdbSeconds: t0,
        endEpochTdbSeconds: t1,
        midPositionKm: [2e9, 0, 0],
        velocityKmPerSec: [0, 0, 0],
      },
    ]);
    const badProvider = createSpkEphemerisProvider(badTypeArchive);
    const badTypeRes = await badProvider.getStateIcrf(6, 0, 43_200);
    expect(badTypeRes.ok).toBe(false);
    if (!badTypeRes.ok) {
      expect(badTypeRes.code).toBe("unsupported_model");
    }
    const badFrameRes = await badProvider.getStateIcrf(7, 0, 43_200);
    expect(badFrameRes.ok).toBe(false);
    if (!badFrameRes.ok) {
      expect(badFrameRes.code).toBe("unsupported_model");
    }

    // Empty SPK archive list handles queries cleanly
    const emptyProvider = createSpkEphemerisProvider([]);
    const emptyRes = await emptyProvider.getStateIcrf(10, 399, 0);
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) {
      expect(emptyRes.code).toBe("out_of_coverage");
    }
  });
});

describe("createAnalyticEphemerisProvider & createCompositeEphemerisProvider", () => {
  it("reports model metadata, enforces coverage bounds, and verifies against JPL Horizons 2025 references", async () => {
    const analytic = createAnalyticEphemerisProvider();
    expect(analytic.model).toBe("analytic-keplerian-j2000");
    expect(analytic.coverageTdbSeconds).not.toBeNull();
    expect((analytic.getCoverage?.() ?? []).length).toBe(21);
    expect((analytic.getCoverage?.(301) ?? []).length).toBe(1);
    expect(analytic.getCoverage?.(2_000_001)).toEqual([]);

    // Out-of-coverage epoch (year 2200) and unsupported small body (1 Ceres)
    const futureRes = await stateVector({
      target: "mars",
      center: "earth",
      epoch: { jdTdb: 2_524_593.5 },
      provider: analytic,
    });
    expect(futureRes.ok).toBe(false);
    if (!futureRes.ok) {
      expect(futureRes.code).toBe("out_of_coverage");
    }

    const ceresRes = await stateVector({
      target: "1 Ceres",
      center: "earth",
      epoch: "2025-01-01T00:00:00Z",
      provider: analytic,
    });
    expect(ceresRes.ok).toBe(false);
    if (!ceresRes.ok) {
      expect(ceresRes.code).toBe("out_of_coverage");
    }

    // Extended range (-3000 to +3000 CE) covers year 2200 for Mars, but keeps Pluto within 1800-2050
    const extended = createAnalyticEphemerisProvider({ extendedRange: true });
    const mars2200 = await stateVector({
      target: "mars",
      center: "earth",
      epoch: { jdTdb: 2_524_593.5 },
      provider: extended,
    });
    expect(mars2200.ok).toBe(true);
    if (mars2200.ok) {
      expect(mars2200.metadata.warnings.length).toBeGreaterThan(0);
    }
    const pluto2200 = await stateVector({
      target: "pluto",
      center: "earth",
      epoch: { jdTdb: 2_524_593.5 },
      provider: extended,
    });
    expect(pluto2200.ok).toBe(false);

    // Independent primary-source verification: Analytic provider vs NASA/JPL Horizons 2025
    const sunErrorsArcsec: number[] = [];
    const moonErrorsArcsec: number[] = [];
    const planetErrorsArcmin: number[] = [];
    let failedCount = 0;

    for (const row of HORIZONS_GEOCENTRIC_OBS_2025) {
      const obs = await observeBody({
        target: row.target,
        epoch: { scale: "TT", jd: row.jdTt },
        provider: analytic,
        origin: "geocentric",
        corrections: "apparent",
      });
      if (!obs.ok || obs.raDeg === null) {
        failedCount += 1;
        continue;
      }
      const sepDeg = angularSeparationDeg(
        { raDeg: obs.raDeg, decDeg: obs.decDeg },
        { raDeg: row.raAppDeg, decDeg: row.decAppDeg },
      );
      if (row.target === "sun") {
        sunErrorsArcsec.push(sepDeg * 3600);
        expect(sepDeg * 3600).toBeLessThan(15);
      } else if (row.target === "moon") {
        moonErrorsArcsec.push(sepDeg * 3600);
        expect(sepDeg * 3600).toBeLessThan(15);
      } else {
        planetErrorsArcmin.push(sepDeg * 60);
        expect(sepDeg * 60).toBeLessThan(5);
      }
    }

    // Verify geometric Cartesian vectors for Earth-SSB and Moon-Geo against Horizons
    for (const row of HORIZONS_VECTORS_2025) {
      const sv = await stateVector({
        target: row.target,
        center: row.center,
        epoch: { jdTdb: row.jdTdb },
        provider: analytic,
      });
      expect(sv.ok).toBe(true);
      if (sv.ok) {
        const diffKm = norm3([
          sv.positionKm[0] - row.positionKm[0],
          sv.positionKm[1] - row.positionKm[1],
          sv.positionKm[2] - row.positionKm[2],
        ]);
        const refDist = norm3(row.positionKm);
        expect(diffKm / refDist).toBeLessThan(2e-3);
      }
    }

    expect(failedCount).toBe(0);
    console.info(
      `[Analytic vs JPL Horizons 2025] samples=${HORIZONS_GEOCENTRIC_OBS_2025.length} failed=${failedCount} skipped=0 | ` +
        `Sun median=${median(sunErrorsArcsec).toFixed(2)}" max=${Math.max(...sunErrorsArcsec).toFixed(2)}" | ` +
        `Moon median=${median(moonErrorsArcsec).toFixed(2)}" max=${Math.max(...moonErrorsArcsec).toFixed(2)}" | ` +
        `Planets(Venus/Mars/Jupiter) median=${median(planetErrorsArcmin).toFixed(2)}' max=${Math.max(...planetErrorsArcmin).toFixed(2)}'`,
    );
  });

  it("chains child providers in explicit priority order via createCompositeEphemerisProvider", async () => {
    const t0 = 0;
    const t1 = 86_400;
    const synthArchive = await buildSyntheticSpkArchive("HIGH_PREC", [
      {
        name: "CERES_ONLY",
        targetId: 2_000_001,
        centerId: 0,
        startEpochTdbSeconds: t0,
        endEpochTdbSeconds: t1,
        midPositionKm: [4.2e8, 0, 0],
        velocityKmPerSec: [0, 18, 0],
      },
    ]);
    const spk = createSpkEphemerisProvider(synthArchive, { name: "ceres-spk" });
    const analytic = createAnalyticEphemerisProvider({ name: "analytic-fallback" });
    const composite = createCompositeEphemerisProvider([spk, analytic]);

    // Body covered by primary SPK uses primary with zero fallback warnings
    const ceres = await composite.getStateIcrf(2_000_001, 0, 43_200);
    expect(ceres.ok).toBe(true);
    if (ceres.ok) {
      expect(ceres.metadata.providerName).toBe("ceres-spk");
      expect(ceres.metadata.warnings.length).toBe(0);
    }

    // Body not covered by primary SPK falls through to analytic WITH explicit warning
    const mars = await composite.getStateIcrf(499, 399, 43_200);
    expect(mars.ok).toBe(true);
    if (mars.ok) {
      expect(mars.metadata.providerName).toBe("analytic-fallback");
      expect(mars.metadata.warnings.length).toBeGreaterThan(0);
    }

    // Coverage aggregation merges child intervals
    expect((composite.getCoverage?.(2_000_001) ?? []).length).toBe(1);
    expect((composite.getCoverage?.(499) ?? []).length).toBe(1);

    // Empty composite fails cleanly
    const emptyComposite = createCompositeEphemerisProvider([]);
    const emptyRes = await emptyComposite.getStateIcrf(10, 399, 0);
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) {
      expect(emptyRes.code).toBe("out_of_coverage");
    }
  });
});
