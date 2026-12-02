import { expect, test } from "vitest";
import {
  StreamSessionOpenResultSchema,
  StreamSourceSchema,
  StreamWindowSizeRequestSchema,
  StreamSessionResizeRequestSchema,
} from "./remote-desktop.js";
import { StreamEngineDaemonMessageSchema, StreamEngineHostMessageSchema } from "./stream-engine.js";

test("window sizing is optional for previous clients, hosts and app sources", () => {
  expect(
    StreamSourceSchema.parse({ sourceId: "app", kind: "command", title: "App" }).windowResize,
  ).toBeUndefined();
  expect(
    StreamSessionOpenResultSchema.parse({
      status: "opened",
      sessionId: "s",
      sourceId: "app",
      grant: "view",
      encoder: "software",
    }),
  ).not.toHaveProperty("windowResize");
});

test("all preset orientations and restore have bounded structural wire shapes", () => {
  for (const [width, height] of [
    [640, 360],
    [1280, 720],
    [1920, 1080],
    [3840, 2160],
  ]) {
    expect(StreamWindowSizeRequestSchema.safeParse({ kind: "resize", width, height }).success).toBe(
      true,
    );
    expect(
      StreamWindowSizeRequestSchema.safeParse({ kind: "resize", width: height, height: width })
        .success,
    ).toBe(true);
  }
  expect(StreamWindowSizeRequestSchema.parse({ kind: "restore" })).toEqual({ kind: "restore" });
  for (const invalid of [0, 159, 7681, 1.5, Infinity, NaN, "390"]) {
    expect(
      StreamWindowSizeRequestSchema.safeParse({ kind: "resize", width: invalid, height: 844 })
        .success,
    ).toBe(false);
  }
  expect(StreamWindowSizeRequestSchema.safeParse({ kind: "restore", width: 390 }).success).toBe(
    false,
  );
  expect(
    StreamWindowSizeRequestSchema.safeParse({
      kind: "resize",
      width: 390,
      height: 844,
      rawSourceId: "window:3:0",
    }).success,
  ).toBe(false);
});

test("viewer and engine resize messages preserve host measured dimensions and denial codes", () => {
  const size = { kind: "resize", width: 390, height: 844 };
  expect(
    StreamSessionResizeRequestSchema.parse({
      type: "stream.session.resize.request",
      requestId: "r",
      sessionId: "s",
      size,
    }),
  ).toHaveProperty("size", size);
  expect(
    StreamEngineDaemonMessageSchema.parse({
      type: "stream.engine.resize.request",
      requestId: "r",
      sessionId: "s",
      size,
    }),
  ).toHaveProperty("size", size);
  for (const result of [
    { status: "applied", width: 640, height: 800 },
    { status: "denied", code: "STREAM_RESIZE_CHANGED" },
  ]) {
    expect(
      StreamEngineHostMessageSchema.parse({
        type: "stream.engine.resize.response",
        payload: { requestId: "r", sessionId: "s", result },
      }),
    ).toHaveProperty("payload.result", result);
  }
});
