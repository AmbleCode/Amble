import { z } from "zod";

const identity = z.string().min(1).max(200);
export const BackgroundProcessSchema = z.object({
  id: identity,
  label: z.string().min(1).max(240),
  canStop: z.boolean(),
});
export const BackgroundProcessesSnapshotSchema = z.object({
  state: z.enum(["ready", "unsupported", "unavailable"]),
  revision: identity,
  items: z.array(BackgroundProcessSchema).max(100),
});
export type BackgroundProcessesSnapshot = z.infer<typeof BackgroundProcessesSnapshotSchema>;
export const BackgroundProcessesRequestSchema = z.object({
  type: z.literal("agent.background_processes.request"),
  requestId: identity,
  agentId: identity,
});
export const BackgroundProcessStopRequestSchema = z.object({
  type: z.literal("agent.background_process.stop.request"),
  requestId: identity,
  agentId: identity,
  id: identity,
  revision: identity,
});
export const BackgroundProcessesResponseSchema = z.object({
  type: z.literal("agent.background_processes.response"),
  payload: z.object({
    requestId: identity,
    agentId: identity,
    snapshot: BackgroundProcessesSnapshotSchema.nullable(),
    error: z.string().max(120).nullable(),
  }),
});
export const BackgroundProcessStopResponseSchema = z.object({
  type: z.literal("agent.background_process.stop.response"),
  payload: z.object({
    requestId: identity,
    agentId: identity,
    state: z.enum(["requested", "gone", "unsupported", "unknown"]),
    error: z.string().max(120).nullable(),
  }),
});
