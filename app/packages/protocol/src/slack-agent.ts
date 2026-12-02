import { z } from "zod";

const Id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/);
const SlackUserId = z.string().regex(/^[UW][A-Z0-9]{2,40}$/);
const SlackChannelId = z.string().regex(/^[CGD][A-Z0-9]{2,40}$/);

/** Only the existing public service may receive the connection credential. */
export const SlackAgentEndpointSchema = z
  .string()
  .regex(/^https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/amble-slack$/);

export const SlackAgentChannelSchema = z
  .object({ channelId: SlackChannelId, projectId: Id.nullable() })
  .strict();

/** Local owner approval; a Slack installation is not a host permission. */
const ConnectionConfig = z
  .object({
    connectionId: Id,
    connectionToken: z
      .string()
      .min(32)
      .max(512)
      .regex(/^[A-Za-z0-9_-]+$/),
    installationId: Id,
    teamId: z.string().regex(/^T[A-Z0-9]{2,40}$/),
    userId: SlackUserId,
    accountId: z.string().uuid(),
    endpoint: SlackAgentEndpointSchema,
    provider: Id,
    model: z.string().min(1).max(256).optional(),
    chatEnabled: z.boolean(),
    chatWorkspaceId: Id.optional(),
    channels: z.array(SlackAgentChannelSchema).max(100),
    enabled: z.boolean(),
  })
  .strict();
export const SlackAgentConnectionConfigSchema = ConnectionConfig.refine(
  (value) =>
    new Set(value.channels.map((channel) => channel.channelId)).size === value.channels.length,
  { message: "Select each Slack channel once.", path: ["channels"] },
);

/** The credential can be submitted once, but is never returned in host status. */
export const SlackAgentConnectionStatusSchema = ConnectionConfig.omit({
  connectionToken: true,
});
export type SlackAgentConnectionConfig = z.infer<typeof SlackAgentConnectionConfigSchema>;
export type SlackAgentConnectionStatus = z.infer<typeof SlackAgentConnectionStatusSchema>;

export const SlackAgentListRequestSchema = z.object({
  type: z.literal("slack.agent.connections.list.request"),
  requestId: Id,
});
export const SlackAgentConfigureRequestSchema = z.object({
  type: z.literal("slack.agent.connections.configure.request"),
  requestId: Id,
  connection: SlackAgentConnectionConfigSchema,
});
export const SlackAgentRemoveRequestSchema = z.object({
  type: z.literal("slack.agent.connections.remove.request"),
  requestId: Id,
  connectionId: Id,
});
export const SlackAgentListResponseSchema = z.object({
  type: z.literal("slack.agent.connections.list.response"),
  payload: z.object({
    requestId: Id,
    connections: z.array(SlackAgentConnectionStatusSchema).max(100),
  }),
});
export const SlackAgentConfigureResponseSchema = z.object({
  type: z.literal("slack.agent.connections.configure.response"),
  payload: z.object({ requestId: Id, connection: SlackAgentConnectionStatusSchema }),
});
export const SlackAgentRemoveResponseSchema = z.object({
  type: z.literal("slack.agent.connections.remove.response"),
  payload: z.object({ requestId: Id, connectionId: Id }),
});

/**
 * The owner's own Slack app, used only for in-chat one-time-code prompts over Socket Mode on the
 * host (ADR-0197). The tokens are write-only: they are accepted once and never returned.
 */
export const SlackPromptAppBotTokenSchema = z
  .string()
  .min(10)
  .max(256)
  .regex(/^xoxb-[A-Za-z0-9-]+$/);
export const SlackPromptAppTokenSchema = z
  .string()
  .min(10)
  .max(512)
  .regex(/^xapp-[A-Za-z0-9-]+$/);
export const SlackPromptAppSetRequestSchema = z.object({
  type: z.literal("slack.agent.prompt-app.set.request"),
  requestId: Id,
  connectionId: Id,
  /** `null` removes the stored tokens and closes the socket. */
  app: z
    .object({ botToken: SlackPromptAppBotTokenSchema, appToken: SlackPromptAppTokenSchema })
    .strict()
    .nullable(),
});
export const SlackPromptAppStatusRequestSchema = z.object({
  type: z.literal("slack.agent.prompt-app.status.request"),
  requestId: Id,
});
const PromptAppStatus = z
  .object({ connectionId: Id, configured: z.boolean(), connected: z.boolean() })
  .strict();
export const SlackPromptAppSetResponseSchema = z.object({
  type: z.literal("slack.agent.prompt-app.set.response"),
  payload: z.object({ requestId: Id, status: PromptAppStatus }),
});
export const SlackPromptAppStatusResponseSchema = z.object({
  type: z.literal("slack.agent.prompt-app.status.response"),
  payload: z.object({ requestId: Id, apps: z.array(PromptAppStatus).max(100) }),
});
export type SlackPromptAppStatus = z.infer<typeof PromptAppStatus>;
