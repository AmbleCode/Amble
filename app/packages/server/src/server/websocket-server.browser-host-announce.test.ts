import { expect, test } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { createServerInfoSessionStub } from "./test-utils/server-info-session.js";

interface Published {
  type: string;
  payload: { features?: Record<string, boolean | undefined> };
}

function connection(allows: (feature: string) => boolean) {
  const published: Published[] = [];
  const session = createServerInfoSessionStub({
    isDeveloperSession: false,
    getPermissions: () => [],
    allowsPermission: () => false,
    allowsSongCapability: allows,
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
  host.serverCapabilities = {};
  host.sharedQueueStaging = { available: false, imagesAvailable: false };
  host.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
  host.lastBroadcastServerInfo = new WeakMap();
  host.sessions = new Map(entries.map((entry, index) => [index, entry]));
  return host as unknown as { broadcastCapabilitiesUpdate(): void };
}

// The host advertises the live screen only while a browser host is registered. A window that
// registers after hello must therefore trigger a fresh server_info, and leaving must retract it.
test("a registration after hello broadcasts songLiveBrowser true, leaving broadcasts false", () => {
  let registered = false;
  const owner = connection((feature) => feature === "liveBrowserChannel" && registered);
  const viewer = connection(() => false); // a peer without the capability
  const host = server([owner.entry, viewer.entry]);

  host.broadcastCapabilitiesUpdate(); // hello time: no browser host yet
  expect(owner.published.at(-1)?.payload.features?.songLiveBrowser).toBe(false);

  registered = true;
  host.broadcastCapabilitiesUpdate();
  expect(owner.published.at(-1)?.payload.features?.songLiveBrowser).toBe(true);

  registered = false;
  host.broadcastCapabilitiesUpdate();
  expect(owner.published.at(-1)?.payload.features?.songLiveBrowser).toBe(false);

  // The peer never gained the capability, and unchanged content is not re-sent.
  expect(viewer.published).toHaveLength(1);
  for (const message of viewer.published)
    expect(message.payload.features?.songLiveBrowser).toBe(false);
});

test("an unchanged capability is not re-sent", () => {
  const owner = connection(() => false);
  const host = server([owner.entry]);
  host.broadcastCapabilitiesUpdate();
  host.broadcastCapabilitiesUpdate();
  host.broadcastCapabilitiesUpdate();
  expect(owner.published).toHaveLength(1);
});
