import type { EnvironmentErrorCode } from "@getpaseo/protocol/workspace-environments";

const messages: Record<EnvironmentErrorCode, string> = {
  ENVIRONMENT_DENIED: "Host management access and access to this project are required.",
  ENVIRONMENT_INVALID: "Invalid environment configuration or result. Check the recipe format.",
  ENVIRONMENT_CONFLICT: "The recipe or runtime changed. Refresh and review the action again.",
  ENVIRONMENT_REVIEW_EXPIRED: "This review expired or was already used. Review the action again.",
  ENVIRONMENT_BUSY: "An environment action is still running. Refresh or cancel it first.",
  ENVIRONMENT_UNSUPPORTED: "This recipe does not support that action.",
  ENVIRONMENT_UNKNOWN:
    "The result is unknown. Check the provider, then review reconciliation before another action.",
  ENVIRONMENT_STORAGE:
    "Environment state could not be saved. Check host storage before continuing.",
  ENVIRONMENT_DISPOSED: "The environment session ended. Reconnect and refresh its state.",
  ENVIRONMENT_CONNECTION_FAILED:
    "The environment connection could not be opened. Check its saved connection and try again.",
};

export class EnvironmentError extends Error {
  constructor(readonly code: EnvironmentErrorCode) {
    super(messages[code]);
    this.name = "EnvironmentError";
  }
}

export function publicEnvironmentError(error: unknown): {
  code: EnvironmentErrorCode;
  message: string;
} {
  const safe =
    error instanceof EnvironmentError ? error : new EnvironmentError("ENVIRONMENT_UNKNOWN");
  return { code: safe.code, message: safe.message };
}
