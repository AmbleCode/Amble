// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { isWorkspaceNotificationMuted } from "@getpaseo/protocol/workspace-notifications";
import type pino from "pino";
import {
  normalizeNotificationPreferences,
  shouldDeliverNotification,
  type NotificationKind,
  type NotificationPreferences,
  type NotificationPreferencesInput,
} from "@getpaseo/protocol/notification-preferences";

import { PushService, type PushPayload } from "./push-service.js";
import { PushTokenStore } from "./token-store.js";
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

export type { PushPayload };

const PUSH_TOKEN_LEASE_MS = 48 * 60 * 60 * 1000;

// COMPAT(pushNotificationPreferences): added in v0.18.0, remove after 2027-06-01.
// Mobile apps predating notification preferences cannot opt back into finished pushes, so
// tokens registered without explicit preferences retain the pre-v0.18 push filter.
const LEGACY_PUSH_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  enabled: true,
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

export interface PushNotifications {
  dispose(): void;
  renew(
    token: string,
    preferences?: NotificationPreferencesInput,
    subscriber?: PushSubscriberIdentity,
  ): void;
  revoke(token: string): void;
  revokePrincipal(principalId: string): void;
  send(
    payload: PushPayload,
    kind?: NotificationKind,
    sources?: readonly PromptNotificationSource[],
  ): Promise<void>;
}

export type PushNotificationSender = Pick<PushNotifications, "send">;

export function createPushNotifications(options: {
  logger: pino.Logger;
  filePath: string;
  now?: () => number;
  deliver?: (
    tokens: string[],
    payload: PushPayload,
    badges?: ReadonlyMap<string, number>,
  ) => Promise<void>;
  countAppBadge?: HostAppBadgeCounter;
}): PushNotifications {
  const now = options.now ?? Date.now;
  const store = new PushTokenStore(options.logger, options.filePath, now, PUSH_TOKEN_LEASE_MS);
  const service = new PushService({
    logger: options.logger,
    revokeToken: (token) => store.revokeToken(token),
    now,
    captureRevocation: (token) => store.captureRevocation(token),
  });
  let disposed = false;

  return {
    dispose() {
      disposed = true;
      service.dispose();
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
    async send(payload, kind, sources = []) {
      if (disposed) return;
      const allowedByPreferences = (stored: NotificationPreferences | undefined) => {
        const preferences =
          stored !== undefined
            ? normalizeNotificationPreferences(stored)
            : LEGACY_PUSH_NOTIFICATION_PREFERENCES;
        return kind ? shouldDeliverNotification(preferences, kind) : preferences.enabled;
      };
      // COMPAT(notificationPreferences): v0.8.1, keep legacy All leases until the old host floor expires (2027-03-14).
      const eligibleSubscribers = () =>
        store
          .getActiveSubscribers()
          .filter(
            (subscriber) =>
              allowedByPreferences(subscriber.preferences) &&
              shouldDeliverForMode(
                subscriber.mode ?? "all",
                isOwnPrompt(sources, subscriber.principalId ?? "", subscriber.clientId ?? ""),
              ) &&
              !isWorkspaceNotificationMuted(
                subscriber.workspaceNotificationMutes,
                payload.data?.workspaceId,
                now(),
              ),
          );
      const subscribers = eligibleSubscribers();
      const tokens = subscribers.map(({ token }) => token);
      options.logger.info({ tokenCount: tokens.length, kind }, "Sending push notification");
      if (tokens.length === 0) return;
      const counting = pushBadges(subscribers, options.countAppBadge, () =>
        options.logger.warn({ category: "app_badge" }, "App icon number unavailable"),
      );
      const badges = counting && (await counting);
      if (counting && disposed) return;
      if (options.deliver) {
        await options.deliver(tokens, payload, badges);
      } else {
        const identities = new Map(subscribers.map((subscriber) => [subscriber.token, subscriber]));
        await service.sendPush(
          tokens,
          payload,
          () =>
            new Set(
              eligibleSubscribers()
                .filter((subscriber) => {
                  const original = identities.get(subscriber.token);
                  return (
                    original &&
                    subscriber.principalId === original?.principalId &&
                    subscriber.clientId === original?.clientId &&
                    // A retry built before encryption changed must not go out.
                    subscriber.encryption?.keyId === original?.encryption?.keyId
                  );
                })
                .map(({ token }) => token),
            ),
          badges,
          new Map(
            subscribers.flatMap(({ token, encryption }) =>
              encryption ? [[token, encryption] as const] : [],
            ),
          ),
        );
      }
    },
  };
}
