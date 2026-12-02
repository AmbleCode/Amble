import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { WorkflowError, type WorkflowState } from "./service.js";

const State = z
  .strictObject({
    version: z.literal(1),
    binding: z.string().regex(/^[a-f0-9]{64}$/u),
    enabled: z.boolean(),
    reviewRequired: z.boolean(),
    reviewed: z
      .strictObject({
        conversationId: z.string().min(1).max(256),
        prompt: z.string().min(1).max(4096),
        runningSeconds: z.number().int().min(1).max(86400),
        reportedCostUsd: z.number().positive().max(100000).nullable(),
        configHash: z.string().regex(/^[a-f0-9]{64}$/u),
        reviewHash: z.string().regex(/^[a-f0-9]{64}$/u),
        provider: z.string().min(1).max(256),
        model: z.string().min(1).max(256),
        mode: z.string().max(256).nullable(),
      })
      .nullable(),
    results: z
      .array(
        z.strictObject({
          proposalId: z.string().regex(/^[a-f0-9]{64}$/u),
          agentId: z.string().uuid(),
          requestIdentity: z.string().min(1).max(200),
          state: z.enum(["claimed", "admitted", "started", "unknown", "blocked"]),
          phase: z.enum(["claim", "create", "limits", "start", "complete"]).optional(),
          diagnosticCode: z.literal("event_workflow_unknown").optional(),
        }),
      )
      .max(100),
  })
  .superRefine((value, ctx) => {
    if (
      new Set(value.results.map((item) => item.proposalId)).size !== value.results.length ||
      value.results.some((item) => item.requestIdentity !== `event-workflow-${item.proposalId}`)
    )
      ctx.addIssue({ code: "custom", message: "Invalid workflow identities" });
  });

/** Private daemon path supplied by composition, never request data. */
export function createWorkflowPersistence(filename: string) {
  return {
    load(): WorkflowState | null {
      try {
        if (statSync(filename).size > 65536) throw new Error();
        const text = readFileSync(filename, "utf8");
        if (Buffer.byteLength(text) > 65536) throw new Error();
        return State.parse(JSON.parse(text));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw new WorkflowError("storage_failed");
      }
    },
    save(state: WorkflowState) {
      const text = JSON.stringify(State.parse(state));
      if (Buffer.byteLength(text) > 65536) throw new WorkflowError("storage_failed");
      mkdirSync(dirname(filename), { recursive: true });
      const temporary = `${filename}.${randomUUID()}.tmp`;
      writeFileSync(temporary, text, { flag: "wx", mode: 0o600 });
      renameSync(temporary, filename);
    },
  };
}
