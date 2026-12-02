import { z } from "zod";

export const ManagerLifecycleInstanceSchema = z
  .object({
    hostId: z.string().min(1).max(256),
    pid: z.number().int().positive(),
    startedAt: z.string().datetime(),
  })
  .strict();
export const ManagerLifecycleRequestSchema = z
  .object({
    version: z.literal(1),
    requestId: z.string().min(1).max(256),
    purpose: z.enum(["desktop_quit", "automatic_replacement"]),
    expectedInstance: ManagerLifecycleInstanceSchema,
  })
  .strict();
const Reply = {
  version: z.literal(1),
  requestId: z.string().min(1).max(256),
  instance: ManagerLifecycleInstanceSchema,
};
export const ManagerLifecycleResultSchema = z.discriminatedUnion("kind", [
  z
    .object({
      ...Reply,
      kind: z.literal("retained"),
      reason: z.enum(["approved_manager_work", "unresolved_manager_work"]),
    })
    .strict(),
  z.object({ ...Reply, kind: z.literal("shutdown_requested") }).strict(),
  z
    .object({
      ...Reply,
      kind: z.literal("refused"),
      code: z.enum(["MANAGER_UNAVAILABLE", "MANAGER_ACCESS_DENIED", "MANAGER_REVISION_CONFLICT"]),
    })
    .strict(),
]);
export type ManagerLifecycleRequest = z.infer<typeof ManagerLifecycleRequestSchema>;
export type ManagerLifecycleResult = z.infer<typeof ManagerLifecycleResultSchema>;
export type ManagerLifecycleInstance = z.infer<typeof ManagerLifecycleInstanceSchema>;
