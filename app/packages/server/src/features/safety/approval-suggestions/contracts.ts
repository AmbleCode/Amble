import { z } from "zod";

export const RECEIPT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const PROPOSAL_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_RECEIPTS = 2000;
export const MAX_PROJECT_RECEIPTS = 200;

// No arguments containing user content, paths, shell syntax or mutable operations.
export const ReadCommandSchema = z.enum([
  "git status",
  "git status --short",
  "git status --porcelain",
  "git diff",
  "git diff --stat",
  "git diff --cached",
  "git log --oneline",
  "git branch --show-current",
]);
export type ReadCommand = z.infer<typeof ReadCommandSchema>;
const DigestSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const DecisionReceiptSchema = z
  .object({
    id: DigestSchema,
    projectKey: DigestSchema,
    sourceKey: DigestSchema,
    nativeSourceKey: DigestSchema,
    at: z.number().int().nonnegative(),
    actor: z.enum(["owner", "agent", "unknown"]),
    independentSource: z.boolean(),
    behavior: z.enum(["allow", "deny"]),
    provider: z.enum(["claude", "other"]),
    tool: z.enum(["Bash", "redacted"]),
    command: ReadCommandSchema.nullable(),
  })
  .strict();
export type DecisionReceipt = z.infer<typeof DecisionReceiptSchema>;

export interface ApprovalProposal {
  id: string;
  provider: "claude";
  tool: "Bash";
  normalizedCommandPrefix: ReadCommand;
  independentApprovals: number;
  expiresAt: number;
}

/** Host-created proof. Never deserialize this from tool/RPC input. */
export interface ApprovalOwnerAccess {
  projectId: string;
  current(): boolean;
  authorize(): Promise<boolean>;
}

export type PermissionDecisionAuthority =
  | { kind: "owner"; current(): boolean }
  | { kind: "agent" | "unknown" };

export interface ReceiptStore {
  transact<T>(
    update: (receipts: DecisionReceipt[]) => { receipts: DecisionReceipt[]; result: T },
  ): Promise<T>;
}

export class ApprovalSuggestionsError extends Error {
  constructor(
    public readonly code:
      | "APPROVAL_SUGGESTIONS_DENIED"
      | "APPROVAL_SUGGESTIONS_INVALID"
      | "APPROVAL_SUGGESTIONS_UNAVAILABLE"
      | "APPROVAL_SUGGESTIONS_STALE"
      | "APPROVAL_SUGGESTIONS_BUSY",
  ) {
    super(code);
    this.name = "ApprovalSuggestionsError";
  }
}
