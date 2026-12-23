/** Bounded, display-safe failure code from a bridge or viewer rejection. */
export function ideStreamFailure(reason: unknown): string {
  const message = reason instanceof Error ? reason.message : "";
  return /^[A-Z][A-Z0-9_]{2,63}$/.test(message) ? message : "PREVIEW_CLIENT_UNAVAILABLE";
}

export interface IdeStreamFailureCopy {
  message: string;
  /** Where the fix lives in this app, when there is one. */
  action?: "hosts";
}

/** Plain words and a next step for every failure; codes never reach the screen. */
export function ideStreamFailureCopy(code: string): IdeStreamFailureCopy {
  switch (code) {
    case "OWNER_REPAIR_REQUIRED":
    case "OWNER_IDENTITY_DENIED":
    case "OWNER_STORAGE_UNAVAILABLE":
      return {
        message:
          "This device isn't paired with that computer. Pair with it under Hosts in Settings, then retry.",
        action: "hosts",
      };
    case "PREVIEW_ACCESS_UNAVAILABLE":
      return {
        message:
          "The VSCodium IDE isn't ready on that computer. Open its VSCodium IDE tab there to download it and close any IDE window it has open, then retry.",
      };
    case "PREVIEW_ACCESS_DENIED":
    case "PREVIEW_ACCESS_REVOKED":
    case "PREVIEW_PAID_REQUIRED":
      return { message: "Your access doesn't include this project's IDE." };
    case "PREVIEW_DISCONNECTED":
    case "PREVIEW_CONNECTION_TIMEOUT":
    case "PREVIEW_SESSION_EXPIRED":
      return { message: "Lost the connection to that computer. Retry once it is back." };
    case "E2EE_UPDATE_REQUIRED":
      return { message: "Update Amble on both computers, then retry." };
    case "PREVIEW_APP_STOPPED":
      return { message: "The IDE on that computer stopped. Retry to start it again." };
    default:
      return { message: "The IDE could not start. Retry, or open it on that computer." };
  }
}
