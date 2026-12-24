import { expect, test } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { DaemonPasswordStore } from "./auth/daemon-password-store.js";
import type { ServerInfoStatusPayload } from "./websocket-server.js";
import {
  createServerInfoConnectionStub,
  createServerInfoSessionStub,
} from "./test-utils/server-info-session.js";

const lanOffer = {
  kind: "amble-owner-lan-v1" as const,
  serverId: "server-test",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  endpoint: { address: "192.168.1.44", port: 6792 },
};

function serverInfo(): ServerInfoStatusPayload {
  const stub = Object.create(VoiceAssistantWebSocketServer.prototype) as Record<string, unknown>;
  stub.serverId = "server-test";
  stub.daemonVersion = "0.0.0-test";
  stub.daemonConfigStore = { get: () => ({}) };
  stub.passwordStore = new DaemonPasswordStore();
  stub.frameCodecs = [];
  stub.serverCapabilities = {};
  stub.sharedQueueStaging = { available: true, imagesAvailable: false };
  stub.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
  stub.authenticatedRoutes = () => ({ authenticatedLanOffer: lanOffer });
  return (
    VoiceAssistantWebSocketServer.prototype as unknown as {
      buildServerInfoStatusPayload(connection: unknown): ServerInfoStatusPayload;
    }
  ).buildServerInfoStatusPayload.call(
    stub,
    createServerInfoConnectionStub({
      supports: () => true,
      getPermissions: () => ["daemon.manage"],
      allowsPermission: (permission: string) => permission === "daemon.manage",
    }),
  );
}

// The Developer access level is not part of Amble, so the owner-versus-developer
// parameterization is reduced to the Owner session.
test("authenticated server_info advertises the pinned LAN route to the Owner session", () => {
  expect(serverInfo().authenticatedLanOffer).toEqual(lanOffer);
});

test.each([
  ["owner", ["daemon.manage"], true],
  ["paired writer", ["workspace.read", "workspace.write"], true],
  ["app-only viewer", ["workspace.read"], false],
])(
  "server_info reports quarantined store counts only to managing sessions (%s)",
  (_name, permissions, shown) => {
    const stub = Object.create(VoiceAssistantWebSocketServer.prototype) as Record<string, unknown>;
    stub.serverId = "server-test";
    stub.daemonVersion = "0.0.0-test";
    stub.daemonConfigStore = { get: () => ({}) };
    stub.passwordStore = new DaemonPasswordStore();
    stub.frameCodecs = [];
    stub.serverCapabilities = {};
    stub.sharedQueueStaging = { available: true, imagesAvailable: false };
    stub.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
    let counts = { agents: 22, schedules: 1, managedProcesses: 0 };
    stub.storageDiagnostics = () => counts;
    const build = (session: unknown) =>
      (
        VoiceAssistantWebSocketServer.prototype as unknown as {
          buildServerInfoStatusPayload(connection: unknown): ServerInfoStatusPayload;
        }
      ).buildServerInfoStatusPayload.call(stub, { session });
    const session = createServerInfoSessionStub({
      supports: () => true,
      getPermissions: () => permissions as never,
      allowsPermission: (permission: string) => permissions.includes(permission),
    });
    expect(build(session).storage).toEqual(
      shown ? { quarantinedRecords: { agents: 22, schedules: 1, managedProcesses: 0 } } : undefined,
    );
    counts = { agents: 0, schedules: 0, managedProcesses: 0 };
    expect(build(session).storage).toBeUndefined();
  },
);

test.each([
  ["owner", ["daemon.manage"], true],
  ["paired writer", ["workspace.read", "workspace.write"], true],
  ["app-only viewer", ["workspace.read"], false],
])(
  "server_info reports a recovered database only to managing sessions (%s)",
  (_name, permissions, shown) => {
    const recoveredDatabase = {
      recoveredAt: "2026-12-06T10:00:00.000Z",
      quarantinedTo: "/home/person/.amble/paseo.db.corrupt-x",
      readable: true,
      restored: 3,
      unreadable: 0,
      tables: [{ name: "agent_message_queue", restored: 3, unreadable: 0 }],
    };
    const make = (notice: typeof recoveredDatabase | undefined) => {
      const stub = Object.create(VoiceAssistantWebSocketServer.prototype) as Record<
        string,
        unknown
      >;
      stub.serverId = "server-test";
      stub.daemonVersion = "0.0.0-test";
      stub.daemonConfigStore = { get: () => ({}) };
      stub.passwordStore = new DaemonPasswordStore();
      stub.frameCodecs = [];
      stub.serverCapabilities = {};
      stub.sharedQueueStaging = { available: true, imagesAvailable: false };
      stub.providerSnapshotManager = { supportsConfigRequiredProvider: () => false };
      stub.recoveredDatabase = notice;
      return (
        VoiceAssistantWebSocketServer.prototype as unknown as {
          buildServerInfoStatusPayload(connection: unknown): ServerInfoStatusPayload;
        }
      ).buildServerInfoStatusPayload.call(
        stub,
        createServerInfoConnectionStub({
          supports: () => true,
          getPermissions: () => permissions as never,
          allowsPermission: (permission: string) => permissions.includes(permission),
        }),
      );
    };
    expect(make(recoveredDatabase).recoveredDatabase).toEqual(
      shown ? recoveredDatabase : undefined,
    );
    // A host that never recovered reports nothing, whoever asks.
    expect(make(undefined).recoveredDatabase).toBeUndefined();
  },
);
