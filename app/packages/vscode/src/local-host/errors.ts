/**
 * Failures from the optional local-host (CLI daemon) service.
 *
 * Every message here is fixed text chosen by this module. Raw CLI stdout, raw
 * CLI stderr, absolute paths from the CLI and exception stacks never reach a
 * user-facing string, a log line or a webview message. The CLI's own diagnostic
 * code is preserved in `cliCode` when it is a bare uppercase token, so the host
 * can tell a Amble fault from a person's project without replaying their text.
 */
export type LocalHostErrorCode =
  /** A daemon home was absent, relative, or not an absolute path. */
  | "AMBLE_LOCAL_HOME_INVALID"
  /** A requested option was absent, negative or not a finite number. */
  | "AMBLE_LOCAL_HOST_INVALID_OPTION"
  /** The VS Code workspace is untrusted; agents and daemons stay off. */
  | "AMBLE_LOCAL_HOST_UNTRUSTED"
  /** This extension host cannot run a local Node daemon (browser-only host). */
  | "AMBLE_LOCAL_HOST_UNSUPPORTED_HOST"
  /** No installed Amble CLI alias was found. */
  | "AMBLE_LOCAL_HOST_CLI_MISSING"
  /** The CLI ran and exited non-zero. */
  | "AMBLE_LOCAL_HOST_CLI_FAILED"
  /** The CLI succeeded but its JSON payload could not be read as this contract. */
  | "AMBLE_LOCAL_HOST_CLI_UNREADABLE"
  /** The CLI exceeded the per-invocation deadline and was terminated. */
  | "AMBLE_LOCAL_HOST_CLI_TIMEOUT"
  /** The CLI wrote more output than this module will buffer; it was terminated. */
  | "AMBLE_LOCAL_HOST_CLI_OUTPUT_EXCEEDED"
  /** Another start or stop for a home is already in flight in this extension host. */
  | "AMBLE_LOCAL_HOST_BUSY"
  /** The service was disposed; a disposed service starts or stops nothing. */
  | "AMBLE_LOCAL_HOST_DISPOSED";

export interface LocalHostErrorDetails {
  /** Bare uppercase diagnostic code reported by the installed CLI, when present. */
  readonly cliCode?: string;
  /** Operation that failed, for parent-side logging only. */
  readonly operation?: "start" | "status" | "stop";
  /** CLI process exit code, when the process ran. */
  readonly exitCode?: number | null;
}

export class LocalHostError extends Error {
  readonly details: LocalHostErrorDetails;

  constructor(
    readonly code: LocalHostErrorCode,
    message: string,
    details: LocalHostErrorDetails = {},
  ) {
    super(message);
    this.name = "LocalHostError";
    this.details = details;
  }
}

const MESSAGES: Record<LocalHostErrorCode, string> = {
  AMBLE_LOCAL_HOME_INVALID: "Choose an absolute Amble home folder for this computer.",
  AMBLE_LOCAL_HOST_INVALID_OPTION:
    "Enter that request again with a positive whole number of seconds.",
  AMBLE_LOCAL_HOST_UNTRUSTED: "Trust this workspace before starting a local Amble host.",
  AMBLE_LOCAL_HOST_UNSUPPORTED_HOST:
    "This editor host cannot run a local Amble host. Use a desktop or remote Node extension host, or connect to a running host.",
  AMBLE_LOCAL_HOST_CLI_MISSING:
    "Install the Amble CLI, then run Start a local Amble host again. Install with: npm install --global @amblecode/cli",
  AMBLE_LOCAL_HOST_CLI_FAILED: "The Amble CLI could not complete that request.",
  AMBLE_LOCAL_HOST_CLI_UNREADABLE: "The Amble CLI returned an unexpected result for that request.",
  AMBLE_LOCAL_HOST_CLI_TIMEOUT:
    "The Amble CLI did not respond in time. Check its status, then try again.",
  AMBLE_LOCAL_HOST_CLI_OUTPUT_EXCEEDED:
    "The Amble CLI produced more output than this request accepts. Check its status, then try again.",
  AMBLE_LOCAL_HOST_BUSY: "A local Amble host request is already running for this home.",
  AMBLE_LOCAL_HOST_DISPOSED: "The local Amble host service is closed.",
};

export function localHostError(
  code: LocalHostErrorCode,
  details: LocalHostErrorDetails = {},
): LocalHostError {
  return new LocalHostError(code, MESSAGES[code], details);
}

/**
 * Accepts only a bare uppercase diagnostic token from CLI output. Anything with
 * whitespace, path separators, quotes, punctuation or digits outside the token
 * is dropped rather than echoed, so a CLI message can never become our text.
 */
export function sanitizeCliCode(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return /^[A-Z][A-Z0-9_]{1,63}$/.test(trimmed) ? trimmed : undefined;
}

/** Last-resort extraction of a bare diagnostic token from unstructured CLI text. */
export function sanitizeCliCodeFromText(text: string): string | undefined {
  const match = /\b([A-Z][A-Z0-9_]{3,63})\b/.exec(text);
  return match?.[1];
}
