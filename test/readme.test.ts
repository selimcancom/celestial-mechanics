import { describe, expect, it } from "vitest";
import {
  apparentPosition,
  createAnalyticEphemerisProvider,
  searchPassages,
} from "../src/index.js";

describe("README code examples", () => {
  it("reproduces the exact Quick Start Mars apparent output documented in README.md", async () => {
    const provider = createAnalyticEphemerisProvider();

    const mars = await apparentPosition({
      target: "mars",
      epoch: "2025-01-01T00:00:00Z",
      provider,
      origin: "geocentric",
    });

    expect(mars.ok).toBe(true);
    if (!mars.ok) {
      return;
    }

    expect({
      frame: mars.frame,
      raDeg: Number(mars.raDeg?.toFixed(4)),
      decDeg: Number(mars.decDeg.toFixed(4)),
      eclipticLonDeg: Number(mars.eclipticLonDeg?.toFixed(4)),
      eclipticLatDeg: Number(mars.eclipticLatDeg.toFixed(4)),
      distanceAu: Number(mars.distanceAu.toFixed(6)),
      lightTimeSeconds: Number(mars.lightTimeSeconds.toFixed(2)),
      elongationDeg: Number(mars.elongationDeg?.toFixed(2)),
      phaseAngleDeg: Number(mars.phaseAngleDeg?.toFixed(2)),
    }).toEqual({
      frame: "true_equator_of_date",
      raDeg: 125.134,
      decDeg: 23.5436,
      eclipticLonDeg: 121.9257,
      eclipticLatDeg: 3.9148,
      distanceAu: 0.656777,
      lightTimeSeconds: 327.73,
      elongationDeg: 158.55,
      phaseAngleDeg: 12.88,
    });
  });

  it("reproduces the exact Mars retrograde triple crossing output documented in README.md", async () => {
    const provider = createAnalyticEphemerisProvider();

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

    expect(crossings.ok).toBe(true);
    if (!crossings.ok) {
      return;
    }

    expect(
      crossings.passages.map((p) => ({
        direction: p.direction,
        utcDate: p.epochUtcIso?.slice(0, 10),
        valueDeg: Number(p.valueDeg.toFixed(4)),
      })),
    ).toEqual([
      { direction: "increasing", utcDate: "2024-11-04", valueDeg: 120 },
      { direction: "decreasing", utcDate: "2025-01-06", valueDeg: 120 },
      { direction: "increasing", utcDate: "2025-04-18", valueDeg: 120 },
    ]);
  });
});
