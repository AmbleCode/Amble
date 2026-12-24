import { beforeEach, expect, test, vi } from "vitest";
import { DirectPairingRequestFailure } from "@amble/client/internal/owner-nearby";
import { registerRemoteOwnerIpc } from "./index.js";

interface Event {
  sender: { getType(): string; mainFrame: object };
  senderFrame: object;
}
const fixture = vi.hoisted(() => ({
  handlers: new Map<string, (event: Event, input?: unknown) => unknown>(),
  local: vi.fn(),
  verify: vi.fn(),
  notify: vi.fn(),
  direct: vi.fn(),
  warn: vi.fn(),
  save: vi.fn(),
  request: vi.fn(),
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
}));
vi.mock("electron", () => ({
  ipcMain: {
    handle: (name: string, handler: (event: Event, input?: unknown) => unknown) =>
      fixture.handlers.set(name, handler),
  },
}));
vi.mock("electron-log/main", () => ({ default: { warn: fixture.warn } }));
vi.mock("@amble/client/internal/owner-nearby", async (original) => ({
  ...(await original<typeof import("@amble/client/internal/owner-nearby")>()),
  verifyNearbyOwner: fixture.verify,
  requestNearbyOwner: fixture.notify,
  requestDirectOwner: fixture.direct,
}));
vi.mock("../../../daemon/local-owner-http.js", () => ({ requestLocalOwner: fixture.local }));
vi.mock("./owner-channel.js", () => ({ ownerRequest: fixture.request }));
vi.mock("./store.js", () => ({
  ownerConnections: vi.fn(),
  saveOwner: fixture.save,
  requireOwnerStorage: vi.fn(),
  OwnerEnrollmentSchema: { parse: vi.fn() },
}));
vi.mock("./lan-discovery.js", () => ({
  discoverNearbyHosts: vi.fn(),
  stopNearbyDiscovery: vi.fn(),
  subscribeNearbyHosts: fixture.subscribe,
  startNearbyBrowser: vi.fn(),
  closeNearbyBrowser: vi.fn(),
}));
vi.mock("./direct-notifications.js", () => ({ startDirectPairingNotifications: vi.fn() }));
vi.mock("./transport.js", () => ({ createOwnerRelaySocket: vi.fn() }));
vi.mock("./preview-connection.js", () => ({ remotePreviewConnection: vi.fn() }));

beforeEach(() => {
  fixture.handlers.clear();
  vi.clearAllMocks();
});
function event(type = "window", child = false): Event {
  const mainFrame = {};
  return { sender: { getType: () => type, mainFrame }, senderFrame: child ? {} : mainFrame };
}
test.each([
  "prepareNearby",
  "verifyNearby",
  "nearbyState",
  "requestNearby",
  "requestDirect",
  "sendWake",
  "setWake",
  "lockedHost",
  "startDiscovery",
])("%s rejects untrusted surfaces before dispatch", (name) => {
  const trusted = vi.fn(() => true);
  registerRemoteOwnerIpc(trusted);
  const handler = fixture.handlers.get(`amble:remote-owner:${name}`)!;
  expect(() => handler(event("webview"), {})).toThrow("OWNER_LOCAL_APPROVAL_REQUIRED");
  expect(() => handler(event("window", true), {})).toThrow("OWNER_LOCAL_APPROVAL_REQUIRED");
  trusted.mockReturnValue(false);
  expect(() => handler(event(), {})).toThrow("OWNER_LOCAL_APPROVAL_REQUIRED");
  expect(fixture.local).not.toHaveBeenCalled();
  expect(fixture.verify).not.toHaveBeenCalled();
  expect(fixture.notify).not.toHaveBeenCalled();
  expect(fixture.direct).not.toHaveBeenCalled();
  expect(fixture.subscribe).not.toHaveBeenCalled();
});

test("lockedHost uses the host-local owner route for read and write", async () => {
  fixture.local.mockResolvedValue({ enabled: false, locked: false, observedAt: null });
  registerRemoteOwnerIpc(() => true);
  const handler = fixture.handlers.get("amble:remote-owner:lockedHost")!;
  await handler(event(), undefined);
  await handler(event(), { enabled: true });
  await handler(event(), { desktopEnabled: true });
  expect(fixture.local).toHaveBeenNthCalledWith(1, "locked-host", "/");
  expect(fixture.local).toHaveBeenNthCalledWith(2, "locked-host", "/", { enabled: true });
  expect(fixture.local).toHaveBeenNthCalledWith(3, "locked-host", "/", { desktopEnabled: true });
});

test("lockedHost rejects malformed writes before dispatch", () => {
  registerRemoteOwnerIpc(() => true);
  const handler = fixture.handlers.get("amble:remote-owner:lockedHost")!;
  expect(() => handler(event(), { enabled: "yes" })).toThrow("LOCKED_HOST_REQUEST_INVALID");
  expect(() => handler(event(), { desktopEnabled: "yes" })).toThrow("LOCKED_HOST_REQUEST_INVALID");
  expect(() => handler(event(), { desktopEnabled: true, enabled: true })).toThrow(
    "LOCKED_HOST_REQUEST_INVALID",
  );
  expect(() => handler(event(), { enabled: true, extra: true })).toThrow(
    "LOCKED_HOST_REQUEST_INVALID",
  );
  expect(fixture.local).not.toHaveBeenCalled();
});
test("trusted wake setting delegates to the host-local owner route", async () => {
  registerRemoteOwnerIpc(() => true);
  fixture.local.mockResolvedValue({ ok: true });
  await expect(
    fixture.handlers.get("amble:remote-owner:setWake")!(event(), {
      principalId: "owner-1",
      enabled: true,
    }),
  ).resolves.toEqual({ ok: true });
  expect(fixture.local).toHaveBeenCalledExactlyOnceWith("remote-access", "/wake", {
    principalId: "owner-1",
    enabled: true,
  });
});

test("trusted code preparation uses only the existing local-owner channel", async () => {
  registerRemoteOwnerIpc(() => true);
  fixture.local.mockResolvedValue({ code: "123456" });
  await expect(fixture.handlers.get("amble:remote-owner:prepareNearby")!(event())).resolves.toEqual(
    {
      code: "123456",
    },
  );
  expect(fixture.local).toHaveBeenCalledExactlyOnceWith("remote-access", "/nearby-code", {});
  expect(fixture.verify).not.toHaveBeenCalled();
  expect(fixture.request).not.toHaveBeenCalled();
});
test("trusted verification delegates to the shared exchange without enrollment or storage", async () => {
  registerRemoteOwnerIpc(() => true);
  const input = { baseUrl: "http://192.168.1.2:6792", code: "123456" };
  fixture.verify.mockResolvedValue({ verified: true });
  await expect(
    fixture.handlers.get("amble:remote-owner:verifyNearby")!(event(), input),
  ).resolves.toEqual({ verified: true });
  expect(fixture.verify).toHaveBeenCalledExactlyOnceWith(input);
  expect(fixture.local).not.toHaveBeenCalled();
  expect(fixture.request).not.toHaveBeenCalled();
  expect(fixture.save).not.toHaveBeenCalled();
});

test("desktop notification supplies local device metadata and rejects renderer identity claims", async () => {
  registerRemoteOwnerIpc(() => true);
  const notify = fixture.handlers.get("amble:remote-owner:requestNearby")!;
  await notify(event(), { baseUrl: "http://192.168.1.2:6792" });
  expect(fixture.notify).toHaveBeenCalledExactlyOnceWith({
    baseUrl: "http://192.168.1.2:6792",
    client: {
      name: expect.any(String),
      platform: expect.stringMatching(/^(macos|windows|linux|unknown)$/),
    },
  });
  expect(() =>
    notify(event(), {
      baseUrl: "http://192.168.1.2:6792",
      client: { name: "Trusted phone", platform: "ios" },
    }),
  ).toThrow();
  expect(fixture.notify).toHaveBeenCalledTimes(1);
  expect(fixture.save).not.toHaveBeenCalled();
});

test("direct code notification runs through trusted main networking without issuing local codes", async () => {
  registerRemoteOwnerIpc(() => true);
  const input = { baseUrl: "http://192.168.1.2:6792" };
  await fixture.handlers.get("amble:remote-owner:requestDirect")!(event(), input);
  expect(fixture.direct).toHaveBeenCalledExactlyOnceWith(input);
  expect(fixture.local).not.toHaveBeenCalled();
  expect(fixture.save).not.toHaveBeenCalled();
});

test("direct request logs only bounded failure stage and HTTP status", async () => {
  registerRemoteOwnerIpc(() => true);
  const input = { baseUrl: "http://192.168.1.2:6792/?secret=private" };
  const failure = new DirectPairingRequestFailure(
    "http_status",
    404,
    new Error("private response and endpoint"),
  );
  fixture.direct.mockRejectedValueOnce(failure);
  await expect(
    fixture.handlers.get("amble:remote-owner:requestDirect")!(event(), input),
  ).rejects.toBe(failure);
  expect(fixture.warn).toHaveBeenCalledExactlyOnceWith("Direct pairing request failed", {
    stage: "http_status",
    status: 404,
  });
  expect(JSON.stringify(fixture.warn.mock.calls)).not.toMatch(/secret|private|192\.168/);
});

test("startDiscovery streams parsed hosts to the trusted window and unsubscribes on stop", () => {
  registerRemoteOwnerIpc(() => true);
  let emit: ((hosts: unknown[]) => void) | undefined;
  fixture.subscribe.mockImplementation((listener: (hosts: unknown[]) => void) => {
    emit = listener;
    return fixture.unsubscribe;
  });
  const updates: Array<[string, unknown]> = [];
  const mainFrame = {};
  const sender = {
    id: 7,
    getType: () => "window",
    mainFrame,
    isDestroyed: () => false,
    send: (channel: string, payload: unknown) => updates.push([channel, payload]),
    once: vi.fn(),
  };
  const trusted = { sender, senderFrame: mainFrame } as unknown as Event;
  fixture.handlers.get("amble:remote-owner:startDiscovery")!(trusted);
  emit?.([{ address: "192.168.1.9", port: 6792 }]);
  expect(updates).toEqual([
    ["amble:remote-owner:discoveryUpdate", [{ address: "192.168.1.9", port: 6792 }]],
  ]);
  fixture.handlers.get("amble:remote-owner:stopDiscovery")!(trusted);
  expect(fixture.unsubscribe).toHaveBeenCalledTimes(1);
});
