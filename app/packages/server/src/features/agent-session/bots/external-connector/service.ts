// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Task inbox, human-approval boundary and idempotent delivery state adapted from
// uezo/dots-bridge (Copyright (c) 2026 uezo, MIT), KI7MT/agent-inbox
// (Copyright (c) 2026 Greg Beam, MIT) and robinAKL/agent-room
// (Copyright (c) 2026 Agent Room contributors, MIT). Full notices in legal/licenses/.
import type { ConnectorLocalAccess } from "./local-listener.js";
import type { ConnectorTunnel } from "./tunnel.js";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { HOSTED_CHAT_MESSAGE_LIMIT } from "@getpaseo/protocol/external-bots";
import {
  EXTERNAL_BOT_TOKEN_PREFIX,
  EXTERNAL_CONNECTOR_DEFAULT_SCOPE,
  EXTERNAL_CONNECTOR_ROUTE,
  EXTERNAL_CONNECTOR_SCOPES,
  EXTERNAL_EVENT_CATALOG,
  EXTERNAL_EVENT_NAMES,
  ExternalConnectorError,
  ExternalWakeSchema,
  type ExternalBotRecord,
  type ExternalBotVendor,
  type ExternalConnectorSettings,
  type ExternalConnectorState,
  type ExternalDelivery,
  type ExternalEventName,
  type ExternalEventSubscription,
  type ExternalOAuthClient,
  type ExternalTaskRecord,
  type ExternalQuestionRecord,
  PublicBaseUrlSchema,
} from "./contracts.js";
import { createExternalConnectorStore, type ExternalConnectorStore } from "./store.js";
import {
  postPublicWebhook,
  signWebhook,
  validateCallbackUrl,
  validateSigningSecret,
  type ExternalWebhookPost,
  type ExternalWebhookResponse,
} from "./webhooks.js";

/** Built-in tunnels the dialog shows greyed out; none is opened, even one already saved. */
const DISABLED_TUNNEL_PROVIDERS: ReadonlySet<string> = new Set(["cloudflared"]);

function assertTunnelOffered(providerId: string | null | undefined): void {
  if (providerId && DISABLED_TUNNEL_PROVIDERS.has(providerId)) {
    throw new ExternalConnectorError("EXTERNAL_BOTS_UNAVAILABLE", "This tunnel is not available");
  }
}

const MAX_BOTS = 64;
const MAX_TASKS = 500;
const MAX_QUESTIONS = 500;
const MAX_SUBSCRIPTIONS = 128;
const MAX_DELIVERIES = 1000;
const MAX_DELIVERY_ATTEMPTS = 5;
const ACCESS_TTL_MS = 60 * 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const PENDING_TTL_MS = 5 * 60 * 1000;
const CODE_TTL_MS = 5 * 60 * 1000;
const SUBSCRIPTION_DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const SUBSCRIPTION_MAX_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const VERIFICATION_REUSE_MS = 5 * 60 * 1000;

export class ExternalOAuthError extends Error {
  constructor(
    readonly error: string,
    readonly status = 400,
  ) {
    super(error);
    this.name = "ExternalOAuthError";
  }
}

export class ExternalRpcError extends Error {
  constructor(
    readonly rpcCode: number,
    readonly reason: string,
    message: string,
  ) {
    super(message);
    this.name = "ExternalRpcError";
  }
}

export interface ExternalConnectorServiceOptions {
  /** Gives a tunnel something on this computer to connect to; follows the on/off setting. */
  localAccess?: ConnectorLocalAccess;
  /** The built-in tunnel the owner can pick instead of their own address. */
  tunnel?: ConnectorTunnel;
  directory: string;
  now?: () => number;
  postWebhook?: ExternalWebhookPost;
  logger?: {
    warn(entry: object, message: string): void;
    info?(entry: object, message: string): void;
  };
  autoProcessDeliveries?: boolean;
  deliveryIntervalMs?: number;
  onQuestion?: (question: {
    id: string;
    botId: string;
    botName: string;
    taskId: string | null;
  }) => void;
}

export interface ExternalBotAuth {
  botId: string;
  kind: "static-token" | "oauth";
  grantId?: string;
  scopes?: string[];
}

const NameSchema = z.string().trim().min(1).max(80);
const VendorSchema = z.enum([
  "grok-bot",
  "chatgpt",
  "gemini",
  "muse",
  "claude-duet",
  "claude-code-routine",
  "other",
]);
const TaskTitleSchema = z.string().trim().min(1).max(200);
const TaskInstructionsSchema = z.string().trim().min(1).max(16000);
const AskPersonSchema = z.strictObject({
  task_id: z.string().min(1).max(160).optional(),
  question: z.string().trim().min(1).max(2000),
  context: z.string().trim().max(4000).optional(),
  choices: z.array(z.string().trim().min(1).max(200)).max(8).optional(),
  urgency: z.enum(["normal", "urgent"]).default("normal"),
});
const ProgressSchema = z.strictObject({
  task_id: z.string().min(1).max(160),
  text: z.string().min(1).max(64000),
  key: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z0-9_.:-]+$/u)
    .optional(),
});
const ResultSchema = z.strictObject({
  task_id: z.string().min(1).max(160),
  result: z.string().min(1).max(128000),
  outcome: z.enum(["completed", "failed"]).default("completed"),
});
const SubscribeParamsSchema = z.strictObject({
  name: z.enum(EXTERNAL_EVENT_NAMES),
  arguments: z.strictObject({}).optional(),
  delivery: z.strictObject({
    mode: z.literal("webhook"),
    url: z.string().min(1).max(2048),
    secret: z.string().min(1).max(512).optional(),
  }),
  cursor: z.unknown().optional(),
  ttlMs: z.number().int().positive().nullable().optional(),
  maxAgeMs: z.number().int().nonnegative().nullable().optional(),
});
const UnsubscribeParamsSchema = z.strictObject({
  name: z.enum(EXTERNAL_EVENT_NAMES),
  arguments: z.strictObject({}).optional(),
  delivery: z.strictObject({
    mode: z.literal("webhook"),
    url: z.string().min(1).max(2048),
    secret: z.string().max(512).optional(),
  }),
});
const ClientRegistrationSchema = z.looseObject({
  client_name: z.string().trim().min(1).max(120),
  redirect_uris: z.array(z.string().min(1).max(2048)).min(1).max(10),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
  token_endpoint_auth_method: z.string().optional(),
  scope: z.string().max(500).optional(),
});
const TokenRequestSchema = z.object({
  grant_type: z.string(),
  code: z.string().optional(),
  redirect_uri: z.string().optional(),
  client_id: z.string().optional(),
  code_verifier: z.string().optional(),
  refresh_token: z.string().optional(),
  scope: z.string().optional(),
});
const AuthorizeQuerySchema = z.object({
  response_type: z.literal("code"),
  client_id: z.string().min(1).max(160),
  redirect_uri: z.string().min(1).max(2048),
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/u),
  code_challenge_method: z.literal("S256").optional(),
  state: z.string().max(2048).optional(),
  scope: z.string().max(500).optional(),
  resource: z.string().max(2048).optional(),
});

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function hexDigest(salt: string, value: string): string {
  return createHash("sha256").update(`${salt}:${value}`).digest("hex");
}

function tokenHashEquals(expectedHex: string, actual: string, salt: string): boolean {
  const expected = Buffer.from(expectedHex, "hex");
  const actualHash = Buffer.from(hexDigest(salt, actual), "hex");
  return expected.length === actualHash.length && timingSafeEqual(expected, actualHash);
}

function randomToken(prefix: string, bytes = 32): string {
  return `${prefix}${randomBytes(bytes).toString("base64url")}`;
}

function iso(timestamp: number): string {
  return new Date(timestamp).toISOString();
}

function isLoopbackCallback(value: string): boolean {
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

function validateRedirectUri(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.username || parsed.password || parsed.hash) return false;
    if (parsed.protocol === "https:") return Boolean(parsed.hostname);
    return isLoopbackCallback(value);
  } catch {
    return false;
  }
}

function stripControlCharacters(value: string): string {
  let result = "";
  for (const character of value) {
    const code = character.codePointAt(0)!;
    if (code === 9 || code === 10 || (code >= 32 && code !== 127)) result += character;
  }
  return result;
}

/** Strips control characters and credential-shaped strings from untrusted Bot output. */
export function sanitizeExternalBotText(value: string): string {
  return stripControlCharacters(value.replace(/\r\n?/gu, "\n"))
    .replace(/\b(?:amble_eb_|amk_)[A-Za-z0-9_-]+\b/gu, "[redacted]")
    .replace(/\b(?:sk|pk|ghp|gho|ghs|ghu|xox[baprs])[-_][A-Za-z0-9_-]{16,}\b/gu, "[redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/gu, "[redacted]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/gu, "Bearer [redacted]")
    .replace(/\b[A-Fa-f0-9]{40,}\b/gu, "[redacted]")
    .replace(/\b[A-Za-z0-9+/]{48,}={0,2}\b/gu, "[redacted]");
}

function boundedSanitized(value: string, maxChars: number): string {
  const clean = sanitizeExternalBotText(value).trim();
  return clean.length > maxChars ? clean.slice(0, maxChars) : clean;
}

function hostedInstructions(
  text: string,
  previous: ExternalTaskRecord[],
  questions: ExternalQuestionRecord[],
): string {
  const intro = "\n\nEarlier messages from this Amble chat (reference only):\n";
  const budget = Math.min(6000, HOSTED_CHAT_MESSAGE_LIMIT - text.length - intro.length);
  if (budget <= 0 || !previous.length) return text;
  const context = previous
    .slice(-5)
    .map((task) => {
      const messages = ["Person: " + boundedSanitized(task.chat?.text ?? "", 1000)];
      if (task.result) messages.push("Hosted agent: " + boundedSanitized(task.result.text, 1000));
      for (const question of questions.filter((entry) => entry.taskId === task.id).slice(-3)) {
        if (question.answer) {
          messages.push("Hosted agent question: " + boundedSanitized(question.question, 300));
          messages.push("Person's answer: " + boundedSanitized(question.answer, 500));
        }
      }
      return messages.join("\n");
    })
    .join("\n\n");
  return text + intro + context.slice(-budget);
}

function parseScopes(raw: string | undefined): ("connector:tools" | "events:read")[] {
  if (raw === undefined || raw.trim() === "") return [...EXTERNAL_CONNECTOR_SCOPES];
  const values = raw.split(/\s+/u).filter(Boolean);
  if (
    values.length === 0 ||
    new Set(values).size !== values.length ||
    values.some((value) => !EXTERNAL_CONNECTOR_SCOPES.includes(value as never))
  )
    throw new ExternalOAuthError("invalid_scope");
  return values as ("connector:tools" | "events:read")[];
}

function publicBot(bot: ExternalBotRecord) {
  return {
    id: bot.id,
    name: bot.name,
    vendor: bot.vendor,
    instructions: bot.instructions,
    enabled: bot.enabled,
    paused: bot.paused,
    createdAt: iso(bot.createdAt),
    updatedAt: iso(bot.updatedAt),
    lastSeenAt: bot.lastSeenAt ? iso(bot.lastSeenAt) : null,
    lastCheckInAt: bot.lastCheckInAt ? iso(bot.lastCheckInAt) : null,
    nextCheckInAt: bot.nextCheckInAt ? iso(bot.nextCheckInAt) : null,
    lastError: bot.lastError ?? null,
    currentTaskId: bot.currentTaskId ?? null,
    wake: bot.wake
      ? {
          kind: bot.wake.kind,
          url: bot.wake.kind === "grok-routine-webhook" ? bot.wake.url : bot.wake.fireUrl,
        }
      : null,
  };
}

function publicTask(task: ExternalTaskRecord) {
  return {
    id: task.id,
    botId: task.botId,
    title: task.title,
    instructions: task.instructions,
    status: task.status,
    createdAt: iso(task.createdAt),
    updatedAt: iso(task.updatedAt),
    claimedAt: task.claimedAt ? iso(task.claimedAt) : null,
    completedAt: task.completedAt ? iso(task.completedAt) : null,
    progress: task.progress.map((entry) => ({
      at: iso(entry.at),
      text: entry.text,
      untrusted: true as const,
    })),
    result: task.result
      ? {
          at: iso(task.result.at),
          outcome: task.result.outcome,
          text: task.result.text,
          untrusted: true as const,
        }
      : null,
  };
}

function publicQuestion(question: ExternalQuestionRecord) {
  return {
    id: question.id,
    botId: question.botId,
    taskId: question.taskId,
    question: question.question,
    context: question.context ?? null,
    choices: question.choices ?? [],
    urgency: question.urgency,
    status: question.status,
    createdAt: iso(question.createdAt),
    answeredAt: question.answeredAt ? iso(question.answeredAt) : null,
    answer: question.answer ?? null,
    untrusted: true as const,
  };
}

function publicQuestionWithContext(
  question: ExternalQuestionRecord,
  state: ExternalConnectorState,
) {
  return {
    ...publicQuestion(question),
    botName: state.bots.find((bot) => bot.id === question.botId)?.name ?? "External Bot",
    taskTitle: state.tasks.find((task) => task.id === question.taskId)?.title ?? null,
  };
}

function cloneEvent(event: (typeof EXTERNAL_EVENT_CATALOG)[number]) {
  return { ...event };
}

type DeliveryRequestResult =
  | { ok: true; url: string; body: Buffer; headers: Record<string, string> }
  | { ok: false; code: string; permanent: boolean; removeSubscription?: boolean };

export class ExternalConnectorService {
  private readonly store: ExternalConnectorStore;
  private readonly now: () => number;
  private readonly postWebhook: ExternalWebhookPost;
  private state: ExternalConnectorState | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private processing: Promise<number> | null = null;
  private disposed = false;

  constructor(private readonly options: ExternalConnectorServiceOptions) {
    this.store = createExternalConnectorStore(options.directory);
    this.now = options.now ?? Date.now;
    this.postWebhook = options.postWebhook ?? postPublicWebhook;
  }

  async start(): Promise<void> {
    this.state = await this.store.load();
    const changed = this.pruneExpired(this.state);
    if (changed) await this.store.save(this.state);
    if (this.options.autoProcessDeliveries !== false) {
      this.timer = setInterval(
        () => void this.processDeliveries().catch(() => undefined),
        this.options.deliveryIntervalMs ?? 1_000,
      );
      this.timer.unref?.();
    }
    await this.options.localAccess?.reconcile(this.state.settings.enabled);
    await this.reconcileTunnel(this.state.settings);
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.options.tunnel?.close();
    await this.options.localAccess?.close();
    await this.processing?.catch(() => undefined);
  }

  private current(): ExternalConnectorState {
    if (this.disposed) throw new ExternalConnectorError("EXTERNAL_BOTS_UNAVAILABLE");
    if (!this.state) throw new ExternalConnectorError("EXTERNAL_BOTS_UNAVAILABLE");
    return this.state;
  }

  private pruneExpired(state: ExternalConnectorState): boolean {
    const now = this.now();
    const before = JSON.stringify([
      state.oauthPending.length,
      state.oauthCodes.length,
      state.oauthGrants.length,
      state.subscriptions.length,
      state.retiredRefresh.length,
    ]);
    state.oauthPending = state.oauthPending.filter((entry) => entry.expiresAt > now);
    state.oauthCodes = state.oauthCodes.filter((entry) => entry.expiresAt > now);
    state.oauthGrants = state.oauthGrants.filter((entry) => entry.refreshExpiresAt > now);
    state.subscriptions = state.subscriptions.filter((entry) => entry.expiresAt > now);
    state.retiredRefresh = state.retiredRefresh.slice(-256);
    const after = JSON.stringify([
      state.oauthPending.length,
      state.oauthCodes.length,
      state.oauthGrants.length,
      state.subscriptions.length,
      state.retiredRefresh.length,
    ]);
    return before !== after;
  }

  private async transact<T>(work: (draft: ExternalConnectorState) => T): Promise<T> {
    const draft = structuredClone(this.current());
    this.pruneExpired(draft);
    const result = work(draft);
    await this.store.save(draft);
    this.state = draft;
    return result;
  }

  private findBot(state: ExternalConnectorState, botId: string): ExternalBotRecord {
    const bot = state.bots.find((entry) => entry.id === botId);
    if (!bot) throw new ExternalConnectorError("EXTERNAL_BOTS_NOT_FOUND", "Bot not found");
    return bot;
  }

  private async reconcileTunnel(settings: ExternalConnectorSettings): Promise<void> {
    const providerId = settings.enabled ? (settings.tunnelProviderId ?? null) : null;
    await this.options.tunnel?.reconcile(
      providerId && DISABLED_TUNNEL_PROVIDERS.has(providerId) ? null : providerId,
    );
  }

  /** The origin hosted agents use: the tunnel's while one is picked, else the saved address. */
  private publicOrigin(settings: ExternalConnectorSettings): string | null {
    if (settings.tunnelProviderId) return this.options.tunnel?.origin() ?? null;
    return settings.publicBaseUrl;
  }

  private requireConnectorUrl(state: ExternalConnectorState): string {
    const origin = this.publicOrigin(state.settings);
    if (!origin) {
      throw new ExternalConnectorError(
        "EXTERNAL_BOTS_INVALID",
        "Set a public HTTPS address first.",
      );
    }
    return `${origin}${EXTERNAL_CONNECTOR_ROUTE}`;
  }

  /** The public origin's hostname, only while the connector is on. */
  publicHostname(): string | null {
    const settings = this.disposed ? undefined : this.state?.settings;
    const origin = settings?.enabled ? this.publicOrigin(settings) : null;
    return origin ? new URL(origin).hostname : null;
  }

  async status() {
    return await this.readState((state) => {
      const origin = this.publicOrigin(state.settings);
      return {
        hostedChats: true as const,
        ...(this.options.tunnel ? { tunnelChoices: true as const } : {}),
        tunnelProviderId: state.settings.tunnelProviderId ?? null,
        tunnel: this.options.tunnel?.status() ?? null,
        publicOrigin: origin,
        enabled: state.settings.enabled,
        publicBaseUrl: state.settings.publicBaseUrl,
        routePath: EXTERNAL_CONNECTOR_ROUTE,
        localUrl: this.options.localAccess?.url() ?? null,
        connectorUrl: origin ? `${origin}${EXTERNAL_CONNECTOR_ROUTE}` : null,
        oauth: origin
          ? {
              authorizationServer: `${origin}/api/external-bots/.well-known/oauth-authorization-server`,
              authorizationEndpoint: `${origin}/api/external-bots/oauth/authorize`,
              tokenEndpoint: `${origin}/api/external-bots/oauth/token`,
              registrationEndpoint: `${origin}/api/external-bots/oauth/register`,
              revocationEndpoint: `${origin}/api/external-bots/oauth/revoke`,
              protectedResource: `${origin}/api/external-bots/connector/.well-known/oauth-protected-resource`,
            }
          : null,
        bots: state.bots.map((bot) => ({
          ...publicBot(bot),
          wakeMethod: this.wakeMethod(bot, state),
        })),
        needsYou: state.questions.filter((question) => question.status === "open").length,
      };
    });
  }

  private wakeMethod(bot: ExternalBotRecord, state: ExternalConnectorState): string {
    if (
      state.subscriptions.some(
        (entry) =>
          entry.botId === bot.id &&
          entry.eventName === "task.created" &&
          entry.expiresAt > this.now(),
      )
    )
      return "chatgpt-mcp-events";
    if (bot.wake?.kind === "grok-routine-webhook") return "grok-routine-webhook";
    if (bot.wake?.kind === "claude-code-routine") return "claude-code-routine";
    return "check-in";
  }

  private async readState<T>(work: (state: ExternalConnectorState) => T): Promise<T> {
    return work(this.current());
  }

  async configure(
    input: {
      enabled: boolean;
      publicBaseUrl?: string | null;
      tunnelProviderId?: string | null;
    },
    caller: { canManageTunnels: boolean } = { canManageTunnels: true },
  ) {
    const publicBaseUrl =
      input.publicBaseUrl === undefined
        ? undefined
        : input.publicBaseUrl
          ? PublicBaseUrlSchema.parse(input.publicBaseUrl)
          : null;
    // Saving an address of one's own leaves the tunnel, including from apps without the choice.
    const tunnelChange =
      input.tunnelProviderId === undefined && publicBaseUrl ? null : input.tunnelProviderId;
    if (tunnelChange && !this.options.tunnel) {
      throw new ExternalConnectorError("EXTERNAL_BOTS_UNAVAILABLE", "Tunnels are unavailable");
    }
    assertTunnelOffered(tunnelChange);
    const saved = await this.transact((state) => {
      const next: ExternalConnectorSettings = {
        ...state.settings,
        enabled: input.enabled,
        publicBaseUrl: publicBaseUrl === undefined ? state.settings.publicBaseUrl : publicBaseUrl,
      };
      if (tunnelChange === null) delete next.tunnelProviderId;
      else if (tunnelChange !== undefined) next.tunnelProviderId = tunnelChange;
      if (next.enabled && !next.publicBaseUrl && !next.tunnelProviderId) {
        throw new ExternalConnectorError("EXTERNAL_BOTS_INVALID", "Public HTTPS address required");
      }
      if (next.enabled) assertTunnelOffered(next.tunnelProviderId);
      // A saved tunnel goes on the internet again when the Connector is turned back on.
      if (next.enabled && next.tunnelProviderId && !caller.canManageTunnels) {
        throw new ExternalConnectorError("EXTERNAL_BOTS_DENIED", "Network permission required");
      }
      state.settings = next;
      return { ...next };
    });
    await this.options.localAccess?.reconcile(saved.enabled);
    await this.reconcileTunnel(saved);
    return saved;
  }

  async listBots() {
    return await this.readState((state) =>
      state.bots.map((bot) => ({
        ...publicBot(bot),
        wakeMethod: this.wakeMethod(bot, state),
      })),
    );
  }

  async createBot(input: { name: string; vendor: ExternalBotVendor; instructions?: string }) {
    const name = NameSchema.parse(input.name);
    const vendor = VendorSchema.parse(input.vendor);
    const instructions = input.instructions?.trim().slice(0, 16000) || undefined;
    const token = randomToken(EXTERNAL_BOT_TOKEN_PREFIX, 32);
    const consentKey = randomToken("amk_", 24);
    const id = `ebot_${randomBytes(12).toString("hex")}`;
    const at = this.now();
    return await this.transact((state) => {
      if (state.bots.length >= MAX_BOTS) {
        throw new ExternalConnectorError("EXTERNAL_BOTS_LIMIT", "Too many external bots");
      }
      if (state.bots.some((bot) => bot.name.toLowerCase() === name.toLowerCase())) {
        throw new ExternalConnectorError("EXTERNAL_BOTS_CONFLICT", "Bot name already exists");
      }
      const bot: ExternalBotRecord = {
        id,
        name,
        vendor,
        ...(instructions ? { instructions } : {}),
        enabled: true,
        paused: false,
        tokenHash: hexDigest(id, token),
        consentKeyHash: hexDigest(`${id}:consent`, consentKey),
        createdAt: at,
        updatedAt: at,
        currentTaskId: null,
      };
      state.bots.push(bot);
      return {
        bot: { ...publicBot(bot), wakeMethod: this.wakeMethod(bot, state) },
        token,
        consentKey,
      };
    });
  }

  async rotateTokens(botId: string) {
    const token = randomToken(EXTERNAL_BOT_TOKEN_PREFIX, 32);
    const consentKey = randomToken("amk_", 24);
    const at = this.now();
    return await this.transact((state) => {
      const bot = this.findBot(state, botId);
      bot.tokenHash = hexDigest(bot.id, token);
      bot.consentKeyHash = hexDigest(`${bot.id}:consent`, consentKey);
      bot.updatedAt = at;
      const removedGrants = new Set(
        state.oauthGrants.filter((grant) => grant.botId === bot.id).map((grant) => grant.grantId),
      );
      state.oauthGrants = state.oauthGrants.filter((grant) => grant.botId !== bot.id);
      state.oauthCodes = state.oauthCodes.filter((code) => code.botId !== bot.id);
      state.oauthPending = state.oauthPending.filter((pending) => pending.botId !== bot.id);
      state.retiredRefresh = state.retiredRefresh.filter(
        (entry) => !removedGrants.has(entry.grantId),
      );
      return {
        bot: { ...publicBot(bot), wakeMethod: this.wakeMethod(bot, state) },
        token,
        consentKey,
      };
    });
  }

  async removeBot(botId: string) {
    return await this.transact((state) => {
      const bot = this.findBot(state, botId);
      const grantIds = new Set(
        state.oauthGrants.filter((grant) => grant.botId === botId).map((grant) => grant.grantId),
      );
      state.bots = state.bots.filter((entry) => entry.id !== botId);
      state.tasks = state.tasks.filter((task) => task.botId !== botId);
      state.questions = state.questions.filter((question) => question.botId !== botId);
      state.subscriptions = state.subscriptions.filter(
        (subscription) => subscription.botId !== botId,
      );
      state.oauthGrants = state.oauthGrants.filter((grant) => grant.botId !== botId);
      state.oauthCodes = state.oauthCodes.filter((code) => code.botId !== botId);
      state.oauthPending = state.oauthPending.filter((pending) => pending.botId !== botId);
      state.retiredRefresh = state.retiredRefresh.filter((entry) => !grantIds.has(entry.grantId));
      state.deliveries = state.deliveries.filter((delivery) => delivery.botId !== botId);
      return { removed: true, botId: bot.id };
    });
  }

  async setPaused(botId: string | null, paused: boolean) {
    const at = this.now();
    return await this.transact((state) => {
      if (botId === null) {
        for (const bot of state.bots) {
          bot.paused = paused;
          bot.updatedAt = at;
        }
        if (!paused) {
          state.deliveries = state.deliveries.filter((delivery) => delivery.status !== "queued");
          for (const bot of state.bots) {
            for (const task of state.tasks.filter(
              (entry) => entry.botId === bot.id && entry.status === "queued",
            )) {
              this.enqueueTaskWake(state, bot, task, at);
            }
          }
        }
        return { paused, bots: state.bots.length };
      }
      const bot = this.findBot(state, botId);
      bot.paused = paused;
      bot.updatedAt = at;
      if (!paused) {
        state.deliveries = state.deliveries.filter(
          (delivery) => !(delivery.botId === bot.id && delivery.status === "queued"),
        );
        for (const task of state.tasks.filter(
          (entry) => entry.botId === bot.id && entry.status === "queued",
        )) {
          this.enqueueTaskWake(state, bot, task, at);
        }
      }
      return { paused, bot: publicBot(bot) };
    });
  }

  async setWake(botId: string, rawWake: unknown) {
    const parsed = rawWake === null ? null : ExternalWakeSchema.parse(rawWake);
    return await this.transact((state) => {
      const bot = this.findBot(state, botId);
      if (parsed) {
        if (parsed.kind === "grok-routine-webhook" && bot.vendor !== "grok-bot")
          throw new ExternalConnectorError("EXTERNAL_BOTS_INVALID", "Grok wake requires grok-bot");
        if (parsed.kind === "claude-code-routine" && bot.vendor !== "claude-code-routine")
          throw new ExternalConnectorError(
            "EXTERNAL_BOTS_INVALID",
            "Claude wake requires claude-code-routine",
          );
        bot.wake = parsed;
      } else {
        delete bot.wake;
      }
      bot.updatedAt = this.now();
      return { ...publicBot(bot), wakeMethod: this.wakeMethod(bot, state) };
    });
  }

  async setNextCheckIn(botId: string, nextCheckInAt: string | null) {
    const parsed = nextCheckInAt === null ? null : Date.parse(nextCheckInAt);
    if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0))
      throw new ExternalConnectorError("EXTERNAL_BOTS_INVALID", "Invalid next check-in time");
    return await this.transact((state) => {
      const bot = this.findBot(state, botId);
      if (parsed === null) delete bot.nextCheckInAt;
      else bot.nextCheckInAt = parsed;
      bot.updatedAt = this.now();
      return publicBot(bot);
    });
  }

  async assignTask(input: { botId: string; title: string; instructions: string }) {
    const title = TaskTitleSchema.parse(input.title);
    const instructions = TaskInstructionsSchema.parse(input.instructions);
    return await this.transact((state) => {
      const bot = this.findBot(state, input.botId);
      if (!bot.enabled) throw new ExternalConnectorError("EXTERNAL_BOTS_CONFLICT", "Bot disabled");
      return publicTask(this.queueTask(state, bot, { title, instructions }));
    });
  }

  private queueTask(
    state: ExternalConnectorState,
    bot: ExternalBotRecord,
    input: Pick<ExternalTaskRecord, "title" | "instructions" | "chat">,
  ): ExternalTaskRecord {
    if (state.tasks.length >= MAX_TASKS)
      throw new ExternalConnectorError("EXTERNAL_BOTS_LIMIT", "Too many tasks");
    const at = this.now();
    const task: ExternalTaskRecord = {
      id: "task_" + randomBytes(12).toString("hex"),
      botId: bot.id,
      ...input,
      status: "queued",
      createdAt: at,
      updatedAt: at,
      progress: [],
    };
    state.tasks.push(task);
    this.enqueueTaskWake(state, bot, task, at);
    return task;
  }

  async sendHostedMessage(input: {
    botId: string;
    chatId: string;
    messageId: string;
    text: string;
  }) {
    const text = TaskInstructionsSchema.parse(input.text);
    return await this.transact((state) => {
      const bot = this.findBot(state, input.botId);
      const previous = state.tasks.filter((task) => task.chat?.id === input.chatId);
      if (previous.some((task) => task.botId !== bot.id))
        throw new ExternalConnectorError(
          "EXTERNAL_BOTS_CONFLICT",
          "Chat belongs to another provider",
        );
      const duplicate = previous.find((task) => task.chat?.messageId === input.messageId);
      if (duplicate) {
        if (duplicate.chat?.text !== text)
          throw new ExternalConnectorError("EXTERNAL_BOTS_CONFLICT", "Message ID already used");
        return { taskId: duplicate.id };
      }
      if (!state.settings.enabled || !bot.enabled || bot.paused)
        throw new ExternalConnectorError("EXTERNAL_BOTS_CONFLICT", "Hosted provider is disabled");
      // Keep wake metadata free of the owner's chat text. The authenticated task contains it.
      const title = previous.length ? "Hosted chat follow-up" : "Hosted chat message";
      const instructions = hostedInstructions(text, previous, state.questions);
      const task = this.queueTask(state, bot, {
        title,
        instructions,
        chat: { id: input.chatId, messageId: input.messageId, text },
      });
      return { taskId: task.id };
    });
  }

  async listHostedChats() {
    return await this.readState((state) => {
      const chats = new Map<
        string,
        {
          botId: string;
          chatId: string | null;
          title: string;
          updatedAt: string;
        }
      >();
      for (const task of state.tasks) {
        const key = task.chat?.id ?? task.botId;
        const entry = chats.get(key);
        const updatedAt = iso(task.updatedAt);
        if (entry) {
          if (entry.updatedAt < updatedAt) entry.updatedAt = updatedAt;
          continue;
        }
        chats.set(key, {
          botId: task.botId,
          chatId: task.chat?.id ?? null,
          title: task.chat?.text.replace(/\s+/gu, " ").slice(0, 80) ?? "Earlier assignments",
          updatedAt,
        });
      }
      return [...chats.values()].sort((left, right) =>
        right.updatedAt.localeCompare(left.updatedAt),
      );
    });
  }

  async readHostedChat(botId: string, chatId: string | null) {
    return await this.readState((state) => {
      const bot = this.findBot(state, botId);
      const tasks = state.tasks.filter(
        (task) => task.botId === bot.id && (task.chat?.id ?? null) === chatId,
      );
      const taskIds = new Set(tasks.map((task) => task.id));
      return {
        canSend: chatId !== null && state.settings.enabled && bot.enabled && !bot.paused,
        providerName: bot.name,
        vendor: bot.vendor,
        wakeMethod: this.wakeMethod(bot, state),
        tasks: tasks.map((task) => {
          const entry = publicTask(task);
          entry.instructions = task.chat?.text ?? task.instructions;
          return entry;
        }),
        questions: state.questions
          .filter((question) => question.taskId !== null && taskIds.has(question.taskId))
          .map((question) => publicQuestionWithContext(question, state)),
      };
    });
  }

  async listTasks(botId?: string) {
    return await this.readState((state) =>
      state.tasks
        .filter((task) => botId === undefined || task.botId === botId)
        .map((task) => publicTask(task)),
    );
  }

  async listQuestions(botId?: string) {
    return await this.readState((state) =>
      state.questions
        .filter((question) => botId === undefined || question.botId === botId)
        .map((question) => publicQuestionWithContext(question, state)),
    );
  }

  async needsYou() {
    const questions = await this.listQuestions();
    return questions.filter((question) => question.status === "open");
  }

  async answerQuestion(questionId: string, rawAnswer: string) {
    const answer = boundedSanitized(rawAnswer, 4000);
    if (!answer) throw new ExternalConnectorError("EXTERNAL_BOTS_INVALID", "Answer is required");
    const at = this.now();
    return await this.transact((state) => {
      const question = state.questions.find((entry) => entry.id === questionId);
      if (!question)
        throw new ExternalConnectorError("EXTERNAL_BOTS_NOT_FOUND", "Question not found");
      if (question.status !== "open")
        throw new ExternalConnectorError("EXTERNAL_BOTS_CONFLICT", "Question is not open");
      question.status = "answered";
      question.answer = answer;
      question.answeredAt = at;
      const bot = this.findBot(state, question.botId);
      this.enqueueQuestionWake(state, bot, question, at);
      return {
        ...publicQuestion(question),
        botName: bot.name,
        taskTitle: state.tasks.find((task) => task.id === question.taskId)?.title ?? null,
      };
    });
  }

  async cancelQuestion(questionId: string) {
    return await this.transact((state) => {
      const question = state.questions.find((entry) => entry.id === questionId);
      if (!question)
        throw new ExternalConnectorError("EXTERNAL_BOTS_NOT_FOUND", "Question not found");
      if (question.status === "open") question.status = "canceled";
      return publicQuestion(question);
    });
  }

  /** Resolves a bearer token without exposing any other Bot's identity. */
  async authenticateBearer(token: string): Promise<ExternalBotAuth | null> {
    if (!token || token.length > 512) return null;
    const state = this.current();
    if (!state.settings.enabled) return null;
    const now = this.now();
    // Static per-agent connector tokens.
    if (token.startsWith(EXTERNAL_BOT_TOKEN_PREFIX)) {
      let matched: ExternalBotRecord | null = null;
      for (const bot of state.bots) {
        if (!bot.enabled) continue;
        if (tokenHashEquals(bot.tokenHash, token, bot.id)) matched = bot;
        else tokenHashEquals(bot.tokenHash, token, bot.id);
      }
      return matched ? { botId: matched.id, kind: "static-token" } : null;
    }
    let matchedGrant: ExternalBotAuth | null = null;
    for (const grant of state.oauthGrants) {
      if (grant.accessExpiresAt <= now) continue;
      if (!state.bots.some((bot) => bot.id === grant.botId && bot.enabled)) continue;
      const expected = Buffer.from(grant.accessTokenHash, "hex");
      const actual = digest(token);
      if (expected.length === actual.length && timingSafeEqual(expected, actual)) {
        matchedGrant = {
          botId: grant.botId,
          kind: "oauth",
          grantId: grant.grantId,
          scopes: grant.scopes,
        };
      }
    }
    return matchedGrant;
  }

  private assertUsableBot(state: ExternalConnectorState, botId: string, allowPaused: boolean) {
    const bot = this.findBot(state, botId);
    if (!bot.enabled) throw new ExternalConnectorError("EXTERNAL_BOTS_NOT_FOUND", "Bot not found");
    if (bot.paused && !allowPaused)
      throw new ExternalConnectorError("EXTERNAL_BOTS_CONFLICT", "Bot is paused");
    return bot;
  }

  async checkIn(botId: string) {
    const at = this.now();
    return await this.transact((state) => {
      const bot = this.assertUsableBot(state, botId, true);
      bot.lastSeenAt = at;
      bot.lastCheckInAt = at;
      if (bot.paused) {
        return {
          bot: { id: bot.id, name: bot.name, vendor: bot.vendor, paused: true },
          paused: true,
          message: "Paused by the person. No work is available.",
          tasks: [],
          currentTask: null,
          openQuestions: [],
          answeredQuestions: [],
          nextCheckInAt: bot.nextCheckInAt ? iso(bot.nextCheckInAt) : null,
        };
      }
      const tasks = state.tasks
        .filter((task) => task.botId === bot.id && task.status === "queued")
        .sort((left, right) => left.createdAt - right.createdAt)
        .map((task) => ({
          id: task.id,
          title: task.title,
          instructions: task.instructions,
          status: task.status,
          createdAt: iso(task.createdAt),
        }));
      const currentTask = bot.currentTaskId
        ? state.tasks.find(
            (task) =>
              task.id === bot.currentTaskId &&
              task.botId === bot.id &&
              task.status === "in_progress",
          )
        : state.tasks.find((task) => task.botId === bot.id && task.status === "in_progress");
      if (currentTask && currentTask.status === "in_progress") {
        bot.currentTaskId = currentTask.id;
      } else {
        bot.currentTaskId = null;
      }
      const openQuestions = state.questions
        .filter((question) => question.botId === bot.id && question.status === "open")
        .map((question) => ({
          id: question.id,
          taskId: question.taskId,
          question: question.question,
          context: question.context ?? null,
          choices: question.choices ?? [],
          urgency: question.urgency,
          createdAt: iso(question.createdAt),
        }));
      const answeredQuestions = state.questions
        .filter(
          (question) =>
            question.botId === bot.id &&
            question.status === "answered" &&
            question.answerDeliveredAt === undefined,
        )
        .map((question) => {
          question.answerDeliveredAt = at;
          return {
            id: question.id,
            taskId: question.taskId,
            question: question.question,
            answer: question.answer ?? "",
            answeredAt: question.answeredAt ? iso(question.answeredAt) : null,
            untrusted: true as const,
          };
        });
      return {
        bot: { id: bot.id, name: bot.name, vendor: bot.vendor, paused: false },
        paused: false,
        message:
          tasks.length || currentTask ? "Work is available." : "Nothing new. Check in again later.",
        tasks,
        currentTask: currentTask
          ? {
              id: currentTask.id,
              title: currentTask.title,
              instructions: currentTask.instructions,
              status: currentTask.status,
              claimedAt: currentTask.claimedAt ? iso(currentTask.claimedAt) : null,
            }
          : null,
        openQuestions,
        answeredQuestions,
        nextCheckInAt: bot.nextCheckInAt ? iso(bot.nextCheckInAt) : null,
      };
    });
  }

  async claimTask(botId: string, taskId: string) {
    const at = this.now();
    return await this.transact((state) => {
      const bot = this.assertUsableBot(state, botId, false);
      const task = state.tasks.find((entry) => entry.id === taskId && entry.botId === bot.id);
      if (!task) throw new ExternalConnectorError("EXTERNAL_BOTS_NOT_FOUND", "Task not found");
      if (task.status === "in_progress") {
        if (bot.currentTaskId === task.id) return { ...publicTask(task), idempotent: true };
        throw new ExternalConnectorError("EXTERNAL_BOTS_CONFLICT", "Task is already claimed");
      }
      if (task.status !== "queued")
        throw new ExternalConnectorError("EXTERNAL_BOTS_CONFLICT", "Task is closed");
      const active = state.tasks.find(
        (entry) => entry.botId === bot.id && entry.status === "in_progress",
      );
      if (active && active.id !== task.id)
        throw new ExternalConnectorError("EXTERNAL_BOTS_CONFLICT", "Another task is active");
      task.status = "in_progress";
      task.claimedAt = at;
      task.updatedAt = at;
      bot.currentTaskId = task.id;
      return publicTask(task);
    });
  }

  async reportProgress(botId: string, raw: unknown) {
    const input = ProgressSchema.parse(raw);
    const text = boundedSanitized(input.text, 8000);
    if (!text)
      throw new ExternalConnectorError("EXTERNAL_BOTS_INVALID", "Progress text is required");
    const at = this.now();
    return await this.transact((state) => {
      const bot = this.assertUsableBot(state, botId, false);
      const task = state.tasks.find(
        (entry) => entry.id === input.task_id && entry.botId === bot.id,
      );
      if (!task) throw new ExternalConnectorError("EXTERNAL_BOTS_NOT_FOUND", "Task not found");
      if (task.status !== "in_progress")
        throw new ExternalConnectorError("EXTERNAL_BOTS_CONFLICT", "Task is not in progress");
      if (input.key) {
        const existing = task.progress.find((entry) => entry.key === input.key);
        if (existing) {
          if (existing.text === text) return { accepted: true, taskId: task.id, idempotent: true };
          throw new ExternalConnectorError("EXTERNAL_BOTS_CONFLICT", "Progress key conflict");
        }
      }
      task.progress.push({ at, text, ...(input.key ? { key: input.key } : {}), untrusted: true });
      if (task.progress.length > 50) task.progress.splice(0, task.progress.length - 50);
      task.updatedAt = at;
      return { accepted: true, taskId: task.id, progressCount: task.progress.length };
    });
  }

  async reportResult(botId: string, raw: unknown) {
    const input = ResultSchema.parse(raw);
    const text = boundedSanitized(input.result, 32000);
    if (!text) throw new ExternalConnectorError("EXTERNAL_BOTS_INVALID", "Result is required");
    const at = this.now();
    return await this.transact((state) => {
      const bot = this.assertUsableBot(state, botId, false);
      const task = state.tasks.find(
        (entry) => entry.id === input.task_id && entry.botId === bot.id,
      );
      if (!task) throw new ExternalConnectorError("EXTERNAL_BOTS_NOT_FOUND", "Task not found");
      if (task.status === "completed" || task.status === "failed") {
        if (task.result && task.result.text === text && task.result.outcome === input.outcome) {
          return {
            accepted: true,
            taskId: task.id,
            status: task.status,
            outcome: task.result.outcome,
            idempotent: true,
          };
        }
        throw new ExternalConnectorError("EXTERNAL_BOTS_CONFLICT", "Result already reported");
      }
      if (task.status !== "in_progress")
        throw new ExternalConnectorError("EXTERNAL_BOTS_CONFLICT", "Claim the task first");
      task.status = input.outcome === "completed" ? "completed" : "failed";
      task.completedAt = at;
      task.updatedAt = at;
      task.result = { at, outcome: input.outcome, text, untrusted: true };
      if (bot.currentTaskId === task.id) bot.currentTaskId = null;
      return {
        accepted: true,
        taskId: task.id,
        status: task.status,
        outcome: input.outcome,
      };
    });
  }

  async askPerson(botId: string, raw: unknown) {
    const parsed = AskPersonSchema.parse(raw);
    const taskId = parsed.task_id;
    const questionText = boundedSanitized(parsed.question, 2000);
    if (!questionText)
      throw new ExternalConnectorError("EXTERNAL_BOTS_INVALID", "Question is required");
    const context = parsed.context ? boundedSanitized(parsed.context, 4000) : undefined;
    const choices = parsed.choices?.map((choice) => boundedSanitized(choice, 200)).filter(Boolean);
    const id = `question_${randomBytes(12).toString("hex")}`;
    const at = this.now();
    const created = await this.transact((state) => {
      const bot = this.assertUsableBot(state, botId, false);
      if (taskId !== undefined) {
        const task = state.tasks.find((entry) => entry.id === taskId && entry.botId === bot.id);
        if (!task) throw new ExternalConnectorError("EXTERNAL_BOTS_NOT_FOUND", "Task not found");
      }
      if (state.questions.length >= MAX_QUESTIONS)
        throw new ExternalConnectorError("EXTERNAL_BOTS_LIMIT", "Too many questions");
      const question: ExternalQuestionRecord = {
        id,
        botId: bot.id,
        taskId: (taskId as string | undefined) ?? null,
        question: questionText,
        ...(context ? { context } : {}),
        ...(choices && choices.length > 0 ? { choices } : {}),
        urgency: parsed.urgency,
        status: "open",
        createdAt: at,
        untrusted: true,
      };
      state.questions.push(question);
      return { question, botName: bot.name };
    });
    try {
      this.options.onQuestion?.({
        id: created.question.id,
        botId,
        botName: created.botName,
        taskId: created.question.taskId,
      });
    } catch {
      // Owner notification failure must not hide the recorded Needs you question.
    }
    return {
      status: "needs_you",
      questionId: created.question.id,
      message: "The person will see this question in Needs you. Check in later for the answer.",
      canApprove: false,
      untrusted: true,
    };
  }

  async listEvents(botId: string) {
    return await this.readState((state) => {
      this.assertUsableBot(state, botId, false);
      return EXTERNAL_EVENT_CATALOG.map(cloneEvent);
    });
  }

  private subscriptionId(botId: string, name: ExternalEventName, url: string): string {
    return `sub_${createHash("sha256")
      .update(JSON.stringify([botId, name, url]))
      .digest("hex")
      .slice(0, 40)}`;
  }

  private parseSubscribeParams(raw: unknown, requireSecret: boolean) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      throw new ExternalRpcError(-32602, "invalid_subscription", "Invalid event subscription.");
    const record = { ...(raw as Record<string, unknown>) };
    delete record._meta;
    if (!record.arguments) delete record.arguments;
    const schema = requireSecret ? SubscribeParamsSchema : UnsubscribeParamsSchema;
    const parsed = schema.safeParse(record);
    if (!parsed.success)
      throw new ExternalRpcError(-32602, "invalid_subscription", "Invalid event subscription.");
    const delivery = parsed.data.delivery;
    try {
      validateCallbackUrl(delivery.url);
      if (requireSecret) validateSigningSecret(delivery.secret);
    } catch {
      throw new ExternalRpcError(
        -32602,
        "invalid_callback",
        "Invalid callback URL or signing secret.",
      );
    }
    return parsed.data;
  }

  async subscribeEvent(botId: string, raw: unknown) {
    const parsed = this.parseSubscribeParams(raw, true) as z.infer<typeof SubscribeParamsSchema>;
    if (parsed.cursor !== undefined && parsed.cursor !== null) {
      throw new ExternalRpcError(-32602, "replay_unsupported", "Cursor replay is not supported.");
    }
    const secret = validateSigningSecret(parsed.delivery.secret);
    const url = parsed.delivery.url;
    const name = parsed.name;
    const defaultTtl = SUBSCRIPTION_DEFAULT_TTL_MS;
    const ttl = parsed.ttlMs === undefined || parsed.ttlMs === null ? defaultTtl : parsed.ttlMs;
    if (!Number.isInteger(ttl) || ttl <= 0)
      throw new ExternalRpcError(
        -32602,
        "invalid_ttl",
        "ttlMs must be a positive integer or null.",
      );
    const at = this.now();
    const id = this.subscriptionId(botId, name, url);
    const existing = await this.readState((state) => {
      this.assertUsableBot(state, botId, false);
      return state.subscriptions.find((entry) => entry.id === id) ?? null;
    });
    const needsVerification =
      !existing || existing.secret !== secret || existing.verifiedAt <= at - VERIFICATION_REUSE_MS;
    if (needsVerification) {
      const challenge = randomToken("", 32);
      const eventId = `evt_verify_${randomBytes(12).toString("hex")}`;
      const body = Buffer.from(JSON.stringify({ type: "verification", challenge }), "utf8");
      const headers = signWebhook(secret, eventId, new Date(at), body);
      let response: ExternalWebhookResponse;
      try {
        response = await this.postWebhook({ url, body, headers });
      } catch {
        throw new ExternalRpcError(-32015, "challenge_failed", "Callback verification failed.");
      }
      if (response.status < 200 || response.status >= 300) {
        throw new ExternalRpcError(-32015, "challenge_failed", "Callback verification failed.");
      }
      let echoed: unknown;
      try {
        echoed = JSON.parse(response.body.toString("utf8"))?.challenge;
      } catch {
        echoed = undefined;
      }
      if (
        typeof echoed !== "string" ||
        echoed.length !== challenge.length ||
        !timingSafeEqual(Buffer.from(echoed), Buffer.from(challenge))
      ) {
        throw new ExternalRpcError(-32015, "challenge_failed", "Callback verification failed.");
      }
    }
    const expiresAt = at + Math.min(ttl, SUBSCRIPTION_MAX_TTL_MS);
    return await this.transact((state) => {
      this.assertUsableBot(state, botId, false);
      if (
        !state.subscriptions.some((entry) => entry.id === id) &&
        state.subscriptions.length >= MAX_SUBSCRIPTIONS
      ) {
        throw new ExternalConnectorError("EXTERNAL_BOTS_LIMIT", "Too many subscriptions");
      }
      const next: ExternalEventSubscription = {
        id,
        botId,
        eventName: name,
        url,
        secret,
        createdAt: existing?.createdAt ?? at,
        verifiedAt: needsVerification ? at : (existing?.verifiedAt ?? at),
        expiresAt,
      };
      state.subscriptions = [...state.subscriptions.filter((entry) => entry.id !== id), next];
      return {
        id,
        refreshBefore: iso(expiresAt),
        cursor: null,
        truncated: false,
      };
    });
  }

  async unsubscribeEvent(botId: string, raw: unknown) {
    const parsed = this.parseSubscribeParams(raw, false);
    const id = this.subscriptionId(botId, parsed.name, parsed.delivery.url);
    return await this.transact((state) => {
      this.assertUsableBot(state, botId, false);
      state.subscriptions = state.subscriptions.filter(
        (entry) => !(entry.id === id && entry.botId === botId),
      );
      return {};
    });
  }

  private hasActiveDelivery(
    state: ExternalConnectorState,
    botId: string,
    kind: ExternalDelivery["kind"],
    target: { taskId?: string; questionId?: string; subscriptionId?: string },
  ): boolean {
    return state.deliveries.some(
      (delivery) =>
        delivery.botId === botId &&
        delivery.kind === kind &&
        delivery.status !== "failed" &&
        delivery.subscriptionId === target.subscriptionId &&
        delivery.taskId === target.taskId &&
        delivery.questionId === target.questionId,
    );
  }

  private queueDelivery(
    state: ExternalConnectorState,
    input: Omit<
      ExternalDelivery,
      "id" | "status" | "attempts" | "nextAttemptAt" | "createdAt" | "updatedAt"
    >,
    at: number,
  ): void {
    if (state.deliveries.length >= MAX_DELIVERIES) {
      const oldestSent = state.deliveries.findIndex((entry) => entry.status === "sent");
      if (oldestSent >= 0) state.deliveries.splice(oldestSent, 1);
      else return;
    }
    state.deliveries.push({
      ...input,
      id: `delivery_${randomBytes(12).toString("hex")}`,
      status: "queued",
      attempts: 0,
      nextAttemptAt: at,
      createdAt: at,
      updatedAt: at,
    });
  }

  private enqueueTaskWake(
    state: ExternalConnectorState,
    bot: ExternalBotRecord,
    task: ExternalTaskRecord,
    at: number,
  ): void {
    if (!state.settings.enabled || !bot.enabled || bot.paused) return;
    if (bot.wake) {
      const kind = bot.wake.kind;
      if (!this.hasActiveDelivery(state, bot.id, kind, { taskId: task.id })) {
        this.queueDelivery(
          state,
          {
            botId: bot.id,
            kind,
            taskId: task.id,
            eventName: "task.created",
            eventId: `evt_${randomBytes(12).toString("hex")}`,
          },
          at,
        );
      }
    }
    for (const subscription of state.subscriptions) {
      if (
        subscription.botId !== bot.id ||
        subscription.eventName !== "task.created" ||
        subscription.expiresAt <= at
      )
        continue;
      if (
        !this.hasActiveDelivery(state, bot.id, "mcp-event", {
          taskId: task.id,
          subscriptionId: subscription.id,
        })
      ) {
        this.queueDelivery(
          state,
          {
            botId: bot.id,
            kind: "mcp-event",
            subscriptionId: subscription.id,
            taskId: task.id,
            eventName: "task.created",
            eventId: `evt_${randomBytes(12).toString("hex")}`,
          },
          at,
        );
      }
    }
  }

  private enqueueQuestionWake(
    state: ExternalConnectorState,
    bot: ExternalBotRecord,
    question: ExternalQuestionRecord,
    at: number,
  ): void {
    if (!state.settings.enabled || !bot.enabled || bot.paused) return;
    if (bot.wake) {
      const kind = bot.wake.kind;
      if (!this.hasActiveDelivery(state, bot.id, kind, { questionId: question.id })) {
        this.queueDelivery(
          state,
          {
            botId: bot.id,
            kind,
            questionId: question.id,
            eventName: "question.answered",
            eventId: `evt_${randomBytes(12).toString("hex")}`,
          },
          at,
        );
      }
    }
    for (const subscription of state.subscriptions) {
      if (
        subscription.botId !== bot.id ||
        subscription.eventName !== "question.answered" ||
        subscription.expiresAt <= at
      )
        continue;
      if (
        !this.hasActiveDelivery(state, bot.id, "mcp-event", {
          questionId: question.id,
          subscriptionId: subscription.id,
        })
      ) {
        this.queueDelivery(
          state,
          {
            botId: bot.id,
            kind: "mcp-event",
            subscriptionId: subscription.id,
            questionId: question.id,
            eventName: "question.answered",
            eventId: `evt_${randomBytes(12).toString("hex")}`,
          },
          at,
        );
      }
    }
  }

  private buildGrokWakeRequest(
    delivery: ExternalDelivery,
    bot: ExternalBotRecord,
    task: ExternalTaskRecord | null,
    question: ExternalQuestionRecord | null,
  ): DeliveryRequestResult {
    const wake = bot.wake;
    if (!wake || wake.kind !== "grok-routine-webhook")
      return { ok: false, code: "WAKE_UNAVAILABLE", permanent: true };
    const payload = {
      taskId: task?.id ?? null,
      questionId: question?.id ?? null,
      title: task?.title ?? null,
      message:
        delivery.eventName === "question.answered"
          ? "The person answered your question in Amble. Call the Amble connector check_in tool."
          : "A task was assigned in Amble. Call the Amble connector check_in tool and claim_task.",
    };
    return {
      ok: true,
      url: wake.url,
      body: Buffer.from(JSON.stringify(payload), "utf8"),
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${wake.token}`,
      },
    };
  }

  private buildClaudeWakeRequest(
    delivery: ExternalDelivery,
    bot: ExternalBotRecord,
    task: ExternalTaskRecord | null,
  ): DeliveryRequestResult {
    const wake = bot.wake;
    if (!wake || wake.kind !== "claude-code-routine")
      return { ok: false, code: "WAKE_UNAVAILABLE", permanent: true };
    const text =
      delivery.eventName === "question.answered"
        ? "The person answered your question in Amble. Call the Amble connector check_in tool to read it."
        : `A task was assigned in Amble${task ? ` (${task.id}: ${task.title})` : ""}. Call the Amble connector check_in tool and claim_task.`;
    return {
      ok: true,
      url: wake.fireUrl,
      body: Buffer.from(JSON.stringify({ text }), "utf8"),
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${wake.token}`,
        "anthropic-version": "2023-06-01",
        "anthropic-beta": "experimental-cc-routine-2026-04-01",
      },
    };
  }

  private buildMcpEventRequest(
    state: ExternalConnectorState,
    delivery: ExternalDelivery,
    bot: ExternalBotRecord,
    task: ExternalTaskRecord | null,
    question: ExternalQuestionRecord | null,
    at: number,
  ): DeliveryRequestResult {
    const subscription = state.subscriptions.find(
      (entry) => entry.id === delivery.subscriptionId && entry.botId === bot.id,
    );
    if (!subscription || subscription.expiresAt <= at)
      return { ok: false, code: "SUBSCRIPTION_INACTIVE", permanent: true };
    const data =
      delivery.eventName === "task.created"
        ? {
            task_id: task?.id ?? null,
            title: task?.title ?? null,
            text: `New task in Amble: ${task?.title ?? ""}. Call check_in and claim_task.`,
          }
        : {
            question_id: question?.id ?? null,
            task_id: question?.taskId ?? null,
            text: "The person answered your question in Amble. Call check_in to read the answer.",
          };
    const event = {
      eventId: delivery.eventId,
      name: delivery.eventName ?? "task.created",
      timestamp: iso(at),
      cursor: null,
      data,
    };
    const body = Buffer.from(JSON.stringify(event), "utf8");
    const headers = signWebhook(subscription.secret, delivery.eventId, new Date(at), body);
    return { ok: true, url: subscription.url, body, headers };
  }

  private buildDeliveryRequest(
    state: ExternalConnectorState,
    delivery: ExternalDelivery,
    at: number,
  ): DeliveryRequestResult {
    const bot = state.bots.find((entry) => entry.id === delivery.botId);
    if (!bot || !bot.enabled || bot.paused) {
      return { ok: false, code: "BOT_UNAVAILABLE", permanent: true };
    }
    const task = delivery.taskId
      ? (state.tasks.find((entry) => entry.id === delivery.taskId && entry.botId === bot.id) ??
        null)
      : null;
    const question = delivery.questionId
      ? (state.questions.find(
          (entry) => entry.id === delivery.questionId && entry.botId === bot.id,
        ) ?? null)
      : null;
    if (delivery.taskId && !task) return { ok: false, code: "TASK_UNAVAILABLE", permanent: true };
    if (delivery.questionId && !question)
      return { ok: false, code: "QUESTION_UNAVAILABLE", permanent: true };
    if (delivery.kind === "grok-routine-webhook")
      return this.buildGrokWakeRequest(delivery, bot, task, question);
    if (delivery.kind === "claude-code-routine")
      return this.buildClaudeWakeRequest(delivery, bot, task);
    return this.buildMcpEventRequest(state, delivery, bot, task, question, at);
  }

  async processDeliveries(): Promise<number> {
    if (this.processing) return await this.processing;
    const run = this.runDeliveries();
    this.processing = run;
    try {
      return await run;
    } finally {
      if (this.processing === run) this.processing = null;
    }
  }

  private async runDeliveries(): Promise<number> {
    if (!this.state || this.disposed) return 0;
    const at = this.now();
    const due = this.state.deliveries
      .filter((delivery) => delivery.status === "queued" && delivery.nextAttemptAt <= at)
      .sort((left, right) => left.createdAt - right.createdAt)
      .slice(0, 20);
    let processed = 0;
    for (const queued of due) {
      const current = this.current();
      const delivery = current.deliveries.find((entry) => entry.id === queued.id);
      if (!delivery || delivery.status !== "queued") continue;
      const request = this.buildDeliveryRequest(current, delivery, this.now());
      if (!request.ok) {
        await this.transact((state) => {
          const stored = state.deliveries.find((entry) => entry.id === delivery.id);
          if (!stored) return;
          stored.status = "failed";
          stored.lastError = request.code;
          stored.updatedAt = this.now();
          if (request.removeSubscription && stored.subscriptionId) {
            state.subscriptions = state.subscriptions.filter(
              (entry) => entry.id !== stored.subscriptionId,
            );
          }
        });
        processed += 1;
        continue;
      }
      let response: ExternalWebhookResponse | null = null;
      let failure: string | null = null;
      try {
        response = await this.postWebhook({
          url: request.url,
          body: request.body,
          headers: request.headers,
        });
      } catch {
        failure = "WEBHOOK_UNAVAILABLE";
      }
      const status = response?.status ?? 0;
      const success = response !== null && status >= 200 && status < 300;
      const transient =
        failure !== null || status === 408 || status === 425 || status === 429 || status >= 500;
      await this.transact((state) => {
        const stored = state.deliveries.find((entry) => entry.id === delivery.id);
        if (!stored) return;
        stored.attempts += 1;
        stored.updatedAt = this.now();
        if (success) {
          stored.status = "sent";
          delete stored.lastError;
          return;
        }
        stored.lastError = failure ?? `WEBHOOK_HTTP_${status}`;
        const retry =
          transient && stored.attempts < MAX_DELIVERY_ATTEMPTS && stored.botId === delivery.botId;
        if (retry) {
          stored.nextAttemptAt =
            this.now() + Math.min(30_000, 1_000 * 2 ** Math.min(stored.attempts - 1, 5));
        } else {
          stored.status = "failed";
          if (status === 410 && stored.subscriptionId) {
            state.subscriptions = state.subscriptions.filter(
              (entry) => entry.id !== stored.subscriptionId,
            );
          }
        }
      });
      processed += 1;
    }
    return processed;
  }

  // --- Owner OAuth authorization server -------------------------------------

  async oauthAuthorizationServerMetadata() {
    return await this.readState((state) => {
      const base = this.publicOrigin(state.settings);
      if (!base)
        throw new ExternalConnectorError("EXTERNAL_BOTS_UNAVAILABLE", "Public address not set");
      return {
        issuer: `${base}/api/external-bots`,
        authorization_endpoint: `${base}/api/external-bots/oauth/authorize`,
        token_endpoint: `${base}/api/external-bots/oauth/token`,
        registration_endpoint: `${base}/api/external-bots/oauth/register`,
        revocation_endpoint: `${base}/api/external-bots/oauth/revoke`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
        scopes_supported: [...EXTERNAL_CONNECTOR_SCOPES],
      };
    });
  }

  async oauthProtectedResourceMetadata() {
    return await this.readState((state) => {
      const connectorUrl = this.requireConnectorUrl(state);
      return {
        resource: connectorUrl,
        authorization_servers: [`${this.publicOrigin(state.settings)}/api/external-bots`],
        scopes_supported: [...EXTERNAL_CONNECTOR_SCOPES],
        bearer_methods_supported: ["header"],
      };
    });
  }

  private requireEnabled(): void {
    if (!this.current().settings.enabled)
      throw new ExternalOAuthError("temporarily_unavailable", 503);
  }

  async registerOAuthClient(raw: unknown) {
    this.requireEnabled();
    const parsed = ClientRegistrationSchema.parse(raw);
    if (parsed.token_endpoint_auth_method && parsed.token_endpoint_auth_method !== "none")
      throw new ExternalOAuthError("invalid_client_metadata", 400);
    if (
      parsed.grant_types &&
      parsed.grant_types.some(
        (value) => value !== "authorization_code" && value !== "refresh_token",
      )
    )
      throw new ExternalOAuthError("invalid_client_metadata", 400);
    if (parsed.response_types && parsed.response_types.some((value) => value !== "code"))
      throw new ExternalOAuthError("invalid_client_metadata", 400);
    if (parsed.redirect_uris.some((uri) => !validateRedirectUri(uri)))
      throw new ExternalOAuthError("invalid_redirect_uri", 400);
    if (new Set(parsed.redirect_uris).size !== parsed.redirect_uris.length)
      throw new ExternalOAuthError("invalid_redirect_uri", 400);
    const at = this.now();
    const clientId = `client_${randomBytes(12).toString("hex")}`;
    return await this.transact((state) => {
      if (state.oauthClients.length >= 64) {
        // Drop the oldest client only when it has no live grants or codes.
        const removable = state.oauthClients.find(
          (client) =>
            !state.oauthGrants.some((grant) => grant.clientId === client.clientId) &&
            !state.oauthCodes.some((code) => code.clientId === client.clientId) &&
            !state.oauthPending.some((pending) => pending.clientId === client.clientId),
        );
        if (!removable) throw new ExternalOAuthError("temporarily_unavailable", 503);
        state.oauthClients = state.oauthClients.filter(
          (client) => client.clientId !== removable.clientId,
        );
      }
      const client: ExternalOAuthClient = {
        clientId,
        clientName: parsed.client_name,
        redirectUris: parsed.redirect_uris,
        tokenEndpointAuthMethod: "none",
        createdAt: at,
      };
      state.oauthClients.push(client);
      return {
        client_id: client.clientId,
        client_name: client.clientName,
        redirect_uris: client.redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
        scope: EXTERNAL_CONNECTOR_DEFAULT_SCOPE,
        client_id_issued_at: Math.floor(at / 1000),
      };
    });
  }

  async beginAuthorization(raw: Record<string, unknown>) {
    this.requireEnabled();
    const parsed = AuthorizeQuerySchema.parse(raw);
    const scopes = parseScopes(
      typeof raw.scope === "string" || raw.scope === undefined
        ? (raw.scope as string | undefined)
        : "",
    );
    const state = this.current();
    const client = state.oauthClients.find((entry) => entry.clientId === parsed.client_id);
    if (!client) throw new ExternalOAuthError("invalid_client", 400);
    if (!client.redirectUris.includes(parsed.redirect_uri))
      throw new ExternalOAuthError("invalid_request", 400);
    const connectorUrl = this.requireConnectorUrl(state);
    if (parsed.resource && parsed.resource !== connectorUrl)
      throw new ExternalOAuthError("invalid_target", 400);
    if (parsed.code_challenge_method && parsed.code_challenge_method !== "S256")
      throw new ExternalOAuthError("invalid_request", 400);
    const requestId = randomToken("", 32);
    const idHash = digest(requestId).toString("hex");
    const at = this.now();
    const bots = await this.transact((draft) => {
      const enabledBots = draft.bots.filter((bot) => bot.enabled);
      if (enabledBots.length === 0) throw new ExternalOAuthError("access_denied", 400);
      if (draft.oauthPending.length >= 128)
        throw new ExternalOAuthError("temporarily_unavailable", 503);
      // The Bot is selected on the local-owner consent form, never inferred from the request.
      draft.oauthPending.push({
        idHash,
        clientId: parsed.client_id,
        botId: enabledBots[0]!.id,
        redirectUri: parsed.redirect_uri,
        codeChallenge: parsed.code_challenge,
        scopes,
        ...(parsed.state !== undefined ? { state: parsed.state } : {}),
        ...(parsed.resource ? { resource: parsed.resource } : {}),
        createdAt: at,
        expiresAt: at + PENDING_TTL_MS,
      });
      return draft.bots
        .filter((bot) => bot.enabled)
        .map((bot) => ({ id: bot.id, name: bot.name, vendor: bot.vendor }));
    });
    return { requestId, bots, clientName: client.clientName };
  }

  async createConsentSession(requestId: string) {
    this.requireEnabled();
    const idHash = digest(requestId).toString("hex");
    const csrf = randomToken("", 32);
    const at = this.now();
    return await this.transact((draft) => {
      const pending = draft.oauthPending.find((entry) => entry.idHash === idHash);
      if (!pending || pending.expiresAt <= at) throw new ExternalOAuthError("invalid_request", 400);
      pending.csrfHash = hexDigest("csrf", csrf);
      const bots = draft.bots
        .filter((bot) => bot.enabled)
        .map((bot) => ({ id: bot.id, name: bot.name, vendor: bot.vendor }));
      return {
        csrf,
        clientName:
          draft.oauthClients.find((client) => client.clientId === pending.clientId)?.clientName ??
          "MCP client",
        scopes: pending.scopes,
        redirectUri: pending.redirectUri,
        bots,
      };
    });
  }

  async approveAuthorization(input: {
    requestId: string;
    csrf: string;
    botId: string;
    consentKey: string;
  }) {
    this.requireEnabled();
    const idHash = digest(input.requestId).toString("hex");
    const at = this.now();
    const code = randomToken("", 32);
    return await this.transact((draft) => {
      const pending = draft.oauthPending.find((entry) => entry.idHash === idHash);
      if (!pending || pending.expiresAt <= at) throw new ExternalOAuthError("invalid_request", 400);
      if (!pending.csrfHash || !tokenHashEquals(pending.csrfHash, input.csrf, "csrf")) {
        throw new ExternalOAuthError("invalid_request", 400);
      }
      const bot = draft.bots.find((entry) => entry.id === input.botId && entry.enabled);
      if (!bot) throw new ExternalOAuthError("access_denied", 403);
      if (!tokenHashEquals(bot.consentKeyHash, input.consentKey, `${bot.id}:consent`))
        throw new ExternalOAuthError("access_denied", 403);
      if (draft.oauthCodes.length >= 128)
        throw new ExternalOAuthError("temporarily_unavailable", 503);
      draft.oauthCodes.push({
        codeHash: digest(code).toString("hex"),
        clientId: pending.clientId,
        botId: bot.id,
        redirectUri: pending.redirectUri,
        codeChallenge: pending.codeChallenge,
        scopes: pending.scopes,
        expiresAt: at + CODE_TTL_MS,
      });
      draft.oauthPending = draft.oauthPending.filter((entry) => entry.idHash !== idHash);
      return { redirectUri: pending.redirectUri, code, state: pending.state };
    });
  }

  private issueTokens(
    draft: ExternalConnectorState,
    input: { clientId: string; botId: string; scopes: ("connector:tools" | "events:read")[] },
    at: number,
    existingGrantId?: string,
  ) {
    const accessToken = randomToken("", 32);
    const refreshToken = randomToken("", 32);
    const grantId = existingGrantId ?? `grant_${randomBytes(12).toString("hex")}`;
    draft.oauthGrants.push({
      grantId,
      clientId: input.clientId,
      botId: input.botId,
      scopes: input.scopes,
      accessTokenHash: digest(accessToken).toString("hex"),
      refreshTokenHash: digest(refreshToken).toString("hex"),
      accessExpiresAt: at + ACCESS_TTL_MS,
      refreshExpiresAt: at + REFRESH_TTL_MS,
      createdAt: at,
      updatedAt: at,
    });
    return {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: Math.floor(ACCESS_TTL_MS / 1000),
      refresh_token: refreshToken,
      scope: input.scopes.join(" "),
    };
  }

  async exchangeToken(raw: Record<string, string>) {
    this.requireEnabled();
    const parsed = TokenRequestSchema.parse(raw);
    const at = this.now();
    if (parsed.grant_type === "authorization_code") {
      if (
        !parsed.code ||
        !parsed.redirect_uri ||
        !parsed.client_id ||
        !parsed.code_verifier ||
        !/^[A-Za-z0-9._~-]{43,128}$/u.test(parsed.code_verifier)
      ) {
        throw new ExternalOAuthError("invalid_request", 400);
      }
      const codeHash = digest(parsed.code).toString("hex");
      return await this.transact((draft) => {
        const record = draft.oauthCodes.find(
          (entry) => entry.codeHash === codeHash && entry.clientId === parsed.client_id,
        );
        if (!record || record.expiresAt <= at) throw new ExternalOAuthError("invalid_grant", 400);
        if (record.redirectUri !== parsed.redirect_uri)
          throw new ExternalOAuthError("invalid_grant", 400);
        const challenge = createHash("sha256").update(parsed.code_verifier!).digest("base64url");
        const expected = Buffer.from(record.codeChallenge);
        const actual = Buffer.from(challenge);
        if (expected.length !== actual.length || !timingSafeEqual(expected, actual))
          throw new ExternalOAuthError("invalid_grant", 400);
        const bot = draft.bots.find((entry) => entry.id === record.botId && entry.enabled);
        if (!bot) throw new ExternalOAuthError("invalid_grant", 400);
        draft.oauthCodes = draft.oauthCodes.filter((entry) => entry.codeHash !== codeHash);
        return this.issueTokens(
          draft,
          { clientId: record.clientId, botId: record.botId, scopes: record.scopes },
          at,
        );
      });
    }
    if (parsed.grant_type === "refresh_token") {
      if (!parsed.refresh_token || !parsed.client_id)
        throw new ExternalOAuthError("invalid_request", 400);
      const refreshHash = digest(parsed.refresh_token).toString("hex");
      // Reuse of a rotated refresh token revokes the successor grant; keep the
      // revocation committed before returning the OAuth error.
      if (this.current().retiredRefresh.some((entry) => entry.tokenHash === refreshHash)) {
        await this.transact((draft) => {
          const retired = draft.retiredRefresh.find((entry) => entry.tokenHash === refreshHash);
          if (!retired) return;
          draft.oauthGrants = draft.oauthGrants.filter(
            (grant) => grant.grantId !== retired.grantId,
          );
          draft.retiredRefresh = draft.retiredRefresh.filter(
            (entry) => entry.grantId !== retired.grantId,
          );
        });
        throw new ExternalOAuthError("invalid_grant", 400);
      }
      return await this.transact((draft) => {
        const grant = draft.oauthGrants.find(
          (entry) =>
            entry.refreshTokenHash === refreshHash &&
            entry.clientId === parsed.client_id &&
            entry.refreshExpiresAt > at,
        );
        if (!grant) throw new ExternalOAuthError("invalid_grant", 400);
        const bot = draft.bots.find((entry) => entry.id === grant.botId && entry.enabled);
        if (!bot) throw new ExternalOAuthError("invalid_grant", 400);
        const requested = parsed.scope ? parseScopes(parsed.scope) : grant.scopes;
        if (requested.some((scope) => !grant.scopes.includes(scope)))
          throw new ExternalOAuthError("invalid_scope", 400);
        draft.retiredRefresh.push({ tokenHash: refreshHash, grantId: grant.grantId });
        if (draft.retiredRefresh.length > 256)
          draft.retiredRefresh = draft.retiredRefresh.slice(-256);
        draft.oauthGrants = draft.oauthGrants.filter((entry) => entry.grantId !== grant.grantId);
        return this.issueTokens(
          draft,
          { clientId: grant.clientId, botId: grant.botId, scopes: requested },
          at,
          grant.grantId,
        );
      });
    }
    throw new ExternalOAuthError("unsupported_grant_type", 400);
  }

  async revokeOAuthToken(raw: { token?: string; client_id?: string }) {
    this.requireEnabled();
    if (!raw.token || typeof raw.token !== "string" || raw.token.length > 512)
      throw new ExternalOAuthError("invalid_request", 400);
    const tokenDigest = digest(raw.token).toString("hex");
    return await this.transact((draft) => {
      const grant = draft.oauthGrants.find(
        (entry) =>
          (entry.accessTokenHash === tokenDigest || entry.refreshTokenHash === tokenDigest) &&
          (!raw.client_id || entry.clientId === raw.client_id),
      );
      if (grant) {
        draft.oauthGrants = draft.oauthGrants.filter((entry) => entry.grantId !== grant.grantId);
        draft.retiredRefresh = draft.retiredRefresh.filter(
          (entry) => entry.grantId !== grant.grantId,
        );
      }
      return {};
    });
  }

  /** Revokes every OAuth grant/code and wake subscription for one Bot without deleting its tasks. */
  async revokeBotCredentials(botId: string) {
    return await this.transact((draft) => {
      this.findBot(draft, botId);
      const grantIds = new Set(
        draft.oauthGrants.filter((grant) => grant.botId === botId).map((grant) => grant.grantId),
      );
      draft.oauthGrants = draft.oauthGrants.filter((grant) => grant.botId !== botId);
      draft.oauthCodes = draft.oauthCodes.filter((code) => code.botId !== botId);
      draft.oauthPending = draft.oauthPending.filter((pending) => pending.botId !== botId);
      draft.retiredRefresh = draft.retiredRefresh.filter((entry) => !grantIds.has(entry.grantId));
      draft.subscriptions = draft.subscriptions.filter((entry) => entry.botId !== botId);
      return { revoked: true, botId };
    });
  }
}
