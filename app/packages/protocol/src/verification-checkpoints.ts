// Shared milestone presentation contracts; host principals and storage remain server-owned.
import { z } from "zod";

export const CHECKPOINT_LIMITS = {
  name: 120,
  id: 64,
  scopeField: 256,
  files: 2_000,
  verifications: 200,
  checkpoints: 100,
  comparisonChanges: 400,
  documentBytes: 512 * 1024,
  label: 160,
  receiptId: 200,
} as const;

const scopeField = z.string().min(1).max(CHECKPOINT_LIMITS.scopeField);

export const CheckpointTargetScopeSchema = z.strictObject({
  computerId: scopeField,
  projectId: scopeField,
  workspaceId: scopeField,
});

export const CheckpointSourceSchema = z
  .object({
    /** Exact HEAD commit from the existing read-only Git owner, or null when unknown. */
    revision: z
      .string()
      .regex(/^[a-f0-9]{40,64}$/)
      .nullable(),
    /** Bounded content digest from the existing project content scan, or null when unknown. */
    content: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable(),
  })
  .strict();

export const CHECKPOINT_VERIFICATION_KINDS = [
  "test",
  "browser",
  "lint",
  "typecheck",
  "build",
  "review",
  "other",
] as const;
export const CHECKPOINT_VERIFICATION_STATUSES = [
  "passed",
  "failed",
  "completed",
  "running",
  "skipped",
  "unknown",
] as const;
