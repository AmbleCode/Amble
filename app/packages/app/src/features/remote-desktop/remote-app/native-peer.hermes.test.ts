import { runInNewContext } from "node:vm";
import { expect, test, vi } from "vitest";
import { nativePeerPage } from "./native-peer";
import { nativeStatsSanitizerSource } from "./signals";
import { nativeTrackpadPointerSource } from "./pointer-mode";

function bytecodeSource<T>(create: () => T): T {
  const spy = vi
    .spyOn(Function.prototype, "toString")
    .mockReturnValue("function helper() { [bytecode] }");
  try {
    return create();
  } finally {
    spy.mockRestore();
  }
}

test.each([false, true])("Hermes-authored page answers an offer; control=%s", async (control) => {
  const html = bytecodeSource(() => nativePeerPage({ control, zoom: true, audio: true }));
  const messages: Record<string, unknown>[] = [];
  const timers = new Map<number, () => void>();
  const listeners = new Map<string, (() => void)[]>();
  const listen = (name: string, listener: () => void) => {
    listeners.set(name, [...(listeners.get(name) ?? []), listener]);
  };
  let sequence = 0;
  const video = {
    muted: true,
    srcObject: null,
    style: {},
    play: async () => undefined,
    addEventListener: listen,
  };
  const peer = {
    connectionState: "connecting",
    localDescription: null as { type: string; sdp: string } | null,
    setRemoteDescription: vi.fn(async () => undefined),
    createAnswer: vi.fn(async () => ({ type: "answer", sdp: "test-only-answer" })),
    setLocalDescription: vi.fn(async (description: { type: string; sdp: string }) => {
      peer.localDescription = description;
    }),
    addIceCandidate: vi.fn(async () => undefined),
  };
  const window = {
    ReactNativeWebView: { postMessage: (raw: string) => messages.push(JSON.parse(raw)) },
    addEventListener: listen,
    __ambleRemoteAppIce: (_servers: unknown[]) => {},
    __ambleRemoteAppSignal: (_signal: unknown) => {},
  };
  runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)![1], {
    window,
    document: {
      hidden: false,
      getElementById: () => video,
      addEventListener: listen,
    },
    RTCPeerConnection: function () {
      return peer;
    },
    setTimeout: (callback: () => void) => {
      timers.set(++sequence, callback);
      return sequence;
    },
    clearTimeout: (id: number) => timers.delete(id),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  });
  window.__ambleRemoteAppIce([]);
  window.__ambleRemoteAppSignal({ kind: "offer", sdp: "test-only-offer" });
  for (let index = 0; index < 12; index++) await Promise.resolve();
  expect(messages).toContainEqual({
    type: "answer",
    signal: { kind: "answer", sdp: "test-only-answer" },
  });
  expect(messages.some((message) => message.type === "error")).toBe(false);
  expect(peer.setRemoteDescription).toHaveBeenCalledTimes(1);
  expect(peer.createAnswer).toHaveBeenCalledTimes(1);
  expect(listeners.has("keydown")).toBe(control);
  for (const listener of listeners.get("pagehide") ?? []) listener();
  expect(timers.size).toBe(0);
});

test("Hermes-independent stats source retains bounded private-field denial", () => {
  const sanitize = new Function(`return ${bytecodeSource(nativeStatsSanitizerSource)}`)();
  const result = sanitize(
    new Map([
      [
        "private-track",
        {
          id: "private-track",
          type: "inbound-rtp",
          kind: "video",
          bytesReceived: 120,
          framesDecoded: 4,
          frameWidth: 20000,
          address: "192.0.2.1",
          credential: "test-only-private",
        },
      ],
    ]),
  );
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({ bytesReceived: 120, framesDecoded: 4 });
  expect(result[0].frameWidth).toBeUndefined();
  expect(JSON.stringify(result)).not.toMatch(/private-track|192\.0\.2\.1|test-only-private/);
});

test("Hermes-independent trackpad source releases held input without a cancelled tap", () => {
  const create = new Function(
    `${bytecodeSource(nativeTrackpadPointerSource)}; return createTrackpadPointer;`,
  )();
  const events: Record<string, unknown>[] = [];
  const trackpad = create(
    (event: Record<string, unknown>) => events.push(event),
    () => {},
    () => {},
  );
  trackpad.begin({ pointerId: 1, clientX: 10, clientY: 10 });
  trackpad.end({ pointerId: 1, clientX: 10, clientY: 10 }, true);
  expect(events).toHaveLength(0);
  trackpad.setDragging(true);
  trackpad.release();
  expect(events.map((event) => event.down)).toEqual([true, false]);
  expect(events.every((event) => event.space === "normalized")).toBe(true);
});
