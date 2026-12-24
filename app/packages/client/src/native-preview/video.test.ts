import { expect, test, vi } from "vitest";
import { createNativeVideoControl } from "./video.js";
import type { NativeSimulatorTransport } from "./index.js";
import type { NativePreviewBinding } from "@amble/protocol/native-preview";
const binding: NativePreviewBinding = {
  projectId: "project",
  workspaceId: "workspace",
  targetId: "target",
  deviceId: "device",
  sessionId: "native",
  grantId: "grant",
  generation: 1,
  grant: "view",
};
const rtcId = "r".repeat(32);
function fixture(extra: Record<string, unknown> = {}, openDelayMs = 0, deadlineMs = 1000) {
  let listener: (data: string | ArrayBuffer) => void = () => {};
  const sent: Record<string, unknown>[] = [];
  const transport: NativeSimulatorTransport = {
    async send(data) {
      const request = JSON.parse(data as string);
      sent.push(request);
      const reply = () => {
        if (request.type === "amble.native.video.open")
          listener(
            JSON.stringify({
              type: "amble.native.video.opened",
              requestId: request.requestId,
              status: "opened",
              version: 1,
              binding,
              sessionId: rtcId,
              ...extra,
            }),
          );
        if (request.type === "amble.native.video.close")
          listener(
            JSON.stringify({
              type: "amble.native.video.closed",
              requestId: request.requestId,
              sessionId: rtcId,
            }),
          );
        if (request.type === "amble.native.video.signal")
          listener(
            JSON.stringify({
              type: "amble.native.video.signal.ack",
              requestId: request.requestId,
              accepted: true,
            }),
          );
      };
      if (request.type === "amble.native.video.open" && openDelayMs > 0)
        setTimeout(reply, openDelayMs);
      else queueMicrotask(reply);
    },
    message(fn) {
      listener = fn;
      return () => {
        listener = () => {};
      };
    },
    closed() {
      return () => {};
    },
    close() {},
  };
  const result = createNativeVideoControl({
    transport,
    binding,
    deadlineMs,
    exclusive: async (task) => task(),
  });
  return { ...result, sent, emit: (value: unknown) => listener(JSON.stringify(value)) };
}
test("video requests carry exact native binding and ignore foreign session signals", async () => {
  const f = fixture();
  const signal = vi.fn();
  f.control.onSignal(signal);
  await f.control.open();
  const event = {
    type: "amble.native.video.signal",
    binding,
    sessionId: rtcId,
    signal: { kind: "candidate", candidate: "candidate:1 1 udp 1 192.168.1.2 3000 typ host" },
  };
  f.emit({ ...event, binding: { ...binding, grantId: "other" } });
  f.emit({ ...event, sessionId: "x".repeat(32) });
  expect(signal).not.toHaveBeenCalled();
  f.emit(event);
  expect(signal).toHaveBeenCalledOnce();
  expect(await f.control.signal(event.signal as never)).toBe(true);
  await f.control.close();
  expect(
    f.sent.every((request) => JSON.stringify(request.binding) === JSON.stringify(binding)),
  ).toBe(true);
  f.dispose();
});
test("channel disposal ends media listeners and rejects pending requests", async () => {
  const f = fixture();
  const ended = vi.fn();
  f.control.onEnded(ended);
  await f.control.open();
  f.dispose();
  expect(ended).toHaveBeenCalledOnce();
  await expect(f.control.open()).rejects.toThrow();
});

test("closing during open disposes a late admitted media session", async () => {
  const f = fixture();
  const opening = expect(f.control.open()).rejects.toThrow("PREVIEW_DISCONNECTED");
  const closing = f.control.close();
  await Promise.all([opening, closing]);
  expect(f.sent.map((request) => request.type)).toEqual([
    "amble.native.video.open",
    "amble.native.video.close",
  ]);
  f.dispose();
});

test("timed-out media open closes its late admission without closing PNG channel", async () => {
  const f = fixture({}, 30, 5);
  await expect(f.control.open()).rejects.toThrow("PREVIEW_CONNECTION_TIMEOUT");
  await expect(f.control.open({ transport: "relay" })).rejects.toThrow(
    "PREVIEW_CONNECTION_TIMEOUT",
  );
  expect(f.sent).toHaveLength(1);
  await vi.waitFor(() =>
    expect(f.sent.map((request) => request.type)).toEqual([
      "amble.native.video.open",
      "amble.native.video.close",
    ]),
  );
  f.dispose();
});

test("explicit relay returns host TURN credentials and carries requested mode", async () => {
  const iceServers = [{ urls: ["turns:relay.example"], username: "u", credential: "c" }];
  const f = fixture({ transport: "relay", iceServers });
  expect(await f.control.open({ transport: "relay" })).toEqual({
    sessionId: rtcId,
    transport: "relay",
    iceServers,
  });
  expect(f.sent[0]).toMatchObject({ transport: "relay", binding });
  await f.control.close();
  f.dispose();
});
test.each([
  [{}, "relay"],
  [
    {
      transport: "relay",
      iceServers: [{ urls: ["stun:evil.example"], username: "u", credential: "c" }],
    },
    "relay",
  ],
  [{ iceServers: [{ urls: ["turns:relay.example"], username: "u", credential: "c" }] }, undefined],
] as const)(
  "rejects downgrade or unsolicited credentials and closes late admitted session",
  async (extra, transport) => {
    const f = fixture(extra);
    await expect(f.control.open(transport ? { transport } : undefined)).rejects.toThrow(
      "PREVIEW_ACCESS_UNAVAILABLE",
    );
    expect(f.sent[1]).toMatchObject({ type: "amble.native.video.close", sessionId: rtcId });
    f.dispose();
  },
);
