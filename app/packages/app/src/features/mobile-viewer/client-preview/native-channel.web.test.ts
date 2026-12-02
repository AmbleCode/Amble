import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createHash, createHmac } from "node:crypto";
import {
  NativeBrowserLanProofSchema,
  nativeBrowserLanProofMessage,
  NATIVE_PREVIEW_CREDENTIAL_CONTEXT,
} from "@getpaseo/protocol/native-browser-lan";
import {
  openNativeChannel,
  nativeSimulatorChannelOpener,
  nativeRequest,
  nativeRequestWithRoute,
} from "./native-channel.web";

const fixture = vi.hoisted(() => ({
  fallback: false,
  response: {} as unknown,
  channels: [] as Array<{ close: ReturnType<typeof vi.fn>; closed: Set<(code: number) => void> }>,
  sockets: [] as Array<{ url: string; protocols: string[] | undefined }>,
}));
vi.mock("@/utils/native-encrypted-relay", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/utils/native-encrypted-relay")>();
  return {
    ...actual,
    openPreviewChannel: vi.fn(async (offer, direct, relay) => {
      const isDirect = "direct" in offer;
      if (isDirect)
        direct(`ws://${offer.direct.address}:${offer.direct.port}/api/client-preview/direct`);
      if (!isDirect || fixture.fallback) relay("wss://relay.example/channel");
      const messages = new Set<(value: string) => void>();
      const closed = new Set<(code: number) => void>();
      const close = vi.fn(() => {
        for (const callback of closed) callback(1000);
      });
      fixture.channels.push({ close, closed });
      return {
        selectedOffer:
          isDirect && !fixture.fallback
            ? { ...offer, relay: undefined }
            : {
                serverId: offer.serverId,
                daemonPublicKeyB64: offer.daemonPublicKeyB64,
                relayEndpoint: "relay.example",
                relayUseTls: true,
              },
        send: async () => {
          if (fixture.response !== undefined)
            queueMicrotask(() => {
              for (const callback of messages) callback(JSON.stringify(fixture.response));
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
        close,
      };
    }),
  };
});
const offer = {
  version: 2 as const,
  serverId: "host",
  daemonPublicKeyB64: "host-key",
  direct: {
    kind: "lan-e2ee-v1" as const,
    address: "192.168.1.2",
    port: 6791,
    browserToken: "a".repeat(48),
  },
  relay: { endpoint: "relay.example", useTls: true },
};
const context = {
  credential: "saved-native-credential",
  browserDeviceId: "device-1",
  expectedProjectId: "project-1",
  target: { workspaceId: "workspace-1", scriptName: "native-target" },
  targetId: "target-1",
  grant: "view" as const,
};
beforeEach(() => {
  fixture.fallback = false;
  fixture.response = {};
  fixture.channels = [];
  fixture.sockets = [];
  vi.stubGlobal(
    "WebSocket",
    class {
      readonly readyState = 1;
      constructor(url: string, protocols?: string | string[]) {
        fixture.sockets.push({
          url,
          protocols: typeof protocols === "string" ? [protocols] : protocols,
        });
      }
    },
  );
  vi.spyOn(Date, "now").mockReturnValue(100 * 30_000);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function latestProof() {
  const value = fixture.sockets.at(-1)?.protocols?.[0];
  expect(value).toMatch(/^paseo\.bearer\.np1\./);
  return value!.slice("paseo.bearer.".length);
}
test("saved native web opener presents a scoped timed proof without persisting it in the selected offer", async () => {
  const open = nativeSimulatorChannelOpener(context);
  const channel = await open(offer);
  const proof = latestProof();
  const decoded = NativeBrowserLanProofSchema.parse(proof);
  const binding = {
    serverId: offer.serverId,
    deviceId: context.browserDeviceId,
    projectId: context.expectedProjectId,
    ...context.target,
    targetId: context.targetId,
    grant: context.grant,
  };
  const digest = createHash("sha256")
    .update(`${NATIVE_PREVIEW_CREDENTIAL_CONTEXT}\0${context.credential}`)
    .digest();
  expect(decoded.signature).toBe(
    createHmac("sha256", digest)
      .update(nativeBrowserLanProofMessage(binding, 100))
      .digest("base64url"),
  );
  expect(JSON.stringify(channel.selectedOffer)).not.toContain(proof);
  channel.close();
  vi.mocked(Date.now).mockReturnValue(102 * 30_000);
  const resumed = await open(channel.selectedOffer);
  expect(NativeBrowserLanProofSchema.parse(latestProof()).window).toBe(102);
  expect(latestProof()).not.toBe(proof);
  resumed.close();
});
test("direct fallback never presents the native proof to a relay", async () => {
  fixture.fallback = true;
  const channel = await nativeSimulatorChannelOpener(context)(offer);
  expect(fixture.sockets[0].protocols?.[0]).toMatch(/^paseo\.bearer\.np1\./);
  expect(fixture.sockets[1]).toEqual({ url: "wss://relay.example/channel", protocols: undefined });
  expect("direct" in channel.selectedOffer).toBe(false);
  channel.close();
});
test("owner context cannot mint a native app-only proof", async () => {
  const channel = await nativeSimulatorChannelOpener({ ...context, remote: true })(offer);
  expect(fixture.sockets[0].protocols).toEqual([`paseo.bearer.${offer.direct.browserToken}`]);
  channel.close();
});
test("both request entry points recompute native proof and preserve bounded denial and route cleanup", async () => {
  fixture.response = { type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" };
  await expect(nativeRequest(offer, { type: "native-status" }, 4096, context)).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  expect(fixture.channels[0].close).toHaveBeenCalledOnce();
  expect(NativeBrowserLanProofSchema.parse(latestProof()).window).toBe(100);
  vi.mocked(Date.now).mockReturnValue(103 * 30_000);
  fixture.response = { ok: true };
  const result = await nativeRequestWithRoute(offer, { type: "native-frame" }, context);
  expect(result.response).toEqual({ ok: true });
  expect("relay" in result.offer && result.offer.relay).toBeUndefined();
  expect(NativeBrowserLanProofSchema.parse(latestProof()).window).toBe(103);
  expect(fixture.channels[1].close).toHaveBeenCalledOnce();
  fixture.response = { text: "x".repeat(5000) };
  await expect(nativeRequest(result.offer, {}, 4096, context)).rejects.toThrow(
    "PREVIEW_RESPONSE_INVALID",
  );
  expect(fixture.channels[2].close).toHaveBeenCalledOnce();
});
test("revocation closes a pending request and releases its response observers", async () => {
  fixture.response = undefined;
  const pending = nativeRequest(offer, {}, 4096, context);
  const rejected = expect(pending).rejects.toThrow("PREVIEW_DISCONNECTED");
  await vi.waitFor(() => expect(fixture.channels).toHaveLength(1));
  for (const callback of fixture.channels[0].closed) callback(4003);
  await rejected;
  expect(fixture.channels[0].closed.size).toBe(0);
  expect(fixture.channels[0].close).toHaveBeenCalledOnce();
});
test("cancellation during asynchronous signing cannot open a late socket", async () => {
  let complete!: (value: ArrayBuffer) => void;
  vi.spyOn(globalThis.crypto.subtle, "sign").mockImplementation(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const abort = new AbortController();
  const pending = openNativeChannel(offer, abort.signal, context);
  const rejected = expect(pending).rejects.toThrow("PREVIEW_DISCONNECTED");
  await vi.waitFor(() => expect(complete).toBeTypeOf("function"));
  abort.abort();
  complete(new ArrayBuffer(32));
  await rejected;
  expect(fixture.sockets).toHaveLength(0);
});
