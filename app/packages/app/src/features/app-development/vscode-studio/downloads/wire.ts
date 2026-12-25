import { parseStudioTransportIdentity, type StudioBootTransportIdentity } from "../protocol";
export const DOWNLOAD_CHANNEL = "amble.studio.download" as const;
export const DOWNLOAD_CHUNK_LIMIT = 64 * 1024;
export const DOWNLOAD_FILE_LIMIT = 1024 * 1024 * 1024;
export interface SaveDescriptor {
  name: string;
  size: number;
  sha256?: string;
}
export type DownloadRequest = StudioBootTransportIdentity & {
  channel: typeof DOWNLOAD_CHANNEL;
  version: 1;
  requestId: string;
} & (
    | { kind: "open"; file: SaveDescriptor }
    | { kind: "write"; saveId: string; offset: number; bytes: number[] }
    | { kind: "commit"; saveId: string; size: number; sha256: string }
    | { kind: "abort"; saveId: string }
  );
export type DownloadResponse = StudioBootTransportIdentity & {
  channel: typeof DOWNLOAD_CHANNEL;
  version: 1;
  requestId: string;
} & (
    | { kind: "ok"; saveId?: string }
    | {
        kind: "error";
        code:
          | "DOWNLOAD_DENIED"
          | "DOWNLOAD_CANCELLED"
          | "DOWNLOAD_SAVE_FAILED"
          | "DOWNLOAD_INTEGRITY_FAILED"
          | "DOWNLOAD_LIMIT";
      }
  );
export function sameIdentity(raw: unknown, identity: StudioBootTransportIdentity): boolean {
  const parsed = parseStudioTransportIdentity(raw, identity.sessionId);
  return Boolean(
    parsed && parsed.channelId === identity.channelId && parsed.generation === identity.generation,
  );
}
export function validDescriptor(raw: unknown): raw is SaveDescriptor {
  if (!raw || typeof raw !== "object") return false;
  const file = raw as SaveDescriptor;
  return (
    Object.keys(raw).every((key) => ["name", "size", "sha256"].includes(key)) &&
    typeof file.name === "string" &&
    file.name.length > 0 &&
    file.name.length <= 200 &&
    !/[/\\:]/u.test(file.name) &&
    !Array.from(file.name).some((character) => character.charCodeAt(0) < 32) &&
    file.name !== "." &&
    file.name !== ".." &&
    Number.isSafeInteger(file.size) &&
    file.size >= 0 &&
    file.size <= DOWNLOAD_FILE_LIMIT &&
    (file.sha256 === undefined || validDigest(file.sha256))
  );
}
export const validDigest = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);
export const validSaveId = (value: unknown): value is string =>
  typeof value === "string" && /^save_[1-9][0-9]{0,15}$/u.test(value);
function validWrite(request: Extract<DownloadRequest, { kind: "write" }>): boolean {
  return (
    Number.isSafeInteger(request.offset) &&
    request.offset >= 0 &&
    request.offset <= DOWNLOAD_FILE_LIMIT &&
    Array.isArray(request.bytes) &&
    request.bytes.length >= 1 &&
    request.bytes.length <= DOWNLOAD_CHUNK_LIMIT &&
    request.bytes.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255)
  );
}
function validCommit(request: Extract<DownloadRequest, { kind: "commit" }>): boolean {
  return (
    Number.isSafeInteger(request.size) &&
    request.size >= 0 &&
    request.size <= DOWNLOAD_FILE_LIMIT &&
    validDigest(request.sha256)
  );
}
export function parseDownloadRequest(
  raw: unknown,
  identity: StudioBootTransportIdentity,
): DownloadRequest | null {
  if (!raw || typeof raw !== "object" || !sameIdentity(raw, identity)) return null;
  const request = raw as DownloadRequest;
  if (
    request.channel !== DOWNLOAD_CHANNEL ||
    request.version !== 1 ||
    !/^request_[1-9][0-9]{0,15}$/u.test(request.requestId) ||
    !Number.isSafeInteger(Number(request.requestId.slice(8)))
  )
    return null;
  const allowed = [
    "channel",
    "version",
    "sessionId",
    "channelId",
    "generation",
    "requestId",
    "kind",
  ];
  if (request.kind === "open") {
    if (!validDescriptor(request.file)) return null;
    allowed.push("file");
  } else {
    if (!validSaveId(request.saveId)) return null;
    allowed.push("saveId");
    if (request.kind === "write") {
      allowed.push("offset", "bytes");
      if (!validWrite(request)) return null;
    } else if (request.kind === "commit") {
      allowed.push("size", "sha256");
      if (!validCommit(request)) return null;
    } else if (request.kind !== "abort") return null;
  }
  if (!Object.keys(raw).every((key) => allowed.includes(key))) return null;
  if (request.kind === "open") return { ...request, file: { ...request.file } };
  if (request.kind === "write") return { ...request, bytes: [...request.bytes] };
  return { ...request };
}
export function parseDownloadResponse(
  raw: unknown,
  identity: StudioBootTransportIdentity,
): DownloadResponse | null {
  if (!raw || typeof raw !== "object" || !sameIdentity(raw, identity)) return null;
  const message = raw as DownloadResponse;
  if (
    message.channel !== DOWNLOAD_CHANNEL ||
    message.version !== 1 ||
    typeof message.requestId !== "string" ||
    !/^request_[1-9][0-9]{0,15}$/u.test(message.requestId)
  )
    return null;
  if (message.kind === "ok" && (message.saveId === undefined || validSaveId(message.saveId)))
    return message;
  if (
    message.kind === "error" &&
    [
      "DOWNLOAD_DENIED",
      "DOWNLOAD_CANCELLED",
      "DOWNLOAD_SAVE_FAILED",
      "DOWNLOAD_INTEGRITY_FAILED",
      "DOWNLOAD_LIMIT",
    ].includes(message.code)
  )
    return message;
  return null;
}
