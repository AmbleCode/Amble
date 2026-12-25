import { Buffer } from "buffer";
import { afterEach, expect, test, vi } from "vitest";
import { createOwnerTransport } from "./admitted-transport";
import type { EnrollmentRecord } from "./enrollment-client";
import {
  createClientChannel,
  createDaemonChannel,
  exportPublicKey,
  generateKeyPair,
  type Transport,
} from "@amble/relay/e2ee";

vi.mock("@/performance/connect-budget", () => ({
  beginConnectBudget: vi.fn(),
  disposeConnectBudget: vi.fn(),
  endConnectStage: vi.fn(),
  startConnectStage: vi.fn(),
  routeTimingObserver: () => vi.fn(),
}));

const MiB = 1024 * 1024;
const record: EnrollmentRecord = {
  principalId: "owner",
  label: "Phone",
  credential: "fixture-credential",
  permissions: ["workspace.read", "workspace.write"],
  offer: {
    kind: "amble-owner-lan-v1",
    serverId: "host",
    daemonPublicKeyB64: "A".repeat(43) + "=",
    endpoint: { address: "192.168.1.2", port: 6792 },
  },
};
const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const close of cleanup.splice(0)) close();
});

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function fixture(
  options: {
    admission?: "ready" | "pending" | "denied" | "unavailable";
    send?: (data: string | ArrayBuffer) => Promise<void>;
  } = {},
) {
  const messages = new Set<(data: string | ArrayBuffer) => void>();
  const closeListeners = new Set<(code: number) => void>();
  const write = vi.fn(options.send ?? (async () => {}));
  const close = vi.fn(() => {
    for (const fn of closeListeners) fn(1000);
  });
  const admitted = vi.fn();
  const channel = {
    close,
    closed: (fn: (code: number) => void) => {
      closeListeners.add(fn);
      return () => {
        closeListeners.delete(fn);
      };
    },
    message: (fn: (data: string | ArrayBuffer) => void) => {
      messages.add(fn);
      return () => {
        messages.delete(fn);
      };
    },
    send: async (data: string | ArrayBuffer) => {
      if (data === JSON.stringify({ type: "amble.owner.admit", credential: record.credential })) {
        admitted();
        if (options.admission !== "pending") {
          const refusal = {
            denied: "OWNER_ADMISSION_DENIED",
            unavailable: "OWNER_ADMISSION_UNAVAILABLE",
          }[options.admission as "denied" | "unavailable"];
          const response = refusal
            ? { type: "amble.identity.denied", code: refusal }
            : { type: "amble.owner.ready" };
          queueMicrotask(() => {
            for (const fn of messages) fn(JSON.stringify(response));
          });
        }
        return;
      }
      await write(data);
    },
  };
  const transport = createOwnerTransport("host", {
    read: async () => record,
    open: async () => channel,
  });
  cleanup.push(transport.close);
  const opened = vi.fn(),
    error = vi.fn(),
    closed = vi.fn();
  transport.onOpen(opened);
  transport.onError(error);
  transport.onClose(closed);
  await vi.waitFor(() => expect(admitted).toHaveBeenCalledOnce());
  if (!options.admission || options.admission === "ready") {
    await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
  }
  return { transport, write, close, opened, error, closed };
}

test("sends a full 12 MiB image batch and a follow-up without disconnecting", async () => {
  const c = await fixture();
  // Two maximum-size prepared images; transport treats their base64 as opaque data.
  const image = { mimeType: "image/png", data: "A".repeat(8 * MiB) };
  const payload = JSON.stringify({
    type: "send_agent_message_request",
    agentId: "fixture",
    text: "Review these screenshots",
    images: [image, image],
  });
  expect(Buffer.byteLength(payload)).toBeGreaterThan(16 * MiB);
  expect(() => c.transport.send(payload)).not.toThrow();
  c.transport.send("follow-up");
  await vi.waitFor(() => expect(c.write).toHaveBeenCalledTimes(2));
  expect(c.write.mock.calls.map(([value]) => value)).toEqual([payload, "follow-up"]);
  expect(c.error).not.toHaveBeenCalled();
  expect(c.close).not.toHaveBeenCalled();
});

test("sends a binary attachment above 1 MiB with an independent queued copy", async () => {
  const c = await fixture();
  const bytes = new Uint8Array(2 * MiB).fill(7);
  c.transport.send(bytes);
  bytes.fill(9);
  await vi.waitFor(() => expect(c.write).toHaveBeenCalledOnce());
  const sent = new Uint8Array(c.write.mock.calls[0]![0] as ArrayBuffer);
  expect(sent.byteLength).toBe(bytes.byteLength);
  expect(sent.every((byte) => byte === 7)).toBe(true);
});

test("bounds total stalled writes at 64 MiB, closes once and discards queued frames", async () => {
  const gate = deferred();
  const c = await fixture({ send: () => gate.promise });
  const frame = "A".repeat(8 * MiB);
  for (let n = 0; n < 8; n++) c.transport.send(frame);
  await vi.waitFor(() => expect(c.write).toHaveBeenCalledOnce());
  expect(() => c.transport.send("x")).toThrow("OWNER_BUFFER_LIMIT");
  expect(c.error).toHaveBeenCalledExactlyOnceWith(new Error("OWNER_BUFFER_LIMIT"));
  expect(c.close).toHaveBeenCalledOnce();
  expect(c.closed).toHaveBeenCalledOnce();
  gate.resolve();
  // Flush the serial chain, including the discarded writes' finally handlers.
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  expect(c.write).toHaveBeenCalledOnce();
  expect(() => c.transport.send("after close")).toThrow("OWNER_CONNECTION_UNAVAILABLE");
});

test("releases the byte budget after writes drain", async () => {
  const gate = deferred();
  const c = await fixture({ send: () => gate.promise });
  const frame = "A".repeat(8 * MiB);
  for (let n = 0; n < 8; n++) c.transport.send(frame);
  gate.resolve();
  await vi.waitFor(() => expect(c.write).toHaveBeenCalledTimes(8));
  c.transport.send(frame);
  await vi.waitFor(() => expect(c.write).toHaveBeenCalledTimes(9));
  expect(c.error).not.toHaveBeenCalled();
});

test("counts UTF-8 bytes instead of JavaScript characters", async () => {
  const c = await fixture();
  const frame = "\u00e9".repeat(4 * MiB);
  for (let n = 0; n < 8; n++) c.transport.send(frame);
  expect(() => c.transport.send("x")).toThrow("OWNER_BUFFER_LIMIT");
  expect(c.write).not.toHaveBeenCalled();
});

test("keeps a synchronous burst of small control frames and a following settings save", async () => {
  const c = await fixture();
  // A screen that requests many small items in one tick must not exhaust the queue:
  // frames are written one at a time, so none has drained before the loop ends.
  for (let n = 0; n < 500; n++) c.transport.send(JSON.stringify({ type: "burst", n }));
  const patch = JSON.stringify({ type: "patch_daemon_config_request", remoteDesktop: {} });
  expect(() => c.transport.send(patch)).not.toThrow();
  await vi.waitFor(() => expect(c.write).toHaveBeenCalledTimes(501));
  expect(c.write.mock.calls.at(-1)?.[0]).toBe(patch);
  expect(c.error).not.toHaveBeenCalled();
  expect(c.close).not.toHaveBeenCalled();
});

test("bounds the number of stalled empty frames independently of byte size", async () => {
  const c = await fixture();
  for (let n = 0; n < 2048; n++) c.transport.send("");
  expect(() => c.transport.send("")).toThrow("OWNER_BUFFER_LIMIT");
  expect(c.write).not.toHaveBeenCalled();
  expect(c.close).toHaveBeenCalledOnce();
});

test("releases the frame budget after empty writes drain", async () => {
  const c = await fixture();
  for (let n = 0; n < 2048; n++) c.transport.send("");
  await vi.waitFor(() => expect(c.write).toHaveBeenCalledTimes(2048));
  c.transport.send("follow-up");
  await vi.waitFor(() => expect(c.write).toHaveBeenCalledTimes(2049));
  expect(c.error).not.toHaveBeenCalled();
});

test("rejects an oversized binary attachment before allocating a queued copy", async () => {
  const c = await fixture();
  const bytes = new Uint8Array(64 * MiB + 1);
  const copy = vi.spyOn(Uint8Array, "from");
  try {
    expect(() => c.transport.send(bytes)).toThrow("OWNER_BUFFER_LIMIT");
    expect(copy).not.toHaveBeenCalled();
    expect(c.write).not.toHaveBeenCalled();
  } finally {
    copy.mockRestore();
  }
});

test.each(["pending", "denied"] as const)(
  "does not send application data while admission is %s",
  async (admission) => {
    const c = await fixture({ admission });
    expect(() => c.transport.send("A".repeat(2 * MiB))).toThrow("OWNER_CONNECTION_UNAVAILABLE");
    expect(c.write).not.toHaveBeenCalled();
    expect(c.opened).not.toHaveBeenCalled();
    if (admission === "denied") {
      await vi.waitFor(() => expect(c.error).toHaveBeenCalledOnce());
      expect(c.close).toHaveBeenCalledOnce();
    }
  },
);

test("a failed large write closes once and never sends its queued follow-up", async () => {
  const c = await fixture({
    send: async () => {
      throw new Error("PREVIEW_DISCONNECTED");
    },
  });
  c.transport.send("A".repeat(2 * MiB));
  c.transport.send("follow-up");
  await vi.waitFor(() => expect(c.error).toHaveBeenCalledOnce());
  expect(c.write).toHaveBeenCalledOnce();
  expect(c.close).toHaveBeenCalledOnce();
  expect(c.closed).toHaveBeenCalledOnce();
});

test("round-trips a maximum prepared image batch through the real encrypted channel", async () => {
  const endpoint = (): Transport => ({
    send: () => {},
    close: () => {},
    onmessage: null,
    onclose: null,
    onerror: null,
  });
  const clientWire = endpoint(),
    daemonWire = endpoint();
  const wireSizes: number[] = [];
  clientWire.send = (data) => {
    wireSizes.push(typeof data === "string" ? Buffer.byteLength(data) : data.byteLength);
    queueMicrotask(() => daemonWire.onmessage?.({ data, isBinary: data instanceof ArrayBuffer }));
  };
  daemonWire.send = (data) => {
    queueMicrotask(() => clientWire.onmessage?.({ data, isBinary: data instanceof ArrayBuffer }));
  };
  const messages = new Set<(data: string | ArrayBuffer) => void>();
  const closes = new Set<(code: number) => void>();
  const received: (string | ArrayBuffer)[] = [];
  const keys = generateKeyPair();
  const daemonPending = createDaemonChannel(daemonWire, keys, {
    onmessage: (data) => {
      if (data === JSON.stringify({ type: "amble.owner.admit", credential: record.credential })) {
        void daemon.send(JSON.stringify({ type: "amble.owner.ready" }));
      } else {
        received.push(data);
        void daemon.send("received");
      }
    },
  });
  const client = await createClientChannel(clientWire, exportPublicKey(keys.publicKey), {
    onmessage: (data) => {
      for (const fn of messages) fn(data);
    },
    onclose: (code) => {
      for (const fn of closes) fn(code);
    },
  });
  const daemon = await daemonPending;
  cleanup.push(() => {
    client.close();
    daemon.close();
  });
  await vi.waitFor(() => expect(client.isOpen()).toBe(true));
  const transport = createOwnerTransport("host", {
    read: async () => ({
      ...record,
      offer: { ...record.offer, daemonPublicKeyB64: exportPublicKey(keys.publicKey) },
    }),
    open: async () => ({
      send: (data) => client.send(data),
      close: () => client.close(),
      message: (fn) => {
        messages.add(fn);
        return () => {
          messages.delete(fn);
        };
      },
      closed: (fn) => {
        closes.add(fn);
        return () => {
          closes.delete(fn);
        };
      },
    }),
  });
  cleanup.push(transport.close);
  const opened = vi.fn(),
    error = vi.fn(),
    reply = vi.fn();
  transport.onOpen(opened);
  transport.onError(error);
  transport.onMessage(reply);
  await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
  const image = { mimeType: "image/png", data: "A".repeat(8 * MiB) };
  const payload = JSON.stringify({
    type: "send_agent_message_request",
    agentId: "fixture",
    text: "Review screenshots",
    images: [image, image],
  });
  transport.send(payload);
  transport.send("follow-up");
  await vi.waitFor(() => expect(reply).toHaveBeenCalledTimes(2), { timeout: 10000 });
  expect(received[0] === payload).toBe(true);
  expect(received[1]).toBe("follow-up");
  expect(Math.max(...wireSizes)).toBeGreaterThan(16 * MiB);
  expect(Math.max(...wireSizes)).toBeLessThan(32 * MiB);
  expect(error).not.toHaveBeenCalled();
}, 20000);

test.each([
  ["unavailable", "OWNER_ADMISSION_UNAVAILABLE"],
  ["denied", "OWNER_ADMISSION_DENIED"],
] as const)("a %s admission answer reaches the runtime as %s", async (admission, code) => {
  const c = await fixture({ admission });
  await vi.waitFor(() => expect(c.error).toHaveBeenCalledOnce());
  expect(c.error.mock.calls[0]![0]).toMatchObject({ message: code });
  expect(c.opened).not.toHaveBeenCalled();
  expect(c.close).toHaveBeenCalled();
});
