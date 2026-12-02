import { z } from "zod";
const Oid = z.string().regex(/^[a-f0-9]{40,64}$/);
const Id = z.string().min(1).max(160);
const Token = z.string().regex(/^[a-f0-9]{64}$/);
const Message = {
  summary: z
    .string()
    .min(1)
    .max(500)
    .refine((value) => !!value.trim() && !/[\r\n]/.test(value) && !value.includes("\0")),
  body: z
    .string()
    .max(20000)
    .refine((value) => !value.includes("\0"))
    .optional(),
};
export const GitReplayStepSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("pick"), commitId: Token }).strict(),
  z.object({ kind: z.literal("edit"), commitId: Token }).strict(),
  z.object({ kind: z.literal("fixup"), commitId: Token }).strict(),
  z.object({ kind: z.literal("drop"), commitId: Token }).strict(),
  z.object({ kind: z.literal("reword"), commitId: Token, ...Message }).strict(),
  z.object({ kind: z.literal("squash"), commitId: Token, ...Message }).strict(),
]);
export type GitReplayStep = z.infer<typeof GitReplayStepSchema>;
export const GitReplayActionSchema = z.enum([
  "start",
  "continue",
  "skip",
  "keep-empty",
  "edit-commit",
  "abort",
  "discard",
]);
const Phase = z.enum([
  "none",
  "planned",
  "applying",
  "conflicts",
  "edit",
  "empty",
  "awaiting-continue",
  "completed",
  "aborted",
  "interrupted",
  "external-change",
  "unknown-result",
  "unmanaged",
]);
const Runtime = z.object({
  available: z.boolean(),
  kind: z.enum(["node", "electron", "unavailable"]),
  reasonCode: z.string().optional(),
});
const PlanStep = z
  .object({
    kind: z.enum(["pick", "edit", "fixup", "drop", "reword", "squash"]),
    commitId: Token,
    oid: Oid,
    summary: Message.summary.optional(),
    body: Message.body,
  })
  .strict();
const Plan = z.object({
  planId: Id,
  revision: Token,
  branch: z.string(),
  originalHead: Oid,
  upstreamOid: Oid,
  ontoOid: Oid,
  steps: z.array(PlanStep).max(200),
  savedAtMs: z.number(),
  phase: Phase,
});
export const GitReplayStateSchema = z.object({
  workspaceId: Id,
  managed: z.boolean(),
  phase: Phase,
  operation: z.enum(["merge", "rebase", "cherry-pick", "revert"]).nullable(),
  head: Oid.nullable(),
  plan: Plan.optional(),
  operationId: Id.optional(),
  operationRevision: Token.optional(),
  currentCommit: z
    .object({ commitId: Token, oid: Oid, summary: z.string(), originallyEmpty: z.boolean() })
    .optional(),
  remainingSteps: z.number().int().nonnegative().optional(),
  recovery: z.object({ name: z.string(), oid: Oid }).optional(),
  editMessage: z.object({ summary: z.string(), body: z.string().optional() }).optional(),
  empty: z
    .object({ reason: z.enum(["originally-empty", "became-empty"]), commitId: Token })
    .optional(),
  allowedActions: z.array(GitReplayActionSchema),
  blockedActions: z.array(z.object({ action: GitReplayActionSchema, reasonCode: z.string() })),
  runtime: Runtime,
  savedPlans: z.array(Plan.omit({ steps: true })).max(32),
  retention: z.object({
    maxPlans: z.literal(32),
    maxJournalBytes: z.literal(1048576),
    clearRequired: z.literal(true),
  }),
});
export type GitReplayState = z.infer<typeof GitReplayStateSchema>;
export const GitReplayPreviewSchema = z.object({
  workspaceId: Id,
  previewId: Id,
  previewToken: Token,
  branch: z.string(),
  head: Oid,
  upstreamOid: Oid,
  ontoOid: Oid,
  mergeBaseOid: Oid,
  expiresAt: z.number(),
  commits: z
    .array(
      z.object({
        commitId: Token,
        oid: Oid,
        parents: z.array(Oid).max(1),
        summary: z.string(),
        originallyEmpty: z.boolean(),
      }),
    )
    .max(200),
  startBlockedBy: z.array(z.enum(["dirty", "in-progress", "checked-out-elsewhere"])),
  runtime: Runtime,
  limits: z.object({ maxSteps: z.literal(200), maxEditorBytes: z.literal(65536) }),
});
export type GitReplayPreview = z.infer<typeof GitReplayPreviewSchema>;
export const GitConflictVersionSchema = z.object({
  versionId: Token,
  side: z.enum(["base", "ours", "theirs"]),
  stage: z.enum(["1", "2", "3"]),
  kind: z.enum(["absent", "text", "binary", "unavailable"]),
  text: z.string().optional(),
  mode: z.string().optional(),
  reasonCode: z.string().optional(),
});
export const GitConflictVersionsSchema = z.object({
  workspaceId: Id,
  path: z.string(),
  conflictToken: Token,
  fileRevision: z.string().nullable(),
  operation: z.enum(["merge", "rebase", "cherry-pick", "revert"]).nullable(),
  labels: z.object({ base: z.string(), ours: z.string(), theirs: z.string() }),
  versions: z.array(GitConflictVersionSchema).length(3),
});
export type GitConflictVersions = z.infer<typeof GitConflictVersionsSchema>;
export const GitReplayGuard = { planId: Id, revision: Token };
export const GitReplayOperationGuard = {
  ...GitReplayGuard,
  operationId: Id,
  operationRevision: Token,
};
export const GitReplayMessage = Message;
