import { decrypt, encrypt, type SharedKey } from "./crypto.js";
import { withE2eeDiagnostic } from "./e2ee-diagnostics.js";

export const E2EE_VERSION = 2;
export const RECORD_HEADER_BYTES = 44;
export const E2EE_UPDATE_REQUIRED = "E2EE_UPDATE_REQUIRED";
export const E2EE_PROTOCOL_ERROR = "E2EE_PROTOCOL_ERROR";
export const E2EE_HANDSHAKE_TIMEOUT = "E2EE_HANDSHAKE_TIMEOUT";
export type RecordKind = 1 | 2 | 3 | 4 | 5;
export type Direction = 1 | 2;
export interface EncryptedRecord {
  kind: RecordKind;
  direction: Direction;
  sequence: number;
  session: Uint8Array;
  payload: Uint8Array;
}

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i]! ^ b[i]!;
  return difference === 0;
}

export function encodeRecord(key: SharedKey, record: EncryptedRecord): ArrayBuffer {
  if (!Number.isSafeInteger(record.sequence) || record.sequence < 0 || record.session.length !== 32)
    throw new Error(E2EE_PROTOCOL_ERROR);
  const bytes = new Uint8Array(RECORD_HEADER_BYTES + record.payload.length);
  bytes.set([E2EE_VERSION, record.kind, record.direction, 0]);
  const view = new DataView(bytes.buffer);
  view.setUint32(4, Math.floor(record.sequence / 0x100000000));
  view.setUint32(8, record.sequence % 0x100000000);
  bytes.set(record.session, 12);
  bytes.set(record.payload, RECORD_HEADER_BYTES);
  return encrypt(key, bytes.buffer);
}

export function decodeRecord(key: SharedKey, data: ArrayBuffer): EncryptedRecord {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(decrypt(key, data));
  } catch (error) {
    throw withE2eeDiagnostic(error, "decrypt_auth_failure");
  }
  if (
    bytes.length < RECORD_HEADER_BYTES ||
    bytes[0] !== E2EE_VERSION ||
    bytes[3] !== 0 ||
    ![1, 2, 3, 4, 5].includes(bytes[1]!) ||
    ![1, 2].includes(bytes[2]!)
  )
    throw withE2eeDiagnostic(new Error(E2EE_PROTOCOL_ERROR), "malformed_frame");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sequence = view.getUint32(4) * 0x100000000 + view.getUint32(8);
  if (!Number.isSafeInteger(sequence))
    throw withE2eeDiagnostic(new Error(E2EE_PROTOCOL_ERROR), "malformed_frame");
  return {
    kind: bytes[1] as RecordKind,
    direction: bytes[2] as Direction,
    sequence,
    session: bytes.slice(12, 44),
    payload: bytes.slice(44),
  };
}
