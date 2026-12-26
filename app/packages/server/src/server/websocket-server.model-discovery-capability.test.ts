import { expect, test } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { DaemonPasswordStore } from "./auth/daemon-password-store.js";
import type { ServerInfoStatusPayload } from "./websocket-server.js";
import { createServerInfoSessionStub } from "./test-utils/server-info-session.js";

/**
 * Constructor-owned config and staging services remain explicit in this fixture.
 * The prototype exercises the real advertisement block without a live daemon.
 */
function serverInfo(session: unknown): ServerInfoStatusPayload {
  const stub = Object.create(VoiceAssistantWebSocketServer.prototype) as Record<string, unknown>;
  stub.serverId = "server-test";
  stub.daemonVersion = "0.0.0-test";
  stub.daemonConfigStore = { get: () => ({}) };
  stub.passwordStore = new DaemonPasswordStore();
  stub.frameCodecs = [];
  stub.serverCapabilities = {};
  stub.pushNotifications = {};
  stub.sharedQueueStaging = { available: false, imagesAvailable: false };
  stub.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
  return (
    VoiceAssistantWebSocketServer.prototype as unknown as {
      buildServerInfoStatusPayload(connection: unknown): ServerInfoStatusPayload;
    }
  ).buildServerInfoStatusPayload.call(stub, { session });
}

test("server_info advertises bounded, opt-in model-server discovery", () => {
  const payload = serverInfo(
    createServerInfoSessionStub({
      isDeveloperSession: false,
      supports: () => true,
      getPermissions: () => ["daemon.manage"],
      allowsPermission: (permission: string) => permission === "daemon.manage",
    }),
  );
  expect(payload.features?.modelServerDiscovery).toBe(true);
});
