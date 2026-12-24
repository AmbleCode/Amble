import { expect, test, vi } from "vitest";
import { PreviewOfferSchema } from "@amble/protocol/client-preview";
import { createNativeSimulatorChannel } from "./simulator-channel.js";

const offer = {
  serverId: "server",
  daemonPublicKeyB64: "key",
  relayEndpoint: "relay",
  relayUseTls: false,
} as never;
function png(width = 2, height = 3): ArrayBuffer {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([73, 72, 68, 82], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes.buffer;
}
function channelFixture(
  mode: "normal" | "bad-frame" | "stale" | "duplicate" | "oversize" | "other-shape" = "normal",
  grant: "view" | "control" = "view",
) {
  const messages = new Set<(data: string | ArrayBuffer) => void>();
  const closes = new Set<(code: number) => void>();
  const sent: string[] = [];
  const channel = {
    send: vi.fn(async (data: string | ArrayBuffer) => {
      if (typeof data !== "string") return;
      sent.push(data);
      const request = JSON.parse(data) as {
        type: string;
        sequence?: number;
        width?: number;
        height?: number;
        sessionId?: string;
        grantId?: string;
        generation?: number;
      };
      const binding = {
        sessionId: request.sessionId ?? "session-1",
        grantId: request.grantId ?? "grant-1",
        generation: request.generation ?? 1,
      };
      if (request.type === "amble.native.open") {
        for (const fn of messages)
          fn(
            JSON.stringify({
              type: "amble.native.opened",
              version: 2,
              binding: {
                projectId: "project-1",
                workspaceId: "workspace-1",
                targetId: "sim-1",
                deviceId: "device-1",
                sessionId: "session-1",
                grantId: "grant-1",
                generation: 1,
                grant,
              },
              viewport: { width: 2, height: 3 },
            }),
          );
      } else if (request.type === "amble.native.frame") {
        const shown = mode === "other-shape" ? { width: 4, height: 5 } : request;
        let binary = png(shown.width, shown.height);
        if (mode === "bad-frame") binary = new ArrayBuffer(2);
        if (mode === "oversize") binary = new ArrayBuffer(4 * 1024 * 1024 + 1);

        for (const fn of messages)
          fn(
            JSON.stringify({
              type: "amble.native.frame",
              ...binding,
              sequence: mode === "stale" ? 99 : request.sequence,
              width: shown.width,
              height: shown.height,
              codec: "png",
              byteLength: binary.byteLength,
              chunkCount: 1,
            }),
          );
        if (mode === "duplicate")
          for (const fn of messages)
            fn(
              JSON.stringify({
                type: "amble.native.frame",
                ...binding,
                sequence: request.sequence,
                width: request.width,
                height: request.height,
                codec: "png",
                byteLength: binary.byteLength,
                chunkCount: 1,
              }),
            );
        const record = new Uint8Array(16 + binary.byteLength);
        record.set([0x4c, 0x59, 0x52, 0x46]);
        const header = new DataView(record.buffer);
        header.setUint32(4, request.sequence ?? 0);
        header.setUint32(8, 0);
        header.setUint32(12, 1);
        record.set(new Uint8Array(binary), 16);
        for (const fn of messages) fn(record.buffer);
      } else if (request.type === "amble.native.input") {
        for (const fn of messages)
          fn(
            JSON.stringify({
              type: "amble.native.input.ack",
              ...binding,
              sequence: mode === "stale" ? 99 : request.sequence,
            }),
          );
      }
    }),
    close: vi.fn(() => {
      for (const fn of closes) fn(0);
    }),
    message: (fn: (data: string | ArrayBuffer) => void) => {
      messages.add(fn);
      return () => messages.delete(fn);
    },
    closed: (fn: (code: number) => void) => {
      closes.add(fn);
      return () => closes.delete(fn);
    },
    selectedOffer: offer,
  };
  return {
    channel,
    sent,
    listenerCounts: () => ({ messages: messages.size, closes: closes.size }),
    close: () => {
      for (const fn of closes) fn(0);
    },
  };
}
const options = (
  channel: ReturnType<typeof channelFixture>["channel"],
  grant: "view" | "control" = "view",
) => ({
  offer,
  credential: "credential",
  target: { workspaceId: "workspace-1", scriptName: "app" },
  targetId: "sim-1",
  grant,
  expectedProjectId: "project-1",
  openChannel: async () => channel,
});

test("opens, captures a PNG pair, and keeps frame sequence independent", async () => {
  const f = channelFixture();
  const client = await createNativeSimulatorChannel(options(f.channel));
  const bytes = await client.capture({ width: 2, height: 3 });
  expect(bytes).toEqual(new Uint8Array(png(2, 3)));
  await expect(client.input({ kind: "text", text: "hello" })).rejects.toMatchObject({
    code: "NATIVE_INPUT_DENIED",
  });
  client.close();
  expect(f.channel.close).toHaveBeenCalled();
});

test("rejects concurrent requests and closes on abort", async () => {
  const f = channelFixture();
  const send = f.channel.send.getMockImplementation()!;
  f.channel.send.mockImplementation(async (data) => {
    if (typeof data === "string" && JSON.parse(data).type === "amble.native.frame") return;
    return send(data);
  });
  const controller = new AbortController();
  const client = await createNativeSimulatorChannel({
    ...options(f.channel),
    signal: controller.signal,
  });
  const first = client.capture({ width: 2, height: 3 });
  await expect(client.capture({ width: 2, height: 3 })).rejects.toMatchObject({
    code: "NATIVE_CHANNEL_BUSY",
  });
  controller.abort();
  await expect(first).rejects.toMatchObject({ code: "PREVIEW_DISCONNECTED" });
  expect(f.channel.close).toHaveBeenCalled();
});

test("denies project substitution and closes malformed frame responses", async () => {
  const substitution = channelFixture();
  await expect(
    createNativeSimulatorChannel({
      ...options(substitution.channel),
      expectedProjectId: "other-project",
    }),
  ).rejects.toMatchObject({ code: "PREVIEW_ACCESS_DENIED" });
  expect(substitution.channel.close).toHaveBeenCalled();
  for (const mode of ["bad-frame", "stale", "duplicate", "oversize"] as const) {
    const f = channelFixture(mode);
    const client = await createNativeSimulatorChannel(options(f.channel));
    await expect(client.capture({ width: 2, height: 3 })).rejects.toBeInstanceOf(Error);
    expect(f.channel.close).toHaveBeenCalled();
  }
});

test("pre-aborted and idle-closed channels cannot send", async () => {
  const pre = channelFixture();
  const controller = new AbortController();
  controller.abort();
  await expect(
    createNativeSimulatorChannel({ ...options(pre.channel), signal: controller.signal }),
  ).rejects.toMatchObject({ code: "PREVIEW_DISCONNECTED" });
  expect(pre.channel.send).not.toHaveBeenCalled();
  const idle = channelFixture();
  const client = await createNativeSimulatorChannel(options(idle.channel));
  client.close();
  await expect(client.capture({ width: 2, height: 3 })).rejects.toMatchObject({
    code: "PREVIEW_DISCONNECTED",
  });
  expect(idle.channel.send).toHaveBeenCalledTimes(1);
});

test("request timeout closes transport", async () => {
  const f = channelFixture();
  const send = f.channel.send.getMockImplementation()!;
  f.channel.send.mockImplementation(async (data) => {
    if (typeof data === "string" && JSON.parse(data).type === "amble.native.frame") return;
    return send(data);
  });
  const client = await createNativeSimulatorChannel({ ...options(f.channel), deadlineMs: 5 });
  await expect(client.capture({ width: 2, height: 3 })).rejects.toMatchObject({
    code: "PREVIEW_CONNECTION_TIMEOUT",
  });
  expect(f.channel.close).toHaveBeenCalled();
});

test("accepts control input and rejects a stale input acknowledgement", async () => {
  const control = channelFixture("normal", "control");
  const client = await createNativeSimulatorChannel(options(control.channel, "control"));
  await expect(client.input({ kind: "text", text: "hello" })).resolves.toBeUndefined();
  client.close();

  const stale = channelFixture("stale", "control");
  const staleClient = await createNativeSimulatorChannel(options(stale.channel, "control"));
  await expect(staleClient.input({ kind: "text", text: "hello" })).rejects.toMatchObject({
    code: "NATIVE_INPUT_INVALID",
  });
  expect(stale.channel.close).toHaveBeenCalled();
});

test("remote close rejects an in-flight request and removes listeners", async () => {
  const f = channelFixture();
  const send = f.channel.send.getMockImplementation()!;
  f.channel.send.mockImplementation(async (data) => {
    if (typeof data === "string" && JSON.parse(data).type === "amble.native.frame") return;
    return send(data);
  });
  const client = await createNativeSimulatorChannel(options(f.channel));
  const pending = client.capture({ width: 2, height: 3 });
  f.close();
  await expect(pending).rejects.toMatchObject({ code: "PREVIEW_DISCONNECTED" });
  expect(f.listenerCounts()).toEqual({ messages: 0, closes: 0 });
});

test("snapshots the target before an asynchronous open", async () => {
  const f = channelFixture();
  const target = { workspaceId: "workspace-1", scriptName: "app" };
  let release!: () => void;
  const openChannel = async () => {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    return f.channel;
  };
  const opening = createNativeSimulatorChannel({ ...options(f.channel), target, openChannel });
  target.scriptName = "changed-after-open-start";
  release();
  const client = await opening;
  const open = JSON.parse(f.sent[0]!) as { target: { scriptName: string } };
  expect(open.target.scriptName).toBe("app");
  client.close();
});

test("snapshots capture dimensions before an asynchronous send", async () => {
  const f = channelFixture();
  const send = f.channel.send.getMockImplementation()!;
  let release!: () => void;
  let held = true;
  f.channel.send.mockImplementation(async (data) => {
    if (held && typeof data === "string" && JSON.parse(data).type === "amble.native.frame") {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      held = false;
    }
    return send(data);
  });
  const client = await createNativeSimulatorChannel(options(f.channel));
  const request = { width: 2, height: 3 };
  const capture = client.capture(request);
  await Promise.resolve();
  request.width = 1;
  release();
  await expect(capture).resolves.toEqual(new Uint8Array(png(2, 3)));
  const frame = JSON.parse(f.sent.at(-1)!) as { width: number };
  expect(frame.width).toBe(2);
  client.close();
});

function largePng(width: number, height: number, total: number): ArrayBuffer {
  const bytes = new Uint8Array(total);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([73, 72, 68, 82], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes.buffer;
}

function v3ChannelFixture() {
  const messages = new Set<(data: string | ArrayBuffer) => void>();
  const sent: string[] = [];
  const binary = largePng(2, 3, 100_000);
  const channel = {
    send: vi.fn(async (data: string | ArrayBuffer) => {
      if (typeof data !== "string") return;
      sent.push(data);
      const request = JSON.parse(data) as {
        type: string;
        sequence?: number;
        width?: number;
        height?: number;
        sessionId?: string;
        grantId?: string;
        generation?: number;
      };
      const binding = {
        sessionId: request.sessionId ?? "session-1",
        grantId: request.grantId ?? "grant-1",
        generation: request.generation ?? 1,
      };
      if (request.type === "amble.native.open") {
        for (const fn of messages)
          fn(
            JSON.stringify({
              type: "amble.native.opened",
              version: 3,
              binding: {
                projectId: "project-1",
                workspaceId: "workspace-1",
                targetId: "sim-1",
                deviceId: "device-1",
                sessionId: "session-1",
                grantId: "grant-1",
                generation: 1,
                grant: "view",
              },
              viewport: { width: 2, height: 3 },
              frameChunkRecordBytes: 512 * 1024,
            }),
          );
      } else if (request.type === "amble.native.frame") {
        const sequence = request.sequence ?? 0;
        if (sequence === 0) {
          for (const fn of messages)
            fn(
              JSON.stringify({
                type: "amble.native.frame",
                ...binding,
                sequence,
                width: request.width,
                height: request.height,
                codec: "png",
                byteLength: binary.byteLength,
                chunkCount: 1,
              }),
            );
          const record = new Uint8Array(16 + binary.byteLength);
          record.set([0x4c, 0x59, 0x52, 0x46]);
          const header = new DataView(record.buffer);
          header.setUint32(4, sequence);
          header.setUint32(8, 0);
          header.setUint32(12, 1);
          record.set(new Uint8Array(binary), 16);
          for (const fn of messages) fn(record.buffer);
          return;
        }
        // Unchanged frame: one small reply, no chunks.
        for (const fn of messages)
          fn(
            JSON.stringify({
              type: "amble.native.frame.same",
              ...binding,
              sequence,
              width: request.width,
              height: request.height,
              codec: "png",
            }),
          );
      }
    }),
    close: vi.fn(() => {}),
    message: (fn: (data: string | ArrayBuffer) => void) => {
      messages.add(fn);
      return () => messages.delete(fn);
    },
    closed: (_fn: (code: number) => void) => () => false,
    selectedOffer: offer,
  };
  return { channel, sent, binary };
}

test("v3 negotiation accepts a large record and reuses an unchanged frame", async () => {
  const f = v3ChannelFixture();
  const client = await createNativeSimulatorChannel({
    ...options(f.channel),
    frameFlow: "v3",
  });
  const openRequest = JSON.parse(f.sent[0]!) as { type: string; version: number };
  expect(openRequest).toMatchObject({ type: "amble.native.open", version: 3 });

  const first = await client.capture({ width: 2, height: 3 });
  expect(first.byteLength).toBe(100_000);
  expect(first).toEqual(new Uint8Array(f.binary));

  const second = await client.capture({ width: 2, height: 3 });
  expect(second).toEqual(first);
  client.close();
});

test("aborts after the open reply and cleans up listeners", async () => {
  const f = channelFixture();
  const controller = new AbortController();
  const send = f.channel.send.getMockImplementation()!;
  f.channel.send.mockImplementation(async (data) => {
    const result = await send(data);
    if (typeof data === "string" && JSON.parse(data).type === "amble.native.open") {
      controller.abort();
    }
    return result;
  });
  await expect(
    createNativeSimulatorChannel({ ...options(f.channel), signal: controller.signal }),
  ).rejects.toMatchObject({ code: "PREVIEW_DISCONNECTED" });
  expect(f.listenerCounts()).toEqual({ messages: 0, closes: 0 });
  expect(f.channel.close).toHaveBeenCalled();
});

test("inactivity classification uses only the authenticated selected offer, not the requested offer", async () => {
  const relay = {
    serverId: "server",
    daemonPublicKeyB64: "key",
    relayEndpoint: "relay",
    relayUseTls: false,
  };
  const direct = {
    version: 2 as const,
    serverId: "server",
    daemonPublicKeyB64: "key",
    direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 443 },
    relay: { endpoint: "relay", useTls: false },
  };
  for (const [requested, selected, expected] of [
    [direct, relay, "relay"],
    [relay, direct, "local"],
    [direct, undefined, undefined],
    [relay, {}, undefined],
  ] as const) {
    const f = channelFixture();
    const transport = Object.assign(f.channel, { selectedOffer: selected });
    const openChannel = vi.fn(async () => transport);
    const client = await createNativeSimulatorChannel({
      ...options(f.channel),
      offer: requested,
      openChannel,
    });
    expect(openChannel).toHaveBeenCalledTimes(1);
    expect(transport.selectedOffer).toBe(selected);
    expect(PreviewOfferSchema.safeParse(transport.selectedOffer).success).toBe(
      expected !== undefined,
    );
    expect(client.inactivityRoute).toBe(expected);
    client.close();
    expect(f.listenerCounts()).toEqual({ messages: 0, closes: 0 });
  }
});

test("takes a frame whose screen is not the shape that was asked for", async () => {
  const f = channelFixture("other-shape");
  const client = await createNativeSimulatorChannel(options(f.channel));
  await expect(client.capture({ width: 2, height: 3 })).resolves.toBeInstanceOf(Uint8Array);
  client.close();
});
