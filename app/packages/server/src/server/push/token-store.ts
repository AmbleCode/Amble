// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type pino from "pino";
import { z } from "zod";
import { existsSync, readFileSync } from "node:fs";
import {
  normalizeNotificationPreferences,
  type NotificationPreferences,
  type NotificationPreferencesInput,
} from "@getpaseo/protocol/notification-preferences";

import { ensurePrivateFile, writePrivateFileAtomicSync } from "../private-files.js";
import type { NotificationMode } from "@getpaseo/protocol/agent-attention-notification";

import {
  WorkspaceNotificationMutesSchema,
  type WorkspaceNotificationMutes,
} from "@getpaseo/protocol/workspace-notifications";
import {
  AgentNotificationMutesSchema,
  type AgentNotificationMutes,
} from "@getpaseo/protocol/agent-notifications";
import { PushAppBadgeSchema, type PushAppBadge } from "@getpaseo/protocol/app-badge";
import {
  NotificationSoundSchema,
  type NotificationSoundId,
} from "@getpaseo/protocol/notification-sound";

export interface PushSubscriberIdentity {
  appBadge?: PushAppBadge;
  notificationSound?: NotificationSoundId;
  workspaceNotificationMutes?: WorkspaceNotificationMutes;
  agentNotificationMutes?: AgentNotificationMutes;
  clientId?: string;
  principalId?: string;
  mode?: NotificationMode;
}

export interface PushSubscriber extends PushSubscriberIdentity {
  expiresAt: number;
  preferences?: NotificationPreferences;
}

const StoredSubscriberIdentitySchema = z.object({
  workspaceNotificationMutes: WorkspaceNotificationMutesSchema.optional(),
  agentNotificationMutes: AgentNotificationMutesSchema.optional(),
  clientId: z.string().optional(),
  principalId: z.string().optional(),
  mode: z.enum(["mine", "all", "off"]).optional(),
  appBadge: PushAppBadgeSchema.optional(),
  notificationSound: NotificationSoundSchema.optional(),
});

export interface PushTokenSubscription extends PushSubscriber {
  token: string;
}

function areNotificationPreferencesEqual(
  left: NotificationPreferences | undefined,
  right: NotificationPreferences | undefined,
): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  if (left.enabled !== right.enabled) return false;
  if (left.hidePreviews !== right.hidePreviews) return false;
  if (
    left.events.agentPermission !== right.events.agentPermission ||
    left.events.agentError !== right.events.agentError ||
    left.events.agentFinished !== right.events.agentFinished ||
    left.events.terminalNeedsInput !== right.events.terminalNeedsInput ||
    left.events.terminalFinished !== right.events.terminalFinished
  ) {
    return false;
  }
  if (left.plugins.enabled !== right.plugins.enabled) return false;
  if (left.plugins.muted.length !== right.plugins.muted.length) return false;
  if (left.quietHours?.start !== right.quietHours?.start) return false;
  if (left.quietHours?.end !== right.quietHours?.end) return false;
  return left.plugins.muted.every((pluginId, index) => pluginId === right.plugins.muted[index]);
}

function parsePersistedSubscription(value: unknown): [string, PushSubscriber] | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as {
    token?: unknown;
    expiresAt?: unknown;
    preferences?: unknown;
  };
  if (typeof candidate.token !== "string" || typeof candidate.expiresAt !== "string") {
    return null;
  }
  const token = candidate.token.trim();
  const expiresAt = Date.parse(candidate.expiresAt);
  if (!token || !Number.isFinite(expiresAt)) {
    return null;
  }
  const preferences =
    candidate.preferences && typeof candidate.preferences === "object"
      ? normalizeNotificationPreferences(candidate.preferences)
      : undefined;
  const identity = StoredSubscriberIdentitySchema.safeParse(value);
  if (!identity.success) return null;
  return [
    token,
    {
      ...identity.data,
      expiresAt,
      ...(preferences !== undefined ? { preferences } : {}),
    },
  ];
}

/**
 * Store for Expo push tokens.
 *
 * Tokens are persisted to disk so pushes still work after daemon restarts.
 */
export class PushTokenStore {
  private readonly logger: pino.Logger;
  private subscriptions = new Map<string, PushSubscriber>();
  private readonly filePath: string;
  private readonly now: () => number;
  private readonly leaseMs: number;
  private readonly write: typeof writePrivateFileAtomicSync;

  constructor(
    logger: pino.Logger,
    filePath: string,
    now: () => number,
    leaseMs: number,
    write: typeof writePrivateFileAtomicSync = writePrivateFileAtomicSync,
  ) {
    this.logger = logger.child({ component: "token-store" });
    this.filePath = filePath;
    this.now = now;
    this.leaseMs = leaseMs;
    this.write = write;
    this.loadFromDisk();
  }

  renewToken(
    token: string,
    preferences?: NotificationPreferencesInput,
    subscriber?: PushSubscriberIdentity,
  ): void {
    const normalized = token.trim();
    if (!normalized) return;
    const now = this.now();
    const current = this.subscriptions.get(normalized);
    const details: PushSubscriberIdentity = subscriber ?? current ?? {};
    const normalizedPreferences =
      preferences !== undefined ? normalizeNotificationPreferences(preferences) : undefined;
    const nextPreferences = normalizedPreferences ?? current?.preferences;
    const preferencesChanged =
      normalizedPreferences !== undefined &&
      !areNotificationPreferencesEqual(current?.preferences, normalizedPreferences);

    if (
      current !== undefined &&
      current.expiresAt - now > this.leaseMs / 2 &&
      !preferencesChanged &&
      current.clientId === details.clientId &&
      current.principalId === details.principalId &&
      current.mode === details.mode &&
      JSON.stringify(current.appBadge) === JSON.stringify(details.appBadge) &&
      current.notificationSound === details.notificationSound &&
      JSON.stringify(current.workspaceNotificationMutes) ===
        JSON.stringify(details.workspaceNotificationMutes) &&
      JSON.stringify(current.agentNotificationMutes) ===
        JSON.stringify(details.agentNotificationMutes)
    ) {
      return;
    }
    const next = new Map(this.subscriptions);
    next.set(normalized, {
      clientId: details.clientId,
      principalId: details.principalId,
      mode: details.mode,
      appBadge: details.appBadge,
      notificationSound: details.notificationSound,
      workspaceNotificationMutes: details.workspaceNotificationMutes,
      agentNotificationMutes: details.agentNotificationMutes,
      expiresAt: now + this.leaseMs,
      ...(nextPreferences !== undefined ? { preferences: nextPreferences } : {}),
    });
    this.persist(next);
    this.subscriptions = next;
    this.logger.debug({ total: this.subscriptions.size }, "Renewed token");
  }

  revokeToken(token: string): void {
    const normalized = token.trim();
    if (!normalized) return;
    if (!this.subscriptions.has(normalized)) return;
    const next = new Map(this.subscriptions);
    next.delete(normalized);
    this.persist(next);
    this.subscriptions = next;
    this.logger.debug({ total: this.subscriptions.size }, "Revoked token");
  }

  captureRevocation(token: string): () => void {
    const normalized = token.trim();
    const lease = this.subscriptions.get(normalized);
    return () => {
      // A provider response belongs to the lease used for that request. A later
      // renewal, preference update or replacement must survive an old response.
      if (lease && this.subscriptions.get(normalized) === lease) this.revokeToken(normalized);
    };
  }

  getActiveSubscriptions(): PushTokenSubscription[] {
    const now = this.now();
    const active = new Map(this.subscriptions);
    for (const [token, entry] of this.subscriptions) {
      if (entry.expiresAt <= now) {
        active.delete(token);
      }
    }
    if (active.size !== this.subscriptions.size) {
      try {
        this.persist(active);
        this.subscriptions = active;
      } catch {
        // Keep the previous state so a later send retries pruning. Expired tokens
        // are still excluded from this delivery.
      }
    }
    return Array.from(active, ([token, entry]) => ({
      token,
      expiresAt: entry.expiresAt,
      ...(entry.preferences !== undefined ? { preferences: entry.preferences } : {}),
    }));
  }

  getActiveTokens(): string[] {
    return this.getActiveSubscriptions().map((entry) => entry.token);
  }

  getActiveSubscribers(): Array<{ token: string } & PushSubscriber> {
    return this.getActiveTokens().map((token) =>
      Object.assign({ token }, this.subscriptions.get(token)!),
    );
  }

  revokePrincipal(principalId: string): void {
    const next = new Map(
      [...this.subscriptions].filter(([, subscriber]) => subscriber.principalId !== principalId),
    );
    if (next.size === this.subscriptions.size) return;
    this.persist(next);
    this.subscriptions = next;
  }

  private loadFromDisk(): void {
    try {
      if (!existsSync(this.filePath)) {
        return;
      }
      ensurePrivateFile(this.filePath);
      const raw = readFileSync(this.filePath, "utf-8");
      const parsed = JSON.parse(raw) as { subscriptions?: unknown; tokens?: unknown };
      const loaded = new Map<string, PushSubscriber>();
      const subscriptions = Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [];
      for (const value of subscriptions) {
        const parsedEntry = parsePersistedSubscription(value);
        if (parsedEntry) {
          loaded.set(parsedEntry[0], parsedEntry[1]);
        }
      }
      this.subscriptions = loaded;

      const legacyTokens = Array.isArray(parsed.tokens)
        ? parsed.tokens.filter((token): token is string => typeof token === "string")
        : [];
      if (legacyTokens.length > 0) {
        const migrated = new Map(loaded);
        const expiresAt = this.now() + this.leaseMs;
        for (const token of legacyTokens) {
          const normalized = token.trim();
          if (normalized) {
            migrated.set(normalized, { ...migrated.get(normalized), expiresAt });
          }
        }
        this.persist(migrated);
        this.subscriptions = migrated;
      }
      this.logger.info({ total: this.subscriptions.size }, "Loaded push tokens");
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.logger.warn({ err }, "Failed to load push tokens");
    }
  }

  private persist(subscriptions: ReadonlyMap<string, PushSubscriber>): void {
    try {
      const payload =
        JSON.stringify(
          {
            subscriptions: Array.from(subscriptions, ([token, { expiresAt, ...subscriber }]) => ({
              token,
              ...subscriber,
              expiresAt: new Date(expiresAt).toISOString(),
            })),
          },
          null,
          2,
        ) + "\n";
      this.write(this.filePath, payload);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.logger.warn({ err }, "Failed to persist push tokens");
      throw err;
    }
  }
}
