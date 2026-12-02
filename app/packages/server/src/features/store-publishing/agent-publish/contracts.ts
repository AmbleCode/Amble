import { z } from "zod";
import {
  AndroidReleaseSchema,
  FastlaneActionIdSchema,
  FastlaneActionParametersSchema,
  WebProviderSchema,
} from "@getpaseo/protocol/store-submission";

const Id = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/);
const Source = z.discriminatedUnion("choice", [
  z.strictObject({ choice: z.literal("current-tree") }),
  z.strictObject({
    choice: z.literal("branch"),
    branch: z
      .string()
      .min(1)
      .max(200)
      .regex(/^(?!-)[\x21-\uffff]+$/),
  }),
]);

/** No commands, filesystem roots, credentials or model-supplied approval. */
export const AgentPublishSelectionSchema = z.discriminatedUnion("target", [
  z
    .strictObject({
      target: z.literal("mobile"),
      platform: z.enum(["ios", "android"]),
      source: Source,
      androidRelease: AndroidReleaseSchema.strict().optional(),
    })
    .refine((value) => value.platform === "android" || !value.androidRelease, {
      message: "Android release options require Android.",
    }),
  z.strictObject({
    target: z.literal("desktop"),
    targets: z
      .array(z.enum(["win", "mac", "linux"]))
      .min(1)
      .max(3),
    signing: z.enum(["sign", "skip"]),
    destination: z.enum(["upload", "local"]),
  }),
  z.strictObject({
    target: z.literal("web"),
    provider: WebProviderSchema,
  }),
  z.strictObject({ target: z.literal("custom"), scriptId: z.string().min(1).max(200) }),
  z.strictObject({
    target: z.literal("local"),
    appId: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[a-z0-9][a-z0-9_-]*$/),
  }),
  z.strictObject({
    target: z.literal("fastlane"),
    actionId: FastlaneActionIdSchema,
    parameters: FastlaneActionParametersSchema.strict().default({}),
  }),
]);
export type AgentPublishSelection = z.infer<typeof AgentPublishSelectionSchema>;
export const InspectPublishSchema = z.strictObject({
  selection: AgentPublishSelectionSchema.optional(),
});
export const PreparePublishSchema = z.strictObject({
  requestId: Id,
  selection: AgentPublishSelectionSchema,
});
export const GetPublishPreparationSchema = z.strictObject({ preparationId: Id });

/** Host-issued identity and live authority; none of these fields are tool input. */
export interface AgentPublishAccess {
  agentId: string;
  workspaceId: string;
  projectId: string;
  cwd: string;
  /** Stable for this admitted actor/project binding; changes on retargeting. */
  scopeId: string;
  authorize(): Promise<boolean>;
}
export interface AgentPublishInspection {
  readiness: "ready" | "blocked" | "unknown";
  details: Record<string, unknown>;
  limitations: string[];
}
export interface AgentPublishOperations {
  inspect(
    access: AgentPublishAccess,
    selection?: AgentPublishSelection,
    signal?: AbortSignal,
  ): Promise<AgentPublishInspection>;
}
export interface AgentPublishPreparation {
  preparationId: string;
  requestId: string;
  workspaceId: string;
  projectId: string;
  createdAt: string;
  expiresAt: string;
  status: "requires-owner-review";
  executable: false;
  code: "AGENT_PUBLISH_APPROVAL_UNAVAILABLE";
  selection: AgentPublishSelection;
  inspection: AgentPublishInspection;
  handoff: { surface: "publish"; workspaceId: string; instruction: string };
}
export class AgentPublishError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "AgentPublishError";
  }
}
export async function assertPublishAccess(
  access: AgentPublishAccess,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) throw new AgentPublishError("AGENT_PUBLISH_CANCELLED");
  let allowed = false;
  try {
    allowed = await access.authorize();
  } catch {
    /* An unresolved authority fails closed. */
  }
  if (!allowed) throw new AgentPublishError("AGENT_PUBLISH_DENIED");
  if (signal?.aborted) throw new AgentPublishError("AGENT_PUBLISH_CANCELLED");
}
