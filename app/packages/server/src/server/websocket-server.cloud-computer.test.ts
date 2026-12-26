import { expect, test } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { DaemonPasswordStore } from "./auth/daemon-password-store.js";
import { createServerInfoConnectionStub } from "./test-utils/server-info-session.js";

interface Payload {
  cloudComputer?: { id: string; name: string };
}

function payloadFor(cloudComputerId: string | null, displayName?: string): Payload {
  const server = Object.create(VoiceAssistantWebSocketServer.prototype) as {
    cloudComputerId: string | null;
    daemonConfigStore: { get: () => unknown };
    passwordStore: DaemonPasswordStore;
    frameCodecs: readonly never[];
    sharedQueueStaging: { available: boolean; imagesAvailable: boolean };
    providerSnapshotManager: { supportsConfigRequiredProvider: (provider: string) => boolean };
    buildServerInfoStatusPayload(connection: unknown): Payload;
  };
  server.cloudComputerId = cloudComputerId;
  server.daemonConfigStore = { get: () => ({ displayName }) };
  server.passwordStore = new DaemonPasswordStore();
  server.frameCodecs = [];
  server.sharedQueueStaging = { available: false, imagesAvailable: false };
  server.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
  // The branch's payload also reads getHostSourceId; the shared stub supplies it.
  return server.buildServerInfoStatusPayload(
    createServerInfoConnectionStub({
      isDeveloperSession: false,
      supports: () => true,
      getPermissions: () => [],
      allowsPermission: () => false,
    }),
  );
}

test("reports a Cloud computer only when the daemon is a Cloud VM", () => {
  expect(payloadFor(null, "Dev box")).not.toHaveProperty("cloudComputer");
  expect(payloadFor("cloud-1", "Dev box").cloudComputer).toEqual({
    id: "cloud-1",
    name: "Dev box",
  });
});
