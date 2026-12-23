import { z } from "zod";

export const CodeIntelligenceInput = z.strictObject({
  action: z.enum(["symbols", "diagnostics"]),
  files: z.array(z.string().min(1).max(240)).min(1).max(8),
  name: z
    .string()
    .regex(/^[A-Za-z_$][\w$]*$/)
    .max(100)
    .optional(),
});

/** Supplied by the host; agent input can never select a root or principal. */
export interface CodeIntelligenceAccess {
  root: string;
  /** Null for a projectless workspace. */
  projectId: string | null;
  authorize(): Promise<boolean>;
  authorizePath?(relativePath: string): Promise<boolean>;
}

export interface CodeSource {
  path: string;
  content: string;
  revision: string;
}

export interface CodeAnalysis {
  coverage: "syntax-only-selected-files";
  semanticAnalysis: false;
  importResolution: false;
  typecheck: "not-performed";
  truncated: boolean;
  files: Array<{ path: string; revision: string }>;
  symbols: Array<{
    name: string;
    kind: string;
    path: string;
    line: number;
    column: number;
    scope: string;
  }>;
  diagnostics: Array<{ path: string; line: number; column: number; code: number; message: string }>;
}

export type CodeIntelligenceFailure =
  | "CODE_INTELLIGENCE_DENIED"
  | "CODE_INTELLIGENCE_INVALID"
  | "CODE_INTELLIGENCE_UNSUPPORTED"
  | "CODE_INTELLIGENCE_LIMIT"
  | "CODE_INTELLIGENCE_CANCELLED"
  | "CODE_INTELLIGENCE_UNAVAILABLE";

export class CodeIntelligenceError extends Error {
  constructor(readonly code: CodeIntelligenceFailure) {
    super(code);
    this.name = "CodeIntelligenceError";
  }
}
