import { expect, test, vi } from "vitest";
import { NativeMediaEngineBridge } from "./media-engine.js";
import type { NativeVideoEngineDaemonMessage } from "@getpaseo/protocol/native-preview-video";

const sourceId = "s".repeat(32);
const sessionId = "r".repeat(32);
function frame() {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, 30);
  view.setUint32(20, 60);
  return {
    sessionId: "capture",
    grantId: "grant",
    generation: 1,
    sequence: 0,
    width: 30,
    height: 60,
    codec: "png" as const,
    bytes,
  };
}
test("engine bridge waits for exact source ACK and closes on signal loss", async () => {
  const bridge = new NativeMediaEngineBridge();
  const controller = new AbortController();
  const sent: NativeVideoEngineDaemonMessage[] = [];
  let pendingFrame:
    | Extract<NativeVideoEngineDaemonMessage, { type: "preview.native.engine.frame.request" }>
    | undefined;
  bridge.register((message) => {
    sent.push(message);
    if (message.type === "preview.native.engine.bind.request")
      bridge.result({
        type: "preview.native.engine.response",
        payload: { requestId: message.requestId, sourceId, ok: true },
      });
    if (message.type === "preview.native.engine.frame.request") pendingFrame = message;
  });
  const source = await bridge.open({
    sourceId,
    sessionId,
    width: 30,
    height: 60,
    signal: controller.signal,
  });
  let resolved = false;
  const delivery = source.frame(frame(), controller.signal).then(() => {
    resolved = true;
    return undefined;
  });
  await Promise.resolve();
  bridge.result({
    type: "preview.native.engine.response",
    payload: { requestId: pendingFrame!.requestId, sourceId: "other".padEnd(32, "s"), ok: true },
  });
  await Promise.resolve();
  expect(resolved).toBe(false);
  bridge.result({
    type: "preview.native.engine.response",
    payload: { requestId: pendingFrame!.requestId, sourceId, ok: true },
  });
  await delivery;
  await expect(source.frame(frame(), controller.signal)).rejects.toThrow("NATIVE_FRAME_INVALID");
  controller.abort();
  expect(sent.at(-1)).toEqual({ type: "preview.native.engine.close", sourceId });
});
test("engine replacement cancels an in-flight frame ACK", async () => {
  const bridge = new NativeMediaEngineBridge();
  bridge.register((message) => {
    if (message.type === "preview.native.engine.bind.request")
      bridge.result({
        type: "preview.native.engine.response",
        payload: { requestId: message.requestId, sourceId, ok: true },
      });
  });
  const signal = new AbortController().signal;
  const source = await bridge.open({ sourceId, sessionId, width: 30, height: 60, signal });
  const rejected = expect(source.frame(frame(), signal)).rejects.toThrow(
    "PREVIEW_ACCESS_UNAVAILABLE",
  );
  bridge.register(vi.fn());
  await rejected;
});

test("encoded Android unit awaits exact source acknowledgement", async () => {
  const bridge = new NativeMediaEngineBridge();
  let pendingUnit:
    | Extract<NativeVideoEngineDaemonMessage, { type: "preview.native.engine.unit.request" }>
    | undefined;
  bridge.register((message) => {
    if (message.type === "preview.native.engine.bind.request")
      bridge.result({
        type: "preview.native.engine.response",
        payload: { requestId: message.requestId, sourceId, ok: true },
      });
    if (message.type === "preview.native.engine.unit.request") pendingUnit = message;
  });
  const controller = new AbortController();
  const source = await bridge.open({
    sourceId,
    sessionId,
    width: 30,
    height: 60,
    signal: controller.signal,
  });
  const unit = {
    codec: "avc1.42e01e",
    format: "annex-b" as const,
    width: 30,
    height: 60,
    bytes: new Uint8Array([0, 0, 0, 1, 0x65, 1]),
    keyframe: true,
    sequence: 0,
    timestampUs: 1000,
    timestampOrigin: "host-arrival" as const,
    discontinuity: false,
    configurationGeneration: 1,
  };
  const delivery = source.unit!(unit, controller.signal);
  await vi.waitFor(() => expect(pendingUnit).toBeDefined());
  expect(pendingUnit).toMatchObject({ sourceId, sessionId, sequence: 0, bytesBase64: "AAAAAWUB" });
  bridge.result({
    type: "preview.native.engine.response",
    payload: { requestId: pendingUnit!.requestId, sourceId: "x".repeat(32), ok: true },
  });
  let done = false;
  void delivery.then(() => {
    done = true;
    return undefined;
  });
  await Promise.resolve();
  expect(done).toBe(false);
  bridge.result({
    type: "preview.native.engine.response",
    payload: { requestId: pendingUnit!.requestId, sourceId, ok: true },
  });
  await delivery;
  await expect(source.unit!(unit, controller.signal)).rejects.toThrow("NATIVE_FRAME_INVALID");
  controller.abort();
});
