import type {
  ConvertTimeScaleOptions,
  TimeScaleInput,
  TimeScaleWarning,
  TwoPartJulianDate,
} from "@selimcan/astronomy-calendar";
import type { RefractionOption, Vec3 } from "@selimcan/sky-geometry";

/**
 * Structured error codes returned across `@selimcan/celestial-mechanics`.
 */
export type CelestialMechanicsErrorCode =
  | "same_target_and_center"
  | "out_of_coverage"
  | "unknown_body"
  | "unsupported_model"
  | "invalid_input"
  | "non_convergence"
  | "provider_error";

/**
 * Base structured failure shape returned instead of throwing for expected domain failures.
 */
export interface CelestialErrorResult<TCode extends CelestialMechanicsErrorCode = CelestialMechanicsErrorCode> {
  readonly ok: false;
  readonly code: TCode;
  readonly message: string;
}

/**
 * Classification of a resolved Solar System body or barycenter.
 */
export type BodyKind =
  | "barycenter"
  | "star"
  | "planet"
  | "satellite"
  | "dwarf_planet"
  | "asteroid"
  | "small_body"
  | "custom";

/**
 * Mapping from normalized provisional or small-body designations to NAIF SPK IDs.
 */
export type SmallBodyDesignationRegistry =
  | Readonly<Record<string, number>>
  | ReadonlyMap<string, number>;

/**
 * Accepted forms for identifying a Solar System body, barycenter, or small body.
 *
 * - `number`: direct NAIF SPK ID (`0` SSB, `10` Sun, `1..9` barycenters, `199..999` planet centers,
 *   `301` Moon, `2000001` 1 Ceres, `54509621` 2024 YR4).
 * - `string`: canonical body/barycenter name (`"earth"`, `"mars_barycenter"`, `"jupiter"`, `"ssb"`, `"emb"`),
 *   numbered asteroid string (`"1"`, `"(1)"`, `"1 Ceres"`, `"(4) Vesta"` -> `2000000 + n`),
 *   direct numeric small-body SPK ID string (`"2000001"`, `"54509621"`),
 *   or provisional designation present in the active registry (`"2024 YR4"`).
 * - `{ spkId }`: explicit NAIF SPK ID.
 * - `{ asteroidNumber }`: numbered minor planet (`>= 1` -> `2000000 + asteroidNumber`).
 * - `{ provisionalDesignation, registry? }`: provisional minor-planet designation resolved via registry.
 */
export type BodyIdentifier =
  | number
  | string
  | { readonly spkId: number; readonly name?: string }
  | { readonly asteroidNumber: number; readonly name?: string }
  | {
      readonly provisionalDesignation: string;
      readonly registry?: SmallBodyDesignationRegistry;
    };

/**
 * Options for `resolveBodyIdentifier`.
 */
export interface ResolveBodyOptions {
  /**
   * Optional custom registry for provisional designations.
   * When supplied, lookup searches this registry first (and only this registry unless
   * `includeCuratedRegistry` is explicitly set to `true`).
   */
  readonly registry?: SmallBodyDesignationRegistry;
  /**
   * When `true` and a custom `registry` is supplied, also falls back to the built-in
   * curated registry if a designation is not found in `registry`. Defaults to `false`
   * when a custom `registry` is supplied, and `true` when `registry` is omitted.
   */
  readonly includeCuratedRegistry?: boolean;
}

/**
 * Resolved body identity with explicit barycenter vs planet-center metadata.
 */
export interface ResolvedBody {
  readonly spkId: number;
  readonly canonicalName: string;
  readonly kind: BodyKind;
  readonly isBarycenter: boolean;
  /** Associated planetary system barycenter ID if applicable (for example `5` for `599`, `3` for `399`/`301`), else `null`. */
  readonly barycenterId: number | null;
  /** Associated planet center ID if this body is a planetary system barycenter (for example `599` for `5`), else `null`. */
  readonly planetCenterId: number | null;
  /** IAU minor-planet number if this body is a numbered asteroid (`2000001..2999999`), else `null`. */
  readonly asteroidNumber: number | null;
  /** Matched provisional designation if resolved through a designation registry, else `null`. */
  readonly provisionalDesignation: string | null;
}

export type ResolveBodyResult =
  | {
      readonly ok: true;
      readonly body: ResolvedBody;
    }
  | CelestialErrorResult<"unknown_body" | "invalid_input">;

/**
 * Explicit astronomical epoch input. Never relies on wall-clock time or machine local timezone.
 *
 * - `string`: ISO-8601 UTC timestamp with explicit `Z` or offset (parsed via `@selimcan/astronomy-calendar`).
 * - `TimeScaleInput`: full time-scale tagged input (`UTC`, `TAI`, `TT`, `UT1`, `TDB`) from `@selimcan/astronomy-calendar`.
 * - `{ jdTdb }`: Julian Date in Barycentric Dynamical Time (TDB).
 * - `{ jdTt }`: Julian Date in Terrestrial Time (TT).
 */
export type EpochInput =
  | string
  | TimeScaleInput
  | { readonly jdTdb: number }
  | { readonly jdTt: number };

/**
 * Resolved multi-scale representation of an epoch.
 */
export interface ResolvedEpoch {
  readonly jdTdb: number;
  readonly jdTt: number;
  readonly jdUt1: number;
  readonly epochTdbSeconds: number;
  readonly twoPartTdb: TwoPartJulianDate;
  readonly twoPartTt: TwoPartJulianDate;
  readonly twoPartUt1: TwoPartJulianDate;
  readonly timeScaleWarnings: readonly TimeScaleWarning[];
}

export type ResolveEpochResult =
  | {
      readonly ok: true;
      readonly epoch: ResolvedEpoch;
    }
  | CelestialErrorResult<"invalid_input" | "out_of_coverage">;

/**
 * WGS-84 geodetic surface observer site on Earth.
 */
export interface ObserverSite {
  /** Geodetic latitude in degrees in `[-90, 90]`, North positive. */
  readonly latitudeDeg: number;
  /** Geodetic longitude in degrees in `[-180, 180]`, East positive. */
  readonly longitudeDeg: number;
  /** Ellipsoidal elevation above the WGS-84 reference ellipsoid in meters. Defaults to `0`. */
  readonly elevationMeters?: number;
  /**
   * Optional atmospheric refraction configuration for topocentric `apparentAltitudeDeg`.
   * Defaults to `{ model: "saemundsson", pressureHpa: 1010, temperatureC: 10 }`.
   * Pass `"none"` for airless horizontal coordinates.
   */
  readonly refraction?: RefractionOption;
}

/**
 * Reference orientation frame for `stateVector`.
 */
export type ReferenceFrame =
  | "icrf"
  | "mean_equator_of_date"
  | "true_equator_of_date"
  | "mean_ecliptic_of_date"
  | "true_ecliptic_of_date";

/**
 * Observation center origin for `observeBody` and `apparentPosition`.
 */
export type ObservationOrigin = "geocentric" | "heliocentric" | "barycentric" | "topocentric";

/**
 * Physical reduction level for `observeBody`.
 *
 * - `"geometric"`: instantaneous ICRF Euclidean displacement `r_target(t_obs) - r_obs(t_obs)`.
 * - `"astrometric"`: iterative light-time retarded ICRF direction `r_target(t_emit) - r_obs(t_obs)`.
 * - `"apparent"`: light-time + solar gravitational light deflection + relativistic aberration +
 *   IAU 2006/2000B frame bias, precession, and nutation into True Equator and True Ecliptic of Date.
 */
export type ObservationCorrections = "geometric" | "astrometric" | "apparent";

/**
 * Single SPK segment traversed during a chained state evaluation.
 */
export interface ProviderSegmentTrace {
  readonly archiveIndex: number;
  readonly archiveName: string;
  readonly segmentIndex: number;
  readonly segmentName: string;
  readonly targetId: number;
  readonly centerId: number;
  /** `+1` when traversed center -> target, `-1` when traversed target -> center (negated). */
  readonly direction: 1 | -1;
  readonly dataType: number;
}

/**
 * Provenance and diagnostic metadata returned by an `EphemerisProvider`.
 */
export interface EphemerisStateMetadata {
  readonly providerName: string;
  readonly model: string;
  readonly accuracySummary: string;
  readonly usedBarycenterFallback: boolean;
  readonly segmentsUsed: readonly ProviderSegmentTrace[];
  readonly internalNames: readonly string[];
  readonly warnings: readonly string[];
}

/**
 * Successful ICRF Cartesian state returned by an `EphemerisProvider`.
 */
export interface EphemerisStateSuccess {
  readonly ok: true;
  readonly positionKm: Vec3;
  readonly velocityKmPerSec: Vec3;
  readonly targetId: number;
  readonly centerId: number;
  readonly evaluatedTargetId: number;
  readonly evaluatedCenterId: number;
  readonly epochTdbSeconds: number;
  readonly metadata: EphemerisStateMetadata;
}

/**
 * Structured error returned by an `EphemerisProvider`.
 */
export interface EphemerisStateError {
  readonly ok: false;
  readonly code: "out_of_coverage" | "unknown_body" | "unsupported_model" | "invalid_input" | "provider_error";
  readonly message: string;
  readonly details?: {
    readonly targetId?: number;
    readonly centerId?: number;
    readonly epochTdbSeconds?: number;
    readonly availableCoverageTdbSeconds?: readonly (readonly [number, number])[];
  };
}

export type EphemerisStateResult = EphemerisStateSuccess | EphemerisStateError;

/**
 * Time coverage intervals (in TDB seconds past J2000.0) reported for a body.
 */
export interface EphemerisBodyCoverage {
  readonly bodyId: number;
  readonly intervalsTdbSeconds: readonly (readonly [number, number])[];
}

/**
 * Pluggable ephemeris backend contract returning ICRF Cartesian states in km and km/s.
 */
export interface EphemerisProvider {
  readonly name: string;
  readonly model: string;
  readonly accuracySummary: string;
  readonly supportedBodies?: readonly number[];
  readonly coverageTdbSeconds?: readonly [number, number] | null;
  getStateIcrf(
    targetId: number,
    centerId: number,
    epochTdbSeconds: number,
  ): Promise<EphemerisStateResult> | EphemerisStateResult;
  getCoverage?(bodyId?: number): readonly EphemerisBodyCoverage[];
}

/**
 * Options for `createSpkEphemerisProvider`.
 */
export interface SpkEphemerisProviderOptions {
  /** Custom human-readable provider label. Defaults to `"spk"`. */
  readonly name?: string;
  /**
   * When `true`, allows substituting a planetary system barycenter (`4..9`, and `1..2` if absent)
   * when planet center (`499..999`, `199..299`) is not present in the loaded SPK archives.
   * Earth (`399`) and Moon (`301`) are NEVER substituted with EMB (`3`).
   * Defaults to `false`.
   */
  readonly fallbackBarycenterForOuterPlanets?: boolean;
  /**
   * NAIF reference frame IDs accepted as ICRF/J2000. Defaults to `[1]`.
   */
  readonly allowedFrameIds?: readonly number[];
}

/**
 * Options for `createAnalyticEphemerisProvider`.
 */
export interface AnalyticEphemerisProviderOptions {
  /** Custom human-readable provider label. Defaults to `"analytic-keplerian-j2000"`. */
  readonly name?: string;
  /**
   * When `true`, extends coverage from Standish Table 1 (1800 to 2050 CE) to Standish
   * Table 2a/2b (-3000 to +3000 CE). Defaults to `false` (strict 1800 to 2050 CE Table 1 range).
   */
  readonly extendedRange?: boolean;
}

/**
 * Options for `createCompositeEphemerisProvider`.
 */
export interface CompositeEphemerisProviderOptions {
  /** Custom human-readable provider label. Defaults to `"composite"`. */
  readonly name?: string;
}

/**
 * Output of `nutationIau2000B`.
 */
export interface NutationResult {
  readonly dPsiRad: number;
  readonly dEpsRad: number;
  readonly dPsiArcsec: number;
  readonly dEpsArcsec: number;
  readonly dPsiDeg: number;
  readonly dEpsDeg: number;
}

/**
 * Output of `equationOfEquinoxesIau2000B`.
 */
export interface EquationOfEquinoxesResult {
  readonly equationOfEquinoxesRad: number;
  readonly equationOfEquinoxesDeg: number;
  readonly equationOfEquinoxesArcsec: number;
  readonly dPsiRad: number;
  readonly meanObliquityDeg: number;
}

/**
 * Output of `fukushimaWilliamsAnglesIau2006`.
 */
export interface FukushimaWilliamsAngles {
  readonly gambRad: number;
  readonly phibRad: number;
  readonly psibRad: number;
  readonly epsaRad: number;
}

/**
 * Options for `applyGravitationalDeflection`.
 */
export interface GravitationalDeflectionOptions {
  /**
   * Unit vector from Sun to target in ICRF for finite-distance Solar System bodies.
   * When omitted, uses the distant-star limit (`targetHeliocentricDir = targetDir`).
   */
  readonly targetHeliocentricDir?: Vec3;
  /**
   * Threshold on `1 + dot(q, e)` below which deflection is clamped to zero (for rays passing
   * through the Sun itself). Defaults to `1e-10`.
   */
  readonly solarDiskThreshold?: number;
}

/**
 * Output of `topocentricObserverState`.
 */
export interface TopocentricObserverState {
  /** Geocentric observer position vector rotated into ICRF, in kilometers. */
  readonly positionKm: Vec3;
  /** Observer velocity vector due to Earth's rotation in ICRF, in kilometers per second. */
  readonly velocityKmPerSec: Vec3;
  /** Earth-fixed WGS-84 ITRF position vector in kilometers. */
  readonly positionItrfKm: Vec3;
  /** Greenwich Apparent Sidereal Time in degrees `[0, 360)`. */
  readonly gastDeg: number;
  /** Local Apparent Sidereal Time in degrees `[0, 360)`. */
  readonly localSiderealTimeDeg: number;
}

/**
 * Query parameters for `stateVector`.
 */
export interface StateVectorQuery {
  readonly target: BodyIdentifier;
  readonly center: BodyIdentifier;
  readonly epoch: EpochInput;
  /** Output reference frame orientation. Defaults to `"icrf"`. */
  readonly frame?: ReferenceFrame;
  readonly provider: EphemerisProvider;
  /** Optional WGS-84 topocentric observer site (valid only when `center` resolves to Earth `399`). */
  readonly observer?: ObserverSite;
  readonly timeScaleOptions?: ConvertTimeScaleOptions;
  readonly bodyRegistry?: SmallBodyDesignationRegistry;
}

/**
 * Metadata returned by `stateVector`.
 */
export interface StateVectorMetadata extends EphemerisStateMetadata {
  readonly timeScaleWarnings: readonly TimeScaleWarning[];
  readonly topocentric: boolean;
}

/**
 * Successful result of `stateVector`.
 */
export interface StateVectorSuccess {
  readonly ok: true;
  readonly positionKm: Vec3;
  readonly velocityKmPerSec: Vec3;
  readonly positionAu: Vec3;
  readonly velocityAuPerDay: Vec3;
  readonly distanceKm: number;
  readonly distanceAu: number;
  readonly lightTimeSeconds: number;
  readonly frame: ReferenceFrame;
  readonly centerId: number;
  readonly targetId: number;
  readonly epochTdbJd: number;
  readonly epochTtJd: number;
  readonly metadata: StateVectorMetadata;
}

export type StateVectorResult = StateVectorSuccess | CelestialErrorResult;

/**
 * Query parameters for `observeBody`.
 */
export interface ObserveBodyQuery {
  readonly target: BodyIdentifier;
  readonly epoch: EpochInput;
  readonly provider: EphemerisProvider;
  /**
   * Observation center. Defaults to `"topocentric"` when `observer` is provided,
   * otherwise `"geocentric"`.
   */
  readonly origin?: ObservationOrigin;
  /**
   * Reduction level. Defaults to `"apparent"`.
   */
  readonly corrections?: ObservationCorrections;
  /** Required when `origin === "topocentric"`. Forbidden for non-topocentric origins. */
  readonly observer?: ObserverSite;
  /** Toggle solar gravitational light deflection when `corrections === "apparent"`. Defaults to `true`. */
  readonly applyLightDeflection?: boolean;
  /** Toggle relativistic aberration when `corrections === "apparent"`. Defaults to `true`. */
  readonly applyAberration?: boolean;
  /** Maximum iterations for light-time convergence (`astrometric`/`apparent`). Defaults to `12`. */
  readonly maxLightTimeIterations?: number;
  /** Convergence tolerance for light-time delay in seconds. Defaults to `1e-9`. */
  readonly lightTimeToleranceSeconds?: number;
  readonly timeScaleOptions?: ConvertTimeScaleOptions;
  readonly bodyRegistry?: SmallBodyDesignationRegistry;
}

/**
 * Query parameters for `apparentPosition`.
 */
export type ApparentPositionQuery = Omit<ObserveBodyQuery, "corrections">;

/**
 * Metadata returned by `observeBody` and `apparentPosition`.
 */
export interface ObserveBodyMetadata extends EphemerisStateMetadata {
  readonly timeScaleWarnings: readonly TimeScaleWarning[];
  readonly lightTimeIterations: number;
  readonly lightDeflectionApplied: boolean;
  readonly aberrationApplied: boolean;
  readonly obliquityDeg: number;
  readonly nutationLongitudeArcsec: number | null;
  readonly nutationObliquityArcsec: number | null;
}

/**
 * Successful result of `observeBody` and `apparentPosition`.
 */
export interface ObserveBodySuccess {
  readonly ok: true;
  readonly targetId: number;
  readonly centerId: number;
  readonly origin: ObservationOrigin;
  readonly corrections: ObservationCorrections;
  readonly frame: "icrf" | "true_equator_of_date";
  readonly epochTdbJd: number;
  readonly epochTtJd: number;
  readonly emissionEpochTdbJd: number;
  /** Right ascension in degrees `[0, 360)`, or `null` at exact celestial pole. */
  readonly raDeg: number | null;
  /** Declination in degrees `[-90, 90]`. */
  readonly decDeg: number;
  /** Ecliptic longitude in degrees `[0, 360)` (J2000 for geometric/astrometric, true of date for apparent), or `null` at ecliptic pole. */
  readonly eclipticLonDeg: number | null;
  /** Ecliptic latitude in degrees `[-90, 90]`. */
  readonly eclipticLatDeg: number;
  readonly distanceKm: number;
  readonly distanceAu: number;
  readonly lightTimeSeconds: number;
  /** Apparent line-of-sight range rate in km/s (positive moving away from observer). */
  readonly rangeRateKmPerSec: number;
  /** Angular separation from the Sun in degrees `[0, 180]`, or `null` for the Sun, heliocentric origin, or when Sun state is unavailable. */
  readonly elongationDeg: number | null;
  /** Sun-target-observer phase angle in degrees `[0, 180]`, or `null` when undefined or Sun state is unavailable. */
  readonly phaseAngleDeg: number | null;
  /** Circular-disk illuminated fraction `(1 + cos(phase)) / 2` in `[0, 1]`, or `null` when `phaseAngleDeg` is `null`. */
  readonly illuminatedFraction: number | null;
  /** Airless geometric altitude in degrees `[-90, 90]` when topocentric, else `null`. */
  readonly altitudeDeg: number | null;
  /** Refracted apparent altitude in degrees `[-90, 90]` when topocentric, else `null`. */
  readonly apparentAltitudeDeg: number | null;
  /** Atmospheric refraction shift (`apparentAltitudeDeg - altitudeDeg`) in degrees when topocentric, else `null`. */
  readonly refractionDeg: number | null;
  /** Azimuth clockwise from true North in `[0, 360)` when topocentric and away from zenith/nadir, else `null`. */
  readonly azimuthDeg: number | null;
  /** Local hour angle in `[-180, 180)` when topocentric and away from celestial poles, else `null`. */
  readonly hourAngleDeg: number | null;
  /** Parallactic angle in `[-180, 180)` when topocentric and defined, else `null`. */
  readonly parallacticAngleDeg: number | null;
  /** Local Apparent Sidereal Time in `[0, 360)` when topocentric, else `null`. */
  readonly localSiderealTimeDeg: number | null;
  /** Unit direction vector in the output equatorial `frame`. */
  readonly direction: Vec3;
  readonly metadata: ObserveBodyMetadata;
}

export type ObserveBodyResult = ObserveBodySuccess | CelestialErrorResult;

/**
 * Angular observable quantity supported by `searchPassages`.
 */
export type PassageQuantity = "eclipticLonDeg" | "raDeg" | "elongationDeg";

/**
 * Query parameters for `searchPassages`.
 */
export interface SearchPassagesQuery {
  readonly target: BodyIdentifier;
  readonly quantity: PassageQuantity;
  /** Target value in degrees (`[0, 360)` wrapped for `eclipticLonDeg`/`raDeg`, `[0, 180]` for `elongationDeg`). */
  readonly targetValueDeg: number;
  /** Inclusive start of the half-open search interval `[startEpoch, endEpoch)`. */
  readonly startEpoch: EpochInput;
  /** Exclusive end of the half-open search interval `[startEpoch, endEpoch)`. */
  readonly endEpoch: EpochInput;
  readonly provider: EphemerisProvider;
  readonly origin?: ObservationOrigin;
  readonly observer?: ObserverSite;
  readonly corrections?: ObservationCorrections;
  /** Coarse sampling step in days used to bracket roots (including retrograde loops). */
  readonly stepDays?: number;
  /** Root time convergence tolerance in seconds. Defaults to `0.01`. */
  readonly toleranceSeconds?: number;
  /** Maximum coarse grid steps allowed. Defaults to `5000`. */
  readonly maxSteps?: number;
  /** Maximum Brent solver iterations per bracket. Defaults to `64`. */
  readonly maxBrentIterations?: number;
  /** Optional limit on total passages returned. */
  readonly maxPassages?: number;
  readonly timeScaleOptions?: ConvertTimeScaleOptions;
  readonly bodyRegistry?: SmallBodyDesignationRegistry;
}

/**
 * Single verified root crossing returned by `searchPassages`.
 */
export interface PassageEvent {
  readonly epochTdbJd: number;
  readonly epochTtJd: number;
  readonly epochUtcIso: string | null;
  readonly valueDeg: number;
  readonly residualDeg: number;
  /** `"increasing"` for prograde/rising crossing, `"decreasing"` for retrograde/falling crossing. */
  readonly direction: "increasing" | "decreasing";
  readonly iterations: number;
  readonly observation: ObserveBodySuccess;
}

/**
 * Successful result of `searchPassages`.
 */
export interface SearchPassagesSuccess {
  readonly ok: true;
  readonly targetId: number;
  readonly quantity: PassageQuantity;
  readonly targetValueDeg: number;
  readonly startEpochTdbJd: number;
  readonly endEpochTdbJd: number;
  readonly stepDays: number;
  readonly samplesEvaluated: number;
  readonly passages: readonly PassageEvent[];
}

export type SearchPassagesResult = SearchPassagesSuccess | CelestialErrorResult;
