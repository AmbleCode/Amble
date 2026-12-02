import { z } from "zod";

export const DependencyAlertSchema = z.strictObject({
  number: z.number().int().positive(),
  state: z.enum(["open", "fixed", "dismissed", "auto_dismissed"]),
  severity: z.enum(["low", "medium", "high", "critical", "unknown"]),
  package: z.string().min(1).max(256),
  ecosystem: z.string().min(1).max(80),
  manifest: z.string().max(512),
  scope: z.enum(["runtime", "development", "unknown"]),
  summary: z.string().max(1000),
  advisory: z.string().max(40),
  vulnerableRange: z.string().max(512),
  patchedVersion: z.string().max(256).nullable(),
  updatedAt: z.string().datetime({ offset: true }),
});
export type DependencyAlert = z.infer<typeof DependencyAlertSchema>;
export const DependencyAlertsSnapshotSchema = z.strictObject({
  repository: z
    .string()
    .regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/)
    .max(200),
  fetchedAt: z.string().datetime({ offset: true }),
  limited: z.boolean(),
  alerts: z.array(DependencyAlertSchema).max(50),
});
export type DependencyAlertsSnapshot = z.infer<typeof DependencyAlertsSnapshotSchema>;
export const DependencyAlertsRequestSchema = z.strictObject({
  type: z.literal("workspace.dependency_alerts.request"),
  requestId: z.string().min(1).max(160),
  workspaceId: z.string().min(1).max(160),
  cwd: z.string().min(1).max(4096),
});
export type DependencyAlertsRequest = z.infer<typeof DependencyAlertsRequestSchema>;
export const DependencyAlertsResponseSchema = z.strictObject({
  type: z.literal("workspace.dependency_alerts.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(160),
    workspaceId: z.string().min(1).max(160),
    cwd: z.string().min(1).max(4096),
    result: DependencyAlertsSnapshotSchema,
  }),
});
export type DependencyAlertsResponse = z.infer<typeof DependencyAlertsResponseSchema>;
