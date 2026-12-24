import { expect, test, vi } from "vitest";

vi.mock("../features/host-presence/host-distribution/edition.js", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../features/host-presence/host-distribution/edition.js")>();
  return {
    ...original,
    resolveHostDistribution: () => ({ edition: "mac-app-store-host", resourcesPath: null }),
  };
});

import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { DaemonPasswordStore } from "./auth/daemon-password-store.js";
import type { ServerInfoStatusPayload } from "./websocket-server.js";
import { createServerInfoSessionStub } from "./test-utils/server-info-session.js";

function serverInfo(session: unknown): ServerInfoStatusPayload {
  const stub = Object.create(VoiceAssistantWebSocketServer.prototype) as Record<string, unknown>;
  stub.serverId = "server-test";
  stub.daemonVersion = "0.0.0-test";
  stub.daemonConfigStore = { get: () => ({}) };
  stub.passwordStore = new DaemonPasswordStore();
  stub.frameCodecs = [];
  stub.serverCapabilities = {};
  stub.sharedQueueStaging = { available: false, imagesAvailable: false };
  stub.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
  return (
    VoiceAssistantWebSocketServer.prototype as unknown as {
      buildServerInfoStatusPayload(connection: unknown): ServerInfoStatusPayload;
    }
  ).buildServerInfoStatusPayload.call(stub, { session });
}

// A rebuild of server_info once dropped this override, so a Mac App Store host
// offered installs, plugins and store publishing that its handlers then refuse.
test("a Mac App Store host does not advertise what its edition refuses", () => {
  const features =
    serverInfo(
      createServerInfoSessionStub({
        isDeveloperSession: false,
        supports: () => true,
        getPermissions: () => ["daemon.manage"],
        allowsPermission: (permission: string) => permission === "daemon.manage",
      }),
    ).features ?? {};
  for (const flag of [
    "providerInstallation",
    "providerInstallConsent",
    "providerCliAccounts",
    "providerClaudeAccounts",
    "connectedCliAgents",
    "cliToolDiscovery",
    "pluginManagement",
    "pluginGitManagement",
    "pluginSourceInstallation",
    "pluginAddonDownload",
    "pluginSourceUpdates",
    "nativeProjectSetup",
    "storePublish",
    "storePublishActions",
    "storePublishWeb",
  ] as const) {
    expect(features[flag], flag).toBe(false);
  }
  expect(features.providerNativeAccounts).toEqual([]);
  // Unrelated capabilities stay advertised.
  expect(features.connectedHosts).toBe(true);
});
