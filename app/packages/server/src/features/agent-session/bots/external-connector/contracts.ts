// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Protocol/state-machine ideas adapted from uezo/dots-bridge (Copyright (c) 2026 uezo, MIT),
// KI7MT/agent-inbox (Copyright (c) 2026 Greg Beam, MIT) and robinAKL/agent-room
// (Copyright (c) 2026 Agent Room contributors, MIT). Full notices:
// legal/licenses/dots-bridge-MIT.txt, agent-inbox-MIT.txt, agent-room-MIT.txt.
import { z } from "zod";

export const EXTERNAL_BOT_VENDORS = [
  "grok-bot",
  "chatgpt",
  "gemini",
  "muse",
  "claude-duet",
  "claude-code-routine",
  "other",
] as const;
export type ExternalBotVendor = (typeof EXTERNAL_BOT_VENDORS)[number];

export const EXTERNAL_WAKE_KINDS = ["grok-routine-webhook", "claude-code-routine"] as const;
export const EXTERNAL_EVENT_NAMES = ["task.created", "question.answered"] as const;
export type ExternalEventName = (typeof EXTERNAL_EVENT_NAMES)[number];

export const EXTERNAL_BOT_TOKEN_PREFIX = "amble_eb_";
export const EXTERNAL_CONNECTOR_ROUTE = "/api/external-bots/connector";
export const EXTERNAL_CONNECTOR_SCOPES = ["connector:tools", "events:read"] as const;
export const EXTERNAL_CONNECTOR_DEFAULT_SCOPE = EXTERNAL_CONNECTOR_SCOPES.join(" ");

const Id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/u);
const Hash = z.string().regex(/^[a-f0-9]{64}$/u);
const Timestamp = z.number().int().safe().nonnegative();

export function isHttpsUrl(value: string, options: { allowPath?: boolean } = {}): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return false;
    if (url.hash) return false;
    if (!options.allowPath && url.pathname !== "/" && url.pathname !== "") return false;
    if (!options.allowPath && url.search) return false;
    return true;
  } catch {
    return false;
  }
}

export function isLoopbackHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "http:" &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]") &&
      !url.username &&
      !url.password &&
      !url.hash
    );
  } catch {
    return false;
  }
}

/** Owner-configured public HTTPS origin (loopback HTTP is allowed only for local development/tests). */
export const PublicBaseUrlSchema = z
  .string()
  .max(2048)
  .refine(
    (value) => isHttpsUrl(value) || isLoopbackHttpUrl(value),
    "Public base URL must be an HTTPS origin (HTTP is allowed only on loopback).",
  )
  .transform((value) => value.replace(/\/+$/u, ""));

const WakeSecret = z.string().min(8).max(4096);

export const ExternalWakeSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("grok-routine-webhook"),
    url: z
      .string()
      .max(2048)
      .refine((value) => isHttpsUrl(value, { allowPath: true }), "Webhook URL must be HTTPS."),
    token: WakeSecret,
  }),
  z.strictObject({
    kind: z.literal("claude-code-routine"),
    fireUrl: z
      .string()
      .max(2048)
      .refine((value) => isHttpsUrl(value, { allowPath: true }), "Routine URL must be HTTPS."),
    token: WakeSecret,
  }),
]);
export type ExternalWake = z.infer<typeof ExternalWakeSchema>;

export const ExternalBotRecordSchema = z.strictObject({
  id: Id,
  name: z.string().trim().min(1).max(80),
  vendor: z.enum(EXTERNAL_BOT_VENDORS),
  instructions: z.string().max(16000).optional(),
  enabled: z.boolean(),
  paused: z.boolean(),
  tokenHash: Hash,
  consentKeyHash: Hash,
  createdAt: Timestamp,
  updatedAt: Timestamp,
  lastSeenAt: Timestamp.optional(),
  lastCheckInAt: Timestamp.optional(),
  nextCheckInAt: Timestamp.optional(),
  lastError: z
    .string()
    .max(120)
    .regex(/^[A-Z0-9_]{1,120}$/u)
    .optional(),
  currentTaskId: Id.nullable().optional(),
  wake: ExternalWakeSchema.optional(),
});
export type ExternalBotRecord = z.infer<typeof ExternalBotRecordSchema>;

export const ExternalTaskStatusSchema = z.enum([
  "queued",
  "in_progress",
  "completed",
  "failed",
  "canceled",
]);
export type ExternalTaskStatus = z.infer<typeof ExternalTaskStatusSchema>;

export const ExternalProgressSchema = z.strictObject({
  at: Timestamp,
  text: z.string().max(8000),
  key: z
    .string()
    .max(128)
    .regex(/^[A-Za-z0-9_.:-]*$/u)
    .optional(),
  untrusted: z.literal(true),
});

export const ExternalResultSchema = z.strictObject({
  at: Timestamp,
  outcome: z.enum(["completed", "failed"]),
  text: z.string().max(32000),
  untrusted: z.literal(true),
});

export const ExternalTaskRecordSchema = z.strictObject({
  id: Id,
  botId: Id,
  title: z.string().trim().min(1).max(200),
  instructions: z.string().min(1).max(16000),
  status: ExternalTaskStatusSchema,
  createdAt: Timestamp,
  updatedAt: Timestamp,
  claimedAt: Timestamp.optional(),
  completedAt: Timestamp.optional(),
  // Owner chat metadata. Vendor tools continue to receive only the task projection.
  chat: z
    .strictObject({
      id: z.uuid(),
      messageId: z.uuid(),
      text: z.string().min(1).max(16000),
    })
    .optional(),
  progress: z.array(ExternalProgressSchema).max(50),
  result: ExternalResultSchema.optional(),
});
export type ExternalTaskRecord = z.infer<typeof ExternalTaskRecordSchema>;

export const ExternalQuestionRecordSchema = z.strictObject({
  id: Id,
  botId: Id,
  taskId: Id.nullable(),
  question: z.string().min(1).max(2000),
  context: z.string().max(4000).optional(),
  choices: z.array(z.string().min(1).max(200)).max(8).optional(),
  urgency: z.enum(["normal", "urgent"]),
  status: z.enum(["open", "answered", "canceled"]),
  createdAt: Timestamp,
  answeredAt: Timestamp.optional(),
  answer: z.string().max(4000).optional(),
  answerDeliveredAt: Timestamp.optional(),
  untrusted: z.literal(true),
});
export type ExternalQuestionRecord = z.infer<typeof ExternalQuestionRecordSchema>;

export const ExternalEventSubscriptionSchema = z.strictObject({
  id: Id,
  botId: Id,
  eventName: z.enum(EXTERNAL_EVENT_NAMES),
  url: z.string().max(2048),
  secret: z.string().max(512),
  createdAt: Timestamp,
  verifiedAt: Timestamp,
  expiresAt: Timestamp,
});
export type ExternalEventSubscription = z.infer<typeof ExternalEventSubscriptionSchema>;

export const ExternalOAuthClientSchema = z.strictObject({
  clientId: Id,
  clientName: z.string().max(120),
  redirectUris: z.array(z.string().max(2048)).min(1).max(10),
  tokenEndpointAuthMethod: z.literal("none"),
  createdAt: Timestamp,
});
export type ExternalOAuthClient = z.infer<typeof ExternalOAuthClientSchema>;

export const ExternalOAuthPendingSchema = z.strictObject({
  idHash: Hash,
  clientId: Id,
  botId: Id,
  redirectUri: z.string().max(2048),
  codeChallenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/u),
  scopes: z.array(z.enum(EXTERNAL_CONNECTOR_SCOPES)).min(1),
  state: z.string().max(2048).optional(),
  resource: z.string().max(2048).optional(),
  csrfHash: Hash.optional(),
  createdAt: Timestamp,
  expiresAt: Timestamp,
});
export type ExternalOAuthPending = z.infer<typeof ExternalOAuthPendingSchema>;

export const ExternalOAuthCodeSchema = z.strictObject({
  codeHash: Hash,
  clientId: Id,
  botId: Id,
  redirectUri: z.string().max(2048),
  codeChallenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/u),
  scopes: z.array(z.enum(EXTERNAL_CONNECTOR_SCOPES)).min(1),
  expiresAt: Timestamp,
});
export type ExternalOAuthCode = z.infer<typeof ExternalOAuthCodeSchema>;

export const ExternalOAuthGrantSchema = z.strictObject({
  grantId: Id,
  clientId: Id,
  botId: Id,
  scopes: z.array(z.enum(EXTERNAL_CONNECTOR_SCOPES)).min(1),
  accessTokenHash: Hash,
  refreshTokenHash: Hash,
  accessExpiresAt: Timestamp,
  refreshExpiresAt: Timestamp,
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type ExternalOAuthGrant = z.infer<typeof ExternalOAuthGrantSchema>;

export const ExternalRetiredRefreshSchema = z.strictObject({
  tokenHash: Hash,
  grantId: Id,
});

export const ExternalDeliveryKindSchema = z.enum([
  "grok-routine-webhook",
  "claude-code-routine",
  "mcp-event",
]);
export type ExternalDeliveryKind = z.infer<typeof ExternalDeliveryKindSchema>;

export const ExternalDeliverySchema = z.strictObject({
  id: Id,
  botId: Id,
  kind: ExternalDeliveryKindSchema,
  subscriptionId: Id.optional(),
  taskId: Id.optional(),
  questionId: Id.optional(),
  eventName: z.enum(EXTERNAL_EVENT_NAMES).optional(),
  eventId: Id,
  status: z.enum(["queued", "sent", "failed"]),
  attempts: z.number().int().min(0).max(20),
  nextAttemptAt: Timestamp,
  createdAt: Timestamp,
  updatedAt: Timestamp,
  lastError: z
    .string()
    .max(100)
    .regex(/^[A-Z0-9_]{1,100}$/u)
    .optional(),
});
export type ExternalDelivery = z.infer<typeof ExternalDeliverySchema>;

export const ExternalConnectorSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  publicBaseUrl: PublicBaseUrlSchema.nullable(),
  /** Set while the owner uses a built-in tunnel instead of their own address. */
  tunnelProviderId: z.string().min(1).max(256).optional(),
});
export type ExternalConnectorSettings = z.infer<typeof ExternalConnectorSettingsSchema>;

export const ExternalConnectorStateSchema = z
  .strictObject({
    version: z.literal(1),
    settings: ExternalConnectorSettingsSchema,
    bots: z.array(ExternalBotRecordSchema).max(64),
    tasks: z.array(ExternalTaskRecordSchema).max(500),
    questions: z.array(ExternalQuestionRecordSchema).max(500),
    subscriptions: z.array(ExternalEventSubscriptionSchema).max(128),
    oauthClients: z.array(ExternalOAuthClientSchema).max(64),
    oauthPending: z.array(ExternalOAuthPendingSchema).max(128),
    oauthCodes: z.array(ExternalOAuthCodeSchema).max(128),
    oauthGrants: z.array(ExternalOAuthGrantSchema).max(128),
    retiredRefresh: z.array(ExternalRetiredRefreshSchema).max(256),
    deliveries: z.array(ExternalDeliverySchema).max(1000),
  })
  .superRefine((state, context) => {
    const invalid = (message: string) => context.addIssue({ code: "custom", message });
    const botIds = new Set(state.bots.map((bot) => bot.id));
    if (botIds.size !== state.bots.length) invalid("Duplicate external bot id");
    const taskIds = new Set(state.tasks.map((task) => task.id));
    if (taskIds.size !== state.tasks.length) invalid("Duplicate external task id");
    if (state.tasks.some((task) => !botIds.has(task.botId))) invalid("Orphan external task");
    const questionIds = new Set(state.questions.map((question) => question.id));
    if (questionIds.size !== state.questions.length) invalid("Duplicate external question id");
    if (state.questions.some((question) => !botIds.has(question.botId)))
      invalid("Orphan external question");
    if (state.subscriptions.some((subscription) => !botIds.has(subscription.botId)))
      invalid("Orphan external event subscription");
    if (state.oauthGrants.some((grant) => !botIds.has(grant.botId))) invalid("Orphan OAuth grant");
    if (state.oauthCodes.some((code) => !botIds.has(code.botId))) invalid("Orphan OAuth code");
    if (state.oauthPending.some((pending) => !botIds.has(pending.botId)))
      invalid("Orphan OAuth authorization request");
    if (state.deliveries.some((delivery) => !botIds.has(delivery.botId)))
      invalid("Orphan wake delivery");
  });
export type ExternalConnectorState = z.infer<typeof ExternalConnectorStateSchema>;

export const EMPTY_EXTERNAL_CONNECTOR_STATE: ExternalConnectorState = {
  version: 1,
  settings: { enabled: false, publicBaseUrl: null },
  bots: [],
  tasks: [],
  questions: [],
  subscriptions: [],
  oauthClients: [],
  oauthPending: [],
  oauthCodes: [],
  oauthGrants: [],
  retiredRefresh: [],
  deliveries: [],
};

export const ExternalConnectorErrorCodes = [
  "EXTERNAL_BOTS_DENIED",
  "EXTERNAL_BOTS_INVALID",
  "EXTERNAL_BOTS_LIMIT",
  "EXTERNAL_BOTS_NOT_FOUND",
  "EXTERNAL_BOTS_CONFLICT",
  "EXTERNAL_BOTS_UNAVAILABLE",
] as const;
export type ExternalConnectorErrorCode = (typeof ExternalConnectorErrorCodes)[number];

export class ExternalConnectorError extends Error {
  constructor(
    readonly code: ExternalConnectorErrorCode,
    readonly detail?: string,
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "ExternalConnectorError";
  }
}

export const EXTERNAL_EVENT_CATALOG = [
  {
    name: "task.created",
    description: "A task assigned to this Amble Bot is ready to pick up.",
    delivery: ["webhook"],
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "question.answered",
    description: "The person answered a question this Bot asked in Amble.",
    delivery: ["webhook"],
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
] as const;
