import { AG_UI_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";

export type AgUiDiagnosticCode =
  (typeof AG_UI_DIAGNOSTIC_CODES)[keyof typeof AG_UI_DIAGNOSTIC_CODES];

/** An AG-UI failure. The message is the code only: it never carries a key, a URL or remote text. */
export class AgUiError extends Error {
  constructor(readonly code: AgUiDiagnosticCode) {
    super(code);
    this.name = "AgUiError";
  }
}

export { AG_UI_DIAGNOSTIC_CODES };
