import {
  cartesianToSpherical,
  cross3,
  degToRad,
  dot3,
  equatorialToEcliptic,
  equatorialToHorizontal,
  meanObliquityIau2006Deg,
  multiplyMat3Vec3,
  norm3,
  normalize3,
  normalizeDegrees,
  radToDeg,
  signedDeltaDegrees,
  type Mat3,
  type Vec3,
} from "@selimcan/sky-geometry";
import { resolveBodyIdentifier } from "./bodies.js";
import {
  AU_KM,
  J2000_JD,
  SECONDS_PER_DAY,
  SPEED_OF_LIGHT_KM_PER_SEC,
} from "./constants.js";
import { resolveEpoch, tdbJdToUtcIso } from "./epoch.js";
import {
  applyAnnualAberration,
  applyGravitationalDeflection,
  icrfToMeanEclipticOfDateMatrix,
  icrfToMeanOfDateMatrix,
  icrfToTrueEclipticOfDateMatrix,
  icrfToTrueOfDateMatrix,
  nutationIau2000B,
  topocentricObserverState,
  validateObserverSite,
} from "./frames.js";
import type {
  ApparentPositionQuery,
  CelestialErrorResult,
  EphemerisProvider,
  EphemerisStateMetadata,
  ObservationCorrections,
  ObservationOrigin,
  ObserveBodyQuery,
  ObserveBodyResult,
  ObserveBodySuccess,
  PassageEvent,
  PassageQuantity,
  ProviderSegmentTrace,
  ReferenceFrame,
  SearchPassagesQuery,
  SearchPassagesResult,
  StateVectorQuery,
  StateVectorResult,
} from "./types.js";

const VALID_FRAMES = new Set<string>([
  "icrf",
  "mean_equator_of_date",
  "true_equator_of_date",
  "mean_ecliptic_of_date",
  "true_ecliptic_of_date",
]);

const VALID_ORIGINS = new Set<string>([
  "geocentric",
  "heliocentric",
  "barycentric",
  "topocentric",
]);

const VALID_CORRECTIONS = new Set<string>(["geometric", "astrometric", "apparent"]);

const VALID_PASSAGE_QUANTITIES = new Set<string>([
  "eclipticLonDeg",
  "raDeg",
  "elongationDeg",
]);

const J2000_MEAN_OBLIQUITY_DEG = meanObliquityIau2006Deg(J2000_JD);

function isValidProvider(provider: unknown): provider is EphemerisProvider {
  return (
    typeof provider === "object" &&
    provider !== null &&
    typeof (provider as EphemerisProvider).getStateIcrf === "function"
  );
}

function subVec3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function addVec3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scaleVec3(v: Vec3, s: number): Vec3 {
  return [v[0] * s, v[1] * s, v[2] * s];
}

function angleBetweenVectorsDeg(a: Vec3, b: Vec3): number | null {
  const na = norm3(a);
  const nb = norm3(b);
  if (na === 0 || nb === 0 || !Number.isFinite(na) || !Number.isFinite(nb)) {
    return null;
  }
  const ua = scaleVec3(a, 1 / na);
  const ub = scaleVec3(b, 1 / nb);
  const c = norm3(cross3(ua, ub));
  const d = dot3(ua, ub);
  return radToDeg(Math.atan2(c, d));
}

function frameMatrixFor(frame: ReferenceFrame, jdTt: number): Mat3 | null {
  switch (frame) {
    case "icrf":
      return null;
    case "mean_equator_of_date":
      return icrfToMeanOfDateMatrix(jdTt);
    case "true_equator_of_date":
      return icrfToTrueOfDateMatrix(jdTt);
    case "mean_ecliptic_of_date":
      return icrfToMeanEclipticOfDateMatrix(jdTt);
    case "true_ecliptic_of_date":
      return icrfToTrueEclipticOfDateMatrix(jdTt);
  }
}

function mergeProviderMetadata(
  primary: EphemerisStateMetadata,
  secondary: EphemerisStateMetadata | null,
  extraWarnings: readonly string[],
): EphemerisStateMetadata {
  const segments: ProviderSegmentTrace[] = [...primary.segmentsUsed];
  const internalNames = new Set<string>(primary.internalNames);
  const warnings = new Set<string>(primary.warnings);

  if (secondary !== null) {
    for (const seg of secondary.segmentsUsed) {
      segments.push(seg);
    }
    for (const name of secondary.internalNames) {
      internalNames.add(name);
    }
    for (const w of secondary.warnings) {
      warnings.add(w);
    }
  }
  for (const w of extraWarnings) {
    warnings.add(w);
  }

  return {
    providerName: primary.providerName,
    model: primary.model,
    accuracySummary: primary.accuracySummary,
    usedBarycenterFallback:
      primary.usedBarycenterFallback || (secondary?.usedBarycenterFallback ?? false),
    segmentsUsed: segments,
    internalNames: [...internalNames],
    warnings: [...warnings],
  };
}

function centerIdForOrigin(origin: ObservationOrigin): number {
  switch (origin) {
    case "geocentric":
    case "topocentric":
      return 399;
    case "heliocentric":
      return 10;
    case "barycentric":
      return 0;
  }
}

/**
 * Evaluates the geometric Cartesian state vector (position and velocity) of `target`
 * relative to `center` at `epoch` in the requested reference `frame`.
 */
export async function stateVector(query: StateVectorQuery): Promise<StateVectorResult> {
  if (typeof query !== "object" || query === null || !isValidProvider(query.provider)) {
    return {
      ok: false,
      code: "invalid_input",
      message: "stateVector requires a valid EphemerisProvider.",
    };
  }

  const frame: ReferenceFrame = query.frame ?? "icrf";
  if (!VALID_FRAMES.has(frame)) {
    return {
      ok: false,
      code: "unsupported_model",
      message: `Unsupported reference frame "${String(frame)}".`,
    };
  }

  const targetRes = resolveBodyIdentifier(query.target, { registry: query.bodyRegistry });
  if (!targetRes.ok) {
    return targetRes;
  }
  const centerRes = resolveBodyIdentifier(query.center, { registry: query.bodyRegistry });
  if (!centerRes.ok) {
    return centerRes;
  }

  if (targetRes.body.spkId === centerRes.body.spkId) {
    return {
      ok: false,
      code: "same_target_and_center",
      message: `Target (${targetRes.body.spkId}) and center (${centerRes.body.spkId}) must be distinct bodies.`,
    };
  }

  if (query.observer !== undefined) {
    if (centerRes.body.spkId !== 399) {
      return {
        ok: false,
        code: "unsupported_model",
        message: `Topocentric WGS-84 observer reduction is only supported for Earth (399) center, received center ${centerRes.body.spkId}.`,
      };
    }
    const obsErr = validateObserverSite(query.observer);
    if (obsErr !== null) {
      return { ok: false, code: "invalid_input", message: obsErr };
    }
  }

  const epochRes = resolveEpoch(query.epoch, query.timeScaleOptions);
  if (!epochRes.ok) {
    return epochRes;
  }
  const { jdTdb, jdTt, jdUt1, epochTdbSeconds, timeScaleWarnings } = epochRes.epoch;

  const stateRes = await query.provider.getStateIcrf(
    targetRes.body.spkId,
    centerRes.body.spkId,
    epochTdbSeconds,
  );
  if (!stateRes.ok) {
    return {
      ok: false,
      code: stateRes.code,
      message: stateRes.message,
    };
  }

  let posIcrf = stateRes.positionKm;
  let velIcrf = stateRes.velocityKmPerSec;

  if (query.observer !== undefined) {
    const topo = topocentricObserverState(query.observer, jdUt1, jdTt);
    posIcrf = subVec3(posIcrf, topo.positionKm);
    velIcrf = subVec3(velIcrf, topo.velocityKmPerSec);
  }

  const mat = frameMatrixFor(frame, jdTt);
  const positionKm = mat === null ? posIcrf : multiplyMat3Vec3(mat, posIcrf);
  const velocityKmPerSec = mat === null ? velIcrf : multiplyMat3Vec3(mat, velIcrf);

  const distanceKm = norm3(positionKm);
  if (!Number.isFinite(distanceKm)) {
    return {
      ok: false,
      code: "provider_error",
      message: "State vector evaluation produced non-finite coordinates.",
    };
  }

  const distanceAu = distanceKm / AU_KM;
  const lightTimeSeconds = distanceKm / SPEED_OF_LIGHT_KM_PER_SEC;
  const positionAu = scaleVec3(positionKm, 1 / AU_KM);
  const velocityAuPerDay = scaleVec3(velocityKmPerSec, SECONDS_PER_DAY / AU_KM);

  return {
    ok: true,
    positionKm,
    velocityKmPerSec,
    positionAu,
    velocityAuPerDay,
    distanceKm,
    distanceAu,
    lightTimeSeconds,
    frame,
    centerId: centerRes.body.spkId,
    targetId: targetRes.body.spkId,
    epochTdbJd: jdTdb,
    epochTtJd: jdTt,
    metadata: {
      ...stateRes.metadata,
      timeScaleWarnings,
      topocentric: query.observer !== undefined,
    },
  };
}

/**
 * Computes geometric, astrometric (iterative light-time converged), or apparent
 * (light-time + solar light deflection + relativistic aberration + IAU 2006/2000B
 * frame bias, precession, and nutation) spherical coordinates for a Solar System body.
 */
export async function observeBody(query: ObserveBodyQuery): Promise<ObserveBodyResult> {
  if (typeof query !== "object" || query === null || !isValidProvider(query.provider)) {
    return {
      ok: false,
      code: "invalid_input",
      message: "observeBody requires a valid EphemerisProvider.",
    };
  }

  const origin: ObservationOrigin =
    query.origin ?? (query.observer !== undefined ? "topocentric" : "geocentric");
  if (!VALID_ORIGINS.has(origin)) {
    return {
      ok: false,
      code: "unsupported_model",
      message: `Unsupported observation origin "${String(origin)}".`,
    };
  }

  if (origin === "topocentric" && query.observer === undefined) {
    return {
      ok: false,
      code: "invalid_input",
      message: 'origin "topocentric" requires an explicit observer site.',
    };
  }
  if (origin !== "topocentric" && query.observer !== undefined) {
    return {
      ok: false,
      code: "invalid_input",
      message: `observer site is only permitted when origin is "topocentric" (received origin "${origin}").`,
    };
  }
  if (query.observer !== undefined) {
    const obsErr = validateObserverSite(query.observer);
    if (obsErr !== null) {
      return { ok: false, code: "invalid_input", message: obsErr };
    }
  }

  const corrections: ObservationCorrections = query.corrections ?? "apparent";
  if (!VALID_CORRECTIONS.has(corrections)) {
    return {
      ok: false,
      code: "unsupported_model",
      message: `Unsupported corrections level "${String(corrections)}".`,
    };
  }

  const maxLightTimeIterations = query.maxLightTimeIterations ?? 12;
  if (!Number.isSafeInteger(maxLightTimeIterations) || maxLightTimeIterations < 1) {
    return {
      ok: false,
      code: "invalid_input",
      message: `maxLightTimeIterations must be an integer >= 1, received ${String(maxLightTimeIterations)}.`,
    };
  }
  const lightTimeToleranceSeconds = query.lightTimeToleranceSeconds ?? 1e-9;
  if (!Number.isFinite(lightTimeToleranceSeconds) || lightTimeToleranceSeconds <= 0) {
    return {
      ok: false,
      code: "invalid_input",
      message: `lightTimeToleranceSeconds must be finite and > 0, received ${String(lightTimeToleranceSeconds)}.`,
    };
  }

  const targetRes = resolveBodyIdentifier(query.target, { registry: query.bodyRegistry });
  if (!targetRes.ok) {
    return targetRes;
  }
  const targetId = targetRes.body.spkId;
  const centerId = centerIdForOrigin(origin);

  if (targetId === centerId) {
    return {
      ok: false,
      code: "same_target_and_center",
      message: `Target (${targetId}) coincides with observation center (${centerId}) for origin "${origin}".`,
    };
  }

  const epochRes = resolveEpoch(query.epoch, query.timeScaleOptions);
  if (!epochRes.ok) {
    return epochRes;
  }
  const { jdTdb, jdTt, jdUt1, epochTdbSeconds, timeScaleWarnings } = epochRes.epoch;

  const topo =
    origin === "topocentric" && query.observer !== undefined
      ? topocentricObserverState(query.observer, jdUt1, jdTt)
      : null;

  const extraWarnings: string[] = [];
  let rRelKm: Vec3;
  let rangeRateKmPerSec: number;
  let lightTimeSeconds: number;
  let lightTimeIterations = 0;
  let emissionEpochTdbSeconds = epochTdbSeconds;
  let primaryMeta: EphemerisStateMetadata;
  let secondaryMeta: EphemerisStateMetadata | null = null;

  // BCRS observer and target states (when SSB 0 is reachable in the provider).
  let rObsSsbKm: Vec3 | null = null;
  let vObsSsbKmPerSec: Vec3 | null = null;
  let rTargetSsbEmitKm: Vec3 | null = null;

  if (corrections === "geometric") {
    const stateRes = await query.provider.getStateIcrf(targetId, centerId, epochTdbSeconds);
    if (!stateRes.ok) {
      return { ok: false, code: stateRes.code, message: stateRes.message };
    }
    primaryMeta = stateRes.metadata;
    rRelKm = topo !== null ? subVec3(stateRes.positionKm, topo.positionKm) : stateRes.positionKm;
    const vRelKmPerSec =
      topo !== null ? subVec3(stateRes.velocityKmPerSec, topo.velocityKmPerSec) : stateRes.velocityKmPerSec;
    const distKm = norm3(rRelKm);
    if (distKm === 0 || !Number.isFinite(distKm)) {
      return {
        ok: false,
        code: "provider_error",
        message: "Target and observer coincide (zero displacement vector).",
      };
    }
    const u = scaleVec3(rRelKm, 1 / distKm);
    rangeRateKmPerSec = dot3(u, vRelKmPerSec);
    lightTimeSeconds = distKm / SPEED_OF_LIGHT_KM_PER_SEC;
  } else {
    // Astrometric or apparent: solve iterative light-time delay in BCRS (SSB = 0) when available.
    let useBcrs = false;
    if (centerId === 0) {
      rObsSsbKm = [0, 0, 0];
      vObsSsbKmPerSec = [0, 0, 0];
      useBcrs = true;
    } else {
      const obsSsbRes = await query.provider.getStateIcrf(centerId, 0, epochTdbSeconds);
      if (obsSsbRes.ok) {
        secondaryMeta = obsSsbRes.metadata;
        rObsSsbKm =
          topo !== null ? addVec3(obsSsbRes.positionKm, topo.positionKm) : obsSsbRes.positionKm;
        vObsSsbKmPerSec =
          topo !== null
            ? addVec3(obsSsbRes.velocityKmPerSec, topo.velocityKmPerSec)
            : obsSsbRes.velocityKmPerSec;
        useBcrs = true;
      }
    }

    if (useBcrs) {
      const probeTargetSsb = await query.provider.getStateIcrf(targetId, 0, epochTdbSeconds);
      if (!probeTargetSsb.ok) {
        // Only fall back to direct relative mode if the provider literally lacks SSB 0 for target
        // while still covering direct (target, center).
        const directProbe = await query.provider.getStateIcrf(targetId, centerId, epochTdbSeconds);
        if (!directProbe.ok) {
          return {
            ok: false,
            code: probeTargetSsb.code,
            message: probeTargetSsb.message,
          };
        }
        useBcrs = false;
        rObsSsbKm = null;
        vObsSsbKmPerSec = topo !== null ? topo.velocityKmPerSec : [0, 0, 0];
        secondaryMeta = null;
        extraWarnings.push(
          "Solar System Barycenter (0) was unavailable for target; light-time evaluated in center-relative mode without separating observer barycentric motion.",
        );
      }
    } else {
      extraWarnings.push(
        "Solar System Barycenter (0) was unavailable; light-time evaluated in center-relative mode without separating observer barycentric motion.",
      );
      vObsSsbKmPerSec = topo !== null ? topo.velocityKmPerSec : [0, 0, 0];
    }

    let tau = 0;
    let converged = false;
    let lastRelKm: Vec3 = [0, 0, 0];
    let lastTargetVelKmPerSec: Vec3 = [0, 0, 0];
    let lastMeta: EphemerisStateMetadata | null = null;
    let lastTargetSsbKm: Vec3 | null = null;

    for (let iter = 1; iter <= maxLightTimeIterations; iter += 1) {
      const tEmit = epochTdbSeconds - tau;
      const evalRes = useBcrs
        ? await query.provider.getStateIcrf(targetId, 0, tEmit)
        : await query.provider.getStateIcrf(targetId, centerId, tEmit);
      if (!evalRes.ok) {
        return { ok: false, code: evalRes.code, message: evalRes.message };
      }

      lastMeta = evalRes.metadata;
      if (useBcrs && rObsSsbKm !== null) {
        lastTargetSsbKm = evalRes.positionKm;
        lastRelKm = subVec3(evalRes.positionKm, rObsSsbKm);
        lastTargetVelKmPerSec = evalRes.velocityKmPerSec;
      } else {
        lastRelKm =
          topo !== null ? subVec3(evalRes.positionKm, topo.positionKm) : evalRes.positionKm;
        lastTargetVelKmPerSec = evalRes.velocityKmPerSec;
      }

      const distKm = norm3(lastRelKm);
      if (distKm === 0 || !Number.isFinite(distKm)) {
        return {
          ok: false,
          code: "provider_error",
          message: "Target and observer coincide during light-time iteration.",
        };
      }
      const nextTau = distKm / SPEED_OF_LIGHT_KM_PER_SEC;
      const deltaTau = Math.abs(nextTau - tau);
      lightTimeIterations = iter;
      tau = nextTau;
      emissionEpochTdbSeconds = epochTdbSeconds - tau;

      if (deltaTau <= lightTimeToleranceSeconds) {
        converged = true;
        break;
      }
    }

    if (!converged || lastMeta === null) {
      return {
        ok: false,
        code: "non_convergence",
        message: `Light-time iteration failed to converge within ${maxLightTimeIterations} iterations (tolerance ${lightTimeToleranceSeconds} s).`,
      };
    }

    primaryMeta = lastMeta;
    rRelKm = lastRelKm;
    rTargetSsbEmitKm = lastTargetSsbKm;
    lightTimeSeconds = tau;

    const distKm = norm3(rRelKm);
    const uLt = scaleVec3(rRelKm, 1 / distKm);
    if (useBcrs && vObsSsbKmPerSec !== null) {
      const vDiff = subVec3(lastTargetVelKmPerSec, vObsSsbKmPerSec);
      const dopplerDenom = 1 + dot3(uLt, lastTargetVelKmPerSec) / SPEED_OF_LIGHT_KM_PER_SEC;
      rangeRateKmPerSec = dot3(uLt, vDiff) / dopplerDenom;
    } else {
      const vDiff =
        topo !== null
          ? subVec3(lastTargetVelKmPerSec, topo.velocityKmPerSec)
          : lastTargetVelKmPerSec;
      rangeRateKmPerSec = dot3(uLt, vDiff);
    }
  }

  const distanceKm = norm3(rRelKm);
  const distanceAu = distanceKm / AU_KM;
  const uIcrfBase = normalize3(rRelKm);

  // Fetch Sun state when needed for gravitational deflection, elongation, or phase angle.
  let rSunFromObsKm: Vec3 | null = null;
  let uSunForElongationIcrf: Vec3 | null = null;
  let rSunSsbEmitKm: Vec3 | null = null;
  let rSunFromObsEmitKm: Vec3 | null = null;

  const needSun = targetId !== 10 && origin !== "heliocentric";
  if (needSun) {
    if (rObsSsbKm !== null) {
      const sunSsbObsRes = await query.provider.getStateIcrf(10, 0, epochTdbSeconds);
      if (sunSsbObsRes.ok) {
        rSunFromObsKm = subVec3(sunSsbObsRes.positionKm, rObsSsbKm);
        rSunSsbEmitKm = sunSsbObsRes.positionKm;

        if (corrections === "apparent" || corrections === "astrometric") {
          // Compute retarded Sun direction for accurate solar elongation.
          const sunDist0 = norm3(rSunFromObsKm);
          const sunTau0 = sunDist0 / SPEED_OF_LIGHT_KM_PER_SEC;
          const sunSsbEmitRes = await query.provider.getStateIcrf(
            10,
            0,
            epochTdbSeconds - sunTau0,
          );
          if (sunSsbEmitRes.ok) {
            rSunFromObsEmitKm = subVec3(sunSsbEmitRes.positionKm, rObsSsbKm);
            let sunDir = normalize3(rSunFromObsEmitKm);
            if (
              corrections === "apparent" &&
              (query.applyAberration ?? true) &&
              vObsSsbKmPerSec !== null
            ) {
              sunDir = applyAnnualAberration(sunDir, vObsSsbKmPerSec);
            }
            uSunForElongationIcrf = sunDir;
          }
        } else {
          uSunForElongationIcrf = normalize3(rSunFromObsKm);
        }
      }
    } else {
      const sunRelRes = await query.provider.getStateIcrf(10, centerId, epochTdbSeconds);
      if (sunRelRes.ok) {
        rSunFromObsKm =
          topo !== null ? subVec3(sunRelRes.positionKm, topo.positionKm) : sunRelRes.positionKm;
        uSunForElongationIcrf = normalize3(rSunFromObsKm);
      }
    }
  }

  let uReducedIcrf = uIcrfBase;
  let lightDeflectionApplied = false;
  let aberrationApplied = false;

  if (corrections === "apparent") {
    const doDeflection = query.applyLightDeflection ?? true;
    if (doDeflection && needSun && rSunFromObsKm !== null) {
      const sunDistKm = norm3(rSunFromObsKm);
      if (sunDistKm > 0) {
        const sunDir = scaleVec3(rSunFromObsKm, 1 / sunDistKm);
        const rTargetFromSunKm =
          rTargetSsbEmitKm !== null && rSunSsbEmitKm !== null
            ? subVec3(rTargetSsbEmitKm, rSunSsbEmitKm)
            : subVec3(rRelKm, rSunFromObsKm);
        if (norm3(rTargetFromSunKm) > 1) {
          uReducedIcrf = applyGravitationalDeflection(
            uReducedIcrf,
            sunDir,
            sunDistKm / AU_KM,
            { targetHeliocentricDir: normalize3(rTargetFromSunKm) },
          );
          lightDeflectionApplied = true;
        }
      }
    }

    const doAberration = query.applyAberration ?? true;
    if (doAberration && vObsSsbKmPerSec !== null) {
      uReducedIcrf = applyAnnualAberration(uReducedIcrf, vObsSsbKmPerSec);
      aberrationApplied = true;
    }
  }

  // Output equatorial and ecliptic coordinates.
  let outputFrame: "icrf" | "true_equator_of_date";
  let direction: Vec3;
  let obliquityDeg: number;
  let nutationLongitudeArcsec: number | null = null;
  let nutationObliquityArcsec: number | null = null;
  let uTrueOfDateForHorizon: Vec3 | null = null;

  if (corrections === "apparent") {
    outputFrame = "true_equator_of_date";
    const nut = nutationIau2000B(jdTt);
    const npb = icrfToTrueOfDateMatrix(jdTt);
    direction = multiplyMat3Vec3(npb, uReducedIcrf);
    uTrueOfDateForHorizon = direction;
    obliquityDeg = meanObliquityIau2006Deg(jdTt) + nut.dEpsDeg;
    nutationLongitudeArcsec = nut.dPsiArcsec;
    nutationObliquityArcsec = nut.dEpsArcsec;
  } else {
    outputFrame = "icrf";
    direction = uReducedIcrf;
    obliquityDeg = J2000_MEAN_OBLIQUITY_DEG;
  }

  const eqSph = cartesianToSpherical(direction);
  const raDeg = eqSph.lonDeg;
  const decDeg = eqSph.latDeg;
  const ecl = equatorialToEcliptic({ raDeg, decDeg }, obliquityDeg);

  // Solar elongation and phase angle (null when undefined or Sun unavailable).
  let elongationDeg: number | null = null;
  let phaseAngleDeg: number | null = null;
  let illuminatedFraction: number | null = null;

  if (needSun && uSunForElongationIcrf !== null) {
    elongationDeg = angleBetweenVectorsDeg(uReducedIcrf, uSunForElongationIcrf);
  }
  if (needSun && rSunFromObsKm !== null) {
    // Phase angle = angle(target -> Sun, target -> observer) at emission epoch.
    let vTargetToSunKm: Vec3;
    if (rTargetSsbEmitKm !== null && rSunSsbEmitKm !== null) {
      vTargetToSunKm = subVec3(rSunSsbEmitKm, rTargetSsbEmitKm);
    } else {
      vTargetToSunKm = subVec3(rSunFromObsKm, rRelKm);
    }
    const vTargetToObsKm: Vec3 = [-rRelKm[0], -rRelKm[1], -rRelKm[2]];
    phaseAngleDeg = angleBetweenVectorsDeg(vTargetToSunKm, vTargetToObsKm);
    if (phaseAngleDeg !== null) {
      illuminatedFraction = 0.5 * (1 + Math.cos(degToRad(phaseAngleDeg)));
    }
  }

  // Horizontal coordinates when topocentric.
  let altitudeDeg: number | null = null;
  let apparentAltitudeDeg: number | null = null;
  let refractionDeg: number | null = null;
  let azimuthDeg: number | null = null;
  let hourAngleDeg: number | null = null;
  let parallacticAngleDeg: number | null = null;
  let localSiderealTimeDegValue: number | null = null;

  if (origin === "topocentric" && topo !== null && query.observer !== undefined) {
    const horizDir =
      uTrueOfDateForHorizon ?? multiplyMat3Vec3(icrfToTrueOfDateMatrix(jdTt), uReducedIcrf);
    const horizEq = cartesianToSpherical(horizDir);
    const horiz = equatorialToHorizontal(
      { raDeg: horizEq.lonDeg, decDeg: horizEq.latDeg },
      {
        latitudeDeg: query.observer.latitudeDeg,
        longitudeDeg: query.observer.longitudeDeg,
        localSiderealTimeDeg: topo.localSiderealTimeDeg,
        refraction: query.observer.refraction,
      },
    );
    altitudeDeg = horiz.altitudeDeg;
    apparentAltitudeDeg = horiz.apparentAltitudeDeg;
    refractionDeg = horiz.refractionDeg;
    azimuthDeg = horiz.azimuthDeg;
    hourAngleDeg = horiz.hourAngleDeg;
    parallacticAngleDeg = horiz.parallacticAngleDeg;
    localSiderealTimeDegValue = topo.localSiderealTimeDeg;
  }

  const mergedMeta = mergeProviderMetadata(primaryMeta, secondaryMeta, extraWarnings);

  return {
    ok: true,
    targetId,
    centerId,
    origin,
    corrections,
    frame: outputFrame,
    epochTdbJd: jdTdb,
    epochTtJd: jdTt,
    emissionEpochTdbJd: J2000_JD + emissionEpochTdbSeconds / SECONDS_PER_DAY,
    raDeg,
    decDeg,
    eclipticLonDeg: ecl.lonDeg,
    eclipticLatDeg: ecl.latDeg,
    distanceKm,
    distanceAu,
    lightTimeSeconds,
    rangeRateKmPerSec,
    elongationDeg,
    phaseAngleDeg,
    illuminatedFraction,
    altitudeDeg,
    apparentAltitudeDeg,
    refractionDeg,
    azimuthDeg,
    hourAngleDeg,
    parallacticAngleDeg,
    localSiderealTimeDeg: localSiderealTimeDegValue,
    direction,
    metadata: {
      ...mergedMeta,
      timeScaleWarnings,
      lightTimeIterations,
      lightDeflectionApplied,
      aberrationApplied,
      obliquityDeg,
      nutationLongitudeArcsec,
      nutationObliquityArcsec,
    },
  };
}

/**
 * Ergonomic wrapper around `observeBody` locked to `corrections: "apparent"` in True Equator
 * and True Ecliptic of Date.
 */
export async function apparentPosition(
  query: ApparentPositionQuery,
): Promise<ObserveBodyResult> {
  return observeBody({
    ...query,
    corrections: "apparent",
  });
}

function defaultStepDaysForBody(targetId: number): number {
  if (targetId === 301) {
    return 0.25;
  }
  if ((targetId >= 5 && targetId <= 9) || (targetId >= 599 && targetId <= 999)) {
    return 2.0;
  }
  return 1.0;
}

function extractQuantityDeg(
  obs: ObserveBodySuccess,
  quantity: PassageQuantity,
): number | null {
  switch (quantity) {
    case "eclipticLonDeg":
      return obs.eclipticLonDeg;
    case "raDeg":
      return obs.raDeg;
    case "elongationDeg":
      return obs.elongationDeg;
  }
}

function quantityResidualDeg(
  valueDeg: number,
  targetValueDeg: number,
  isCircular: boolean,
): number {
  if (isCircular) {
    return signedDeltaDegrees(targetValueDeg, valueDeg);
  }
  return valueDeg - targetValueDeg;
}

interface EvaluatedSample {
  readonly offsetDays: number;
  readonly jdTdb: number;
  readonly valueDeg: number;
  readonly residualDeg: number;
  readonly observation: ObserveBodySuccess;
}

/**
 * Searches the half-open time interval `[startEpoch, endEpoch)` using coarse bracketing
 * followed by Brent's root-finding algorithm to locate all crossings of a target
 * `eclipticLonDeg`, `raDeg`, or `elongationDeg` (including multiple retrograde crossings).
 */
export async function searchPassages(
  query: SearchPassagesQuery,
): Promise<SearchPassagesResult> {
  if (typeof query !== "object" || query === null || !isValidProvider(query.provider)) {
    return {
      ok: false,
      code: "invalid_input",
      message: "searchPassages requires a valid EphemerisProvider.",
    };
  }

  if (!VALID_PASSAGE_QUANTITIES.has(query.quantity)) {
    return {
      ok: false,
      code: "unsupported_model",
      message: `Unsupported passage quantity "${String(query.quantity)}".`,
    };
  }

  if (!Number.isFinite(query.targetValueDeg)) {
    return {
      ok: false,
      code: "invalid_input",
      message: `targetValueDeg must be finite, received ${String(query.targetValueDeg)}.`,
    };
  }

  const isCircular = query.quantity !== "elongationDeg";
  if (!isCircular && (query.targetValueDeg < 0 || query.targetValueDeg > 180)) {
    return {
      ok: false,
      code: "invalid_input",
      message: `elongationDeg targetValueDeg must be in [0, 180], received ${query.targetValueDeg}.`,
    };
  }
  const normalizedTargetDeg = isCircular
    ? normalizeDegrees(query.targetValueDeg)
    : query.targetValueDeg;

  const targetRes = resolveBodyIdentifier(query.target, { registry: query.bodyRegistry });
  if (!targetRes.ok) {
    return targetRes;
  }

  const startEpochRes = resolveEpoch(query.startEpoch, query.timeScaleOptions);
  if (!startEpochRes.ok) {
    return startEpochRes;
  }
  const endEpochRes = resolveEpoch(query.endEpoch, query.timeScaleOptions);
  if (!endEpochRes.ok) {
    return endEpochRes;
  }

  const startTwoPart = startEpochRes.epoch.twoPartTdb;
  const endTwoPart = endEpochRes.epoch.twoPartTdb;
  const spanDays =
    (endTwoPart.jd1 - startTwoPart.jd1) + (endTwoPart.jd2 - startTwoPart.jd2);
  const startJd = startEpochRes.epoch.jdTdb;
  const endJd = endEpochRes.epoch.jdTdb;
  if (!(spanDays > 0)) {
    return {
      ok: false,
      code: "invalid_input",
      message: `endEpoch (${endJd} JD TDB) must be strictly greater than startEpoch (${startJd} JD TDB).`,
    };
  }

  const stepDays = query.stepDays ?? defaultStepDaysForBody(targetRes.body.spkId);
  if (!Number.isFinite(stepDays) || stepDays <= 0) {
    return {
      ok: false,
      code: "invalid_input",
      message: `stepDays must be finite and > 0, received ${String(stepDays)}.`,
    };
  }

  const toleranceSeconds = query.toleranceSeconds ?? 0.01;
  if (!Number.isFinite(toleranceSeconds) || toleranceSeconds <= 0) {
    return {
      ok: false,
      code: "invalid_input",
      message: `toleranceSeconds must be finite and > 0, received ${String(toleranceSeconds)}.`,
    };
  }
  const toleranceDays = toleranceSeconds / SECONDS_PER_DAY;

  const maxSteps = query.maxSteps ?? 5_000;
  if (!Number.isSafeInteger(maxSteps) || maxSteps < 1) {
    return {
      ok: false,
      code: "invalid_input",
      message: `maxSteps must be an integer >= 1, received ${String(maxSteps)}.`,
    };
  }

  const maxBrentIterations = query.maxBrentIterations ?? 64;
  if (!Number.isSafeInteger(maxBrentIterations) || maxBrentIterations < 1) {
    return {
      ok: false,
      code: "invalid_input",
      message: `maxBrentIterations must be an integer >= 1, received ${String(maxBrentIterations)}.`,
    };
  }

  if (
    query.maxPassages !== undefined &&
    (!Number.isSafeInteger(query.maxPassages) || query.maxPassages < 1)
  ) {
    return {
      ok: false,
      code: "invalid_input",
      message: `maxPassages must be an integer >= 1, received ${String(query.maxPassages)}.`,
    };
  }

  const numSteps = Math.max(1, Math.ceil(spanDays / stepDays));
  if (numSteps > maxSteps) {
    return {
      ok: false,
      code: "non_convergence",
      message: `Search span requires ${numSteps} steps at stepDays=${stepDays}, exceeding maxSteps=${maxSteps}. Increase stepDays or maxSteps.`,
    };
  }

  let samplesEvaluated = 0;

  async function evaluateAtOffset(
    offsetDays: number,
  ): Promise<{ readonly ok: true; readonly sample: EvaluatedSample } | CelestialErrorResult> {
    samplesEvaluated += 1;
    const obsRes = await observeBody({
      target: targetRes.ok ? targetRes.body.spkId : query.target,
      epoch: {
        scale: "TDB",
        twoPart: { jd1: startTwoPart.jd1, jd2: startTwoPart.jd2 + offsetDays },
      },
      provider: query.provider,
      origin: query.origin,
      observer: query.observer,
      corrections: query.corrections ?? "apparent",
      timeScaleOptions: query.timeScaleOptions,
      bodyRegistry: query.bodyRegistry,
    });
    if (!obsRes.ok) {
      return obsRes;
    }
    const val = extractQuantityDeg(obsRes, query.quantity);
    if (val === null || !Number.isFinite(val)) {
      return {
        ok: false,
        code: "invalid_input",
        message: `Quantity "${query.quantity}" is undefined for target ${obsRes.targetId} with origin "${obsRes.origin}".`,
      };
    }
    return {
      ok: true,
      sample: {
        offsetDays,
        jdTdb: obsRes.epochTdbJd,
        valueDeg: val,
        residualDeg: quantityResidualDeg(val, normalizedTargetDeg, isCircular),
        observation: obsRes,
      },
    };
  }

  async function solveBracketBrent(
    left: EvaluatedSample,
    right: EvaluatedSample,
  ): Promise<
    | {
        readonly ok: true;
        readonly root: EvaluatedSample;
        readonly iterations: number;
      }
    | CelestialErrorResult
  > {
    let a = left.offsetDays;
    let fa = left.residualDeg;
    let b = right.offsetDays;
    let fb = right.residualDeg;
    let sampleA = left;
    let sampleB = right;

    let c = a;
    let fc = fa;
    let d = b - a;
    let e = d;

    for (let iter = 1; iter <= maxBrentIterations; iter += 1) {
      if ((fb > 0 && fc > 0) || (fb < 0 && fc < 0)) {
        c = a;
        fc = fa;
        d = b - a;
        e = d;
      }
      if (Math.abs(fc) < Math.abs(fb)) {
        a = b;
        b = c;
        c = a;
        fa = fb;
        fb = fc;
        fc = fa;
        const tmp = sampleA;
        sampleA = sampleB;
        sampleB = tmp;
      }

      const tol1 = 2 * Number.EPSILON * Math.abs(b) + 0.5 * toleranceDays;
      const xm = 0.5 * (c - b);

      if (Math.abs(xm) <= tol1 || fb === 0) {
        return { ok: true, root: sampleB, iterations: iter };
      }

      if (Math.abs(e) >= tol1 && Math.abs(fa) > Math.abs(fb)) {
        const s = fb / fa;
        let p: number;
        let q: number;
        if (a === c) {
          p = 2 * xm * s;
          q = 1 - s;
        } else {
          const qRatio = fa / fc;
          const rRatio = fb / fc;
          p = s * (2 * xm * qRatio * (qRatio - rRatio) - (b - a) * (rRatio - 1));
          q = (qRatio - 1) * (rRatio - 1) * (s - 1);
        }
        if (p > 0) {
          q = -q;
        }
        p = Math.abs(p);
        const min1 = 3 * xm * q - Math.abs(tol1 * q);
        const min2 = Math.abs(e * q);
        if (2 * p < (min1 < min2 ? min1 : min2)) {
          e = d;
          d = p / q;
        } else {
          d = xm;
          e = d;
        }
      } else {
        d = xm;
        e = d;
      }

      a = b;
      fa = fb;
      sampleA = sampleB;

      if (Math.abs(d) > tol1) {
        b += d;
      } else {
        b += xm >= 0 ? tol1 : -tol1;
      }

      const nextRes = await evaluateAtOffset(b);
      if (!nextRes.ok) {
        return nextRes;
      }
      sampleB = nextRes.sample;
      fb = sampleB.residualDeg;
    }

    return {
      ok: false,
      code: "non_convergence",
      message: `Brent solver failed to converge within ${maxBrentIterations} iterations on bracket [${left.jdTdb}, ${right.jdTdb}] JD TDB.`,
    };
  }

  const passages: PassageEvent[] = [];
  const dedupeToleranceDays = Math.max(toleranceDays * 4, 1e-8);

  const firstRes = await evaluateAtOffset(0);
  if (!firstRes.ok) {
    return firstRes;
  }
  let prev = firstRes.sample;

  for (let step = 1; step <= numSteps; step += 1) {
    const nextOffset = step === numSteps ? spanDays : Math.min(spanDays, step * stepDays);
    const nextRes = await evaluateAtOffset(nextOffset);
    if (!nextRes.ok) {
      return nextRes;
    }
    const curr = nextRes.sample;

    const fPrev = prev.residualDeg;
    const fCurr = curr.residualDeg;
    const isExactStartHit = step === 1 && Math.abs(fPrev) <= 1e-12;
    const isSignChange =
      (fPrev < 0 && fCurr > 0) ||
      (fPrev > 0 && fCurr < 0) ||
      (fPrev !== 0 && fCurr === 0);

    // Reject antipodal +/-180 deg branch-cut jumps on circular quantities.
    const isGenuineCrossing =
      isSignChange && (!isCircular || Math.abs(fPrev) + Math.abs(fCurr) < 180);

    if (isExactStartHit) {
      const direction = fCurr >= fPrev ? "increasing" : "decreasing";
      passages.push({
        epochTdbJd: prev.jdTdb,
        epochTtJd: prev.observation.epochTtJd,
        epochUtcIso: tdbJdToUtcIso(prev.jdTdb, query.timeScaleOptions),
        valueDeg: prev.valueDeg,
        residualDeg: prev.residualDeg,
        direction,
        iterations: 0,
        observation: prev.observation,
      });
    } else if (isGenuineCrossing) {
      const direction = fCurr >= fPrev ? "increasing" : "decreasing";
      let rootSample: EvaluatedSample;
      let iterations: number;

      if (fCurr === 0) {
        rootSample = curr;
        iterations = 0;
      } else {
        const solved = await solveBracketBrent(prev, curr);
        if (!solved.ok) {
          return solved;
        }
        rootSample = solved.root;
        iterations = solved.iterations;
      }

      // Enforce half-open [startEpoch, endEpoch) interval and deduplicate shared grid roots.
      if (
        rootSample.offsetDays >= -toleranceDays &&
        rootSample.offsetDays < spanDays - toleranceDays * 0.5
      ) {
        const lastPassage = passages[passages.length - 1];
        if (
          lastPassage === undefined ||
          Math.abs(rootSample.jdTdb - lastPassage.epochTdbJd) > dedupeToleranceDays
        ) {
          passages.push({
            epochTdbJd: rootSample.jdTdb,
            epochTtJd: rootSample.observation.epochTtJd,
            epochUtcIso: tdbJdToUtcIso(rootSample.jdTdb, query.timeScaleOptions),
            valueDeg: rootSample.valueDeg,
            residualDeg: rootSample.residualDeg,
            direction,
            iterations,
            observation: rootSample.observation,
          });
        }
      }
    }

    if (query.maxPassages !== undefined && passages.length >= query.maxPassages) {
      break;
    }
    prev = curr;
  }

  return {
    ok: true,
    targetId: targetRes.body.spkId,
    quantity: query.quantity,
    targetValueDeg: normalizedTargetDeg,
    startEpochTdbJd: startJd,
    endEpochTdbJd: endJd,
    stepDays,
    samplesEvaluated,
    passages,
  };
}
