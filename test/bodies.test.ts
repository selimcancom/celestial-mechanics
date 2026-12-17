import { describe, expect, it } from "vitest";
import {
  CURATED_SMALL_BODY_REGISTRY,
  getKnownBodies,
  resolveBodyIdentifier,
} from "../src/index.js";

describe("resolveBodyIdentifier", () => {
  it("explicitly distinguishes all major planetary centers from planetary barycenters", () => {
    const pairs: readonly (readonly [string, number, string, number])[] = [
      ["mercury", 199, "mercury_barycenter", 1],
      ["venus", 299, "venus_barycenter", 2],
      ["earth", 399, "earth_moon_barycenter", 3],
      ["mars", 499, "mars_barycenter", 4],
      ["jupiter", 599, "jupiter_barycenter", 5],
      ["saturn", 699, "saturn_barycenter", 6],
      ["uranus", 799, "uranus_barycenter", 7],
      ["neptune", 899, "neptune_barycenter", 8],
      ["pluto", 999, "pluto_barycenter", 9],
    ];

    for (const [planetName, planetId, baryName, baryId] of pairs) {
      const pRes = resolveBodyIdentifier(planetName);
      const bRes = resolveBodyIdentifier(baryName);
      expect(pRes.ok).toBe(true);
      expect(bRes.ok).toBe(true);
      if (!pRes.ok || !bRes.ok) {
        continue;
      }

      expect(pRes.body.spkId).toBe(planetId);
      expect(pRes.body.isBarycenter).toBe(false);
      expect(pRes.body.barycenterId).toBe(baryId);
      expect(pRes.body.planetCenterId).toBe(planetId);

      expect(bRes.body.spkId).toBe(baryId);
      expect(bRes.body.isBarycenter).toBe(true);
      expect(bRes.body.barycenterId).toBe(baryId);
      expect(bRes.body.planetCenterId).toBe(planetId);
    }

    const ssb = resolveBodyIdentifier("ssb");
    const sun = resolveBodyIdentifier("sun");
    const emb = resolveBodyIdentifier("emb");
    const moon = resolveBodyIdentifier("moon");
    expect(ssb.ok && ssb.body.spkId === 0 && ssb.body.isBarycenter).toBe(true);
    expect(sun.ok && sun.body.spkId === 10 && sun.body.kind === "star").toBe(true);
    expect(emb.ok && emb.body.spkId === 3 && emb.body.isBarycenter).toBe(true);
    expect(moon.ok && moon.body.spkId === 301 && moon.body.barycenterId === 3).toBe(true);

    // Space / hyphen / case normalization
    const jupBary = resolveBodyIdentifier("  Jupiter-Barycenter ");
    expect(jupBary.ok && jupBary.body.spkId === 5).toBe(true);
    expect(getKnownBodies().length).toBe(21);
  });

  it("resolves numbered asteroids across object, numeric, and string designations", () => {
    const cases: readonly (readonly [Parameters<typeof resolveBodyIdentifier>[0], number, number])[] =
      [
        [{ asteroidNumber: 1 }, 2_000_001, 1],
        [{ asteroidNumber: 1, name: "Ceres" }, 2_000_001, 1],
        ["1", 2_000_001, 1],
        ["(1)", 2_000_001, 1],
        ["1 Ceres", 2_000_001, 1],
        ["(4) Vesta", 2_000_004, 4],
        ["433 Eros", 2_000_433, 433],
        ["99942 Apophis", 2_099_942, 99_942],
        [2_000_001, 2_000_001, 1],
        ["2000001", 2_000_001, 1],
      ];

    for (const [input, expectedId, expectedNumber] of cases) {
      const res = resolveBodyIdentifier(input);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.body.spkId).toBe(expectedId);
        expect(res.body.kind).toBe("asteroid");
        expect(res.body.asteroidNumber).toBe(expectedNumber);
      }
    }

    // Numeric 1 is Mercury Barycenter, NOT asteroid 1 Ceres
    const numOne = resolveBodyIdentifier(1);
    expect(numOne.ok && numOne.body.spkId === 1 && numOne.body.canonicalName === "mercury_barycenter").toBe(
      true,
    );
  });

  it("resolves direct numeric SPK IDs including unnumbered small bodies, satellites, and spacecraft", () => {
    const yr4 = resolveBodyIdentifier(54_509_621);
    expect(yr4.ok && yr4.body.spkId === 54_509_621 && yr4.body.kind === "small_body").toBe(true);

    const yr4Str = resolveBodyIdentifier("54509621");
    expect(yr4Str.ok && yr4Str.body.spkId === 54_509_621 && yr4Str.body.kind === "small_body").toBe(
      true,
    );

    const io = resolveBodyIdentifier(501);
    expect(io.ok && io.body.kind === "satellite" && io.body.barycenterId === 5).toBe(true);

    const probe = resolveBodyIdentifier({ spkId: -143, name: "mars_orbiter" });
    expect(probe.ok && probe.body.kind === "custom" && probe.body.canonicalName === "mars_orbiter").toBe(
      true,
    );
  });

  it("resolves provisional designations through explicit or curated registries without guessing", () => {
    expect(CURATED_SMALL_BODY_REGISTRY["2024 YR4"]).toBe(54_509_621);

    // Explicit object registry
    const explicit = resolveBodyIdentifier({
      provisionalDesignation: "2024 YR4",
      registry: { "2024 YR4": 54_509_621 },
    });
    expect(explicit.ok).toBe(true);
    if (explicit.ok) {
      expect(explicit.body.spkId).toBe(54_509_621);
      expect(explicit.body.provisionalDesignation).toBe("2024 YR4");
    }

    // Explicit Map registry with case/whitespace differences
    const fromMap = resolveBodyIdentifier({
      provisionalDesignation: "  2024   yr4 ",
      registry: new Map([["2024 yr4", 54_509_621]]),
    });
    expect(fromMap.ok && fromMap.body.spkId === 54_509_621).toBe(true);

    // Curated string lookup
    const curatedStr = resolveBodyIdentifier("2024 YR4");
    expect(curatedStr.ok && curatedStr.body.spkId === 54_509_621).toBe(true);

    // Custom registry via options (with includeCuratedRegistry: true)
    const viaOptions = resolveBodyIdentifier("2025 AB1", {
      registry: { "2025 ab1": 54_999_001 },
      includeCuratedRegistry: true,
    });
    expect(viaOptions.ok && viaOptions.body.spkId === 54_999_001).toBe(true);

    // Empty explicit registry must return unknown_body (never silently guess or bypass)
    const emptyReg = resolveBodyIdentifier({
      provisionalDesignation: "2024 YR4",
      registry: {},
    });
    expect(emptyReg.ok).toBe(false);
    if (!emptyReg.ok) {
      expect(emptyReg.code).toBe("unknown_body");
    }

    // Unmapped provisional designation string must NEVER be misparsed as asteroid #2099
    const unmapped = resolveBodyIdentifier("2099 ZZ999");
    expect(unmapped.ok).toBe(false);
    if (!unmapped.ok) {
      expect(unmapped.code).toBe("unknown_body");
    }

    const unmappedObj = resolveBodyIdentifier({ provisionalDesignation: "2099 ZZ999" });
    expect(unmappedObj.ok).toBe(false);
    if (!unmappedObj.ok) {
      expect(unmappedObj.code).toBe("unknown_body");
    }
  });

  it("rejects invalid inputs and unknown names cleanly without throwing", () => {
    expect(resolveBodyIdentifier(Number.NaN).ok).toBe(false);
    expect(resolveBodyIdentifier(Number.POSITIVE_INFINITY).ok).toBe(false);
    expect(resolveBodyIdentifier(3.5).ok).toBe(false);
    expect(resolveBodyIdentifier("   ").ok).toBe(false);
    expect(resolveBodyIdentifier("Vulcan").ok).toBe(false);
    expect(resolveBodyIdentifier({ asteroidNumber: 0 }).ok).toBe(false);
    expect(resolveBodyIdentifier({ asteroidNumber: -2 }).ok).toBe(false);
    expect(resolveBodyIdentifier({ asteroidNumber: 1_000_000 }).ok).toBe(false);
    expect(resolveBodyIdentifier({ provisionalDesignation: "   " }).ok).toBe(false);
    expect(
      resolveBodyIdentifier({
        provisionalDesignation: "2024 BAD",
        registry: { "2024 BAD": 1.5 },
      }).ok,
    ).toBe(false);
    expect(
      resolveBodyIdentifier("2024 BAD", {
        registry: { "2024 BAD": Number.NaN },
      }).ok,
    ).toBe(false);
    expect(resolveBodyIdentifier({} as unknown as number).ok).toBe(false);
    expect(
      resolveBodyIdentifier({ provisionalDesignation: 123 as unknown as string }).ok,
    ).toBe(false);
  });
});
