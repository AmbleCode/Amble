import { expect, test } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { DaemonPasswordStore } from "./auth/daemon-password-store.js";
import { createServerInfoConnectionStub } from "./test-utils/server-info-session.js";

function payloadFor(getHostTier: (() => string | null) | undefined): { hostTier?: string } {
  const server = Object.create(VoiceAssistantWebSocketServer.prototype) as {
    getHostTier?: () => string | null;
    daemonConfigStore: { get: () => unknown };
    pushNotifications: Record<string, never>;
    passwordStore: DaemonPasswordStore;
    frameCodecs: readonly never[];
    sharedQueueStaging: { available: boolean; imagesAvailable: boolean };
    providerSnapshotManager: { supportsConfigRequiredProvider: (provider: string) => boolean };
    buildServerInfoStatusPayload(connection: unknown): { hostTier?: string };
  };
  server.getHostTier = getHostTier;
  server.pushNotifications = {};
  server.daemonConfigStore = { get: () => ({}) };
  server.passwordStore = new DaemonPasswordStore();
  server.frameCodecs = [];
  server.sharedQueueStaging = { available: false, imagesAvailable: false };
  server.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
  return server.buildServerInfoStatusPayload(
    createServerInfoConnectionStub({
      isDeveloperSession: false,
      supports: () => true,
      getPermissions: () => [],
      allowsPermission: () => false,
    }),
  );
}

test("advertises the daemon's verified paid host tier", () => {
  expect(payloadFor(() => "ai").hostTier).toBe("ai");
  expect(payloadFor(() => "premium").hostTier).toBe("premium");
});

test("advertises effective Free without inferring paid access", () => {
  expect(payloadFor(() => "free").hostTier).toBe("free");
});

test("omits the host tier when no reporting hook exists or its value is unknown", () => {
  expect(payloadFor(() => null).hostTier).toBeUndefined();
  expect(payloadFor(undefined).hostTier).toBeUndefined();
});
