import { afterEach, describe, expect, test, vi } from "vitest";
import type { StreamEngineSnapshotResponse } from "@getpaseo/protocol/stream-engine";
import { RemoteStreamEngine } from "./remote-engine.js";

const SCREEN = { id: "screen:0", label: "Main", width: 1920, height: 1080 };
const SIZE = { maxWidth: 1568, maxHeight: 980, quality: 70 };
const IMAGE = {
  status: "image" as const,
  format: "jpeg" as const,
  base64: "QUJD",
  width: 10,
  height: 10,
  capturedAtMs: 1,
};

function rig(options: { snapshot?: boolean; screens?: (typeof SCREEN)[] } = {}) {
  const sent: Array<Record<string, unknown>> = [];
  const engine = new RemoteStreamEngine(
    {
      sources: [],
      capabilities: {
        encoders: ["software"],
        ...(options.snapshot === false ? {} : { nativeSnapshot: true }),
      },
      desktopScreens: options.screens ?? [SCREEN],
    },
    { send: (message) => sent.push(message as Record<string, unknown>) },
  );
  const reply = (patch: Partial<StreamEngineSnapshotResponse["payload"]> = {}) =>
    engine.handleSnapshotResponse({
      type: "stream.engine.snapshot.response",
      payload: {
        requestId: sent.at(-1)!.requestId as string,
        sourceId: "screen:0",
        result: IMAGE,
        ...patch,
      },
    });
  return { engine, sent, reply };
}

afterEach(() => vi.useRealTimers());

describe("daemon snapshot adapter (ADR-0158)", () => {
  test("sends an authorized, bounded request for a listed screen and resolves with the engine's image", async () => {
    const { engine, sent, reply } = rig();
    const pending = engine.snapshot("screen:0", SIZE);
    expect(sent.at(-1)).toMatchObject({
      type: "stream.engine.snapshot.request",
      sourceId: "screen:0",
      authorized: true,
      ...SIZE,
    });
    reply();
    expect(await pending).toEqual(IMAGE);
  });

  test("is unavailable without the capability or a native screen, and names a missing screen", async () => {
    expect(rig({ snapshot: false }).engine.nativeSnapshotAvailable()).toBe(false);
    expect(await rig({ snapshot: false }).engine.snapshot("screen:0", SIZE)).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    expect(rig({ screens: [] }).engine.nativeSnapshotAvailable()).toBe(false);
    expect(await rig().engine.snapshot("screen:9", SIZE)).toEqual({
      status: "unavailable",
      reason: "no-source",
    });
    expect(rig().engine.nativeSnapshotAvailable()).toBe(true);
    expect(rig().engine.listNativeScreens()).toEqual([{ id: "screen:0", name: "Main" }]);
  });

  test("allows one request at a time", async () => {
    const { engine, reply } = rig();
    const first = engine.snapshot("screen:0", SIZE);
    expect(await engine.snapshot("screen:0", SIZE)).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    reply();
    await first;
  });

  test("ignores a reply for another request or another screen and accepts the right one", async () => {
    const { engine, reply } = rig();
    const pending = engine.snapshot("screen:0", SIZE);
    reply({ requestId: "snapshot-other" });
    reply({ sourceId: "screen:1" });
    reply();
    expect(await pending).toEqual(IMAGE);
  });

  test("turns a malformed engine result into an unavailable result instead of passing it through", async () => {
    const { engine, reply } = rig();
    const pending = engine.snapshot("screen:0", SIZE);
    reply({ result: { status: "image", format: "png", base64: "x" } as never });
    expect(await pending).toEqual({ status: "unavailable", reason: "failed" });
  });

  test("times out after five seconds without retrying and frees the slot", async () => {
    vi.useFakeTimers();
    const { engine, sent } = rig();
    const pending = engine.snapshot("screen:0", SIZE);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await pending).toEqual({ status: "unavailable", reason: "failed" });
    expect(
      sent.filter((message) => message.type === "stream.engine.snapshot.request"),
    ).toHaveLength(1);
    const next = engine.snapshot("screen:0", SIZE);
    expect(
      sent.filter((message) => message.type === "stream.engine.snapshot.request"),
    ).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(5_000);
    await next;
  });

  test("never delivers a frame when the screen is removed or the engine is disposed while waiting", async () => {
    const removed = rig();
    const pending = removed.engine.snapshot("screen:0", SIZE);
    removed.engine.updateRegistration({
      sources: [],
      capabilities: { encoders: ["software"], nativeSnapshot: true },
      desktopScreens: [],
    });
    removed.reply();
    expect(await pending).toEqual({ status: "denied", code: "STREAM_REVOKED" });

    const disposed = rig();
    const waiting = disposed.engine.snapshot("screen:0", SIZE);
    disposed.engine.dispose();
    expect(await waiting).toEqual({ status: "denied", code: "STREAM_REVOKED" });
  });

  test("a failing transport reports unavailable instead of hanging", async () => {
    const engine = new RemoteStreamEngine(
      {
        sources: [],
        capabilities: { encoders: ["software"], nativeSnapshot: true },
        desktopScreens: [SCREEN],
      },
      {
        send: () => {
          throw new Error("socket closed");
        },
      },
    );
    expect(await engine.snapshot("screen:0", SIZE)).toEqual({
      status: "unavailable",
      reason: "failed",
    });
  });
});
