import { expect, test, vi } from "vitest";
import { randomBytes } from "node:crypto";
import type { DaemonTransport } from "@getpaseo/client";
import { identityAuthorityDigest, verifyClientIdentity } from "@getpaseo/relay/e2ee";
import { createStudioConnectionsService, type StudioOwnerRouterPort } from "../studio-connections";
import { createEnrollmentExchange, createStudioEnrollmentAdapter } from "./index";

function channel() {
  const listeners = new Set<(data: unknown, binary: boolean) => void>();
  const closes = new Set<(event?: unknown) => void>();
  const transport: DaemonTransport = {
    send: vi.fn(),
    close: vi.fn(() => {
      for (const listener of closes) listener();
    }),
    onOpen: (listener) => {
      queueMicrotask(listener);
      return () => {};
    },
    onMessage: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onClose: (listener) => {
      closes.add(listener);
      return () => {
        closes.delete(listener);
      };
    },
    onError: () => () => {},
  };
  return {
    transport,
    // Snapshotted so a listener removed during dispatch cannot change the set.
    receive: (data: unknown, binary = false) => {
      for (const listener of Array.from(listeners)) listener(data, binary);
    },
    listenerCount: () => listeners.size,
  };
}

test("native enrollment composes the actual proof with a stable SecretStorage identity across adapter instances", async () => {
  const secrets = new Map<string, string>(),
    metadata = new Map<string, unknown>();
  const permissions = ["daemon.read", "workspace.read"];
  const offer = {
    serverId: "fixture-host",
    daemonPublicKeyB64: randomBytes(32).toString("base64"),
    relayEndpoint: "relay.fixture.test",
    relayUseTls: true,
  };
  const pasted = JSON.stringify({ kind: "amble-owner-v1", offer, code: "482913", permissions });
  const keys: string[] = [];
  const router: StudioOwnerRouterPort = {
    openPinnedRoute: async () => {
      const c = channel();
      let context: Parameters<typeof verifyClientIdentity>[0];
      c.transport.send = (data) => {
        expect(typeof data).toBe("string");
        const frame = JSON.parse(data as string);
        if (frame.type === "lyre.identity.challenge") {
          expect(frame.authorityDigest).toBe(identityAuthorityDigest("482913"));
          context = {
            host: offer.serverId,
            operation: "owner.enroll",
            authorityDigest: frame.authorityDigest,
            publicKey: frame.publicKey,
            challenge: randomBytes(32).toString("base64"),
          };
          keys.push(frame.publicKey);
          queueMicrotask(() => c.receive(JSON.stringify({ type: frame.type, ...context })));
        } else {
          expect(frame.type).toBe("lyre.owner.enroll");
          expect(verifyClientIdentity(context, frame.identity.signature)).toBe(true);
          queueMicrotask(() =>
            c.receive(
              JSON.stringify({
                principalId: "fixture-principal",
                label: "Fixture",
                credential: "private-owner-credential",
                permissions,
              }),
            ),
          );
        }
      };
      return c.transport;
    },
    openSaved: async () => {
      throw new Error("not used");
    },
    openDiscovered: async () => {
      throw new Error("not used");
    },
  };
  const deps = {
    secrets: {
      get: async (key: string) => secrets.get(key),
      store: async (key: string, value: string) => {
        secrets.set(key, value);
      },
      delete: async (key: string) => {
        secrets.delete(key);
      },
    },
    metadata: {
      get: <T>(key: string) => metadata.get(key) as T | undefined,
      update: async (key: string, value: unknown) => {
        metadata.set(key, value);
      },
    },
    trust: { isTrusted: () => true },
    router,
  };
  const connections = createStudioConnectionsService(deps);
  for (let index = 0; index < 2; index++) {
    const adapter = createStudioEnrollmentAdapter({
      ...deps,
      connections,
      isTrusted: () => true,
      deviceModel: () => "Editor fixture",
    });
    const saved = await adapter.enrollOwner({ pasted });
    expect(saved.serverId).toBe(offer.serverId);
    adapter.dispose();
  }
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
  expect(secrets.has("lyre.studio.installationIdentity.v1")).toBe(true);
  expect(JSON.stringify([...metadata.values()])).not.toContain("private-owner-credential");
  expect(JSON.stringify([...metadata.values()])).not.toContain("482913");
  connections.dispose();
});

test("native exchange closes and rejects binary or oversized host replies without retaining listeners", async () => {
  for (const binary of [true, false]) {
    const c = channel();
    const exchange = createEnrollmentExchange(c.transport);
    const request = exchange.request({ type: "lyre.identity.challenge" }, 16);
    c.receive(binary ? new Uint8Array([1]) : "x".repeat(17), binary);
    await expect(request).rejects.toThrow("OWNER_ADMISSION_DENIED");
    expect(c.transport.close).toHaveBeenCalled();
    expect(c.listenerCount()).toBe(0);
  }
});

test("cancelling native exchange rejects a stalled request and prevents later sends", async () => {
  const c = channel(),
    abort = new AbortController();
  const exchange = createEnrollmentExchange(c.transport, abort.signal);
  const request = exchange.request({ type: "lyre.identity.challenge" }, 1024);
  abort.abort();
  await expect(request).rejects.toThrow("OWNER_CONNECTION_CLOSED");
  expect(c.listenerCount()).toBe(0);
  expect(() => exchange.send("later")).toThrow("OWNER_CONNECTION_CLOSED");
});
