import { expect, test } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { DaemonPasswordStore } from "./auth/daemon-password-store.js";
import { createServerInfoSessionStub } from "./test-utils/server-info-session.js";

interface Published {
  type: string;
  payload: { features?: Record<string, boolean | undefined> };
}

function connection(allows: (feature: string) => boolean) {
  const published: Published[] = [];
  const session = createServerInfoSessionStub({
    isDeveloperSession: false,
    supports: () => true,
    getPermissions: () => [],
    allowsPermission: () => false,
    allowsBotCapability: allows,
    wantsSourceEvent: () => true,
    publish: (message: Published) => published.push(message),
  });
  return { published, entry: { session, sockets: new Set([{}]) } };
}

function server(entries: { session: unknown; sockets: Set<unknown> }[]) {
  const host = Object.create(VoiceAssistantWebSocketServer.prototype) as Record<string, unknown>;
  host.serverId = "server-test";
  host.daemonVersion = "0.0.0-test";
  host.daemonConfigStore = { get: () => ({}) };
  host.passwordStore = new DaemonPasswordStore();
  host.frameCodecs = [];
  host.serverCapabilities = {};
  host.sharedQueueStaging = { available: false, imagesAvailable: false };
  host.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
  host.lastBroadcastServerInfo = new WeakMap();
  host.sessions = new Map(entries.map((entry, index) => [index, entry]));
  return host as unknown as { broadcastCapabilitiesUpdate(): void };
}

// The host advertises the live screen only while a browser host is registered. A window that
// registers after hello must therefore trigger a fresh server_info, and leaving must retract it.
test("a registration after hello broadcasts botLiveBrowser true, leaving broadcasts false", () => {
  let registered = false;
  const owner = connection((feature) => feature === "liveBrowserChannel" && registered);
  const viewer = connection(() => false); // a peer without the capability
  const host = server([owner.entry, viewer.entry]);

  host.broadcastCapabilitiesUpdate(); // hello time: no browser host yet
  expect(owner.published.at(-1)?.payload.features?.botLiveBrowser).toBe(false);

  registered = true;
  host.broadcastCapabilitiesUpdate();
  expect(owner.published.at(-1)?.payload.features?.botLiveBrowser).toBe(true);

  registered = false;
  host.broadcastCapabilitiesUpdate();
  expect(owner.published.at(-1)?.payload.features?.botLiveBrowser).toBe(false);

  // The peer never gained the capability, and unchanged content is not re-sent.
  expect(viewer.published).toHaveLength(1);
  for (const message of viewer.published)
    expect(message.payload.features?.botLiveBrowser).toBe(false);
});

test("an unchanged capability is not re-sent", () => {
  const owner = connection(() => false);
  const host = server([owner.entry]);
  host.broadcastCapabilitiesUpdate();
  host.broadcastCapabilitiesUpdate();
  host.broadcastCapabilitiesUpdate();
  expect(owner.published).toHaveLength(1);
});

// A client's probe connection shares its session. Its hello reply reaches only the probe, so it must
// not make the next broadcast look like a repeat and leave the main connection stale.
test("a second socket's hello does not swallow the broadcast the first socket still needs", () => {
  let registered = false;
  const owner = connection((feature) => feature === "liveBrowserChannel" && registered);
  const probe = {};
  const host = server([owner.entry]) as unknown as {
    broadcastCapabilitiesUpdate(): void;
    createServerInfoMessage(connection: unknown, ws: unknown): unknown;
    sessions: Map<unknown, unknown>;
  };
  host.broadcastCapabilitiesUpdate();
  registered = true;
  owner.entry.sockets.add(probe);
  host.sessions.set(probe, owner.entry);
  host.createServerInfoMessage(owner.entry, probe);
  host.broadcastCapabilitiesUpdate();
  expect(owner.published.at(-1)?.payload.features?.botLiveBrowser).toBe(true);
});
