// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type pino from "pino";
import { z } from "zod";
import { notificationSenderPushFields } from "../../features/navigation/notification-avatars/index.js";
import {
  SEALED_PUSH_DATA_KEY,
  SEALED_PUSH_OUTER_BODY,
  SEALED_PUSH_OUTER_TITLE,
  type PushEncryption,
} from "@getpaseo/protocol/push-encryption";
import { sealPush } from "./notification-seal.js";

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
  categoryId?: string;
  /** The chat or Bot it is from. Leaves this computer only inside a sealed push. */
  name?: string;
}

interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: "default";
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
  };

  constructor(options: {
    logger: pino.Logger;
    revokeToken: (token: string) => void;
    sendRequest?: typeof fetch;
    now?: () => number;
    captureRevocation?: (token: string) => () => void;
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
    encryption?: ReadonlyMap<string, PushEncryption>,
  ): Promise<void> {
    if (tokens.length === 0 || this.lifetime.signal.aborted) {
      return;
    }

    // Expo defaults to "normal" priority on Android, which FCM holds back while
    // the device dozes, so notifications arrive minutes late. iOS already
    // defaults to "high".
    const senderFields = notificationSenderPushFields(payload.data);
    const messages = [...new Set(tokens)].flatMap((token) => {
      const key = encryption?.get(token);
      let message: ExpoPushMessage;
      if (key) {
        const sealed = this.sealed(token, payload, key);
        if (!sealed) return [];
        message = sealed;
      } else {
        message = {
          to: token,
          title: payload.title,
          body: payload.body,
          data: payload.data,
          sound: "default",
          priority: "high",
        };
        if (senderFields.mutableContent) message.mutableContent = true;
        if (payload.categoryId) {
          message.categoryId = payload.categoryId;
          message.channelId = "default";
        }
      }
      const badge = badges?.get(token);
      if (badge !== undefined) message.badge = badge;
      return [message];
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
          return;
        }
        this.pendingBatches += 1;
        try {
          await this.sendBatch(batch, getEligibleTokens);
        } finally {
          this.pendingBatches -= 1;
        }
      }),
    );
  }

  /** Only generic words and ciphertext. A push that cannot be sealed is not sent. */
  private sealed(token: string, payload: PushPayload, key: PushEncryption): ExpoPushMessage | null {
    try {
      return {
        to: token,
        title: SEALED_PUSH_OUTER_TITLE,
        body: SEALED_PUSH_OUTER_BODY,
        data: { [SEALED_PUSH_DATA_KEY]: sealPush(payload, key, this.options.now) },
        sound: "default",
        priority: "high",
        channelId: "default",
        mutableContent: true,
      };
    } catch {
      this.logger.warn({ category: "seal_failed" }, "Encrypted push could not be sealed");
      return null;
    }
  }

  private async sendBatch(
    messages: ExpoPushMessage[],
    getEligibleTokens: () => ReadonlySet<string>,
  ): Promise<void> {
    // Contains work by MrMohebi, Apache-2.0. Modified by Amble:
    // bounded backoff, transient errors and cancellation. Leases and
    // preferences remain owned by Amble and are checked before every attempt.
    let pending = messages;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      if (this.lifetime.signal.aborted) return;
      const eligible = getEligibleTokens();
      pending = pending.filter(({ to }) => eligible.has(to));
      if (pending.length === 0) return;
      const result = await this.attempt(pending);
      pending = result.retry;
      if (pending.length === 0 || this.lifetime.signal.aborted) return;
      if (attempt === MAX_ATTEMPTS) {
        this.logger.warn({ category: "retry_budget_exhausted" }, "Push delivery stopped");
        return;
      }
      const delayMs = Math.min(
        MAX_RETRY_DELAY_MS,
        Math.max(result.retryAfterMs, 1000 * 2 ** (attempt - 1)),
      );
      await this.wait(delayMs);
    }
  }

  private async attempt(
    messages: ExpoPushMessage[],
  ): Promise<{ retry: ExpoPushMessage[]; retryAfterMs: number }> {
    const revocations = new Map(
      messages.map(({ to }) => [
        to,
        this.options.captureRevocation?.(to) ?? (() => this.revokeToken(to)),
      ]),
    );
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS);
    timer.unref?.();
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

      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500;
        const retryAfter = response.headers.get("retry-after");
        const seconds = retryAfter === null ? NaN : Number(retryAfter);
        const delay = Number.isFinite(seconds)
          ? seconds * 1000
          : Date.parse(retryAfter ?? "") - (this.options.now ?? Date.now)();
        await response.body?.cancel();
        this.logger.warn({ category: "http", status: response.status }, "Expo push API error");
        return {
          retry: retryable ? messages : [],
          retryAfterMs: Number.isFinite(delay) ? Math.max(0, delay) : 0,
        };
      }

      const result = z
        .object({ data: z.array(TicketSchema).length(messages.length) })
        .safeParse(await response.json());
      if (!result.success) {
        this.logger.warn({ category: "invalid_response" }, "Invalid Expo push response");
        return { retry: [], retryAfterMs: 0 };
      }
      const retry = messages.filter((message, index) => {
        const ticket = result.data.data[index];
        if (ticket.status === "ok") return false;
        if (ticket.details?.error === "MessageRateExceeded") return true;
        if (ticket.details?.error === "DeviceNotRegistered") {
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
        return false;
      });
      return { retry, retryAfterMs: 0 };
    } catch (error) {
      const invalidResponse = error instanceof SyntaxError;
      this.logger.warn(
        { category: invalidResponse ? "invalid_response" : "network_or_timeout" },
        "Push delivery failed",
      );
      return { retry: invalidResponse ? [] : messages, retryAfterMs: 0 };
    } finally {
      clearTimeout(timer);
    }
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
