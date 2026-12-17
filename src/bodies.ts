import type {
  BodyIdentifier,
  ResolveBodyOptions,
  ResolveBodyResult,
  ResolvedBody,
  SmallBodyDesignationRegistry,
} from "./types.js";

const NUMBERED_ASTEROID_OFFSET = 2_000_000;
const MAX_NUMBERED_ASTEROID = 999_999;

/**
 * Canonical Solar System barycenters, Sun, planets, Moon, and Pluto.
 * Planetary centers (199..999) are explicitly distinct from planetary system barycenters (1..9).
 */
const CANONICAL_BODIES: readonly ResolvedBody[] = [
  {
    spkId: 0,
    canonicalName: "solar_system_barycenter",
    kind: "barycenter",
    isBarycenter: true,
    barycenterId: 0,
    planetCenterId: null,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 10,
    canonicalName: "sun",
    kind: "star",
    isBarycenter: false,
    barycenterId: null,
    planetCenterId: null,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 1,
    canonicalName: "mercury_barycenter",
    kind: "barycenter",
    isBarycenter: true,
    barycenterId: 1,
    planetCenterId: 199,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 199,
    canonicalName: "mercury",
    kind: "planet",
    isBarycenter: false,
    barycenterId: 1,
    planetCenterId: 199,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 2,
    canonicalName: "venus_barycenter",
    kind: "barycenter",
    isBarycenter: true,
    barycenterId: 2,
    planetCenterId: 299,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 299,
    canonicalName: "venus",
    kind: "planet",
    isBarycenter: false,
    barycenterId: 2,
    planetCenterId: 299,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 3,
    canonicalName: "earth_moon_barycenter",
    kind: "barycenter",
    isBarycenter: true,
    barycenterId: 3,
    planetCenterId: 399,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 399,
    canonicalName: "earth",
    kind: "planet",
    isBarycenter: false,
    barycenterId: 3,
    planetCenterId: 399,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 301,
    canonicalName: "moon",
    kind: "satellite",
    isBarycenter: false,
    barycenterId: 3,
    planetCenterId: null,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 4,
    canonicalName: "mars_barycenter",
    kind: "barycenter",
    isBarycenter: true,
    barycenterId: 4,
    planetCenterId: 499,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 499,
    canonicalName: "mars",
    kind: "planet",
    isBarycenter: false,
    barycenterId: 4,
    planetCenterId: 499,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 5,
    canonicalName: "jupiter_barycenter",
    kind: "barycenter",
    isBarycenter: true,
    barycenterId: 5,
    planetCenterId: 599,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 599,
    canonicalName: "jupiter",
    kind: "planet",
    isBarycenter: false,
    barycenterId: 5,
    planetCenterId: 599,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 6,
    canonicalName: "saturn_barycenter",
    kind: "barycenter",
    isBarycenter: true,
    barycenterId: 6,
    planetCenterId: 699,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 699,
    canonicalName: "saturn",
    kind: "planet",
    isBarycenter: false,
    barycenterId: 6,
    planetCenterId: 699,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 7,
    canonicalName: "uranus_barycenter",
    kind: "barycenter",
    isBarycenter: true,
    barycenterId: 7,
    planetCenterId: 799,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 799,
    canonicalName: "uranus",
    kind: "planet",
    isBarycenter: false,
    barycenterId: 7,
    planetCenterId: 799,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 8,
    canonicalName: "neptune_barycenter",
    kind: "barycenter",
    isBarycenter: true,
    barycenterId: 8,
    planetCenterId: 899,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 899,
    canonicalName: "neptune",
    kind: "planet",
    isBarycenter: false,
    barycenterId: 8,
    planetCenterId: 899,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 9,
    canonicalName: "pluto_barycenter",
    kind: "barycenter",
    isBarycenter: true,
    barycenterId: 9,
    planetCenterId: 999,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
  {
    spkId: 999,
    canonicalName: "pluto",
    kind: "dwarf_planet",
    isBarycenter: false,
    barycenterId: 9,
    planetCenterId: 999,
    asteroidNumber: null,
    provisionalDesignation: null,
  },
];

const BODY_BY_ID = new Map<number, ResolvedBody>(
  CANONICAL_BODIES.map((body) => [body.spkId, body]),
);

const BODY_ALIAS_TO_ID = new Map<string, number>([
  ["solar_system_barycenter", 0],
  ["ssb", 0],
  ["sun", 10],
  ["sol", 10],
  ["mercury_barycenter", 1],
  ["mercury", 199],
  ["venus_barycenter", 2],
  ["venus", 299],
  ["earth_moon_barycenter", 3],
  ["earth_barycenter", 3],
  ["emb", 3],
  ["earth", 399],
  ["moon", 301],
  ["luna", 301],
  ["mars_barycenter", 4],
  ["mars", 499],
  ["jupiter_barycenter", 5],
  ["jupiter", 599],
  ["saturn_barycenter", 6],
  ["saturn", 699],
  ["uranus_barycenter", 7],
  ["uranus", 799],
  ["neptune_barycenter", 8],
  ["neptune", 899],
  ["pluto_barycenter", 9],
  ["pluto", 999],
]);

/**
 * Curated public NASA/JPL Horizons small-body provisional designation -> SPK ID registry.
 * Callers can pass their own `registry` to override or extend these entries.
 */
export const CURATED_SMALL_BODY_REGISTRY: Readonly<Record<string, number>> = Object.freeze({
  "2024 YR4": 54_509_621,
  "2004 MN4": 2_099_942,
  "1999 RQ36": 2_101_955,
  "1898 DQ": 2_000_433,
  "2014 MU69": 2_486_958,
  "2020 CD3": 54_016_289,
});

/**
 * Matches standard IAU/MPC provisional minor-planet designations (for example "2024 YR4",
 * "1999 RQ36", "2025 AB", "2040 P-L", "3138 T-1").
 */
const PROVISIONAL_DESIGNATION_PATTERN =
  /^(?:(?:1[89]\d{2}|2\d{3})\s+[A-Z]{2}\d*|\d{4}\s+(?:P-L|T-[123]))$/i;

/**
 * Matches numbered minor-planet strings such as "1", "(1)", "1 Ceres", "(4) Vesta", "433 Eros".
 */
const NUMBERED_ASTEROID_PATTERN = /^\(?(\d{1,7})\)?(?:\s+([A-Za-z][A-Za-z0-9\s'-]*))?$/;

function normalizeNameKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function normalizeDesignationKey(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").toUpperCase();
}

function lookupInRegistry(
  registry: SmallBodyDesignationRegistry,
  normalizedKey: string,
): number | undefined {
  if (registry instanceof Map) {
    const direct = registry.get(normalizedKey);
    if (direct !== undefined) {
      return direct;
    }
    for (const [k, v] of registry.entries()) {
      if (normalizeDesignationKey(k) === normalizedKey) {
        return v;
      }
    }
    return undefined;
  }
  const record = registry as Readonly<Record<string, number>>;
  if (Object.prototype.hasOwnProperty.call(record, normalizedKey)) {
    return record[normalizedKey];
  }
  for (const [k, v] of Object.entries(record)) {
    if (normalizeDesignationKey(k) === normalizedKey) {
      return v;
    }
  }
  return undefined;
}

function resolveNumericSpkId(
  spkId: number,
  customName?: string,
  provisionalDesignation: string | null = null,
): ResolveBodyResult {
  if (!Number.isSafeInteger(spkId)) {
    return {
      ok: false,
      code: "invalid_input",
      message: `SPK ID must be a safe integer, received ${String(spkId)}.`,
    };
  }
  const canonical = BODY_BY_ID.get(spkId);
  if (canonical !== undefined) {
    return {
      ok: true,
      body:
        provisionalDesignation === null
          ? canonical
          : { ...canonical, provisionalDesignation },
    };
  }
  if (spkId >= NUMBERED_ASTEROID_OFFSET + 1 && spkId <= NUMBERED_ASTEROID_OFFSET + MAX_NUMBERED_ASTEROID) {
    const asteroidNumber = spkId - NUMBERED_ASTEROID_OFFSET;
    return {
      ok: true,
      body: {
        spkId,
        canonicalName: customName ?? `asteroid_${asteroidNumber}`,
        kind: "asteroid",
        isBarycenter: false,
        barycenterId: null,
        planetCenterId: null,
        asteroidNumber,
        provisionalDesignation,
      },
    };
  }
  if (spkId >= 1_000_000) {
    return {
      ok: true,
      body: {
        spkId,
        canonicalName:
          customName ??
          (provisionalDesignation !== null
            ? normalizeNameKey(provisionalDesignation)
            : `small_body_${spkId}`),
        kind: "small_body",
        isBarycenter: false,
        barycenterId: null,
        planetCenterId: null,
        asteroidNumber: null,
        provisionalDesignation,
      },
    };
  }
  if (spkId >= 101 && spkId <= 998 && spkId % 100 !== 99 && spkId % 100 !== 0) {
    const parentBarycenterId = Math.floor(spkId / 100);
    return {
      ok: true,
      body: {
        spkId,
        canonicalName: customName ?? `satellite_${spkId}`,
        kind: "satellite",
        isBarycenter: false,
        barycenterId: parentBarycenterId,
        planetCenterId: null,
        asteroidNumber: null,
        provisionalDesignation,
      },
    };
  }
  return {
    ok: true,
    body: {
      spkId,
      canonicalName: customName ?? `body_${spkId}`,
      kind: "custom",
      isBarycenter: false,
      barycenterId: null,
      planetCenterId: null,
      asteroidNumber: null,
      provisionalDesignation,
    },
  };
}

function lookupProvisionalDesignation(
  rawDesignation: string,
  explicitRegistry: SmallBodyDesignationRegistry | undefined,
  options: ResolveBodyOptions | undefined,
): ResolveBodyResult {
  const normalized = normalizeDesignationKey(rawDesignation);
  if (normalized.length === 0) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Provisional designation must be a non-empty string.",
    };
  }

  const activeRegistry = explicitRegistry ?? options?.registry;
  const includeCurated =
    options?.includeCuratedRegistry ?? (activeRegistry === undefined);

  let foundId: number | undefined;
  if (activeRegistry !== undefined) {
    foundId = lookupInRegistry(activeRegistry, normalized);
  }
  if (foundId === undefined && includeCurated) {
    foundId = lookupInRegistry(CURATED_SMALL_BODY_REGISTRY, normalized);
  }

  if (foundId === undefined) {
    return {
      ok: false,
      code: "unknown_body",
      message: `Unmapped provisional designation "${normalized}". Supply an explicit SPK ID or designation registry entry.`,
    };
  }

  if (!Number.isSafeInteger(foundId)) {
    return {
      ok: false,
      code: "invalid_input",
      message: `Registry entry for "${normalized}" maps to non-integer SPK ID ${String(foundId)}.`,
    };
  }

  return resolveNumericSpkId(foundId, undefined, normalized);
}

/**
 * Returns the canonical list of major Solar System barycenters, Sun, planets, Moon, and Pluto.
 */
export function getKnownBodies(): readonly ResolvedBody[] {
  return CANONICAL_BODIES;
}

/**
 * Resolves a body identifier into a validated NAIF SPK ID with explicit barycenter vs planet-center
 * metadata. Never conflates planetary centers (for example `599` Jupiter) with planetary system
 * barycenters (for example `5` Jupiter Barycenter) and never guesses SPK IDs for unmapped
 * provisional designations.
 */
export function resolveBodyIdentifier(
  identifier: BodyIdentifier,
  options?: ResolveBodyOptions,
): ResolveBodyResult {
  if (typeof identifier === "number") {
    return resolveNumericSpkId(identifier);
  }

  if (typeof identifier === "string") {
    const trimmed = identifier.trim();
    if (trimmed.length === 0) {
      return {
        ok: false,
        code: "invalid_input",
        message: "Body identifier string must not be empty.",
      };
    }

    const nameKey = normalizeNameKey(trimmed);
    const knownId = BODY_ALIAS_TO_ID.get(nameKey);
    if (knownId !== undefined) {
      return resolveNumericSpkId(knownId);
    }

    const normalizedDesig = normalizeDesignationKey(trimmed);
    const activeRegistry = options?.registry;
    const includeCurated = options?.includeCuratedRegistry ?? (activeRegistry === undefined);
    let registryId: number | undefined;
    if (activeRegistry !== undefined) {
      registryId = lookupInRegistry(activeRegistry, normalizedDesig);
    }
    if (registryId === undefined && includeCurated) {
      registryId = lookupInRegistry(CURATED_SMALL_BODY_REGISTRY, normalizedDesig);
    }
    if (registryId !== undefined) {
      if (!Number.isSafeInteger(registryId)) {
        return {
          ok: false,
          code: "invalid_input",
          message: `Registry entry for "${normalizedDesig}" maps to non-integer SPK ID ${String(registryId)}.`,
        };
      }
      return resolveNumericSpkId(registryId, undefined, normalizedDesig);
    }

    if (PROVISIONAL_DESIGNATION_PATTERN.test(normalizedDesig)) {
      return {
        ok: false,
        code: "unknown_body",
        message: `Unmapped provisional designation "${normalizedDesig}". Supply an explicit SPK ID or designation registry entry.`,
      };
    }

    const pureSpkMatch = /^\d{7,10}$/.exec(trimmed);
    if (pureSpkMatch !== null) {
      const parsedSpkId = Number(trimmed);
      if (parsedSpkId >= 1000001) {
        return resolveNumericSpkId(parsedSpkId);
      }
    }

    const asteroidMatch = NUMBERED_ASTEROID_PATTERN.exec(trimmed);
    if (asteroidMatch !== null && asteroidMatch[1] !== undefined) {
      const num = Number(asteroidMatch[1]);
      const trailingName = asteroidMatch[2]?.trim();
      if (Number.isSafeInteger(num) && num >= 1 && num <= MAX_NUMBERED_ASTEROID) {
        const spkId = NUMBERED_ASTEROID_OFFSET + num;
        const label =
          trailingName !== undefined && trailingName.length > 0
            ? `${num}_${normalizeNameKey(trailingName)}`
            : undefined;
        return resolveNumericSpkId(spkId, label);
      }
    }

    return {
      ok: false,
      code: "unknown_body",
      message: `Unknown body identifier "${trimmed}". Use a canonical body/barycenter name, NAIF SPK ID, numbered asteroid designation, or registered provisional designation.`,
    };
  }

  if (typeof identifier === "object" && identifier !== null) {
    if ("spkId" in identifier) {
      return resolveNumericSpkId(identifier.spkId, identifier.name);
    }
    if ("asteroidNumber" in identifier) {
      const n = identifier.asteroidNumber;
      if (!Number.isSafeInteger(n) || n < 1 || n > MAX_NUMBERED_ASTEROID) {
        return {
          ok: false,
          code: "invalid_input",
          message: `asteroidNumber must be an integer between 1 and ${MAX_NUMBERED_ASTEROID}, received ${String(n)}.`,
        };
      }
      const spkId = NUMBERED_ASTEROID_OFFSET + n;
      const customName =
        identifier.name !== undefined && identifier.name.trim().length > 0
          ? `${n}_${normalizeNameKey(identifier.name)}`
          : undefined;
      return resolveNumericSpkId(spkId, customName);
    }
    if ("provisionalDesignation" in identifier) {
      if (typeof identifier.provisionalDesignation !== "string") {
        return {
          ok: false,
          code: "invalid_input",
          message: "provisionalDesignation must be a string.",
        };
      }
      return lookupProvisionalDesignation(
        identifier.provisionalDesignation,
        identifier.registry,
        options,
      );
    }
  }

  return {
    ok: false,
    code: "invalid_input",
    message: "Invalid body identifier shape.",
  };
}
