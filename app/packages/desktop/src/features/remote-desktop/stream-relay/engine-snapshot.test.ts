import { describe, expect, test, vi } from "vitest";
import type { NativeSnapshotResult } from "@getpaseo/protocol/whole-desktop";
import type { StreamCapturePipeline } from "./engine.js";
import { DesktopStreamEngine } from "./engine.js";

const IMAGE: NativeSnapshotResult = {
  status: "image",
  format: "jpeg",
  base64: "QUJD",
  width: 1280,
  height: 720,
  capturedAtMs: 7,
};

function engineWith(options: {
  capture?: (input: {
    sourceId: string;
    maxWidth: number;
    maxHeight: number;
    quality: number;
  }) => Promise<NativeSnapshotResult>;
  withStills?: boolean;
  allowed?: (sourceId: string) => boolean;
  has?: (sourceId: string) => boolean;
  capabilities?: { maxWidth?: number; maxHeight?: number };
}) {
  const capture = vi.fn(options.capture ?? (async () => IMAGE));
  const pipeline: StreamCapturePipeline = { start: vi.fn() };
  const engine = new DesktopStreamEngine({
    directory: {
      list: () => [],
      has: options.has ?? ((sourceId) => sourceId === "screen:0"),
    },
    capabilities: { encoders: ["software"], softwareFallback: true, ...options.capabilities },
    pipeline,
    ...(options.withStills === false ? {} : { stills: { capture } }),
    ...(options.allowed ? { stillAllowed: options.allowed } : {}),
  });
  return { engine, capture };
}

const request = {
  sourceId: "screen:0",
  authorized: true,
  maxWidth: 1568,
  maxHeight: 980,
  quality: 70,
};

describe("engine still frames for agent sessions (ADR-0158)", () => {
  test("advertises nativeSnapshot only when a still capture is wired", () => {
    expect(engineWith({}).engine.getCapabilities().nativeSnapshot).toBe(true);
    expect(
      engineWith({ withStills: false }).engine.getCapabilities().nativeSnapshot,
    ).toBeUndefined();
  });

  test("returns the still for a listed screen without opening a capture session", async () => {
    const { engine, capture } = engineWith({});
    expect(await engine.snapshot(request)).toEqual(IMAGE);
    expect(capture).toHaveBeenCalledWith({
      sourceId: "screen:0",
      maxWidth: 1568,
      maxHeight: 980,
      quality: 70,
    });
  });

  test("requires explicit authority and a wired capture", async () => {
    const { engine, capture } = engineWith({});
    expect(await engine.snapshot({ ...request, authorized: false })).toEqual({
      status: "denied",
      code: "STREAM_ACCESS_DENIED",
    });
    expect(capture).not.toHaveBeenCalled();
    const bare = engineWith({ withStills: false }).engine;
    expect(await bare.snapshot(request)).toEqual({ status: "denied", code: "STREAM_UNAVAILABLE" });
  });

  test("refuses a screen the host does not list and never calls the capture", async () => {
    const { engine, capture } = engineWith({});
    expect(await engine.snapshot({ ...request, sourceId: "screen:9" })).toEqual({
      status: "unavailable",
      reason: "no-source",
    });
    expect(capture).not.toHaveBeenCalled();
  });

  test("reports a locked desktop instead of capturing it", async () => {
    const { engine, capture } = engineWith({ allowed: () => false });
    expect(await engine.snapshot(request)).toEqual({ status: "unavailable", reason: "locked" });
    expect(capture).not.toHaveBeenCalled();
  });

  test("clamps the size to the host capture ceiling", async () => {
    const { engine, capture } = engineWith({ capabilities: { maxWidth: 1280, maxHeight: 720 } });
    await engine.snapshot(request);
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({ maxWidth: 1280, maxHeight: 720 }),
    );
  });

  test("allows one capture at a time and frees the slot afterwards", async () => {
    let release: (value: NativeSnapshotResult) => void = () => undefined;
    const { engine } = engineWith({ capture: () => new Promise((resolve) => (release = resolve)) });
    const first = engine.snapshot(request);
    expect(await engine.snapshot(request)).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    release(IMAGE);
    expect(await first).toEqual(IMAGE);
    const second = engine.snapshot(request);
    release(IMAGE);
    expect(await second).toEqual(IMAGE);
  });

  test("drops a frame when the screen disappears during capture", async () => {
    let listed = true;
    const { engine } = engineWith({
      has: () => listed,
      capture: async () => {
        listed = false;
        return IMAGE;
      },
    });
    expect(await engine.snapshot(request)).toEqual({ status: "denied", code: "STREAM_REVOKED" });
  });

  test("a throwing or malformed capture becomes an unavailable result, never a crash or a raw payload", async () => {
    const thrown = engineWith({ capture: async () => Promise.reject(new Error("boom")) }).engine;
    expect(await thrown.snapshot(request)).toEqual({ status: "unavailable", reason: "failed" });
    const malformed = engineWith({
      capture: async () => ({ status: "image", format: "png", base64: "x" }) as never,
    }).engine;
    expect(await malformed.snapshot(request)).toEqual({ status: "unavailable", reason: "failed" });
  });
});
