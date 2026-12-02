import { keySwitchErrorDiagnostic } from "../../key-switch-diagnostics.js";

/** An account/continuation failure safe to show the person without leaking provider text. */
export class SafeCodexAccountError extends Error {}

export function codexAccountFailure(message: string, error: unknown): Error {
  return new SafeCodexAccountError(message, { cause: keySwitchErrorDiagnostic(error) });
}

/** A validated account failure whose cause carries no provider detail. */
export function redactedCodexAccountError(message: string): Error {
  return new SafeCodexAccountError(message, {
    cause: new Error("Account continuation operation failed"),
  });
}
