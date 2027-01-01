import { afterEach, expect, test, vi } from "vitest";
import { getClientPreviewBridge } from "./platform";
import type { NativePreviewDiagnostic } from "@getpaseo/client/native-preview";

// Exercise ordinary platform/browser/owner/SDK/web factory composition. The
// shared encrypted transport is the existing unit fixture, not real E2EE.
vi.mock("./native-channel", () => import("./native-channel.web"));
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  getDesktopHost: () => null,
}));
const fixture = vi.hoisted(() => ({
  wrongBinding: false,
  deny: false,
  closes: 0,
  sockets: [] as Array<string[] | undefined>,
}));
vi.mock("@/utils/native-encrypted-relay", async (original) => {
  const actual = await original<typeof import("@/utils/native-encrypted-relay")>();
  return {
    ...actual,
    openPreviewChannel: async (
      offer: { direct: { address: string; port: number } },
      direct: (url: string) => unknown,
    ) => {
      direct(`ws://${offer.direct.address}:${offer.direct.port}/api/client-preview/direct`);
      const messages = new Set<(message: string) => void>();
      const closed = new Set<(code: number) => void>();
      return {
        selectedOffer: offer,
        send: async () => {
          queueMicrotask(() => {
            const response = fixture.deny
              ? { type: "lyre.preview.denied", code: "PAIRING_IDENTITY_REQUIRED" }
              : {
                  type: "lyre.native.opened",
                  version: 2,
                  binding: {
                    projectId: fixture.wrongBinding ? "other" : "project",
                    workspaceId: "workspace",
                    targetId: "target",
                    deviceId: "device",
                    sessionId: "session",
                    grantId: "grant",
                    generation: 1,
                    grant: "view",
                  },
                  viewport: { width: 100, height: 80 },
                };
            for (const callback of messages) callback(JSON.stringify(response));
          });
        },
        message: (callback: (value: string) => void) => {
          messages.add(callback);
          return () => messages.delete(callback);
        },
        closed: (callback: (code: number) => void) => {
          closed.add(callback);
          return () => closed.delete(callback);
        },
        close: () => {
          fixture.closes++;
          for (const callback of closed) callback(1000);
        },
      };
    },
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});
test("the FIRST ordinary bridge selection observes default native stages without HTTP fallback or authority replacement", async () => {
  const events: NativePreviewDiagnostic[] = [];
  const late = vi.fn();
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
  values.set(
    "amble.browser.tester-connections.v1",
    JSON.stringify([
      {
        connectionId: "device",
        credential: "private-credential",
        label: "Native app",
        offer: {
          version: 2,
          serverId: "host",
          daemonPublicKeyB64: "key",
          direct: { kind: "lan-e2ee-v1", address: "192.168.1.2", port: 6791 },
        },
        nativePreview: {
          target: { workspaceId: "workspace", scriptName: "native" },
          scope: { projectId: "project", targetId: "target", grant: "view" },
        },
      },
    ]),
  );
  const win = Object.assign(new EventTarget(), {
    location: { protocol: "http:", hostname: "localhost" },
    localStorage: storage,
  });
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  const fetch = vi.fn(async () => ({
    ok: false,
    json: async () => ({ code: "PREVIEW_ACCESS_DENIED" }),
  }));
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal(
    "WebSocket",
    class {
      readyState = 1;
      constructor(_url: string, protocols?: string[]) {
        fixture.sockets.push(protocols);
      }
    },
  );
  const bridge = getClientPreviewBridge((event) => events.push(event))!;
  expect(getClientPreviewBridge(late)).toBe(bridge);
  const input = { viewerId: "00000000-0000-4000-8000-000000000001", connectionId: "device" };
  await expect(bridge.simulatorOpen!(input)).resolves.toMatchObject({
    viewport: { width: 100, height: 80 },
  });
  expect(events).toEqual([
    { phase: "viewer-request-parse", outcome: "started" },
    { phase: "viewer-request-parse", outcome: "completed" },
    { phase: "scope-resolution", outcome: "started" },
    { phase: "scope-resolution", outcome: "completed" },
    { phase: "admission-parse", outcome: "started" },
    { phase: "admission-parse", outcome: "completed" },
    { phase: "transport-connect", outcome: "started" },
    { phase: "proof-create", outcome: "started" },
    { phase: "proof-create", outcome: "completed" },
    { phase: "transport-connect", outcome: "completed" },
    { phase: "native-open-response", outcome: "started" },
    { phase: "native-open-response", outcome: "completed" },
    { phase: "native-response", outcome: "completed", response: "native-opened" },
    { phase: "native-binding", outcome: "started" },
    { phase: "native-binding", outcome: "completed" },
  ]);
  expect(fixture.sockets[0]?.[0]).toMatch(/^paseo\.bearer\.np1\.device\./);
  expect(fetch).not.toHaveBeenCalled();
  expect(late).not.toHaveBeenCalled();
  await bridge.simulatorClose!({ viewerId: input.viewerId });
  expect(fixture.closes).toBe(1);
  fixture.wrongBinding = true;
  await expect(bridge.simulatorOpen!(input)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(events.at(-1)).toEqual({
    phase: "native-binding",
    outcome: "failed",
    code: "PREVIEW_ACCESS_DENIED",
  });
  expect(fixture.closes).toBe(4); // A refused video open is retried as v4, then v2.
  fixture.wrongBinding = false;
  fixture.deny = true;
  await expect(bridge.simulatorOpen!(input)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(events.at(-1)).toEqual({
    phase: "native-binding",
    outcome: "failed",
    code: "PREVIEW_ACCESS_DENIED",
  });
  expect(fetch).not.toHaveBeenCalled();
  expect(fixture.closes).toBe(7); // The video, v4 and v2 opens each own their failed channel.
  expect(events.filter((event) => event.response === "preview-denied")).toEqual([
    {
      phase: "native-response",
      outcome: "failed",
      response: "preview-denied",
      code: "PAIRING_IDENTITY_REQUIRED",
    },
    {
      phase: "native-response",
      outcome: "failed",
      response: "preview-denied",
      code: "PAIRING_IDENTITY_REQUIRED",
    },
    {
      phase: "native-response",
      outcome: "failed",
      response: "preview-denied",
      code: "PAIRING_IDENTITY_REQUIRED",
    },
  ]);
  await expect(bridge.state({ viewerId: input.viewerId })).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(events.at(-1)).toEqual({
    phase: "browser-request",
    outcome: "failed",
    code: "PREVIEW_ACCESS_DENIED",
    operation: "state",
  });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(events)).not.toContain("private-credential");
  expect(
    events.every((event) =>
      Object.keys(event).every((key) =>
        ["phase", "outcome", "code", "operation", "response"].includes(key),
      ),
    ),
  ).toBe(true);
});
