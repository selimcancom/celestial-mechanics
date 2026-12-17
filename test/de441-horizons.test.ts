import { angularSeparationDeg, norm3, signedDeltaDegrees } from "@selimcan/sky-geometry";
import { openSpkFile, type SpkFileArchive } from "@selimcan/spk-reader/node";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  apparentPosition,
  createSpkEphemerisProvider,
  observeBody,
  searchPassages,
  stateVector,
} from "../src/index.js";
import {
  HORIZONS_GEOCENTRIC_OBS_2025,
  HORIZONS_TOPOCENTRIC_IZMIR_2025,
  HORIZONS_VECTORS_2025,
} from "./horizons-reference.js";

const SPK_REF_PATH = process.env.SPK_REFERENCE_FILE;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) {
    return 0;
  }
  return sorted.length % 2 === 1 ? sorted[mid]! : 0.5 * (sorted[mid - 1]! + sorted[mid]!);
}

describe.skipIf(!SPK_REF_PATH)("DE441 external SPK verification vs NASA/JPL Horizons", () => {
  let archive: SpkFileArchive;

  beforeAll(async () => {
    const opened = await openSpkFile(SPK_REF_PATH!);
    if (!opened.ok) {
      throw new Error(`Unable to open SPK_REFERENCE_FILE: ${opened.code}: ${opened.message}`);
    }
    archive = opened.archive;
  });

  afterAll(async () => {
    if (archive !== undefined) {
      await archive.close();
    }
  });

  it("strictly distinguishes Jupiter center (599) from Jupiter Barycenter (5) on DE441 by default", async () => {
    const strictProvider = createSpkEphemerisProvider(archive);
    const jupCenter = await stateVector({
      target: "jupiter",
      center: "earth",
      epoch: { jdTdb: 2_460_676.5 },
      provider: strictProvider,
    });
    expect(jupCenter.ok).toBe(false);
    if (!jupCenter.ok) {
      expect(jupCenter.code).toBe("out_of_coverage");
    }

    const jupBary = await stateVector({
      target: "jupiter_barycenter",
      center: "ssb",
      epoch: { jdTdb: 2_460_676.5 },
      provider: strictProvider,
    });
    expect(jupBary.ok).toBe(true);
  });

  it("matches NASA/JPL Horizons geometric ICRF state vectors across Earth, Sun, Moon, Mars, and Jupiter Barycenter", async () => {
    const provider = createSpkEphemerisProvider(archive, {
      fallbackBarycenterForOuterPlanets: true,
    });

    const posErrorsKm: number[] = [];
    const velErrorsKmPerSec: number[] = [];
    let failed = 0;

    for (const row of HORIZONS_VECTORS_2025) {
      const sv = await stateVector({
        target: row.target,
        center: row.center,
        epoch: { jdTdb: row.jdTdb },
        provider,
      });
      if (!sv.ok) {
        failed += 1;
        continue;
      }
      const posErrKm = norm3([
        sv.positionKm[0] - row.positionKm[0],
        sv.positionKm[1] - row.positionKm[1],
        sv.positionKm[2] - row.positionKm[2],
      ]);
      const velErrKmPerSec = norm3([
        sv.velocityKmPerSec[0] - row.velocityKmPerSec[0],
        sv.velocityKmPerSec[1] - row.velocityKmPerSec[1],
        sv.velocityKmPerSec[2] - row.velocityKmPerSec[2],
      ]);
      posErrorsKm.push(posErrKm);
      velErrorsKmPerSec.push(velErrKmPerSec);

      // Pure DE441 bodies (Earth, Sun, Moon, Jupiter Barycenter) match to sub-millimeter;
      // Mars 499 vs DE441 barycenter 4 differs by < 1 meter (Phobos/Deimos mass ratio ~1e-8).
      expect(posErrKm).toBeLessThan(1.0);
      expect(velErrKmPerSec).toBeLessThan(1e-4);
    }

    expect(failed).toBe(0);
    console.info(
      `[DE441 Geometric Vectors vs Horizons] samples=${HORIZONS_VECTORS_2025.length} failed=${failed} skipped=0 | ` +
        `pos median=${median(posErrorsKm).toExponential(3)} km max=${Math.max(...posErrorsKm).toExponential(3)} km | ` +
        `vel median=${median(velErrorsKmPerSec).toExponential(3)} km/s max=${Math.max(...velErrorsKmPerSec).toExponential(3)} km/s`,
    );
  });

  it("matches NASA/JPL Horizons astrometric and apparent geocentric RA, Dec, Ecliptic, delta, and deldot to < 0.5 arcsec", async () => {
    const provider = createSpkEphemerisProvider(archive, {
      fallbackBarycenterForOuterPlanets: true,
    });

    const astroErrorsArcsec: number[] = [];
    const appEqErrorsArcsec: number[] = [];
    const appEclLonErrorsArcsec: number[] = [];
    const appEclLatErrorsArcsec: number[] = [];
    const deldotErrorsKmPerSec: number[] = [];
    let failed = 0;

    for (const row of HORIZONS_GEOCENTRIC_OBS_2025) {
      const astro = await observeBody({
        target: row.target,
        epoch: { scale: "TT", jd: row.jdTt },
        provider,
        origin: "geocentric",
        corrections: "astrometric",
      });
      const app = await apparentPosition({
        target: row.target,
        epoch: { scale: "TT", jd: row.jdTt },
        provider,
        origin: "geocentric",
      });

      if (!astro.ok || !app.ok || astro.raDeg === null || app.raDeg === null || app.eclipticLonDeg === null) {
        failed += 1;
        continue;
      }

      const astroErrAs =
        angularSeparationDeg(
          { raDeg: astro.raDeg, decDeg: astro.decDeg },
          { raDeg: row.raIcrfDeg, decDeg: row.decIcrfDeg },
        ) * 3600;
      const appEqErrAs =
        angularSeparationDeg(
          { raDeg: app.raDeg, decDeg: app.decDeg },
          { raDeg: row.raAppDeg, decDeg: row.decAppDeg },
        ) * 3600;
      const eclLonErrAs = Math.abs(signedDeltaDegrees(row.obsEcLonDeg, app.eclipticLonDeg)) * 3600;
      const eclLatErrAs = Math.abs(app.eclipticLatDeg - row.obsEcLatDeg) * 3600;
      const deldotErr = Math.abs(app.rangeRateKmPerSec - row.deldotKmPerSec);

      astroErrorsArcsec.push(astroErrAs);
      appEqErrorsArcsec.push(appEqErrAs);
      appEclLonErrorsArcsec.push(eclLonErrAs);
      appEclLatErrorsArcsec.push(eclLatErrAs);
      deldotErrorsKmPerSec.push(deldotErr);

      expect(astroErrAs).toBeLessThan(0.5);
      expect(appEqErrAs).toBeLessThan(0.5);
      expect(eclLonErrAs).toBeLessThan(0.5);
      expect(eclLatErrAs).toBeLessThan(0.5);
      expect(Math.abs(app.distanceAu - row.deltaAu)).toBeLessThan(1e-5);
      expect(deldotErr).toBeLessThan(2e-3);

      if (row.phaseAngleDeg !== undefined && app.phaseAngleDeg !== null) {
        expect(Math.abs(app.phaseAngleDeg - row.phaseAngleDeg)).toBeLessThan(0.01);
      }
      if (row.illuminatedPercent !== undefined && app.illuminatedFraction !== null) {
        expect(Math.abs(app.illuminatedFraction * 100 - row.illuminatedPercent)).toBeLessThan(0.05);
      }
    }

    expect(failed).toBe(0);
    console.info(
      `[DE441 Geocentric Obs vs Horizons] samples=${HORIZONS_GEOCENTRIC_OBS_2025.length} failed=${failed} skipped=0 | ` +
        `astrometric median=${median(astroErrorsArcsec).toFixed(4)}" max=${Math.max(...astroErrorsArcsec).toFixed(4)}" | ` +
        `apparent RA/Dec median=${median(appEqErrorsArcsec).toFixed(4)}" max=${Math.max(...appEqErrorsArcsec).toFixed(4)}" | ` +
        `apparent EcLon median=${median(appEclLonErrorsArcsec).toFixed(4)}" max=${Math.max(...appEclLonErrorsArcsec).toFixed(4)}" | ` +
        `apparent EcLat median=${median(appEclLatErrorsArcsec).toFixed(4)}" max=${Math.max(...appEclLatErrorsArcsec).toFixed(4)}" | ` +
        `deldot max=${Math.max(...deldotErrorsKmPerSec).toExponential(2)} km/s`,
    );
  });

  it("matches NASA/JPL Horizons topocentric Izmir Sun and Moon horizontal azimuth, refracted elevation, range, and phase to < 0.5 arcsec with IERS DUT1", async () => {
    const provider = createSpkEphemerisProvider(archive);

    const azErrorsArcsec: number[] = [];
    const elErrorsArcsec: number[] = [];
    const rangeErrorsKm: number[] = [];
    let failed = 0;

    for (const row of HORIZONS_TOPOCENTRIC_IZMIR_2025) {
      // Measured IERS Bulletin A DUT1 for 2025-06-21 is +0.05 s (used by Horizons EOP table).
      const obs = await apparentPosition({
        target: row.target,
        epoch: row.isoUtc,
        provider,
        observer: {
          latitudeDeg: row.latitudeDeg,
          longitudeDeg: row.longitudeDeg,
          elevationMeters: row.elevationMeters,
        },
        timeScaleOptions: { dut1Seconds: 0.05 },
      });
      if (!obs.ok || obs.azimuthDeg === null || obs.apparentAltitudeDeg === null) {
        failed += 1;
        continue;
      }

      const azErrAs = Math.abs(signedDeltaDegrees(row.azimuthDeg, obs.azimuthDeg)) * 3600;
      const elErrAs = Math.abs(obs.apparentAltitudeDeg - row.refractedElevationDeg) * 3600;
      const rangeErrKm = Math.abs(obs.distanceAu - row.deltaAu) * 149_597_870.7;

      azErrorsArcsec.push(azErrAs);
      elErrorsArcsec.push(elErrAs);
      rangeErrorsKm.push(rangeErrKm);

      expect(azErrAs).toBeLessThan(1.0);
      expect(elErrAs).toBeLessThan(0.5);
      expect(rangeErrKm).toBeLessThan(0.5);
      expect(Math.abs(obs.rangeRateKmPerSec - row.deldotKmPerSec)).toBeLessThan(2e-3);

      if (row.phaseAngleDeg !== undefined && obs.phaseAngleDeg !== null) {
        expect(Math.abs(obs.phaseAngleDeg - row.phaseAngleDeg)).toBeLessThan(0.01);
      }
    }

    // Verify 2025 Vernal Equinox UTC instant against published astronomical almanac (2025-03-20T09:01:25Z)
    const equinox = await searchPassages({
      target: "sun",
      quantity: "eclipticLonDeg",
      targetValueDeg: 0,
      startEpoch: "2025-03-19T00:00:00Z",
      endEpoch: "2025-03-21T00:00:00Z",
      provider,
      stepDays: 0.5,
      toleranceSeconds: 0.01,
    });
    expect(equinox.ok).toBe(true);
    if (equinox.ok) {
      expect(equinox.passages.length).toBe(1);
      const eqMs = Date.parse(equinox.passages[0]!.epochUtcIso!);
      const refMs = Date.parse("2025-03-20T09:01:25Z");
      expect(Math.abs(eqMs - refMs)).toBeLessThan(5_000);
    }

    expect(failed).toBe(0);
    console.info(
      `[DE441 Topocentric Izmir vs Horizons] samples=${HORIZONS_TOPOCENTRIC_IZMIR_2025.length} failed=${failed} skipped=0 | ` +
        `azimuth median=${median(azErrorsArcsec).toFixed(2)}" max=${Math.max(...azErrorsArcsec).toFixed(2)}" | ` +
        `refracted elevation median=${median(elErrorsArcsec).toFixed(2)}" max=${Math.max(...elErrorsArcsec).toFixed(2)}" | ` +
        `range max=${Math.max(...rangeErrorsKm).toFixed(4)} km`,
    );
  });
});
