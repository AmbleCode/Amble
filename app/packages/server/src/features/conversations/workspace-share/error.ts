import {
  WORKSPACE_SHARE_DIAGNOSTIC_CODES,
  type WorkspaceShareDiagnosticCode,
} from "@getpaseo/protocol/errors";

export const CODES = WORKSPACE_SHARE_DIAGNOSTIC_CODES;

/** The message is the diagnostic code, so nothing about the host leaks through an error. */
export class WorkspaceShareError extends Error {
  constructor(readonly code: WorkspaceShareDiagnosticCode) {
    super(code);
    this.name = "WorkspaceShareError";
  }
}

export function workspaceShareCode(
  error: unknown,
  fallback: WorkspaceShareDiagnosticCode = CODES.UNAVAILABLE,
): WorkspaceShareDiagnosticCode {
  return error instanceof WorkspaceShareError ? error.code : fallback;
}
