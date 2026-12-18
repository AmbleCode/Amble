import { z } from "zod";
import { AgentPermissionRequestPayloadSchema } from "./messages.js";

export const CrossHostAgentOperationSchema = z.enum([
  "inspect",
  "send",
  "create",
  "wait",
  "cancel",
  "create_workspace",
  "discover",
  "respond",
  "send_file",
]);
export type CrossHostAgentOperation = z.infer<typeof CrossHostAgentOperationSchema>;

// The native question card encodes multi-select/custom choices as one string.
// Empty answers require an explicit current allowEmpty form at dispatch time.
const CrossHostQuestionAnswerSchema = z.string().max(2000);

/** Exact native decisions, without permission-rule patches or arbitrary tool-input edits. */
export const CrossHostAgentPermissionResponseSchema = z
  .discriminatedUnion("behavior", [
    z
      .object({
        behavior: z.literal("allow"),
        selectedActionId: z.string().min(1).max(512).optional(),
        updatedInput: z
          .object({
            answers: z
              .record(z.string().min(1).max(200), CrossHostQuestionAnswerSchema)
              .refine((value) => Object.keys(value).length > 0 && Object.keys(value).length <= 32),
          })
          .strict()
          .optional(),
      })
      .strict(),
    z
      .object({
        behavior: z.literal("deny"),
        selectedActionId: z.string().min(1).max(512).optional(),
        message: z.string().max(2000).optional(),
        interrupt: z.boolean().optional(),
      })
      .strict(),
  ])
  .refine((value) => JSON.stringify(value).length <= 8192, "response exceeds budget");
export type CrossHostAgentPermissionResponse = z.infer<
  typeof CrossHostAgentPermissionResponseSchema
>;

export const CrossHostWorkspaceOptionsSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    branchName: z.string().trim().min(1).max(200).optional(),
    baseBranch: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export const CrossHostAgentSettingsSchema = z
  .object({
    model: z.string().min(1).max(1024).optional(),
    modeId: z.string().min(1).max(100).optional(),
    thinkingOptionId: z.string().min(1).max(100).optional(),
  })
  .strict();

export const CrossHostTargetAgentRequestSchema = z
  .object({
    requestId: z.uuid(),
    operation: CrossHostAgentOperationSchema.exclude(["discover"]),
    serverId: z.string().min(1).max(100),
    projectId: z.string().min(1).max(100),
    workspaceId: z.string().min(1).max(100),
    agentId: z.string().min(1).max(100).optional(),
    prompt: z.string().min(1).max(16_384).optional(),
    provider: z.string().min(1).max(100).optional(),
    timeoutMs: z.number().int().min(1).max(30_000).optional(),
    workspaceOptions: CrossHostWorkspaceOptionsSchema.optional(),
    settings: CrossHostAgentSettingsSchema.optional(),
    title: z.string().trim().min(1).max(200).optional(),
    // The creating agent, set by the creating computer's daemon, never by the tool caller. The
    // new chat is labelled with it so it is listed under its parent. Only ids travel.
    parent: z
      .object({ serverId: z.string().min(1).max(100), agentId: z.string().min(1).max(100) })
      .strict()
      .optional(),
    activeTurnBehavior: z.enum(["steer", "interrupt"]).optional(),
    includeContext: z.boolean().optional(),
    includePendingRequests: z.boolean().optional(),
    permissionRequestId: z.string().min(1).max(512).optional(),
    response: CrossHostAgentPermissionResponseSchema.optional(),
    // Local source evidence for send_file; the target receives only its own
    // final Downloads receipt. The source agent validates this path first.
    sourcePath: z.string().min(1).max(4096).optional(),
    fileName: z.string().min(1).max(255).optional(),
    size: z
      .number()
      .int()
      .nonnegative()
      .max(1024 * 1024 * 1024)
      .optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!["create", "create_workspace", "send_file"].includes(value.operation) && !value.agentId)
      ctx.addIssue({ code: "custom", message: "agentId required" });
    if ((value.operation === "send" || value.operation === "create") && !value.prompt)
      ctx.addIssue({ code: "custom", message: "prompt required" });
    if (value.operation === "create" && !value.provider)
      ctx.addIssue({ code: "custom", message: "provider required" });
  })
  .superRefine((value, ctx) => {
    const hasSourceFile =
      value.sourcePath !== undefined || value.fileName !== undefined || value.size !== undefined;
    if (value.operation === "send_file") {
      if (!value.sourcePath || !value.fileName || value.size === undefined)
        ctx.addIssue({ code: "custom", message: "source file required" });
      if (value.agentId || value.prompt || value.provider)
        ctx.addIssue({ code: "custom", message: "send_file accepts file fields only" });
    } else if (hasSourceFile) {
      ctx.addIssue({ code: "custom", message: "source file requires send_file" });
    }
  })
  .superRefine((value, ctx) => {
    if (value.workspaceOptions && value.operation !== "create_workspace")
      ctx.addIssue({ code: "custom", message: "workspaceOptions require create_workspace" });
    if ((value.settings || value.title) && value.operation !== "create")
      ctx.addIssue({ code: "custom", message: "settings and title require create" });
    if (value.parent && value.operation !== "create")
      ctx.addIssue({ code: "custom", message: "parent requires create" });
    if (value.activeTurnBehavior && value.operation !== "send")
      ctx.addIssue({ code: "custom", message: "activeTurnBehavior requires send" });
    if (value.includeContext !== undefined && value.operation !== "inspect")
      ctx.addIssue({ code: "custom", message: "includeContext requires inspect" });
    if (value.includePendingRequests !== undefined && value.operation !== "inspect")
      ctx.addIssue({ code: "custom", message: "includePendingRequests requires inspect" });
  })
  .superRefine((value, ctx) => {
    if (value.operation === "respond" && (!value.permissionRequestId || !value.response))
      ctx.addIssue({
        code: "custom",
        message: "respond requires permissionRequestId and response",
      });
    if (
      value.operation !== "respond" &&
      (value.permissionRequestId !== undefined || value.response !== undefined)
    )
      ctx.addIssue({ code: "custom", message: "permissionRequestId and response require respond" });
  });
export type CrossHostTargetAgentRequest = z.infer<typeof CrossHostTargetAgentRequestSchema>;

export const CrossHostAgentDiscoveryRequestSchema = z
  .object({
    requestId: z.uuid(),
    operation: z.literal("discover"),
    serverId: z.string().min(1).max(100).optional(),
    projectId: z.string().min(1).max(100).optional(),
    workspaceId: z.string().min(1).max(100).optional(),
    limit: z.number().int().min(1).max(100).optional(),
    includeBackground: z.boolean().optional(),
    // List each computer's Bots instead of its workspaces and agents.
    bots: z.boolean().optional(),
    hostOffset: z.number().int().min(0).max(10000).optional(),
    workspaceCursor: z.string().min(1).max(4096).optional(),
    agentCursor: z.string().min(1).max(4096).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if ((value.projectId || value.workspaceCursor || value.agentCursor) && !value.serverId)
      ctx.addIssue({ code: "custom", message: "filters and cursors require serverId" });
    if (value.workspaceId && (!value.serverId || !value.projectId))
      ctx.addIssue({ code: "custom", message: "workspaceId requires serverId and projectId" });
    if (value.serverId && value.hostOffset !== undefined)
      ctx.addIssue({ code: "custom", message: "hostOffset requires an unfiltered host catalog" });
  });
export type CrossHostAgentDiscoveryRequest = z.infer<typeof CrossHostAgentDiscoveryRequestSchema>;

export const CrossHostAgentRequestSchema = z.union([
  CrossHostTargetAgentRequestSchema,
  CrossHostAgentDiscoveryRequestSchema,
]);
export type CrossHostAgentRequest = z.infer<typeof CrossHostAgentRequestSchema>;

export const CrossHostAgentDiscoveryHostSchema = z
  .object({
    serverId: z.string().min(1).max(100),
    label: z.string().max(200),
    status: z.enum(["ok", "unavailable", "denied"]),
    code: z.string().max(80).optional(),
    workspaces: z
      .array(
        z
          .object({
            projectId: z.string().min(1).max(100),
            projectName: z.string().max(200),
            workspaceId: z.string().min(1).max(100),
            name: z.string().max(200),
          })
          .strict(),
      )
      .max(100),
    agents: z
      .array(
        z
          .object({
            projectId: z.string().min(1).max(100).optional(),
            workspaceId: z.string().min(1).max(100),
            agentId: z.string().min(1).max(100),
            title: z.string().max(200).nullable(),
            provider: z.string().max(1024),
            model: z.string().max(1024).nullable(),
            status: z.string().max(60),
            updatedAt: z.string().max(100),
            pendingPermissionCount: z.number().int().nonnegative(),
          })
          .strict(),
      )
      .max(100),
    workspaceCursor: z.string().min(1).max(4096).nullable(),
    agentCursor: z.string().min(1).max(4096).nullable(),
    // Present only when the request asked for Bots.
    bots: z
      .array(
        z
          .object({
            name: z.string().max(200),
            role: z.string().max(200).optional(),
            projectId: z.string().min(1).max(100),
            workspaceId: z.string().min(1).max(100),
            agentId: z.string().min(1).max(100),
            status: z.string().max(60),
          })
          .strict(),
      )
      .max(100)
      .optional(),
  })
  .strict();
export type CrossHostAgentDiscoveryHost = z.infer<typeof CrossHostAgentDiscoveryHostSchema>;

export const CrossHostAgentResultSchema = z
  .object({
    requestId: z.uuid(),
    status: z.enum(["ok", "unavailable", "denied", "not_found", "timeout", "unknown_outcome"]),
    operation: z.literal("discover").optional(),
    serverId: z.string().min(1).max(100).optional(),
    projectId: z.string().min(1).max(100).optional(),
    workspaceId: z.string().min(1).max(100).optional(),
    agentId: z.string().min(1).max(100).optional(),
    agentStatus: z.string().max(60).optional(),
    permissionRequestId: z.string().min(1).max(512).optional(),
    createdWorkspaceId: z.string().min(1).max(100).optional(),
    file: z
      .object({
        fileName: z.string().min(1).max(255),
        size: z
          .number()
          .int()
          .nonnegative()
          .max(1024 * 1024 * 1024),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        path: z.string().min(1).max(4096),
      })
      .strict()
      .optional(),
    finalText: z.string().max(8192).optional(),
    pendingRequests: z
      .array(
        z.object({ request: AgentPermissionRequestPayloadSchema, truncated: z.boolean() }).strict(),
      )
      .max(16)
      .refine((value) => JSON.stringify(value).length <= 8_100, "pending requests exceed budget")
      .optional(),
    pendingRequestCount: z.number().int().nonnegative().optional(),
    pendingRequestsTruncated: z.boolean().optional(),
    recentMessages: z
      .array(
        z
          .object({
            role: z.enum(["user", "assistant"]),
            text: z.string().max(2000),
          })
          .strict(),
      )
      .max(6)
      .optional(),
    hosts: z.array(CrossHostAgentDiscoveryHostSchema).max(16).optional(),
    hasMoreHosts: z.boolean().optional(),
    nextHostOffset: z.number().int().min(1).max(10000).optional(),
    code: z.string().max(80).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.permissionRequestId && (!value.agentId || value.operation === "discover"))
      ctx.addIssue({ code: "custom", message: "permission response requires exact target agent" });
  })
  .superRefine((value, ctx) => {
    const pendingFields = [
      value.pendingRequests,
      value.pendingRequestCount,
      value.pendingRequestsTruncated,
    ];
    if (
      pendingFields.some((field) => field !== undefined) &&
      (pendingFields.some((field) => field === undefined) ||
        value.operation === "discover" ||
        value.status !== "ok" ||
        value.pendingRequestCount! < value.pendingRequests!.length ||
        (!value.pendingRequestsTruncated &&
          (value.pendingRequestCount !== value.pendingRequests!.length ||
            value.pendingRequests!.some((entry) => entry.truncated))))
    )
      ctx.addIssue({ code: "custom", message: "complete pending request read required" });
  })
  .superRefine((value, ctx) => {
    if (
      value.operation !== "discover" &&
      (!value.serverId || !value.projectId || !value.workspaceId)
    )
      ctx.addIssue({ code: "custom", message: "target identity required" });
    if (
      value.operation !== "discover" &&
      (value.hosts || value.hasMoreHosts !== undefined || value.nextHostOffset !== undefined)
    )
      ctx.addIssue({ code: "custom", message: "host catalog requires discover" });
    if (
      value.operation === "discover" &&
      value.status === "ok" &&
      (!value.hosts || value.hasMoreHosts === undefined)
    )
      ctx.addIssue({ code: "custom", message: "discovery catalog required" });
  });
export type CrossHostAgentResult = z.infer<typeof CrossHostAgentResultSchema>;

export const CrossHostAgentGrantSchema = z
  .object({
    callerAgentId: z.string().min(1).max(100),
    sourceWorkspaceId: z.string().min(1).max(100),
    serverId: z.string().min(1).max(100),
    projectId: z.string().min(1).max(100),
    workspaceId: z.string().min(1).max(100),
    operations: z
      .array(CrossHostAgentOperationSchema.exclude(["discover"]))
      .min(1)
      .max(8),
    expiresAt: z.number().int().positive(),
  })
  .strict();
export type CrossHostAgentGrant = z.infer<typeof CrossHostAgentGrantSchema>;
