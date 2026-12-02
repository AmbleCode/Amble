import { afterEach, expect, test, vi } from "vitest";
import { randomBytes } from "node:crypto";
import {
  createSigningIdentity,
  identityAuthorityDigest,
  signClientIdentity,
} from "@getpaseo/relay/e2ee";
import { createIdentityGateway } from "./identity-gateway.js";
import type { openPreviewChannel } from "./transport.js";
const offer = {
  serverId: "host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  relayEndpoint: "relay.invalid",
  relayUseTls: true,
};
afterEach(() => vi.useRealTimers());
function fixture(stall = false) {
  const channels: Array<{ close: ReturnType<typeof vi.fn> }> = [];
  let grants = 0;
  const open = vi.fn(async () => {
    const messages = new Set<(value: string) => void>(),
      closes = new Set<(code: number) => void>();
    const channel = {
      send: async (raw: string | ArrayBuffer) => {
        const value = JSON.parse(String(raw));
        if (value.type === "lyre.identity.challenge")
          for (const listener of messages)
            listener(
              JSON.stringify({
                ...value,
                host: "host",
                challenge: randomBytes(32).toString("base64"),
              }),
            );
        else if (!stall) {
          grants++;
          for (const listener of messages)
            listener(JSON.stringify({ credential: "credential", id: "id", label: "viewer" }));
        }
      },
      message: (listener: (value: string) => void) => {
        messages.add(listener);
        return () => messages.delete(listener);
      },
      closed: (listener: (code: number) => void) => {
        closes.add(listener);
        return () => closes.delete(listener);
      },
      close: vi.fn(() => {
        for (const listener of closes) listener(1000);
        closes.clear();
      }),
    };
    channels.push(channel);
    return { channel, route: { kind: "relay", offer } };
  });
  const gateway = createIdentityGateway(open as unknown as typeof openPreviewChannel);
  const key = createSigningIdentity();
  const begin = () =>
    gateway.handle("http://localhost:8081", {
      operation: "identity-begin",
      offer,
      request: {
        type: "lyre.identity.challenge",
        operation: "preview.enroll",
        authorityDigest: identityAuthorityDigest("approval"),
        publicKey: key.publicKey,
      },
    }) as Promise<{ ticket: string; challenge: Parameters<typeof signClientIdentity>[1] }>;
  const finish = (
    entry: Awaited<ReturnType<typeof begin>>,
    origin = "http://localhost:8081",
    signature = signClientIdentity(key.seed, entry.challenge),
  ) =>
    gateway.handle(origin, {
      operation: "identity-finish",
      ticket: entry.ticket,
      input: { type: "lyre.preview.enroll", code: "approval", identity: { signature } },
    });
  return { gateway, begin, finish, channels, open, grants: () => grants };
}
test("browser ticket requires matching origin and signing proof; replay cannot issue another grant", async () => {
  const f = fixture();
  try {
    const entry = await f.begin();
    await expect(f.finish(entry, "http://localhost:9999")).rejects.toThrow(
      "PAIRING_IDENTITY_DENIED",
    );
    await expect(f.finish(entry)).resolves.toMatchObject({ credential: "credential" });
    await expect(f.finish(entry)).rejects.toThrow("PAIRING_IDENTITY_DENIED");
    expect(f.grants()).toBe(1);
    const invalid = await f.begin();
    await expect(f.finish(invalid, undefined, "A".repeat(86) + "==")).rejects.toThrow(
      "PAIRING_IDENTITY_DENIED",
    );
    expect(f.grants()).toBe(1);
  } finally {
    f.gateway.close();
  }
});
test("consumed but stalled proof operations remain within eight-channel bound and are closed on disposal", async () => {
  vi.useFakeTimers();
  const f = fixture(true),
    finishes: Promise<unknown>[] = [];
  try {
    for (let index = 0; index < 8; index++) {
      const entry = await f.begin();
      finishes.push(f.finish(entry).catch(() => undefined));
    }
    await expect(f.begin()).rejects.toThrow("PAIRING_IDENTITY_DENIED");
    expect(f.open).toHaveBeenCalledTimes(8);
    f.gateway.close();
    await Promise.all(finishes);
    expect(f.channels.every((channel) => channel.close.mock.calls.length > 0)).toBe(true);
  } finally {
    f.gateway.close();
  }
});
test("browser challenge expires with its channel and cannot later be finished", async () => {
  vi.useFakeTimers();
  const f = fixture();
  try {
    const entry = await f.begin();
    await vi.advanceTimersByTimeAsync(5000);
    expect(f.channels[0].close).toHaveBeenCalled();
    await expect(f.finish(entry)).rejects.toThrow("PAIRING_IDENTITY_DENIED");
  } finally {
    f.gateway.close();
  }
});
