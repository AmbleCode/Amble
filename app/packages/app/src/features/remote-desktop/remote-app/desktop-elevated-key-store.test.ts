import { describe, expect, test, vi } from "vitest";
import type { DesktopElevatedViewerBridge } from "@/desktop/host";
import { createDesktopElevatedKeyStore } from "./desktop-elevated-key-store";

const point = (fill = 1) => {
  const out = new Uint8Array(65).fill(fill);
  out[0] = 4;
  return out;
};

function bridge(overrides: Partial<DesktopElevatedViewerBridge> = {}): DesktopElevatedViewerBridge {
  return {
    publicKey: async () => point(),
    newEphemeral: async () => point(2),
    signTranscript: async () => new Uint8Array(64),
    ecdh: async () => new Uint8Array(32),
    getPin: async () => null,
    setPin: async () => {},
    ...overrides,
  };
}

describe("desktop elevated key store", () => {
  test("passes calls through with copies and returns exact shapes", async () => {
    const sign = vi.fn(async (_t: Uint8Array) => new Uint8Array(64).fill(3));
    const { store, pins } = createDesktopElevatedKeyStore(bridge({ signTranscript: sign }));
    expect(await store.getPublicKey()).toEqual(point());
    expect(await store.newEphemeral()).toEqual(point(2));
    const transcript = new Uint8Array([1, 2, 3]);
    expect((await store.signTranscript(transcript)).length).toBe(64);
    expect(sign.mock.calls[0]![0]).not.toBe(transcript);
    expect((await store.ecdh(point(2), point(3))).length).toBe(32);
    expect(await pins.get("c")).toBeNull();
  });

  test.each([
    ["a private key returned as the public key", { publicKey: async () => new Uint8Array(138) }],
    ["a long signature", { signTranscript: async () => new Uint8Array(138) }],
    ["a long secret", { ecdh: async () => new Uint8Array(138) }],
    ["a non-point ephemeral", { newEphemeral: async () => new Uint8Array(65) }],
    ["a string", { signTranscript: async () => "sig" as unknown as Uint8Array }],
  ])("refuses %s", async (_name, override) => {
    const { store } = createDesktopElevatedKeyStore(bridge(override));
    const attempts = [
      store.getPublicKey(),
      store.newEphemeral(),
      store.signTranscript(new Uint8Array(1)),
      store.ecdh(point(), point()),
    ];
    const results = await Promise.allSettled(attempts);
    expect(results.some((r) => r.status === "rejected")).toBe(true);
  });

  test("a stored pin must be a point", async () => {
    const { pins } = createDesktopElevatedKeyStore(
      bridge({ getPin: async () => new Uint8Array(3) }),
    );
    await expect(pins.get("c")).rejects.toThrow();
  });
});
