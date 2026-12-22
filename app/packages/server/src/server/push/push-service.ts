// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type pino from "pino";
import { z } from "zod";
import { notificationSenderPushFields } from "../../features/navigation/notification-avatars/index.js";
import { pushSoundFor, type NotificationSoundId } from "@getpaseo/protocol/notification-sound";
import { isWebPushToken } from "@getpaseo/protocol/web-push";
import { sendWebPushes } from "./web-push-delivery.js";
import type { WebPushSender } from "./web-push.js";

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
  categoryId?: string;
}

interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: string;
  /** iOS shows this on the app icon; Android ignores it. */
  badge?: number;
  categoryId?: string;
  channelId?: string;
  priority?: "default" | "normal" | "high";
  /** iOS: hand the push to the Notification Service Extension (a Bot's picture). */
  mutableContent?: boolean;
}

const TicketSchema = z.object({
  status: z.enum(["ok", "error"]),
  details: z.object({ error: z.string().optional() }).optional(),
});

export interface PushDeliverySummary {
  delivered: number;
  muted: number;
  failed: number;
  uncertain: number;
  /** First actionable reason when nothing was delivered. */
  reason?: string;
}

interface AttemptResult {
  retry: ExpoPushMessage[];
  retryAfterMs: number;
  outcomes: Map<string, { outcome: "delivered" | "failed" | "muted"; reason?: string }>;
  uncertainTokens: ReadonlySet<string>;
  reason?: string;
}

/** Running totals for one batch across its attempts. */
class BatchTally {
  readonly summary: PushDeliverySummary = { delivered: 0, muted: 0, failed: 0, uncertain: 0 };
  private readonly uncertain = new Set<string>();

  noteReason(reason: string | undefined): void {
    if (reason && !this.summary.reason) this.summary.reason = reason;
  }

  private markUncertain(token: string, reason: string): void {
    if (this.uncertain.has(token)) return;
    this.uncertain.add(token);
    this.summary.uncertain += 1;
    this.noteReason(reason);
  }

  stopped(messages: readonly ExpoPushMessage[]): void {
    for (const message of messages) this.markUncertain(message.to, "host_stopped");
  }

  /** Returns the messages still allowed to be sent, counting the rest as muted. */
  keepEligible(messages: ExpoPushMessage[], eligible: ReadonlySet<string>): ExpoPushMessage[] {
    return messages.filter(({ to }) => {
      if (eligible.has(to)) return true;
      this.summary.muted += 1;
      this.noteReason("device_preferences");
      return false;
    });
  }

  record(messages: readonly ExpoPushMessage[], result: AttemptResult): void {
    for (const message of messages) {
      if (result.uncertainTokens.has(message.to)) this.markUncertain(message.to, "timed_out");
    }
    for (const message of messages) {
      const settled = result.outcomes.get(message.to);
      if (!settled) continue;
      if (settled.outcome === "delivered") {
        this.summary.delivered += 1;
        this.uncertain.delete(message.to);
      } else if (settled.outcome === "muted") {
        this.summary.muted += 1;
        this.noteReason(settled.reason);
      } else if (this.uncertain.has(message.to)) {
        // A timed-out attempt may have reached the provider; its later sure
        // failure does not make the earlier attempt go away.
        this.noteReason("timed_out");
      } else {
        this.summary.failed += 1;
        this.noteReason(settled.reason);
      }
    }
  }

  exhausted(messages: readonly ExpoPushMessage[], reason: string | undefined): void {
    for (const message of messages) {
      if (this.uncertain.has(message.to)) continue;
      this.summary.failed += 1;
      this.noteReason(reason ?? "retry_budget_exhausted");
    }
  }
}

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const MAX_BATCH_SIZE = 100;
const MAX_ATTEMPTS = 5;
const MAX_PENDING_BATCHES = 64;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_RETRY_DELAY_MS = 60_000;

/**
 * Service for sending Expo push notifications.
 * Handles batching and invalid token removal.
 */
export class PushService {
  private readonly logger: pino.Logger;
  private readonly revokeToken: (token: string) => void;
  private readonly lifetime = new AbortController();
  private readonly waits = new Set<() => void>();
  private pendingBatches = 0;
  private readonly sendRequest: typeof fetch;

  private readonly options: {
    now?: () => number;
    captureRevocation?: (token: string) => () => void;
    webPush?: WebPushSender;
  };

  constructor(options: {
    logger: pino.Logger;
    revokeToken: (token: string) => void;
    sendRequest?: typeof fetch;
    now?: () => number;
    captureRevocation?: (token: string) => () => void;
    webPush?: WebPushSender;
  }) {
    this.options = options;
    this.logger = options.logger.child({ component: "push-service" });
    this.revokeToken = options.revokeToken;
    this.sendRequest = options.sendRequest ?? fetch;
  }

  dispose(): void {
    this.lifetime.abort();
    for (const finish of this.waits) finish();
  }

  async sendPush(
    tokens: string[],
    payload: PushPayload,
    getEligibleTokens: () => ReadonlySet<string> = () => new Set(tokens),
    badges?: ReadonlyMap<string, number>,
    sounds?: ReadonlyMap<string, NotificationSoundId>,
  ): Promise<PushDeliverySummary> {
    const summary: PushDeliverySummary = {
      delivered: 0,
      muted: 0,
      failed: 0,
      uncertain: 0,
    };
    const noteReason = (reason: string | undefined) => {
      if (reason && !summary.reason) summary.reason = reason;
    };
    if (tokens.length === 0 || this.lifetime.signal.aborted) {
      if (this.lifetime.signal.aborted) {
        summary.uncertain = tokens.length;
        summary.reason = "host_stopped";
      }
      return summary;
    }

    // Expo defaults to "normal" priority on Android, which FCM holds back while
    // the device dozes, so notifications arrive minutes late. iOS already
    // defaults to "high".
    const senderFields = notificationSenderPushFields(payload.data);
    const unique = [...new Set(tokens)];
    const webDone = sendWebPushes({
      tokens: unique.filter(isWebPushToken),
      payload,
      sender: this.options.webPush,
      getEligibleTokens,
      revoke: (token) => this.options.captureRevocation?.(token) ?? (() => this.revokeToken(token)),
    });
    const messages = unique
      .filter((token) => !isWebPushToken(token))
      .map((token) => {
        const sound = pushSoundFor(sounds?.get(token));
        const message: ExpoPushMessage = {
          to: token,
          title: payload.title,
          body: payload.body,
          data: payload.data,
          sound: sound.sound,
          priority: "high",
        };
        if (senderFields.mutableContent) message.mutableContent = true;
        if (payload.categoryId) message.categoryId = payload.categoryId;
        const channelId = sound.channelId ?? (payload.categoryId ? "default" : undefined);
        if (channelId) message.channelId = channelId;
        const badge = badges?.get(token);
        if (badge !== undefined) message.badge = badge;
        return message;
      });

    // Batch tokens (max 100 per request per Expo limits)
    const batches: ExpoPushMessage[][] = [];
    for (let i = 0; i < messages.length; i += MAX_BATCH_SIZE) {
      batches.push(messages.slice(i, i + MAX_BATCH_SIZE));
    }

    await Promise.all(
      batches.map(async (batch) => {
        if (this.pendingBatches >= MAX_PENDING_BATCHES) {
          this.logger.warn({ category: "queue_full" }, "Push delivery capacity reached");
          summary.failed += batch.length;
          noteReason("queue_full");
          return;
        }
        this.pendingBatches += 1;
        try {
          const result = await this.sendBatch(batch, getEligibleTokens);
          summary.delivered += result.delivered;
          summary.muted += result.muted;
          summary.failed += result.failed;
          summary.uncertain += result.uncertain;
          noteReason(result.reason);
        } finally {
          this.pendingBatches -= 1;
        }
      }),
    );
    const web = await webDone;
    summary.delivered += web.delivered;
    summary.muted += web.muted;
    summary.failed += web.failed;
    summary.uncertain += web.uncertain;
    noteReason(web.reason);
    return summary;
  }

  private async sendBatch(
    messages: ExpoPushMessage[],
    getEligibleTokens: () => ReadonlySet<string>,
  ): Promise<PushDeliverySummary> {
    // Contains work by MrMohebi, Apache-2.0. Modified by Amble:
    // bounded backoff, transient errors and cancellation. Leases and
    // preferences remain owned by Amble and are checked before every attempt.
    const tally = new BatchTally();
    let pending = messages;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      if (this.lifetime.signal.aborted) {
        tally.stopped(pending);
        break;
      }
      pending = tally.keepEligible(pending, getEligibleTokens());
      if (pending.length === 0) break;
      const result = await this.attempt(pending);
      tally.record(pending, result);
      pending = result.retry;
      if (pending.length === 0 || this.lifetime.signal.aborted) break;
      if (attempt === MAX_ATTEMPTS) {
        this.logger.warn({ category: "retry_budget_exhausted" }, "Push delivery stopped");
        tally.exhausted(pending, result.reason);
        break;
      }
      const delayMs = Math.min(
        MAX_RETRY_DELAY_MS,
        Math.max(result.retryAfterMs, 1000 * 2 ** (attempt - 1)),
      );
      await this.wait(delayMs);
    }
    return tally.summary;
  }

  private async attempt(messages: ExpoPushMessage[]): Promise<AttemptResult> {
    const revocations = new Map(
      messages.map(({ to }) => [
        to,
        this.options.captureRevocation?.(to) ?? (() => this.revokeToken(to)),
      ]),
    );
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS);
    timer.unref?.();
    const outcomes: AttemptResult["outcomes"] = new Map();
    try {
      const response = await this.sendRequest(EXPO_PUSH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(messages),
        redirect: "error",
        signal: AbortSignal.any([this.lifetime.signal, timeout.signal]),
      });

      if (!response.ok) return await this.httpFailure(response, messages);

      const result = z
        .object({ data: z.array(TicketSchema).length(messages.length) })
        .safeParse(await response.json());
      if (!result.success) {
        this.logger.warn({ category: "invalid_response" }, "Invalid Expo push response");
        for (const message of messages)
          outcomes.set(message.to, { outcome: "failed", reason: "invalid_response" });
        return {
          retry: [],
          retryAfterMs: 0,
          outcomes,
          uncertainTokens: new Set(),
          reason: "invalid_response",
        };
      }
      const retry = messages.filter((message, index) => {
        const ticket = result.data.data[index];
        if (ticket.status === "ok") {
          outcomes.set(message.to, { outcome: "delivered" });
          return false;
        }
        const error = ticket.details?.error;
        if (error === "MessageRateExceeded") return true;
        if (error === "DeviceNotRegistered") {
          try {
            revocations.get(message.to)!();
          } catch {
            this.logger.warn(
              { category: "token_revocation_persistence" },
              "Push revocation failed",
            );
          }
        }
        // InvalidCredentials concerns the provider, not the device's registration.
        this.logger.warn({ category: "provider_rejected" }, "Expo push rejected");
        outcomes.set(message.to, {
          outcome: "failed",
          reason: error ? `provider:${error}` : "provider_rejected",
        });
        return false;
      });
      return { retry, retryAfterMs: 0, outcomes, uncertainTokens: new Set() };
    } catch (error) {
      const invalidResponse = error instanceof SyntaxError;
      const timedOut = timeout.signal.aborted;
      this.logger.warn(
        { category: invalidResponse ? "invalid_response" : "network_or_timeout" },
        "Push delivery failed",
      );
      if (invalidResponse) {
        for (const message of messages)
          outcomes.set(message.to, { outcome: "failed", reason: "invalid_response" });
        return {
          retry: [],
          retryAfterMs: 0,
          outcomes,
          uncertainTokens: new Set(),
          reason: "invalid_response",
        };
      }
      return {
        retry: messages,
        retryAfterMs: 0,
        outcomes,
        uncertainTokens: timedOut ? new Set(messages.map(({ to }) => to)) : new Set(),
        reason: timedOut ? "timed_out" : "unreachable",
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async httpFailure(
    response: Response,
    messages: ExpoPushMessage[],
  ): Promise<AttemptResult> {
    const retryable = response.status === 429 || response.status >= 500;
    const retryAfter = response.headers.get("retry-after");
    const seconds = retryAfter === null ? NaN : Number(retryAfter);
    const delay = Number.isFinite(seconds)
      ? seconds * 1000
      : Date.parse(retryAfter ?? "") - (this.options.now ?? Date.now)();
    await response.body?.cancel();
    this.logger.warn({ category: "http", status: response.status }, "Expo push API error");
    const reason = `http:${response.status}`;
    const outcomes: AttemptResult["outcomes"] = new Map();
    if (!retryable) {
      for (const message of messages) outcomes.set(message.to, { outcome: "failed", reason });
    }
    return {
      retry: retryable ? messages : [],
      retryAfterMs: Number.isFinite(delay) ? Math.max(0, delay) : 0,
      outcomes,
      uncertainTokens: new Set(),
      reason,
    };
  }

  private wait(delayMs: number): Promise<void> {
    let complete!: () => void;
    const completed = new Promise<void>((resolve) => {
      complete = resolve;
    });
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      this.waits.delete(finish);
      complete();
    };
    const timer = setTimeout(finish, delayMs);
    timer.unref?.();
    this.waits.add(finish);
    if (this.lifetime.signal.aborted) finish();
    return completed;
  }
}
