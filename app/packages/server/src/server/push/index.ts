// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { isWorkspaceNotificationMuted } from "@getpaseo/protocol/workspace-notifications";
import { isAgentNotificationMuted } from "@getpaseo/protocol/agent-notifications";
import type pino from "pino";
import {
  normalizeNotificationPreferences,
  normalizeQuietHours,
  shouldDeliverNotification,
  type NotificationKind,
  type NotificationPreferences,
  type NotificationPreferencesInput,
  type QuietHours,
} from "@getpaseo/protocol/notification-preferences";

import { PushService, type PushDeliverySummary, type PushPayload } from "./push-service.js";
import { redactPushPayload } from "./redact.js";
import type { WebPushSender } from "./web-push.js";
import { PushTokenStore, type PushTokenSubscription } from "./token-store.js";
import type { PushSubscriberIdentity } from "./token-store.js";
import { shouldDeliverNotification as shouldDeliverForMode } from "@getpaseo/protocol/agent-attention-notification";
import {
  isOwnPrompt,
  type PromptNotificationSource,
} from "../../features/navigation/notifications/index.js";
import {
  pushBadges,
  type HostAppBadgeCounter,
} from "../../features/navigation/notifications/badges/index.js";
import {
  ACTIVE_DEVICE_HANDOFF_MS,
  isActiveDeviceFirstKind,
  pushDeviceKey,
} from "./active-device-first.js";
import type { ScheduleRunPushOutcome } from "@getpaseo/protocol/schedule/types";

export type PushSendOutcome = ScheduleRunPushOutcome & {
  devices?: Readonly<Record<string, number>>;
};

export type { PushPayload };
export {
  ACTIVE_DEVICE_HANDOFF_MS,
  ACTIVE_DEVICE_WINDOW_MS,
  pushDeviceKey,
} from "./active-device-first.js";

const PUSH_TOKEN_LEASE_MS = 48 * 60 * 60 * 1000;

// COMPAT(pushNotificationPreferences): added in v0.18.0, remove after 2027-06-01.
// Mobile apps predating notification preferences cannot opt back into finished pushes, so
// tokens registered without explicit preferences retain the pre-v0.18 push filter.
const LEGACY_PUSH_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  enabled: true,
  hidePreviews: false,
  events: {
    agentPermission: true,
    // Amble: releases before preferences already received error pushes.
    agentError: true,
    agentFinished: true,
    terminalNeedsInput: true,
    terminalFinished: true,
  },
  plugins: {
    enabled: true,
    muted: [],
  },
};

export interface PushSendOptions {
  /** Device keys already notified in-app for this event; never push them twice. */
  readonly alreadyNotifiedDevices?: readonly string[];
}

export interface PushNotificationCoordination {
  /** Off by default host setting; read at send time so changes apply live. */
  readonly isActiveDeviceFirstEnabled?: () => boolean | Promise<boolean>;
  /** Connected clients touched within the active window, as `pushDeviceKey` values. */
  readonly listActiveDevices?: (
    nowMs: number,
  ) => ReadonlySet<string> | Promise<ReadonlySet<string>>;
  /** Checked when a delayed delivery fires; false drops the notification. */
  readonly isChatStillUnread?: (input: {
    readonly payload: PushPayload;
    readonly kind?: NotificationKind;
  }) => boolean | Promise<boolean>;
  readonly handoffDelayMs?: number;
}

export interface PushNotifications {
  dispose(): void;
  /** The quiet-hours range an active device set, or null when none is configured. */
  quietHours(): QuietHours | null;
  renew(
    token: string,
    preferences?: NotificationPreferencesInput,
    subscriber?: PushSubscriberIdentity,
  ): void;
  revoke(token: string): void;
  /** The key a browser subscribes with; absent when this host cannot send to browsers. */
  webPushPublicKey?(): string | undefined;
  revokePrincipal(principalId: string): void;
  send(
    payload: PushPayload,
    kind?: NotificationKind,
    sources?: readonly PromptNotificationSource[],
    options?: PushSendOptions,
  ): Promise<PushSendOutcome>;
}

export interface PushNotificationSender {
  send(
    payload: PushPayload,
    kind?: NotificationKind,
    sources?: readonly PromptNotificationSource[],
    options?: PushSendOptions,
  ): Promise<PushSendOutcome | void>;
}

function agentHoldKey(payload: PushPayload): string | null {
  const agentId = payload.data?.agentId;
  return typeof agentId === "string" && agentId.length > 0 ? agentId : null;
}

function allowedByPreferences(
  stored: NotificationPreferences | undefined,
  kind: NotificationKind | undefined,
  nowMs: number,
): boolean {
  const preferences =
    stored !== undefined
      ? normalizeNotificationPreferences(stored)
      : LEGACY_PUSH_NOTIFICATION_PREFERENCES;
  return kind ? shouldDeliverNotification(preferences, kind, new Date(nowMs)) : preferences.enabled;
}

function subscriptionAllowed(
  subscriber: PushTokenSubscription,
  payload: PushPayload,
  kind: NotificationKind | undefined,
  sources: readonly PromptNotificationSource[],
  nowMs: number,
): boolean {
  return (
    allowedByPreferences(subscriber.preferences, kind, nowMs) &&
    shouldDeliverForMode(
      subscriber.mode ?? "all",
      isOwnPrompt(sources, subscriber.principalId ?? "", subscriber.clientId ?? ""),
    ) &&
    !isWorkspaceNotificationMuted(
      subscriber.workspaceNotificationMutes,
      payload.data?.workspaceId,
      nowMs,
    ) &&
    !isAgentNotificationMuted(subscriber.agentNotificationMutes, payload.data?.agentId, nowMs)
  );
}

function isSkippedSubscriber(
  subscriber: PushTokenSubscription,
  skipped: ReadonlySet<string>,
): boolean {
  if (skipped.size === 0) return false;
  const key = pushDeviceKey(subscriber.principalId, subscriber.clientId);
  return key !== null && skipped.has(key);
}

function partitionSubscribers(
  subscribers: readonly PushTokenSubscription[],
  activeDevices: ReadonlySet<string>,
): { active: PushTokenSubscription[]; other: PushTokenSubscription[] } {
  const active: PushTokenSubscription[] = [];
  const other: PushTokenSubscription[] = [];
  for (const subscriber of subscribers) {
    const key = pushDeviceKey(subscriber.principalId, subscriber.clientId);
    if (key && activeDevices.has(key)) active.push(subscriber);
    else other.push(subscriber);
  }
  return { active, other };
}

function hidesPreviews(subscriber: PushTokenSubscription): boolean {
  return subscriber.preferences?.hidePreviews === true;
}

function mergeSummaries(summaries: readonly PushDeliverySummary[]): PushDeliverySummary {
  const total: PushDeliverySummary = { delivered: 0, muted: 0, failed: 0, uncertain: 0 };
  for (const summary of summaries) {
    total.delivered += summary.delivered;
    total.muted += summary.muted;
    total.failed += summary.failed;
    total.uncertain += summary.uncertain;
    total.reason ??= summary.reason;
  }
  return total;
}

function outcomeKind(summary: PushDeliverySummary): PushSendOutcome["outcome"] {
  if (summary.delivered) return "delivered";
  if (summary.uncertain) return "uncertain";
  if (summary.muted) return "muted";
  return summary.failed ? "failed" : "muted";
}

function outcomeFromSummary(summary: PushDeliverySummary): PushSendOutcome {
  const devices: Record<string, number> = {};
  if (summary.delivered) devices.delivered = summary.delivered;
  if (summary.muted) devices.muted = summary.muted;
  if (summary.failed) devices.failed = summary.failed;
  if (summary.uncertain) devices.uncertain = summary.uncertain;
  const outcome = outcomeKind(summary);
  const reason =
    outcome === "delivered"
      ? undefined
      : (summary.reason ?? (outcome === "muted" ? "notifications_off" : undefined));
  return reason ? { outcome, reason, devices } : { outcome, devices };
}

export function createPushNotifications(
  options: {
    logger: pino.Logger;
    filePath: string;
    now?: () => number;
    deliver?: (
      tokens: string[],
      payload: PushPayload,
      badges?: ReadonlyMap<string, number>,
    ) => Promise<void>;
    countAppBadge?: HostAppBadgeCounter;
    webPush?: WebPushSender;
  } & PushNotificationCoordination,
): PushNotifications {
  const now = options.now ?? Date.now;
  const handoffDelayMs = options.handoffDelayMs ?? ACTIVE_DEVICE_HANDOFF_MS;
  const store = new PushTokenStore(options.logger, options.filePath, now, PUSH_TOKEN_LEASE_MS);
  const service = new PushService({
    logger: options.logger,
    revokeToken: (token) => store.revokeToken(token),
    now,
    captureRevocation: (token) => store.captureRevocation(token),
    webPush: options.webPush,
  });
  let disposed = false;
  interface PendingDelay {
    readonly key: string | null;
    readonly timer: ReturnType<typeof setTimeout>;
  }
  const pendingDelays = new Set<PendingDelay>();
  const cancelDelay = (entry: PendingDelay) => {
    clearTimeout(entry.timer);
    pendingDelays.delete(entry);
  };
  const cancelDelaysForAgent = (key: string | null) => {
    if (key === null) return;
    for (const entry of pendingDelays) {
      if (entry.key === key) cancelDelay(entry);
    }
  };

  const eligibleSubscribers = (
    payload: PushPayload,
    kind: NotificationKind | undefined,
    sources: readonly PromptNotificationSource[],
  ): PushTokenSubscription[] => {
    const nowMs = now();
    return store
      .getActiveSubscribers()
      .filter((subscriber) => subscriptionAllowed(subscriber, payload, kind, sources, nowMs));
  };

  const deliverSubscribers = async (
    subscribers: readonly PushTokenSubscription[],
    payload: PushPayload,
    kind: NotificationKind | undefined,
    sources: readonly PromptNotificationSource[],
  ): Promise<PushSendOutcome> => {
    if (subscribers.length === 0 || disposed)
      return {
        outcome: disposed ? "uncertain" : "muted",
        reason: disposed ? "host_stopped" : "notifications_off",
      };
    const tokens = subscribers.map(({ token }) => token);
    options.logger.info({ tokenCount: tokens.length, kind }, "Sending push notification");
    const counting = pushBadges(subscribers, options.countAppBadge, () =>
      options.logger.warn({ category: "app_badge" }, "App icon number unavailable"),
    );
    const badges = counting && (await counting);
    if (counting && disposed) return { outcome: "uncertain", reason: "host_stopped" };
    // One payload per privacy choice, so a device that hides previews never receives the text.
    const groups = [false, true]
      .map((hidden) => ({
        hidden,
        members: subscribers.filter((subscriber) => hidesPreviews(subscriber) === hidden),
      }))
      .filter((group) => group.members.length > 0)
      .map((group) =>
        Object.assign(group, {
          payload: group.hidden ? redactPushPayload(payload, kind) : payload,
        }),
      );
    if (options.deliver) {
      for (const group of groups) {
        const groupTokens = group.members.map(({ token }) => token);
        await options.deliver(groupTokens, group.payload, badges);
      }
      return { outcome: "delivered", devices: { delivered: tokens.length } };
    }
    const identities = new Map(subscribers.map((subscriber) => [subscriber.token, subscriber]));
    const sounds = new Map(
      subscribers.map((subscriber) => [
        subscriber.token,
        subscriber.notificationSound ?? ("system" as const),
      ]),
    );
    // Checked before every attempt: a retry of the full text drops a device that since hid it.
    const stillEligible = (hidden: boolean) => () =>
      new Set(
        eligibleSubscribers(payload, kind, sources)
          .filter((subscriber) => {
            const original = identities.get(subscriber.token);
            return (
              original &&
              (hidden || !hidesPreviews(subscriber)) &&
              subscriber.principalId === original.principalId &&
              subscriber.clientId === original.clientId
            );
          })
          .map(({ token }) => token),
      );
    const summaries = await Promise.all(
      groups.map((group) =>
        service.sendPush(
          group.members.map(({ token }) => token),
          group.payload,
          stillEligible(group.hidden),
          badges,
          sounds,
        ),
      ),
    );
    return outcomeFromSummary(mergeSummaries(summaries));
  };

  const isActiveFirstEnabled = async (kind: NotificationKind | undefined): Promise<boolean> => {
    if (!isActiveDeviceFirstKind(kind) || !options.isActiveDeviceFirstEnabled) return false;
    try {
      return (await options.isActiveDeviceFirstEnabled()) === true;
    } catch (error) {
      options.logger.warn({ err: error }, "Failed to read active-device-first setting");
      return false;
    }
  };

  const readActiveDevices = async (nowMs: number): Promise<ReadonlySet<string>> => {
    if (!options.listActiveDevices) return new Set();
    try {
      return await options.listActiveDevices(nowMs);
    } catch (error) {
      options.logger.warn({ err: error }, "Failed to read active devices for push delivery");
      return new Set();
    }
  };

  const scheduleDelayed = (input: {
    readonly holdKey: string | null;
    readonly subscribers: readonly PushTokenSubscription[];
    readonly payload: PushPayload;
    readonly kind: NotificationKind | undefined;
    readonly sources: readonly PromptNotificationSource[];
  }) => {
    const delayedIdentities = new Map(
      input.subscribers.map((subscriber) => [
        subscriber.token,
        { principalId: subscriber.principalId, clientId: subscriber.clientId },
      ]),
    );
    let entry: PendingDelay | null = null;
    const timer = setTimeout(() => {
      if (entry) pendingDelays.delete(entry);
      void (async () => {
        if (disposed) return;
        if (options.isChatStillUnread) {
          try {
            if ((await options.isChatStillUnread(input)) !== true) return;
          } catch (error) {
            options.logger.warn({ err: error }, "Failed to check unread state for push delivery");
            return;
          }
        }
        if (disposed) return;
        const current = eligibleSubscribers(input.payload, input.kind, input.sources).filter(
          (subscriber) => {
            const original = delayedIdentities.get(subscriber.token);
            return (
              original !== undefined &&
              subscriber.principalId === original.principalId &&
              subscriber.clientId === original.clientId
            );
          },
        );
        await deliverSubscribers(current, input.payload, input.kind, input.sources);
      })().catch((error) => {
        options.logger.warn({ err: error }, "Failed to deliver delayed push notification");
      });
    }, handoffDelayMs);
    timer.unref?.();
    entry = { key: input.holdKey, timer };
    pendingDelays.add(entry);
  };

  return {
    dispose() {
      disposed = true;
      for (const entry of pendingDelays) cancelDelay(entry);
      service.dispose();
    },
    webPushPublicKey() {
      try {
        return options.webPush?.publicKey();
      } catch (error) {
        options.logger.warn({ err: error }, "Web push keys are unavailable");
        return undefined;
      }
    },
    quietHours() {
      for (const subscriber of store.getActiveSubscribers()) {
        const range = normalizeQuietHours(subscriber.preferences?.quietHours);
        if (range) return range;
      }
      return null;
    },
    renew(token, preferences, subscriber) {
      store.renewToken(token, preferences, subscriber);
    },
    revoke(token) {
      store.revokeToken(token);
    },
    revokePrincipal(principalId) {
      store.revokePrincipal(principalId);
    },
    async send(payload, kind, sources = [], sendOptions) {
      if (disposed) return { outcome: "uncertain", reason: "host_stopped" };
      const holdKey = agentHoldKey(payload);
      cancelDelaysForAgent(holdKey);
      const skippedDevices = sendOptions?.alreadyNotifiedDevices ?? [];
      const skipped = new Set(skippedDevices);
      const subscribers = eligibleSubscribers(payload, kind, sources).filter(
        (subscriber) => !isSkippedSubscriber(subscriber, skipped),
      );
      if (subscribers.length === 0) {
        return {
          outcome: "muted",
          reason:
            store.getActiveSubscribers().length === 0 ? "no_paired_device" : "notifications_off",
        };
      }

      if (!(await isActiveFirstEnabled(kind))) {
        return deliverSubscribers(subscribers, payload, kind, sources);
      }

      const activeDevices = await readActiveDevices(now());
      const { active, other } = partitionSubscribers(subscribers, activeDevices);
      // No recently used device, or an active device neither push-targeted nor notified in-app:
      // waiting would notify nobody first, so tell every device at once.
      if (
        activeDevices.size === 0 ||
        other.length === 0 ||
        (active.length === 0 && skippedDevices.length === 0)
      ) {
        return deliverSubscribers(subscribers, payload, kind, sources);
      }

      const immediate = await deliverSubscribers(active, payload, kind, sources);
      if (disposed || other.length === 0) return immediate;
      scheduleDelayed({ holdKey, subscribers: other, payload, kind, sources });
      if (immediate.outcome === "delivered") return immediate;
      return { ...immediate, outcome: "pending" };
    },
  };
}
