import { expect, test } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { DaemonPasswordStore } from "./auth/daemon-password-store.js";
import type { ServerInfoStatusPayload } from "./websocket-server.js";
import { createServerInfoSessionStub } from "./test-utils/server-info-session.js";

function serverInfo(
  session: unknown,
  managerHost?: { support(): Record<string, unknown> },
): ServerInfoStatusPayload {
  const stub = Object.create(VoiceAssistantWebSocketServer.prototype) as Record<string, unknown>;
  stub.serverId = "server-test";
  stub.daemonVersion = "0.0.0-test";
  stub.daemonConfigStore = { get: () => ({}) };
  stub.passwordStore = new DaemonPasswordStore();
  stub.frameCodecs = [];
  stub.serverCapabilities = {};
  stub.sharedQueueStaging = { available: false, imagesAvailable: false };
  stub.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
  if (managerHost) stub.managerHost = managerHost;
  return (
    VoiceAssistantWebSocketServer.prototype as unknown as {
      buildServerInfoStatusPayload(connection: unknown): ServerInfoStatusPayload;
    }
  ).buildServerInfoStatusPayload.call(stub, { session });
}

const session = () =>
  createServerInfoSessionStub({
    isDeveloperSession: false,
    supports: () => true,
    getPermissions: () => ["daemon.manage"],
    allowsPermission: (permission: string) => permission === "daemon.manage",
  });

test("server_info advertises the capabilities the host serves", () => {
  const features = serverInfo(session()).features ?? {};
  for (const flag of [
    "backgroundProcesses",
    "skillCatalog",
    "providerKeyOrder",
    "providerKeySelection",
    "integrationsConnections",
    "multitaskDispatch",
    "multitaskModelSelection",
    "pluginAddons",
    "storePublishActions",
    "storePublishWeb",
    "storePublish",
    "storePublishStaticInspection",
    "storePublishDesktopOptions",
    "automaticSessionImport",
    "agentReasoningSummary",
    "sharedAgentProfilesCas",
  ] as const) {
    expect(features[flag], flag).toBe(true);
  }
});

test("server_info advertises the composed Manager host with its real readiness", () => {
  const support = {
    coordinatorSupported: true,
    backgroundSupported: true,
    remoteSupported: false,
    supportedProviders: ["codex"],
    reasons: [],
  };
  expect(serverInfo(session(), { support: () => support }).features?.manager).toEqual({
    version: 1,
    ...support,
  });
  // Without a Manager composition the optional capability stays absent, so clients do not
  // send Manager requests a host cannot serve.
  expect(serverInfo(session()).features?.manager).toBeUndefined();
});

test("storePublishWebConnections follows the publish and workspace gate and terminals", () => {
  const withPublish = (terminals: boolean, publish: boolean, write: boolean) => {
    const stub = createServerInfoSessionStub({
      isDeveloperSession: false,
      supports: () => true,
      getPermissions: () => [],
      allowsPermission: (p: string) => p === "workspace.read" || (write && p === "workspace.write"),
      allowsAppAction: (a: string) => publish && a === "publish",
    });
    const host = Object.create(VoiceAssistantWebSocketServer.prototype) as Record<string, unknown>;
    host.passwordStore = new DaemonPasswordStore();
    host.frameCodecs = [];
    host.serverId = "server-test";
    host.daemonVersion = "0.0.0-test";
    host.daemonConfigStore = { get: () => ({}) };
    host.serverCapabilities = {};
    host.sharedQueueStaging = { available: false, imagesAvailable: false };
    host.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
    host.terminalManager = terminals ? {} : null;
    return (
      VoiceAssistantWebSocketServer.prototype as unknown as {
        buildServerInfoStatusPayload(connection: unknown): ServerInfoStatusPayload;
      }
    ).buildServerInfoStatusPayload.call(host, { session: stub }).features
      ?.storePublishWebConnections;
  };
  expect(withPublish(true, true, true)).toBe(true);
  expect(withPublish(false, true, true)).toBe(false);
  expect(withPublish(true, false, true)).toBe(false);
  expect(withPublish(true, true, false)).toBe(false);
});

test("server_info does not advertise capabilities with no host handler", () => {
  const features = serverInfo(session()).features ?? {};
  for (const flag of ["appBuildProgress", "archiveDirtyWorktreeGuard"] as const) {
    expect(features[flag], flag).toBeUndefined();
  }
});

// A rebuild of server_info once dropped these Amble flags while their handlers stayed
// wired, so the app hid the features. scripts/check-amble-host-features.mjs guards the list.
test("server_info advertises the Amble capabilities a rebuild once dropped", () => {
  const features = serverInfo(session()).features ?? {};
  for (const flag of [
    "usageResets",
    "localModelSetup",
    "localModelCatalog",
    "localModelManaged",
    "localModelRecommendation",
    "providerConnectionSwitching",
    "containerManagement",
    "pluginAddonDownload",
    "projectSkillCatalog",
    "crossHostAgentSafeSend",
    "multitaskUnlimitedConcurrency",
    "notificationPreferences",
  ] as const) {
    expect(features[flag], flag).toBe(true);
  }
});

test("native development flags follow the composed native services", () => {
  const nativeSession = createServerInfoSessionStub({
    isDeveloperSession: false,
    supports: () => true,
    getPermissions: () => ["daemon.manage"],
    allowsPermission: (permission: string) => permission === "daemon.manage",
    allowsConnectedBuild: () => true,
    allowsNativeDevelopment: () => true,
  });
  const build = (composed: boolean) => {
    const host = Object.create(VoiceAssistantWebSocketServer.prototype) as Record<string, unknown>;
    host.passwordStore = new DaemonPasswordStore();
    host.frameCodecs = [];
    host.serverId = "server-test";
    host.daemonVersion = "0.0.0-test";
    host.daemonConfigStore = { get: () => ({}) };
    host.serverCapabilities = {};
    host.sharedQueueStaging = { available: false, imagesAvailable: false };
    host.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
    if (composed) {
      host.connectedBuild = {};
      host.nativeDevelopment = { supportsArtifactExport: true };
      host.nativePreview = {
        supportsRuntimeConsole: true,
        supportsBuildTimeline: true,
        supportsFlutter: true,
      };
    }
    return (
      VoiceAssistantWebSocketServer.prototype as unknown as {
        buildServerInfoStatusPayload(connection: unknown): ServerInfoStatusPayload;
      }
    ).buildServerInfoStatusPayload.call(host, { session: nativeSession }).features;
  };
  const flags = [
    "connectedBuildLiveSync",
    "nativeBuildReadiness",
    "nativeArtifactExport",
    "nativeRuntimeConsole",
    "nativeBuildTimeline",
    "nativeFlutter",
  ] as const;
  const composed = build(true) ?? {};
  for (const flag of flags) expect(composed[flag], flag).toBe(true);
  const bare = build(false) ?? {};
  for (const flag of flags) expect(bare[flag], flag).toBeUndefined();
});

test("workspace cleanup is advertised with workspace management", () => {
  const managed = createServerInfoSessionStub({
    isDeveloperSession: false,
    supports: () => true,
    getPermissions: () => ["daemon.manage"],
    allowsPermission: (permission: string) => permission === "daemon.manage",
    allowsWorkspaceManagement: () => true,
  });
  const host = Object.create(VoiceAssistantWebSocketServer.prototype) as Record<string, unknown>;
  host.passwordStore = new DaemonPasswordStore();
  host.frameCodecs = [];
  host.serverId = "server-test";
  host.daemonVersion = "0.0.0-test";
  host.daemonConfigStore = { get: () => ({}) };
  host.serverCapabilities = {};
  host.sharedQueueStaging = { available: false, imagesAvailable: false };
  host.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
  host.workspaceManagement = { board: { cardActivityAvailable: false } };
  const features = (
    VoiceAssistantWebSocketServer.prototype as unknown as {
      buildServerInfoStatusPayload(connection: unknown): ServerInfoStatusPayload;
    }
  ).buildServerInfoStatusPayload.call(host, { session: managed }).features;
  expect(features?.workspaceCleanup).toBe(true);
  expect(serverInfo(session()).features?.workspaceCleanup).toBeUndefined();
});

test("server_info advertises manager and managerPeer when their hosts are composed", () => {
  const support = {
    coordinatorSupported: true,
    backgroundSupported: true,
    remoteSupported: false,
    supportedProviders: ["codex"],
    reasons: [],
  };
  const host = Object.create(VoiceAssistantWebSocketServer.prototype) as Record<string, unknown>;
  host.passwordStore = new DaemonPasswordStore();
  host.frameCodecs = [];
  host.serverId = "server-test";
  host.daemonVersion = "0.0.0-test";
  host.daemonConfigStore = { get: () => ({}) };
  host.serverCapabilities = {};
  host.sharedQueueStaging = { available: false, imagesAvailable: false };
  host.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
  host.managerHost = { support: () => support };
  host.managerPeerHost = {};

  const composed = (
    VoiceAssistantWebSocketServer.prototype as unknown as {
      buildServerInfoStatusPayload(connection: unknown): ServerInfoStatusPayload;
    }
  ).buildServerInfoStatusPayload.call(host, { session: session() }).features;
  expect(composed?.manager).toEqual({ version: 1, ...support });
  expect(composed?.managerPeer).toEqual({ version: 1 });

  const bare = serverInfo(session()).features;
  expect(bare?.manager).toBeUndefined();
  expect(bare?.managerPeer).toBeUndefined();
});
