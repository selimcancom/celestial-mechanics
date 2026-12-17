import { describe, expect, it } from "vitest";
import {
  createSpkEphemerisProvider,
  resolveBodyIdentifier,
  stateVector,
} from "../src/index.js";
import { buildSyntheticSpkArchive } from "./synthetic-spk.js";

describe("adversarial audit regressions", () => {
  it("C2: never bypasses NAIF last-segment-wins precedence when an overriding segment uses a disallowed frame or unsupported type", async () => {
    // Segment 0: target 399 wrt 0, frameId=1 (ICRF), x=150e6
    // Segment 1 (higher precedence): target 399 wrt 0, frameId=17 (ECLIPJ2000), x=999e6
    const archive = await buildSyntheticSpkArchive("AUDIT-C2", [
      {
        name: "VALID-ICRF",
        targetId: 399,
        centerId: 0,
        frameId: 1,
        dataType: 2,
        startEpochTdbSeconds: -86400,
        endEpochTdbSeconds: 86400,
        midPositionKm: [150_000_000, 0, 0],
        velocityKmPerSec: [0, 30, 0],
      },
      {
        name: "OVERRIDE-ECLIPJ2000",
        targetId: 399,
        centerId: 0,
        frameId: 17,
        dataType: 2,
        startEpochTdbSeconds: -86400,
        endEpochTdbSeconds: 86400,
        midPositionKm: [999_000_000, 0, 0],
        velocityKmPerSec: [0, 30, 0],
      },
    ]);

    const provider = createSpkEphemerisProvider([archive]);
    const res = await stateVector({
      target: "earth",
      center: "ssb",
      epoch: { scale: "TDB", jd: 2451545.0 },
      provider,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("unsupported_model");
    }
  });

  it("Minor #7: resolves 7-digit comet SPK ID strings consistently with numeric comet SPK IDs", () => {
    const strRes = resolveBodyIdentifier("1000036");
    const numRes = resolveBodyIdentifier(1000036);
    expect(strRes.ok && numRes.ok).toBe(true);
    if (strRes.ok && numRes.ok) {
      expect(strRes.body.spkId).toBe(1000036);
      expect(strRes.body.kind).toBe(numRes.body.kind);
    }
  });
});
