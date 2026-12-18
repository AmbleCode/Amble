// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { DEFAULT_NOTIFICATION_PREFERENCES } from "@getpaseo/protocol/notification-preferences";
import { useNotificationPreferences } from "@/features/navigation/notifications";
import {
  discardCompletionDigest,
  pendingCompletionDigestCount,
} from "@/features/navigation/notifications/digest";
import { deliverAgentAttentionOsNotification } from "./session-notifications";

vi.mock("@/utils/os-notifications", () => ({ sendOsNotification: vi.fn(async () => true) }));
vi.mock("@/utils/app-visibility", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/app-visibility")>()),
  getIsAppActivelyVisible: () => false,
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getSnapshot: () => null }),
  isHostRuntimeConnected: () => true,
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

afterEach(() => {
  discardCompletionDigest();
  useNotificationPreferences.getState().setCompletionDigestEnabled(false);
});

function attention(reason: "finished" | "permission", send: () => Promise<boolean>) {
  return deliverAgentAttentionOsNotification({
    serverId: "host",
    params: {
      agentId: reason,
      reason,
      timestamp: "2026-12-07T10:00:00.000Z",
      notification: {
        title: reason,
        body: reason,
        data: { serverId: "host", workspaceId: "workspace", agentId: reason, reason },
      },
    },
    session: undefined,
    attentionNotified: new Map(),
    // Alerts for finished turns are off by default; this person turned them on.
    preferences: {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      events: { ...DEFAULT_NOTIFICATION_PREFERENCES.events, agentFinished: true },
    },
    sendNotification: send,
  });
}

test("a finished turn waits for the completion digest; a permission request does not", async () => {
  await vi.waitFor(() => expect(useNotificationPreferences.persist.hasHydrated()).toBe(true));
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  const send = vi.fn(async () => true);
  attention("finished", send);
  expect(send).not.toHaveBeenCalled();
  expect(pendingCompletionDigestCount()).toBe(1);
  attention("permission", send);
  expect(send).toHaveBeenCalledTimes(1);
});
