import {
  convertTimeScale,
  type ConvertTimeScaleOptions,
  type TimeScaleInput,
  type TimeScaleWarning,
} from "@selimcan/astronomy-calendar";
import { J2000_JD, SECONDS_PER_DAY } from "./constants.js";
import type { EpochInput, ResolveEpochResult } from "./types.js";

function toTimeScaleInput(epoch: EpochInput): TimeScaleInput | null {
  if (typeof epoch === "string") {
    return { scale: "UTC", iso: epoch };
  }
  if (typeof epoch !== "object" || epoch === null) {
    return null;
  }
  if ("scale" in epoch) {
    return epoch;
  }
  if ("jdTdb" in epoch) {
    return { scale: "TDB", jd: epoch.jdTdb };
  }
  if ("jdTt" in epoch) {
    return { scale: "TT", jd: epoch.jdTt };
  }
  return null;
}

function deduplicateWarnings(
  lists: readonly (readonly TimeScaleWarning[])[],
): readonly TimeScaleWarning[] {
  const seen = new Set<string>();
  const out: TimeScaleWarning[] = [];
  for (const list of lists) {
    for (const w of list) {
      const key = `${w.code}:${w.message}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(w);
      }
    }
  }
  return out;
}

/**
 * Resolves any supported `EpochInput` into synchronized TDB, TT, and UT1 Julian Dates
 * and TDB seconds past J2000.0 using `@selimcan/astronomy-calendar`.
 */
export function resolveEpoch(
  epoch: EpochInput,
  options?: ConvertTimeScaleOptions,
): ResolveEpochResult {
  const tsInput = toTimeScaleInput(epoch);
  if (tsInput === null) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Epoch must be an ISO-8601 UTC string, TimeScaleInput, { jdTdb }, or { jdTt }.",
    };
  }

  const tdbRes = convertTimeScale(tsInput, "TDB", options);
  if (!tdbRes.ok) {
    return {
      ok: false,
      code: tdbRes.code === "out_of_coverage" ? "out_of_coverage" : "invalid_input",
      message: `Failed to convert epoch to TDB (${tdbRes.code}): ${tdbRes.message}`,
    };
  }

  const ttRes = convertTimeScale(tsInput, "TT", options);
  if (!ttRes.ok) {
    return {
      ok: false,
      code: ttRes.code === "out_of_coverage" ? "out_of_coverage" : "invalid_input",
      message: `Failed to convert epoch to TT (${ttRes.code}): ${ttRes.message}`,
    };
  }

  const ut1Res = convertTimeScale(tsInput, "UT1", options);
  if (!ut1Res.ok) {
    return {
      ok: false,
      code: ut1Res.code === "out_of_coverage" ? "out_of_coverage" : "invalid_input",
      message: `Failed to convert epoch to UT1 (${ut1Res.code}): ${ut1Res.message}`,
    };
  }

  const epochTdbSeconds =
    ((tdbRes.twoPart.jd1 - J2000_JD) + tdbRes.twoPart.jd2) * SECONDS_PER_DAY;

  if (
    !Number.isFinite(tdbRes.jd) ||
    !Number.isFinite(ttRes.jd) ||
    !Number.isFinite(ut1Res.jd) ||
    !Number.isFinite(epochTdbSeconds)
  ) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Resolved epoch produced a non-finite Julian Date.",
    };
  }

  return {
    ok: true,
    epoch: {
      jdTdb: tdbRes.jd,
      jdTt: ttRes.jd,
      jdUt1: ut1Res.jd,
      epochTdbSeconds,
      twoPartTdb: tdbRes.twoPart,
      twoPartTt: ttRes.twoPart,
      twoPartUt1: ut1Res.twoPart,
      timeScaleWarnings: deduplicateWarnings([
        tdbRes.metadata.warnings,
        ttRes.metadata.warnings,
        ut1Res.metadata.warnings,
      ]),
    },
  };
}

/**
 * Formats a TDB Julian Date as an ISO-8601 UTC string when representable, or returns `null`.
 */
export function tdbJdToUtcIso(
  jdTdb: number,
  options?: ConvertTimeScaleOptions,
): string | null {
  const utcRes = convertTimeScale({ scale: "TDB", jd: jdTdb }, "UTC", options);
  if (!utcRes.ok) {
    return null;
  }
  return utcRes.iso;
}
