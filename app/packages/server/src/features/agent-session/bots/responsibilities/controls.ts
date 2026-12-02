import type {
  SongResponsibilityControl,
  SongResponsibilitiesRequest,
} from "@getpaseo/protocol/song-responsibilities";
import { BotsResponsibilityError, type StoredResponsibility } from "./contracts.js";

/** Only known access denials qualify. Storage, integrity and unknown effects never do. */
export function isPrivateAccessDenial(
  error: unknown,
  classifySource?: (error: unknown) => boolean,
): boolean {
  if (
    !(error instanceof Error) ||
    !("code" in error) ||
    typeof error.code !== "string" ||
    (!(error instanceof BotsResponsibilityError) && classifySource?.(error) !== true)
  )
    return false;
  const code = error.code;
  return [
    "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
    "SONG_RESPONSIBILITY_DENIED",
    "SONG_RESPONSIBILITY_STALE",
    "SONG_CONNECTIONS_DENIED",
    "SONG_CONNECTIONS_CHANGED",
    "SONG_CONNECTIONS_EXPIRED",
    "SONG_CONNECTIONS_AUTHENTICATION",
    "SONG_CONNECTIONS_APPROVAL_REQUIRED",
    "SONG_RUNTIME_DENIED",
    "SONG_RUNTIME_PAUSED",
    "SONG_RUNTIME_CANCELLED",
  ].includes(code);
}

export function controlSummary(
  record: StoredResponsibility,
  restricted: boolean,
): SongResponsibilityControl {
  return {
    id: record.id,
    target: { ...record.target },
    revision: record.revision,
    status: record.status,
    desiredState: record.desiredState,
    code: restricted ? "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE" : null,
  };
}

export function cleanupAction(request: SongResponsibilitiesRequest) {
  return request.action === "pause" || request.action === "complete" ? request.action : undefined;
}
