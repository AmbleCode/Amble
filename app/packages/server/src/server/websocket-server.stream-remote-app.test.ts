import { expect, test } from "vitest";
import { createMockStreamEngine } from "@getpaseo/protocol/remote-desktop.mock";
import { StreamControlPlane, StreamGrants } from "../features/remote-desktop/stream-relay/index.js";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { DaemonPasswordStore } from "./auth/daemon-password-store.js";
import { createServerInfoConnectionStub } from "./test-utils/server-info-session.js";

interface FeatureStub {
  streamControlPlane?: unknown;
  daemonConfigStore?: { get: () => unknown };
  passwordStore?: DaemonPasswordStore;
  frameCodecs?: readonly never[];
  sharedQueueStaging: { available: boolean; imagesAvailable: boolean };
  providerSnapshotManager: { supportsConfigRequiredProvider: (provider: string) => boolean };
  buildServerInfoStatusPayload(connection: unknown): {
    features: { streamRemoteApp?: boolean; projectToolDiscovery?: boolean };
  };
}

function payloadFor(streamControlPlane: unknown): {
  streamRemoteApp?: boolean;
  projectToolDiscovery?: boolean;
} {
  const server = Object.create(VoiceAssistantWebSocketServer.prototype) as FeatureStub;
  server.streamControlPlane = streamControlPlane;
  server.daemonConfigStore = { get: () => ({}) };
  server.passwordStore = new DaemonPasswordStore();
  server.frameCodecs = [];
  // The constructor assigns this; the prototype stub supplies the flags the
  // payload reads so the feature gate can be tested in isolation.
  server.sharedQueueStaging = { available: false, imagesAvailable: false };
  server.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
  return server.buildServerInfoStatusPayload(
    createServerInfoConnectionStub({
      isDeveloperSession: false,
      supports: () => true,
      getPermissions: () => [],
      allowsPermission: () => false,
    }),
  ).features;
}

function plane(): StreamControlPlane {
  return new StreamControlPlane({
    grants: new StreamGrants(),
    engine: createMockStreamEngine().host,
  });
}

test("advertises streamRemoteApp only while a control plane is mounted", () => {
  expect(payloadFor(plane()).streamRemoteApp).toBe(true);
  expect(payloadFor(undefined).streamRemoteApp).toBeUndefined();
  expect(payloadFor(null).streamRemoteApp).toBeUndefined();
});

test("project tool discovery requires a supported platform and contextual launch from the active engine", () => {
  expect(payloadFor(plane()).projectToolDiscovery).toBeUndefined();
  expect(payloadFor(null).projectToolDiscovery).toBeUndefined();
  const engine = createMockStreamEngine().host;
  engine.getCapabilities = () => ({ encoders: ["software"], appDocumentLaunch: true });
  const contextual = new StreamControlPlane({ grants: new StreamGrants(), engine });
  expect(payloadFor(contextual).projectToolDiscovery).toBe(
    process.platform === "win32" || process.platform === "darwin" ? true : undefined,
  );
  const originalPlatform = process.platform;
  Object.defineProperty(process, "platform", { value: "linux" });
  try {
    expect(payloadFor(contextual).projectToolDiscovery).toBeUndefined();
  } finally {
    Object.defineProperty(process, "platform", { value: originalPlatform });
  }
});
