import { expect, test } from "vitest";
import { createNativeSimulatorChannel, type NativeSimulatorTransport } from "./index.js";

function fixture(includeIdleSettings = true) {
  const sent: Record<string, unknown>[] = [];
  const listeners = new Set<(data: string | ArrayBuffer) => void>();
  const closers = new Set<(code: number) => void>();
  const binding = {
    projectId: "project",
    workspaceId: "workspace",
    targetId: "target",
    deviceId: "device",
    sessionId: "session",
    grantId: "grant",
    generation: 1,
    grant: "view" as const,
  };
  let settings = { localMinutes: 120, relayMinutes: 30 };
  let wrongSession = false;
  let closed = false;
  const transport: NativeSimulatorTransport = {
    async send(raw) {
      const request = JSON.parse(raw as string) as Record<string, unknown>;
      sent.push(request);
      queueMicrotask(() => {
        const response =
          request.type === "amble.native.open"
            ? {
                type: "amble.native.opened",
                version: 4,
                frameChunkRecordBytes: 512 * 1024,
                binding,
                viewport: { width: 100, height: 100 },
                ...(request.includeIdleSettings ? { idleSettings: settings } : {}),
              }
            : {
                ...request,
                sessionId: wrongSession ? "other" : binding.sessionId,
                idleSettings: settings,
              };
        for (const listener of listeners) listener(JSON.stringify(response));
      });
    },
    message(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    closed(listener) {
      closers.add(listener);
      return () => {
        closers.delete(listener);
      };
    },
    close() {
      if (closed) return;
      closed = true;
      for (const listener of closers) listener(4003);
    },
  };
  const open = () =>
    createNativeSimulatorChannel({
      offer: {
        serverId: "host",
        daemonPublicKeyB64: "key",
        relayEndpoint: "test.invalid",
        relayUseTls: true,
      },
      credential: "credential",
      target: { workspaceId: "workspace", scriptName: "app" },
      targetId: "target",
      grant: "view",
      expectedProjectId: "project",
      frameFlow: "v4",
      includeIdleSettings,
      openChannel: async () => transport,
    });
  return {
    open,
    sent,
    setSettings: (next: typeof settings) => {
      settings = next;
    },
    wrongSession: () => {
      wrongSession = true;
    },
    closed: () => closed,
  };
}

test("advertised native policy is live, session-bound and never sends input or Keep running", async () => {
  const f = fixture();
  const channel = await f.open();
  expect(channel.idleSettings).toEqual({ localMinutes: 120, relayMinutes: 30 });
  f.setSettings({ localMinutes: 0, relayMinutes: 300 });
  expect(await channel.idleStatus!()).toMatchObject({
    idleSettings: { localMinutes: 0, relayMinutes: 300 },
  });
  expect(channel.idleSettings).toEqual({ localMinutes: 0, relayMinutes: 300 });
  expect(f.sent.map((request) => request.type)).toEqual([
    "amble.native.open",
    "amble.native.idle-status",
  ]);
  f.wrongSession();
  await expect(channel.idleStatus!()).rejects.toThrow("NATIVE_SESSION_STALE");
  expect(f.closed()).toBe(true);
});

test("legacy v4 viewers omit the opt-in and never gain an unadvertised metadata operation", async () => {
  const f = fixture(false);
  const channel = await f.open();
  expect(f.sent[0]).not.toHaveProperty("includeIdleSettings");
  expect(channel.idleSettings).toBeUndefined();
  expect(channel.idleStatus).toBeUndefined();
  channel.close();
});
