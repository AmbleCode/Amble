import { afterEach, expect, test, vi } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { DaemonPasswordStore } from "./auth/daemon-password-store.js";

interface FeatureStub {
  connectedBuild?: unknown;
  nativeDevelopment?: { supportsArtifactExport: boolean };
  nativePreview?: {
    supportsWatchos?: boolean;
    supportsWearos?: boolean;
    supportsBuildDiagnostics?: boolean;
    supportsLiveUpdates?: boolean;
    supportsRuntimeConsole?: boolean;
    supportsBuildTimeline?: boolean;
    supportsFlutter?: boolean;
  };
  previewRtc?: unknown;
  omniRouteRuntime?: unknown;
  pluginRuntime?: { routeLegacyMessage: (type: string) => { kind: string } };
  daemonConfigStore?: { get: () => unknown };
  passwordStore?: DaemonPasswordStore;
  frameCodecs?: readonly never[];
  sharedQueueStaging: { available: boolean; imagesAvailable: boolean };
  providerSnapshotManager: { supportsConfigRequiredProvider: (provider: string) => boolean };
  buildServerInfoStatusPayload(connection: unknown): {
    features: {
      previewRendered?: boolean;
      previewAuthentication?: boolean;
      previewRenderedVideo?: boolean;
      previewRtcRelay?: boolean;
      previewRtcLan?: boolean;
      nativePreviewFrames?: boolean;
      nativeProjectSetup?: boolean;
      nativePreviewTabs?: boolean;
      nativeBuildDiagnostics?: boolean;
      nativePreviewLiveUpdates?: boolean;
      connectedBuild?: boolean;
      connectedBuildLiveSync?: boolean;
      nativeRuntimeConsole?: boolean;
      nativeBuildTimeline?: boolean;
      nativeFlutter?: boolean;
      nativeBuildReadiness?: boolean;
      nativeArtifactExport?: boolean;
      nativeWatchPreview?: boolean;
      nativeWearPreview?: boolean;
      omniRouteBundled?: boolean;
      omniRouteRuntime?: unknown;
      omniRouteRuntimeInstall?: boolean;
      omniRouteRuntimeControl?: boolean;
      peerCoordination?: boolean;
    };
  };
}

function featureServer() {
  const server = Object.create(VoiceAssistantWebSocketServer.prototype) as FeatureStub;
  server.daemonConfigStore = { get: () => ({}) };
  server.passwordStore = new DaemonPasswordStore();
  server.frameCodecs = [];
  server.sharedQueueStaging = { available: false, imagesAvailable: false };
  server.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
  return server;
}

const session = {
  getHostSourceId: () => "host",
  getPermissions: () => [],
  allowsPermission: () => false,
  allowsBotPages: () => false,
  allowsBotCapability: () => false,
  supports: () => false,
  allowsScheduleRunCancellation: () => false,
  allowsCloudCheckpoints: () => false,
  allowsWorkspaceManagement: () => false,
  allowsWorkspaceBoard: () => false,
  allowsConnectedBuild: () => false,
  allowsNativeDevelopment: () => false,
  // Structural base: server_info also probes these capabilities; all denied here.
  allowsAppAction: () => false,
  allowsCloudCheckpointSafeReturn: () => false,
  allowsCloudProjectSync: () => false,
  allowsHarnessExperiments: () => false,
  allowsAmbleRouting: () => false,
  allowsOwnerAccountTransfer: () => false,
  allowsPairedDeviceManagement: () => false,
  allowsProviderInstallation: () => false,
  allowsSidebarSync: () => false,
  allowsSidebarSyncLists: () => false,
};

afterEach(() => vi.unstubAllEnvs());

// Not carried: "new native development capabilities require actual owners and matching
// development/publish authority". connectedBuildLiveSync, nativeBuildReadiness, nativeArtifactExport,
// nativeRuntimeConsole, nativeBuildTimeline and nativeFlutter are advertised only by the native
// development host, which is not composed into this server. They stay
// unadvertised until it is (never claim a capability the host cannot serve).

function features(rendered: object | undefined, relay = false) {
  const server = Object.create(VoiceAssistantWebSocketServer.prototype) as FeatureStub;
  server.previewRtc = {
    sessions: { hasEngine: () => relay },
    available: () => false,
    relayAllowed: () => relay,
    relayConfigured: () => relay,
    ...(rendered ? { rendered } : {}),
  };
  server.daemonConfigStore = { get: () => ({}) };
  server.passwordStore = new DaemonPasswordStore();
  server.frameCodecs = [];
  server.sharedQueueStaging = { available: false, imagesAvailable: false };
  server.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
  return server.buildServerInfoStatusPayload({ session }).features;
}

test.each([false, true])(
  "connected build advertises only with its composed service and authority: %s",
  (authorized) => {
    const server = featureServer();
    const actor = { ...session, allowsConnectedBuild: () => authorized };
    expect(
      server.buildServerInfoStatusPayload({ session: actor }).features.connectedBuild,
    ).toBeUndefined();
    server.connectedBuild = {};
    expect(server.buildServerInfoStatusPayload({ session: actor }).features.connectedBuild).toBe(
      authorized ? true : undefined,
    );
  },
);

test("advertises rendered Studio preview only when its host route is composed", () => {
  expect(features({}).previewRendered).toBe(true);
  expect(features(undefined).previewRendered).toBeUndefined();
});
test("auth capability advertises only composed ownership without changing legacy responses", () => {
  const server = featureServer();
  const existing = {
    sessions: { hasEngine: () => false },
    available: () => false,
    relayAllowed: () => false,
    relayConfigured: () => false,
  };
  server.previewRtc = { ...existing, authenticationAvailable: () => true };
  expect(server.buildServerInfoStatusPayload({ session }).features.previewAuthentication).toBe(
    true,
  );
  server.previewRtc = { ...existing, authenticationAvailable: () => false };
  expect(
    server.buildServerInfoStatusPayload({ session }).features.previewAuthentication,
  ).toBeUndefined();
});

test("advertises rendered video when the paid RTC route works without LAN", () => {
  expect(features({}, true)).toMatchObject({
    previewRtcRelay: true,
    previewRenderedVideo: true,
  });
  expect(features(undefined, true).previewRenderedVideo).toBeUndefined();
});

const rtcCases = Array.from({ length: 32 }, (_, mask) => ({
  engine: Boolean(mask & 1),
  lan: Boolean(mask & 2),
  allowed: Boolean(mask & 4),
  configured: Boolean(mask & 8),
  rendered: Boolean(mask & 16),
}));

test.each(rtcCases)(
  "retains exact RTC gates: engine=$engine LAN=$lan allowed=$allowed configured=$configured rendered=$rendered",
  ({ engine, lan, allowed, configured, rendered }) => {
    const server = featureServer();
    server.previewRtc = {
      sessions: { hasEngine: () => engine },
      available: () => lan,
      relayAllowed: () => allowed,
      relayConfigured: () => configured,
      ...(rendered ? { rendered: {} } : {}),
    };
    const result = server.buildServerInfoStatusPayload({ session }).features;
    expect(result.previewRtcLan).toBe(engine && lan ? true : undefined);
    expect(result.previewRtcRelay).toBe(engine && allowed && configured ? true : undefined);
    expect(result.previewRendered).toBe(rendered ? true : undefined);
    expect(result.previewRenderedVideo).toBe(
      rendered && engine && (lan || (allowed && configured)) ? true : undefined,
    );
  },
);

test("omits optional RTC services while retaining existing native compatibility hints", () => {
  const result = featureServer().buildServerInfoStatusPayload({ session }).features;
  expect(result.previewRtcLan).toBeUndefined();
  expect(result.previewRtcRelay).toBeUndefined();
  expect(result.previewRendered).toBeUndefined();
  expect(result.previewRenderedVideo).toBeUndefined();
  expect(result).toMatchObject({
    nativePreviewFrames: true,
    nativeProjectSetup: true,
    nativePreviewTabs: true,
  });
});

test("advertises watch preview only when the composed native driver enables it", () => {
  const server = featureServer();
  vi.stubEnv("LYRE_NATIVE_WATCH_PREVIEW", "1");
  expect(
    server.buildServerInfoStatusPayload({ session }).features.nativeWatchPreview,
  ).toBeUndefined();
  server.nativePreview = { supportsWatchos: false };
  expect(
    server.buildServerInfoStatusPayload({ session }).features.nativeWatchPreview,
  ).toBeUndefined();
  server.nativePreview = { supportsWatchos: true };
  expect(server.buildServerInfoStatusPayload({ session }).features.nativeWatchPreview).toBe(true);
});

test("advertises native build extensions only with their composed implementation", () => {
  const server = featureServer();
  let result = server.buildServerInfoStatusPayload({ session }).features;
  expect(result.nativeBuildDiagnostics).toBeUndefined();
  expect(result.nativePreviewLiveUpdates).toBeUndefined();
  server.nativePreview = { supportsBuildDiagnostics: true };
  result = server.buildServerInfoStatusPayload({ session }).features;
  expect(result.nativeBuildDiagnostics).toBe(true);
  expect(result.nativePreviewLiveUpdates).toBeUndefined();
  server.nativePreview = { supportsBuildDiagnostics: true, supportsLiveUpdates: true };
  result = server.buildServerInfoStatusPayload({ session }).features;
  expect(result.nativeBuildDiagnostics).toBe(true);
  expect(result.nativePreviewLiveUpdates).toBe(true);
});

// Not carried: "legacy management is advertised only by the plugin delegate".
// That management moved out of the host.

test("advertises Wear preview only from its composed driver, independently of Apple", () => {
  const server = featureServer();
  expect(
    server.buildServerInfoStatusPayload({ session }).features.nativeWearPreview,
  ).toBeUndefined();
  server.nativePreview = { supportsWatchos: true, supportsWearos: false };
  expect(
    server.buildServerInfoStatusPayload({ session }).features.nativeWearPreview,
  ).toBeUndefined();
  server.nativePreview = { supportsWatchos: false, supportsWearos: true };
  const wearFeatures = server.buildServerInfoStatusPayload({ session }).features;
  expect(wearFeatures.nativeWearPreview).toBe(true);
  expect(wearFeatures.nativeWatchPreview).toBeUndefined();
});

test.each([false, true])("retains persisted peer coordination opt-in: %s", (enabled) => {
  vi.stubEnv("LYRE_PEER_COORDINATION", "0");
  vi.stubEnv("PASEO_PEER_COORDINATION", "0");
  const server = featureServer();
  server.daemonConfigStore = { get: () => ({ features: { peerCoordination: enabled } }) };
  server.passwordStore = new DaemonPasswordStore();
  server.frameCodecs = [];
  expect(server.buildServerInfoStatusPayload({ session }).features.peerCoordination).toBe(
    enabled ? true : undefined,
  );
});
