import { hasEditorControl } from "./text-guards.js";
import { z } from "zod";
import type { ValidatedReplayPlan } from "./replay-plans.js";
import { validateReplaySteps } from "./replay-plans.js";

export const REPLAY_EDITOR_MAX_BYTES = 64 * 1024;
const Oid = z.string().regex(/^[a-f0-9]{40,64}$/);
const Id = z.string().regex(/^[a-f0-9]{64}$/);
const Path = z
  .string()
  .min(1)
  .max(4096)
  .refine((value) => !hasEditorControl(value));
const plainStep = <T extends "pick" | "edit" | "fixup" | "drop">(kind: T) =>
  z.object({ kind: z.literal(kind), commitId: Id, oid: Oid }).strict();
const messageStep = <T extends "reword" | "squash">(kind: T) =>
  z
    .object({
      kind: z.literal(kind),
      commitId: Id,
      oid: Oid,
      summary: z
        .string()
        .min(1)
        .max(500)
        .refine((value) => !!value.trim() && !hasEditorControl(value)),
      body: z
        .string()
        .max(20000)
        .refine((value) => !value.includes("\0"))
        .optional(),
    })
    .strict();
const Step = z.discriminatedUnion("kind", [
  plainStep("pick"),
  plainStep("edit"),
  plainStep("fixup"),
  plainStep("drop"),
  messageStep("reword"),
  messageStep("squash"),
]);
const Identity = z.object({ path: Path, dev: z.string(), ino: z.string() }).strict();
export const ReplayEditorDataSchema = z
  .object({
    version: z.literal(1),
    nonce: Id,
    workspaceId: z.string().min(1).max(160),
    workspaceRoot: Path,
    gitDir: Identity,
    commonGitDir: Identity,
    planId: z.string().min(1).max(160),
    revision: Id,
    originalHead: Oid,
    steps: z.array(Step).min(1).max(200),
    /** Immutable commit messages read by the host; never supplied by an RPC caller. */
    originalMessages: z
      .record(
        Oid,
        z
          .string()
          .max(REPLAY_EDITOR_MAX_BYTES)
          .refine((value) => !value.includes("\0")),
      )
      .optional(),
  })
  .strict();
export type ReplayEditorData = z.infer<typeof ReplayEditorDataSchema>;
export type ReplayEditorMode = "sequence" | "message";

export function compileReplayTodo(plan: Pick<ValidatedReplayPlan, "steps">): string {
  const eligible = plan.steps.map((step) => ({
    commitId: step.commitId,
    oid: step.oid,
    parents: [],
    summary: "",
  }));
  const steps = plan.steps.map(({ oid: _oid, ...step }) => step);
  const validated = validateReplaySteps(eligible, steps);
  return validated.map((step) => `${step.kind} ${step.oid}\n`).join("");
}
export function replayMessage(summary: string, body?: string): string {
  if (
    !summary.trim() ||
    summary.length > 500 ||
    hasEditorControl(summary) ||
    (body !== undefined && (body.length > 20000 || body.includes("\0")))
  )
    throw new Error("GIT_TOOLS_INVALID_COMMIT_MESSAGE");
  const value = summary + (body ? "\n\n" + body : "");
  return value.endsWith("\n") ? value : value + "\n";
}
/** Git invokes editors through its shell; every argument here is trusted host data. */
export function quoteReplayEditorArgument(value: string): string {
  if (!value || hasEditorControl(value)) throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
  return "'" + value.replace(/'/g, "'\"'\"'") + "'";
}
