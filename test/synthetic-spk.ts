import { DAF_RECORD_BYTES, openSpk, type SpkArchive } from "@selimcan/spk-reader";

export interface SyntheticLinearSegmentSpec {
  readonly name: string;
  readonly targetId: number;
  readonly centerId: number;
  readonly frameId?: number;
  readonly dataType?: number;
  readonly startEpochTdbSeconds: number;
  readonly endEpochTdbSeconds: number;
  /** Position at segment midpoint in km. */
  readonly midPositionKm: readonly [number, number, number];
  /** Constant velocity across segment in km/s. */
  readonly velocityKmPerSec: readonly [number, number, number];
}

function writeAscii(view: Uint8Array, offset: number, text: string, width: number): void {
  for (let i = 0; i < width; i += 1) {
    view[offset + i] = i < text.length ? text.charCodeAt(i) & 0x7f : 0x20;
  }
}

/**
 * Builds an in-memory little-endian NAIF DAF/SPK binary archive with Type 2 (linear Chebyshev
 * degree 1) or custom-type segments for offline testing of SPK graph chaining and error handling.
 */
export async function buildSyntheticSpkArchive(
  internalName: string,
  segments: readonly SyntheticLinearSegmentSpec[],
): Promise<SpkArchive> {
  // Record 1: DAF file record (bytes 0..1023)
  // Record 2: Summary record (bytes 1024..2047), holds up to 25 SPK summaries (40 bytes each)
  // Record 3: Name record (bytes 2048..3071), holds up to 25 40-byte segment names
  // Record 4+: Double-precision segment payload (1-based double addresses starting at 385)
  const doublesPerRecord = DAF_RECORD_BYTES / 8; // 128
  const dataStartDoubleAddr = 3 * doublesPerRecord + 1; // 385

  // Each Type 2 record with 2 Chebyshev coeffs per axis (c0 = mid, c1 = vel * radius):
  // [mid, radius, cx0, cx1, cy0, cy1, cz0, cz1] = 8 doubles, followed by 4 directory doubles:
  // [init, intlen, rsize=8, nrec=1] -> total 12 doubles per segment!
  const doublesPerSegment = 12;
  const totalDataDoubles = segments.length * doublesPerSegment;
  const totalDataRecords = Math.max(1, Math.ceil(totalDataDoubles / doublesPerRecord));
  const totalRecords = 3 + totalDataRecords;
  const buffer = new ArrayBuffer(totalRecords * DAF_RECORD_BYTES);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Record 1: DAF File Record
  writeAscii(bytes, 0, "DAF/SPK ", 8);
  view.setInt32(8, 2, true); // ND = 2
  view.setInt32(12, 6, true); // NI = 6
  writeAscii(bytes, 16, internalName, 60);
  view.setInt32(76, 2, true); // FWARD = record 2
  view.setInt32(80, 2, true); // BWARD = record 2
  const firstFreeAddr = dataStartDoubleAddr + totalDataDoubles;
  view.setInt32(84, firstFreeAddr, true);
  writeAscii(bytes, 88, "LTL-IEEE", 8);

  // Record 2: Summary Record control doubles (next=0, prev=0, nsum=segments.length)
  const sumRecOffset = 1 * DAF_RECORD_BYTES;
  view.setFloat64(sumRecOffset + 0, 0, true);
  view.setFloat64(sumRecOffset + 8, 0, true);
  view.setFloat64(sumRecOffset + 16, segments.length, true);

  // Record 3: Name Record
  const nameRecOffset = 2 * DAF_RECORD_BYTES;

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const startAddr = dataStartDoubleAddr + i * doublesPerSegment;
    const endAddr = startAddr + doublesPerSegment - 1;
    const midEpoch = 0.5 * (seg.startEpochTdbSeconds + seg.endEpochTdbSeconds);
    const radius = 0.5 * (seg.endEpochTdbSeconds - seg.startEpochTdbSeconds);
    const intlen = seg.endEpochTdbSeconds - seg.startEpochTdbSeconds;

    // 40-byte summary: 2 float64 + 6 int32
    const sOff = sumRecOffset + 24 + i * 40;
    view.setFloat64(sOff + 0, seg.startEpochTdbSeconds, true);
    view.setFloat64(sOff + 8, seg.endEpochTdbSeconds, true);
    view.setInt32(sOff + 16, seg.targetId, true);
    view.setInt32(sOff + 20, seg.centerId, true);
    view.setInt32(sOff + 24, seg.frameId ?? 1, true);
    view.setInt32(sOff + 28, seg.dataType ?? 2, true);
    view.setInt32(sOff + 32, startAddr, true);
    view.setInt32(sOff + 36, endAddr, true);

    // 40-byte segment name
    writeAscii(bytes, nameRecOffset + i * 40, seg.name, 40);

    // Payload doubles at 1-based DAF double address startAddr
    const dByteOff = (startAddr - 1) * 8;
    const values = [
      midEpoch,
      radius,
      seg.midPositionKm[0],
      seg.velocityKmPerSec[0] * radius,
      seg.midPositionKm[1],
      seg.velocityKmPerSec[1] * radius,
      seg.midPositionKm[2],
      seg.velocityKmPerSec[2] * radius,
      seg.startEpochTdbSeconds,
      intlen,
      8, // RSIZE
      1, // NREC
    ];
    for (let k = 0; k < values.length; k += 1) {
      view.setFloat64(dByteOff + k * 8, values[k]!, true);
    }
  }

  const opened = await openSpk(bytes);
  if (!opened.ok) {
    throw new Error(`Failed to open synthetic SPK archive: ${opened.code}: ${opened.message}`);
  }
  return opened.archive;
}
