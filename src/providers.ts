import { stateAt, type SpkArchive, type SpkSegment } from "@selimcan/spk-reader";
import type { Vec3 } from "@selimcan/sky-geometry";
import type {
  CompositeEphemerisProviderOptions,
  EphemerisBodyCoverage,
  EphemerisProvider,
  EphemerisStateError,
  EphemerisStateResult,
  ProviderSegmentTrace,
  SpkEphemerisProviderOptions,
} from "./types.js";

/**
 * Planet center -> planetary system barycenter map allowed ONLY when the caller
 * explicitly enables `fallbackBarycenterForOuterPlanets: true`.
 * Earth (399) and Moon (301) are intentionally excluded because Earth is ~4671 km
 * from the Earth-Moon Barycenter (3).
 */
const BARYCENTER_FALLBACK_MAP = new Map<number, number>([
  [199, 1],
  [299, 2],
  [499, 4],
  [599, 5],
  [699, 6],
  [799, 7],
  [899, 8],
  [999, 9],
]);

interface IndexedSegment {
  readonly archiveIndex: number;
  readonly archive: SpkArchive;
  readonly archiveName: string;
  readonly segment: SpkSegment;
}

interface GraphEdge {
  readonly to: number;
  readonly indexed: IndexedSegment;
  readonly direction: 1 | -1;
}

function mergeIntervals(
  intervals: readonly (readonly [number, number])[],
): readonly (readonly [number, number])[] {
  if (intervals.length <= 1) {
    return intervals;
  }
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [start, end] of sorted) {
    const prev = merged[merged.length - 1];
    if (prev !== undefined && start <= prev[1]) {
      prev[1] = Math.max(prev[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

function findShortestPath(
  adjacency: ReadonlyMap<number, readonly GraphEdge[]>,
  startId: number,
  goalId: number,
): readonly GraphEdge[] | null {
  if (startId === goalId) {
    return [];
  }
  const startEdges = adjacency.get(startId);
  if (startEdges === undefined || startEdges.length === 0) {
    return null;
  }

  const visited = new Set<number>([startId]);
  const parent = new Map<number, { readonly from: number; readonly edge: GraphEdge }>();
  const queue: number[] = [startId];
  let head = 0;

  while (head < queue.length) {
    const current = queue[head++]!;
    const edges = adjacency.get(current);
    if (edges === undefined) {
      continue;
    }
    for (const edge of edges) {
      if (visited.has(edge.to)) {
        continue;
      }
      visited.add(edge.to);
      parent.set(edge.to, { from: current, edge });
      if (edge.to === goalId) {
        const path: GraphEdge[] = [];
        let cursor = goalId;
        while (cursor !== startId) {
          const step = parent.get(cursor)!;
          path.push(step.edge);
          cursor = step.from;
        }
        path.reverse();
        return path;
      }
      queue.push(edge.to);
    }
  }

  return null;
}

function buildAdjacency(segments: readonly IndexedSegment[]): Map<number, GraphEdge[]> {
  // Honor NAIF precedence: later archives and later segments in file order win for identical (target, center).
  const latestPair = new Map<string, IndexedSegment>();
  for (const item of segments) {
    const key = `${item.segment.targetId}:${item.segment.centerId}`;
    latestPair.set(key, item);
  }

  const adj = new Map<number, GraphEdge[]>();
  const pushEdge = (from: number, edge: GraphEdge): void => {
    const list = adj.get(from);
    if (list === undefined) {
      adj.set(from, [edge]);
    } else {
      list.push(edge);
    }
  };

  for (const item of latestPair.values()) {
    const { targetId, centerId } = item.segment;
    pushEdge(centerId, { to: targetId, indexed: item, direction: 1 });
    pushEdge(targetId, { to: centerId, indexed: item, direction: -1 });
  }
  return adj;
}

function isSupportedSegment(segment: SpkSegment, allowedFrames: ReadonlySet<number>): boolean {
  return (
    (segment.dataType === 2 || segment.dataType === 3) && allowedFrames.has(segment.frameId)
  );
}

/**
 * Wraps one or more `@selimcan/spk-reader` `SpkArchive` handles into an `EphemerisProvider`
 * using shortest-path graph chaining across SPK segments (including negative segment reversal
 * and multi-archive chaining).
 *
 * Planet centers (for example `599` Jupiter) are NEVER silently conflated with planetary
 * system barycenters (for example `5` Jupiter Barycenter) unless
 * `options.fallbackBarycenterForOuterPlanets` is explicitly set to `true`.
 * Never falls back to an analytic model when out of coverage.
 */
export function createSpkEphemerisProvider(
  archivesInput: SpkArchive | readonly SpkArchive[],
  options?: SpkEphemerisProviderOptions,
): EphemerisProvider {
  const archives: readonly SpkArchive[] = Array.isArray(archivesInput)
    ? archivesInput
    : [archivesInput];
  const providerName = options?.name ?? "spk";
  const fallbackBarycenter = options?.fallbackBarycenterForOuterPlanets ?? false;
  const allowedFrames = new Set<number>(options?.allowedFrameIds ?? [1]);

  const indexedSegments: IndexedSegment[] = [];
  const bodyIntervalsMap = new Map<number, [number, number][]>();
  const allBodiesSet = new Set<number>();
  let globalMin = Infinity;
  let globalMax = -Infinity;

  for (let aIdx = 0; aIdx < archives.length; aIdx += 1) {
    const archive = archives[aIdx]!;
    const archiveName = archive.header.internalName || `archive_${aIdx}`;
    for (const seg of archive.segments) {
      indexedSegments.push({
        archiveIndex: aIdx,
        archive,
        archiveName,
        segment: seg,
      });
      allBodiesSet.add(seg.targetId);
      allBodiesSet.add(seg.centerId);
      globalMin = Math.min(globalMin, seg.startEpochTdbSeconds);
      globalMax = Math.max(globalMax, seg.endEpochTdbSeconds);

      for (const id of [seg.targetId, seg.centerId]) {
        const list = bodyIntervalsMap.get(id);
        const span: [number, number] = [seg.startEpochTdbSeconds, seg.endEpochTdbSeconds];
        if (list === undefined) {
          bodyIntervalsMap.set(id, [span]);
        } else {
          list.push(span);
        }
      }
    }
  }

  const supportedBodies = [...allBodiesSet].sort((a, b) => a - b);
  const coverageTdbSeconds: readonly [number, number] | null =
    indexedSegments.length > 0 ? [globalMin, globalMax] : null;
  const mergedBodyCoverage = new Map<number, readonly (readonly [number, number])[]>();
  for (const [id, spans] of bodyIntervalsMap.entries()) {
    mergedBodyCoverage.set(id, mergeIntervals(spans));
  }

  const allArchiveInternalNames = [
    ...new Set(archives.map((a) => a.header.internalName).filter((n) => n.length > 0)),
  ];
  const model =
    allArchiveInternalNames.length > 0
      ? `spk:${allArchiveInternalNames.join("+")}`
      : "spk";
  const accuracySummary =
    "Full loaded SPK Chebyshev ephemeris precision (typically sub-milliarcsecond for JPL DE440/DE441)";

  function describeMissingBodyHint(bodyId: number): string {
    const baryId = BARYCENTER_FALLBACK_MAP.get(bodyId);
    if (baryId !== undefined && allBodiesSet.has(baryId) && !allBodiesSet.has(bodyId)) {
      return ` Planet center ${bodyId} is not present in the loaded SPK archive(s), though barycenter ${baryId} is available. Load a planetary satellite kernel, query barycenter ${baryId} explicitly, or enable fallbackBarycenterForOuterPlanets: true.`;
    }
    return "";
  }

  return {
    name: providerName,
    model,
    accuracySummary,
    supportedBodies,
    coverageTdbSeconds,

    getCoverage(bodyId?: number): readonly EphemerisBodyCoverage[] {
      if (bodyId !== undefined) {
        const intervals = mergedBodyCoverage.get(bodyId);
        return intervals === undefined ? [] : [{ bodyId, intervalsTdbSeconds: intervals }];
      }
      return supportedBodies.map((id) => ({
        bodyId: id,
        intervalsTdbSeconds: mergedBodyCoverage.get(id) ?? [],
      }));
    },

    async getStateIcrf(
      targetId: number,
      centerId: number,
      epochTdbSeconds: number,
    ): Promise<EphemerisStateResult> {
      if (!Number.isSafeInteger(targetId) || !Number.isSafeInteger(centerId)) {
        return {
          ok: false,
          code: "invalid_input",
          message: "targetId and centerId must be safe integers.",
        };
      }
      if (!Number.isFinite(epochTdbSeconds)) {
        return {
          ok: false,
          code: "invalid_input",
          message: `epochTdbSeconds must be finite, received ${String(epochTdbSeconds)}.`,
        };
      }
      if (indexedSegments.length === 0) {
        return {
          ok: false,
          code: "out_of_coverage",
          message: "SPK ephemeris provider has no loaded segments.",
          details: { targetId, centerId, epochTdbSeconds, availableCoverageTdbSeconds: [] },
        };
      }

      const coveringAll = indexedSegments.filter(
        (item) =>
          item.segment.startEpochTdbSeconds <= epochTdbSeconds &&
          epochTdbSeconds <= item.segment.endEpochTdbSeconds,
      );

      // Apply NAIF last-archive / last-segment precedence over ALL covering segments first
      // so an overriding segment with an unsupported dataType or disallowed frameId can never
      // be bypassed to silently evaluate an older segment or mislabel a non-ICRF frame as ICRF.
      const allCoveringAdj = buildAdjacency(coveringAll);
      let evalTargetId = targetId;
      let evalCenterId = centerId;
      let usedBarycenterFallback = false;
      const warnings: string[] = [];

      let path = findShortestPath(allCoveringAdj, evalCenterId, evalTargetId);

      // Optional explicit barycenter substitution for outer planet centers (never Earth 399 or Moon 301).
      if (path === null && fallbackBarycenter) {
        const fallbackTarget = allCoveringAdj.has(targetId)
          ? targetId
          : (BARYCENTER_FALLBACK_MAP.get(targetId) ?? targetId);
        const fallbackCenter = allCoveringAdj.has(centerId)
          ? centerId
          : (BARYCENTER_FALLBACK_MAP.get(centerId) ?? centerId);

        if (fallbackTarget !== targetId || fallbackCenter !== centerId) {
          const fallbackPath = findShortestPath(allCoveringAdj, fallbackCenter, fallbackTarget);
          if (fallbackPath !== null) {
            evalTargetId = fallbackTarget;
            evalCenterId = fallbackCenter;
            path = fallbackPath;
            usedBarycenterFallback = true;
            if (fallbackTarget !== targetId) {
              warnings.push(
                `Substituted planetary barycenter ${fallbackTarget} for missing planet center ${targetId} (fallbackBarycenterForOuterPlanets=true).`,
              );
            }
            if (fallbackCenter !== centerId) {
              warnings.push(
                `Substituted planetary barycenter ${fallbackCenter} for missing planet center ${centerId} (fallbackBarycenterForOuterPlanets=true).`,
              );
            }
          }
        }
      }

      if (path !== null) {
        const badEdge = path.find((e) => !isSupportedSegment(e.indexed.segment, allowedFrames));
        if (badEdge !== undefined) {
          const seg = badEdge.indexed.segment;
          return {
            ok: false,
            code: "unsupported_model",
            message: `Winning SPK segment ${seg.segmentIndex} (${seg.targetId} relative to ${seg.centerId}) uses unsupported dataType=${seg.dataType} or frameId=${seg.frameId}. Only Type 2/3 segments in allowed ICRF/J2000 frames are supported.`,
          };
        }
      }

      if (path === null) {
        const hint = `${describeMissingBodyHint(targetId)}${describeMissingBodyHint(centerId)}`;
        const targetIntervals = mergedBodyCoverage.get(targetId) ?? [];
        const centerIntervals = mergedBodyCoverage.get(centerId) ?? [];
        const availableCoverageTdbSeconds =
          targetIntervals.length > 0 ? targetIntervals : centerIntervals;

        return {
          ok: false,
          code: "out_of_coverage",
          message: `No SPK segment chain connects center ${centerId} to target ${targetId} at epoch ${epochTdbSeconds} TDB s.${hint}`,
          details: {
            targetId,
            centerId,
            epochTdbSeconds,
            availableCoverageTdbSeconds,
          },
        };
      }

      let px = 0;
      let py = 0;
      let pz = 0;
      let vx = 0;
      let vy = 0;
      let vz = 0;
      const segmentsUsed: ProviderSegmentTrace[] = [];
      const internalNamesSet = new Set<string>();

      for (const edge of path) {
        const { archive, archiveIndex, archiveName, segment } = edge.indexed;
        const evalRes = await stateAt(archive, {
          targetId: segment.targetId,
          centerId: segment.centerId,
          epochTdbSeconds,
        });
        if (!evalRes.ok) {
          if (evalRes.code === "unsupported_segment_type") {
            return {
              ok: false,
              code: "unsupported_model",
              message: evalRes.message,
            };
          }
          if (evalRes.code === "out_of_coverage") {
            return {
              ok: false,
              code: "out_of_coverage",
              message: evalRes.message,
              details: { targetId, centerId, epochTdbSeconds },
            };
          }
          return {
            ok: false,
            code: "provider_error",
            message: `SPK evaluation failed (${evalRes.code}): ${evalRes.message}`,
          };
        }

        if (!allowedFrames.has(evalRes.frameId)) {
          return {
            ok: false,
            code: "unsupported_model",
            message: `Evaluated SPK segment ${evalRes.segmentIndex} (${segment.targetId} relative to ${segment.centerId}) uses disallowed frameId=${evalRes.frameId}.`,
          };
        }

        const sign = edge.direction;
        px += sign * evalRes.positionKm[0];
        py += sign * evalRes.positionKm[1];
        pz += sign * evalRes.positionKm[2];
        vx += sign * evalRes.velocityKmPerSec[0];
        vy += sign * evalRes.velocityKmPerSec[1];
        vz += sign * evalRes.velocityKmPerSec[2];

        segmentsUsed.push({
          archiveIndex,
          archiveName,
          segmentIndex: evalRes.segmentIndex,
          segmentName: evalRes.metadata.segmentName,
          targetId: segment.targetId,
          centerId: segment.centerId,
          direction: sign,
          dataType: evalRes.dataType,
        });
        if (archive.header.internalName.length > 0) {
          internalNamesSet.add(archive.header.internalName);
        }
      }

      const positionKm: Vec3 = [px, py, pz];
      const velocityKmPerSec: Vec3 = [vx, vy, vz];

      return {
        ok: true,
        positionKm,
        velocityKmPerSec,
        targetId,
        centerId,
        evaluatedTargetId: evalTargetId,
        evaluatedCenterId: evalCenterId,
        epochTdbSeconds,
        metadata: {
          providerName,
          model,
          accuracySummary,
          usedBarycenterFallback,
          segmentsUsed,
          internalNames: [...internalNamesSet],
          warnings,
        },
      };
    },
  };
}

/**
 * Composes multiple `EphemerisProvider` instances in explicit caller-defined priority order.
 * Only falls through from one provider to the next when the caller explicitly constructs a
 * composite provider.
 */
export function createCompositeEphemerisProvider(
  providers: readonly EphemerisProvider[],
  options?: CompositeEphemerisProviderOptions,
): EphemerisProvider {
  const list = [...providers];
  const providerName = options?.name ?? "composite";
  const model =
    list.length > 0 ? `composite(${list.map((p) => p.model).join(", ")})` : "composite(empty)";
  const accuracySummary =
    list.length > 0
      ? list.map((p) => `${p.name}: ${p.accuracySummary}`).join("; ")
      : "No child providers configured";

  const bodySet = new Set<number>();
  let minCov = Infinity;
  let maxCov = -Infinity;
  let hasCov = false;

  for (const p of list) {
    if (p.supportedBodies !== undefined) {
      for (const id of p.supportedBodies) {
        bodySet.add(id);
      }
    }
    if (p.coverageTdbSeconds !== undefined && p.coverageTdbSeconds !== null) {
      minCov = Math.min(minCov, p.coverageTdbSeconds[0]);
      maxCov = Math.max(maxCov, p.coverageTdbSeconds[1]);
      hasCov = true;
    }
  }

  return {
    name: providerName,
    model,
    accuracySummary,
    supportedBodies: [...bodySet].sort((a, b) => a - b),
    coverageTdbSeconds: hasCov ? [minCov, maxCov] : null,

    getCoverage(bodyId?: number): readonly EphemerisBodyCoverage[] {
      const byBody = new Map<number, [number, number][]>();
      for (const p of list) {
        if (p.getCoverage === undefined) {
          continue;
        }
        for (const entry of p.getCoverage(bodyId)) {
          const existing = byBody.get(entry.bodyId);
          const spans = entry.intervalsTdbSeconds.map(
            ([s, e]) => [s, e] as [number, number],
          );
          if (existing === undefined) {
            byBody.set(entry.bodyId, spans);
          } else {
            existing.push(...spans);
          }
        }
      }
      return [...byBody.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([id, spans]) => ({
          bodyId: id,
          intervalsTdbSeconds: mergeIntervals(spans),
        }));
    },

    async getStateIcrf(
      targetId: number,
      centerId: number,
      epochTdbSeconds: number,
    ): Promise<EphemerisStateResult> {
      if (list.length === 0) {
        return {
          ok: false,
          code: "out_of_coverage",
          message: "Composite ephemeris provider contains no child providers.",
          details: { targetId, centerId, epochTdbSeconds, availableCoverageTdbSeconds: [] },
        };
      }

      let lastError: EphemerisStateError | null = null;
      const fallbackWarnings: string[] = [];

      for (let i = 0; i < list.length; i += 1) {
        const child = list[i]!;
        const res = await child.getStateIcrf(targetId, centerId, epochTdbSeconds);
        if (res.ok) {
          if (fallbackWarnings.length === 0) {
            return res;
          }
          return {
            ...res,
            metadata: {
              ...res.metadata,
              warnings: [...fallbackWarnings, ...res.metadata.warnings],
            },
          };
        }
        if (res.code === "invalid_input" || res.code === "provider_error") {
          return res;
        }
        lastError = res;
        fallbackWarnings.push(
          `Provider "${child.name}" did not cover (${targetId}, ${centerId}) at ${epochTdbSeconds} TDB s (${res.code}); fell through to next provider in composite order.`,
        );
      }

      return (
        lastError ?? {
          ok: false,
          code: "out_of_coverage",
          message: `No child provider in "${providerName}" covered (${targetId}, ${centerId}) at ${epochTdbSeconds} TDB s.`,
        }
      );
    },
  };
}
