import { z } from "zod";
import {
  ProjectLessonsInputSchema,
  ProjectLessonsResultSchema,
  LessonEvidenceSchema,
} from "./project-lessons.js";
import {
  AgentEngineeringRuntimeInputOptions,
  AgentEngineeringRuntimeResultOptions,
} from "./agent-engineering-runtime.js";

const id = z.string().min(1).max(200);
const candidateId = z.string().min(1).max(500);
const revision = z.string().min(1).max(1000);
const safePath = z
  .string()
  .min(1)
  .max(500)
  .refine(
    (value) =>
      !value.startsWith("/") &&
      !Array.from(value).some(
        (character) =>
          character === "\\" ||
          character === ":" ||
          character.charCodeAt(0) < 32 ||
          character.charCodeAt(0) === 127,
      ) &&
      value.split("/").every((part) => part && part !== "." && part !== ".."),
  );

export const EngineeringScopeSchema = z.strictObject({
  projectId: id,
  workspaceId: id,
  agentId: id,
});
export type EngineeringScope = z.infer<typeof EngineeringScopeSchema>;

export const TaskContextInputSchema = z.strictObject({
  objective: z.string().min(1).max(4000),
  selectedIds: z.array(candidateId).max(24),
  excludedIds: z.array(candidateId).max(200),
  mode: z.enum(["manual", "suggested"]),
  maxBytes: z.number().int().min(512).max(65536).optional(),
});
export const TaskContextPlanSchema = z.strictObject({
  id,
  scope: EngineeringScopeSchema,
  objective: z.string().max(8000),
  mode: z.enum(["manual", "suggested"]),
  selected: z
    .array(
      z.strictObject({
        id: candidateId,
        kind: z.enum(["skill", "decision"]),
        title: z.string().max(1000),
        revision,
        scope: z.string().max(500),
        reason: z.string().max(2000),
        bytes: z.number().int().nonnegative(),
      }),
    )
    .max(200),
  excluded: z.array(z.strictObject({ id: candidateId, reason: z.string().max(2000) })).max(200),
  available: z
    .array(
      z.strictObject({
        id: candidateId,
        title: z.string().max(1000),
        revision,
        scope: z.string().max(500),
        reason: z.string().max(2000),
      }),
    )
    .max(200),
  maxBytes: z.number().int().positive().max(65536),
  estimatedBytes: z.number().int().nonnegative().max(65536),
  createdAt: z.string().datetime(),
});
export type TaskContextPlan = z.infer<typeof TaskContextPlanSchema>;

export const WorkerAssignmentPacketSchema = z.strictObject({
  objective: z.string().min(1).max(8000),
  ownedArea: z.string().max(2000),
  knownFiles: z.array(safePath).max(40),
  decisions: z.array(z.string().max(4000)).max(20),
  evidenceNeeded: z.array(z.string().min(1).max(2000)).max(20),
});
const channel = z.enum(["lexical", "knowledge", "semantic"]);
export const WorkerRetrievalReportSchema = z.strictObject({
  id,
  scope: EngineeringScopeSchema,
  packet: WorkerAssignmentPacketSchema,
  rounds: z
    .array(
      z.strictObject({
        query: z.string().min(1).max(2000),
        channels: z.array(channel).max(3),
        found: z.number().int().nonnegative(),
      }),
    )
    .max(3),
  results: z
    .array(
      z.strictObject({
        path: safePath,
        line: z.number().int().positive(),
        endLine: z.number().int().positive().optional(),
        revision,
        text: z.string().max(24576),
        channel,
      }),
    )
    .max(30),
  missingDependencies: z
    .array(
      z.strictObject({
        requirement: z.string().max(2000),
        reason: z.string().max(2000),
      }),
    )
    .max(40),
  limitReached: z.boolean(),
  limits: z.strictObject({
    rounds: z.number().int().positive().max(3),
    results: z.number().int().positive().max(30),
    bytes: z.number().int().positive().max(24576),
  }),
});
export type WorkerRetrievalReport = z.infer<typeof WorkerRetrievalReportSchema>;

export const AgentEngineeringInputSchema = z.discriminatedUnion("action", [
  ...AgentEngineeringRuntimeInputOptions,
  z.strictObject({
    action: z.literal("project.evidence"),
    conversationId: id,
    messageIds: z.array(id).min(1).max(20),
  }),
  z.strictObject({ action: z.literal("project.lessons"), request: ProjectLessonsInputSchema }),
  z.strictObject({ action: z.literal("context.prepare"), request: TaskContextInputSchema }),
  z.strictObject({ action: z.literal("context.use"), planId: id }),
  z.strictObject({ action: z.literal("retrieval.start"), packet: WorkerAssignmentPacketSchema }),
  z.strictObject({
    action: z.literal("retrieval.round"),
    id,
    query: z.string().min(1).max(2000),
    channels: z.array(channel).min(1).max(3),
  }),
  z.strictObject({
    action: z.literal("retrieval.finish"),
    id,
    unresolved: z.array(z.string().min(1).max(2000)).max(20),
  }),
]);
export type AgentEngineeringInput = z.infer<typeof AgentEngineeringInputSchema>;

export const AgentEngineeringResultSchema = z.discriminatedUnion("action", [
  ...AgentEngineeringRuntimeResultOptions,
  z.strictObject({
    action: z.literal("project.evidence"),
    evidence: z.array(LessonEvidenceSchema).max(20),
  }),
  z.strictObject({ action: z.literal("project.lessons"), result: ProjectLessonsResultSchema }),
  z.strictObject({ action: z.literal("context.prepare"), plan: TaskContextPlanSchema }),
  z.strictObject({
    action: z.literal("context.use"),
    planId: id,
    text: z.string().max(65536),
    estimatedBytes: z.number().int().nonnegative().max(65536),
    selected: TaskContextPlanSchema.shape.selected,
  }),
  z.strictObject({ action: z.literal("retrieval.start"), report: WorkerRetrievalReportSchema }),
  z.strictObject({ action: z.literal("retrieval.round"), report: WorkerRetrievalReportSchema }),
  z.strictObject({ action: z.literal("retrieval.finish"), report: WorkerRetrievalReportSchema }),
]);
export type AgentEngineeringResult = z.infer<typeof AgentEngineeringResultSchema>;

export const AgentEngineeringRequestSchema = z.strictObject({
  type: z.literal("workspace.engineering.request"),
  requestId: id,
  ...EngineeringScopeSchema.shape,
  cwd: z.string().min(1).max(4096),
  input: AgentEngineeringInputSchema,
});
export type AgentEngineeringRequest = z.infer<typeof AgentEngineeringRequestSchema>;
export const AgentEngineeringResponseSchema = z.strictObject({
  type: z.literal("workspace.engineering.response"),
  payload: z.strictObject({
    requestId: id,
    ...EngineeringScopeSchema.shape,
    cwd: z.string().min(1).max(4096),
    result: AgentEngineeringResultSchema,
  }),
});
export type AgentEngineeringResponse = z.infer<typeof AgentEngineeringResponseSchema>;
