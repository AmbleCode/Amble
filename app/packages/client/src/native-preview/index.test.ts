import { expect, test } from "vitest";
import {
  createNativeSimulatorChannel,
  type NativeSimulatorTransport,
  type NativeSimulatorChannelOptions,
} from "./index.js";

function offer() {
  return {
    version: 2 as const,
    serverId: "server",
    daemonPublicKeyB64: "key",
    direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 1234 },
  };
}

function png(width: number, height: number, size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([73, 72, 68, 82], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

class FakeTransport implements NativeSimulatorTransport {
  private messageListeners = new Set<(data: string | ArrayBuffer) => void>();
  private closeListeners = new Set<(code: number) => void>();
  readonly sent: string[] = [];
  closeCount = 0;
  mode: "chunks" | "duplicate-metadata" | "wrong-index" | "wrong-metadata" = "chunks";
  binaryDelivered = 0;
  deferredChunks = false;

  async send(data: string | ArrayBuffer): Promise<void> {
    if (typeof data !== "string") throw new Error("unexpected binary request");
    this.sent.push(data);
    const request = JSON.parse(data) as {
      type: string;
      sequence?: number;
      width?: number;
      height?: number;
    };
    queueMicrotask(() => {
      if (request.type === "lyre.native.open") {
        this.emit(
          JSON.stringify({
            type: "lyre.native.opened",
            version: 2,
            binding: {
              projectId: "project",
              workspaceId: "workspace",
              targetId: "sim-1",
              deviceId: "device",
              sessionId: "session",
              grantId: "grant",
              generation: 1,
              grant: "control",
            },
            viewport: { width: 100, height: 80 },
          }),
        );
      } else if (request.type === "lyre.native.frame") {
        const first = png(request.width ?? 10, request.height ?? 20, 60 * 1024 - 16);
        const second = new Uint8Array([1, 2, 3]);
        const metadata = JSON.stringify({
          type: "lyre.native.frame",
          sessionId: "session",
          grantId: "grant",
          generation: 1,
          sequence: request.sequence,
          width: request.width,
          height: request.height,
          codec: "png",
          byteLength: first.byteLength + second.byteLength,
          chunkCount: 2,
        });
        if (this.mode === "wrong-metadata")
          this.emit(metadata.replace('"sessionId":"session"', '"sessionId":"other"'));
        else this.emit(metadata);
        const firstRecord = new Uint8Array(16 + first.byteLength);
        const firstView = new DataView(firstRecord.buffer);
        firstRecord.set([0x4c, 0x59, 0x52, 0x46]);
        firstView.setUint32(4, request.sequence ?? 0);
        firstView.setUint32(8, 0);
        firstView.setUint32(12, 2);
        firstRecord.set(first, 16);
        const secondRecord = new Uint8Array(19);
        const secondView = new DataView(secondRecord.buffer);
        secondRecord.set([0x4c, 0x59, 0x52, 0x46]);
        secondView.setUint32(4, request.sequence ?? 0);
        secondView.setUint32(8, this.mode === "wrong-index" ? 0 : 1);
        secondView.setUint32(12, 2);
        secondRecord.set(second, 16);
        if (this.mode === "duplicate-metadata") this.emit(metadata);
        const deliver = () => {
          this.emit(firstRecord.buffer);
          this.emit(secondRecord.buffer);
        };
        if (this.deferredChunks) setTimeout(deliver, 0);
        else deliver();
      }
    });
  }
  message(listener: (data: string | ArrayBuffer) => void): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }
  closed(listener: (code: number) => void): () => void {
    this.closeListeners.add(listener);
    return () => this.closeListeners.delete(listener);
  }
  close(): void {
    this.closeCount++;
    for (const listener of this.closeListeners) listener(1000);
  }
  private emit(data: string | ArrayBuffer): void {
    if (data instanceof ArrayBuffer && this.messageListeners.size > 0) this.binaryDelivered++;
    for (const listener of this.messageListeners) listener(data);
  }
}

async function openFake(fake: FakeTransport, observe?: NativeSimulatorChannelOptions["observe"]) {
  return createNativeSimulatorChannel({
    offer: offer(),
    credential: "credential",
    target: { workspaceId: "workspace", scriptName: "preview" },
    targetId: "sim-1",
    grant: "control",
    expectedProjectId: "project",
    openChannel: async () => fake,
    observe,
  });
}

test("an observer that throws preserves default channel capture and close", async () => {
  const fake = new FakeTransport();
  const channel = await openFake(fake, () => {
    throw new Error("private observer failure");
  });
  expect((await channel.capture({ width: 10, height: 20 })).byteLength).toBeGreaterThan(33);
  channel.close();
  expect(fake.closeCount).toBe(1);
});

test("admission and transport failures are observed without changing public codes", async () => {
  const events: unknown[] = [];
  const options = {
    offer: offer(),
    credential: "credential",
    target: { workspaceId: "workspace", scriptName: "preview" },
    targetId: "sim-1",
    grant: "control" as const,
    expectedProjectId: "project",
    observe: (event: unknown) => {
      events.push(event);
    },
    openChannel: async (): Promise<NativeSimulatorTransport> => {
      throw new Error("private address");
    },
  };
  await expect(createNativeSimulatorChannel({ ...options, deadlineMs: -1 })).rejects.toThrow(
    "PREVIEW_RESPONSE_LIMIT_INVALID",
  );
  expect(events.at(-1)).toEqual({
    phase: "admission-parse",
    outcome: "failed",
    code: "PREVIEW_RESPONSE_LIMIT_INVALID",
  });
  await expect(createNativeSimulatorChannel(options)).rejects.toThrow("PREVIEW_DISCONNECTED");
  expect(events.at(-1)).toEqual({
    phase: "transport-connect",
    outcome: "failed",
    code: "PREVIEW_ACCESS_DENIED",
  });
  expect(JSON.stringify(events)).not.toContain("private address");
});

test("reassembles bounded native PNG chunks into one validated frame", async () => {
  const fake = new FakeTransport();
  const channel = await openFake(fake);
  const bytes = await channel.capture({ width: 10, height: 20 });
  expect(bytes.byteLength).toBe(60 * 1024 - 16 + 3);
  expect(bytes.slice(-3)).toEqual(new Uint8Array([1, 2, 3]));
  channel.close();
});

test("closes and rejects duplicate frame metadata", async () => {
  const fake = new FakeTransport();
  const channel = await openFake(fake);
  fake.mode = "duplicate-metadata";
  await expect(channel.capture({ width: 10, height: 20 })).rejects.toThrow(
    "NATIVE_RESPONSE_INVALID",
  );
  expect(fake.closeCount).toBe(1);
});

test("closes and rejects reordered or stale chunk headers", async () => {
  const fake = new FakeTransport();
  const channel = await openFake(fake);
  fake.mode = "wrong-index";
  await expect(channel.capture({ width: 10, height: 20 })).rejects.toThrow(
    "NATIVE_RESPONSE_INVALID",
  );
  expect(fake.closeCount).toBe(1);
});

test("rejects mismatched frame metadata before accepting binary chunks", async () => {
  const fake = new FakeTransport();
  const channel = await openFake(fake);
  fake.mode = "wrong-metadata";
  await expect(channel.capture({ width: 10, height: 20 })).rejects.toThrow(
    "NATIVE_RESPONSE_INVALID",
  );
  expect(fake.closeCount).toBe(1);
  expect(fake.binaryDelivered).toBe(0);
});

test("keeps the frame subscription while binary chunks arrive later", async () => {
  const fake = new FakeTransport();
  fake.deferredChunks = true;
  const channel = await openFake(fake);
  const bytes = await channel.capture({ width: 10, height: 20 });
  expect(bytes.byteLength).toBe(60 * 1024 - 16 + 3);
  expect(fake.binaryDelivered).toBe(2);
  channel.close();
});

test("rejects capture after close without sending a frame request", async () => {
  const fake = new FakeTransport();
  const channel = await openFake(fake);
  channel.close();
  const sent = fake.sent.length;
  await expect(channel.capture({ width: 10, height: 20 })).rejects.toThrow("PREVIEW_DISCONNECTED");
  expect(fake.sent).toHaveLength(sent);
});

test("pending background media admission cannot block immediate PNG capture", async () => {
  const transport = new FakeTransport();
  const channel = await createNativeSimulatorChannel({
    offer: offer(),
    credential: "credential",
    target: { workspaceId: "workspace", scriptName: "app" },
    targetId: "sim-1",
    grant: "control",
    expectedProjectId: "project",
    enableVideo: true,
    openChannel: async () => transport,
  });
  const opening = channel.video!.open().catch((error: Error) => error.message);
  await Promise.resolve();
  await Promise.resolve();
  const bytes = await channel.capture({ width: 10, height: 20 });
  expect(bytes.byteLength).toBeGreaterThan(33);
  expect(transport.sent.some((raw) => JSON.parse(raw).type === "lyre.native.video.open")).toBe(
    true,
  );
  expect(transport.closeCount).toBe(0);
  channel.close();
  expect(await opening).toBe("PREVIEW_DISCONNECTED");
});

test("a host that refuses the video open is reopened as before, without video", async () => {
  const admissions: number[] = [];
  const channel = await createNativeSimulatorChannel({
    offer: offer(),
    credential: "credential",
    target: { workspaceId: "workspace", scriptName: "app" },
    targetId: "sim-1",
    grant: "control",
    expectedProjectId: "project",
    liveVideo: true,
    openChannel: async () => {
      const transport = new FakeTransport();
      const send = transport.send.bind(transport);
      const closes = new Set<(code: number) => void>();
      transport.closed = (listener) => {
        closes.add(listener);
        return () => closes.delete(listener);
      };
      transport.send = async (data) => {
        const { type, version } = JSON.parse(data as string);
        if (type === "lyre.native.open") admissions.push(version);
        if (version === 5) queueMicrotask(() => closes.forEach((listener) => listener(4003)));
        else await send(data);
      };
      return transport;
    },
  });
  expect(admissions).toEqual([5, 2]);
  expect(channel.stream).toBeUndefined();
  channel.close();
});

test("a paid plan refusal keeps its code; other denials are not echoed", async () => {
  for (const [code, shown] of [
    ["PREVIEW_PAID_REQUIRED", "PREVIEW_PAID_REQUIRED"],
    ["PREVIEW_ACCESS_DENIED", "PREVIEW_ACCESS_DENIED"],
  ] as const) {
    for (const liveVideo of [false, true]) {
      let opens = 0;
      await expect(
        createNativeSimulatorChannel({
          offer: offer(),
          credential: "credential",
          target: { workspaceId: "workspace", scriptName: "app" },
          targetId: "sim-1",
          grant: "control",
          expectedProjectId: "project",
          liveVideo,
          openChannel: async () => {
            opens++;
            const listeners = new Set<(data: string | ArrayBuffer) => void>();
            return {
              send: async () => {
                queueMicrotask(() =>
                  listeners.forEach((listener) =>
                    listener(JSON.stringify({ type: "lyre.preview.denied", code })),
                  ),
                );
              },
              message: (listener) => {
                listeners.add(listener);
                return () => listeners.delete(listener);
              },
              closed: () => () => {},
              close: () => {},
            };
          },
        }),
      ).rejects.toThrow(shown);
      // A plan refusal is final: asking again without video cannot change it.
      if (code === "PREVIEW_PAID_REQUIRED") expect(opens).toBe(1);
    }
  }
});
