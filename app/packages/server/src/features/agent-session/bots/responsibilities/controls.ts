import type {
  BotResponsibilityControl,
  BotResponsibilitiesRequest,
} from "@getpaseo/protocol/bot-responsibilities";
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
    "BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
    "BOT_RESPONSIBILITY_DENIED",
    "BOT_RESPONSIBILITY_STALE",
    "BOT_CONNECTIONS_DENIED",
    "BOT_CONNECTIONS_CHANGED",
    "BOT_CONNECTIONS_EXPIRED",
    "BOT_CONNECTIONS_AUTHENTICATION",
    "BOT_CONNECTIONS_APPROVAL_REQUIRED",
    "BOT_RUNTIME_DENIED",
    "BOT_RUNTIME_PAUSED",
    "BOT_RUNTIME_CANCELLED",
  ].includes(code);
}

export function controlSummary(
  record: StoredResponsibility,
  restricted: boolean,
): BotResponsibilityControl {
  return {
    id: record.id,
    target: { ...record.target },
    revision: record.revision,
    status: record.status,
    desiredState: record.desiredState,
    code: restricted ? "BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE" : null,
  };
}

export function cleanupAction(request: BotResponsibilitiesRequest) {
  return request.action === "pause" || request.action === "complete" ? request.action : undefined;
}
