import { AGENT_PROVIDER_CONTINUATION_DIAGNOSTIC_CODES as HOST_CODES } from "@getpaseo/protocol/errors";

/**
 * Pure rules for moving a Chords chat to another provider (ADR-0111). No I/O, no React.
 */

export interface ContinueCurrent {
  provider: string;
  model?: string | null;
}

export interface ContinueTarget {
  provider: string;
  model?: string;
}

export type ContinuePlan =
  /** The host does not advertise `server_info.features.providerContinuation`. */
  | { status: "unsupported-host" }
  /** The chat is already on that provider; changing only the model is a different control. */
  | { status: "same-provider" }
  /** A reply is running or a permission is waiting; the host would refuse. */
  | { status: "busy" }
  | { status: "ready"; target: ContinueTarget };

export function planContinue(input: {
  capabilitySupported: boolean;
  current: ContinueCurrent;
  target: ContinueTarget;
  busy: boolean;
}): ContinuePlan {
  if (!input.capabilitySupported) return { status: "unsupported-host" };
  const provider = input.target.provider.trim();
  if (provider === input.current.provider) return { status: "same-provider" };
  if (input.busy) return { status: "busy" };
  const model = input.target.model?.trim();
  const target: ContinueTarget = model ? { provider, model } : { provider };
  return { status: "ready", target };
}

/** Diagnostic codes the client itself raises, next to the host's AGENT_PROVIDER_CONTINUATION_*. */
export const CONTINUE_CLIENT_CODES = {
  /** The host lacks `providerContinuation` (also thrown by the SDK before sending). */
  UNAVAILABLE: "PROVIDER_CONTINUATION_UNAVAILABLE",
  /** The connection dropped or the host did not answer; the outcome is not known. */
  CONNECTION: "PROVIDER_CONTINUATION_CONNECTION",
  /** Anything else. */
  FAILED: "PROVIDER_CONTINUATION_FAILED",
} as const;

function codeOf(error: unknown): string | null {
  if (typeof error === "string") return error.trim() || null;
  if (typeof error !== "object" || error === null) return null;
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string" && code) return code;
  // The host prefixes each message with its code: "AGENT_PROVIDER_CONTINUATION_BUSY: ...".
  const message = (error as { message?: unknown }).message;
  if (typeof message === "string") {
    const match = /^([A-Z][A-Z0-9_]{5,}):/.exec(message);
    if (match) return match[1];
  }
  return null;
}

/** The diagnostic code to attach to a failure, for support and logs. */
export function continueErrorCode(error: unknown): string {
  const code = codeOf(error);
  if (code === "DAEMON_CONNECTION_LOST" || code === "DAEMON_REQUEST_TIMEOUT") {
    return CONTINUE_CLIENT_CODES.CONNECTION;
  }
  return code ?? CONTINUE_CLIENT_CODES.FAILED;
}

/**
 * Short, actionable text for a failed switch: what happened, then the next step. Accepts a host
 * code, a thrown error, or anything else. A failure leaves the chat on its old provider, except a
 * lost connection, where the outcome is unknown and the text says so.
 */
export function explainContinueError(error: unknown): string {
  const code = continueErrorCode(error);
  switch (code) {
    case HOST_CODES.BUSY:
      return "Wait for the current reply to finish, then switch.";
    case HOST_CODES.SAME_PROVIDER:
      return "This chat is already on that provider. Pick a different one.";
    case HOST_CODES.PROVIDER_UNAVAILABLE:
      return "That provider isn't available on this computer. Turn it on in Connections or pick another. (AGENT_PROVIDER_CONTINUATION_PROVIDER_UNAVAILABLE)";
    case HOST_CODES.MODE_UNMAPPED: {
      const message = (error as { message?: unknown }).message;
      const prefix = `${code}: `;
      const detail =
        typeof message === "string" && message.startsWith(prefix)
          ? message.slice(prefix.length).trim()
          : "";
      return `${detail || "Amble could not verify a compatible permission mode. Pick another connection or review this chat’s permission mode before retrying."} (${code})`;
    }
    case CONTINUE_CLIENT_CODES.UNAVAILABLE:
      return "This computer needs an update before it can move a chat to another provider. Update the host, then try again. (PROVIDER_CONTINUATION_UNAVAILABLE)";
    case CONTINUE_CLIENT_CODES.CONNECTION:
      return "The computer did not confirm the switch. Check which provider the chat shows, then try again if it has not changed. (PROVIDER_CONTINUATION_CONNECTION)";
    default:
      return `Couldn't switch providers. The chat is still on its current provider; try again. (${code})`;
  }
}

/** Text for a plan the client refuses before sending anything. */
export function explainBlockedPlan(status: Exclude<ContinuePlan["status"], "ready">): string {
  switch (status) {
    case "unsupported-host":
      return explainContinueError(CONTINUE_CLIENT_CODES.UNAVAILABLE);
    case "same-provider":
      return explainContinueError(HOST_CODES.SAME_PROVIDER);
    case "busy":
      return explainContinueError(HOST_CODES.BUSY);
  }
}
