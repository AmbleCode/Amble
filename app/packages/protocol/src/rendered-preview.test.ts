import { expect, test } from "vitest";
import {
  RenderedPreviewEngineDaemonMessageSchema,
  RenderedPreviewEngineResultSchema,
  RenderedPreviewRequestSchema,
  RenderedPreviewVideoAckSchema,
} from "./rendered-preview.js";

const access = { credential: "paired-grant", token: "lease-token" };

test("rendered preview wire does not accept a client URL or port", () => {
  const open = { type: "amble.preview.render.open", ...access, width: 800, height: 600 };
  expect(RenderedPreviewRequestSchema.safeParse(open).success).toBe(true);
  expect(RenderedPreviewRequestSchema.safeParse({ ...open, port: 4300 }).success).toBe(false);
  expect(
    RenderedPreviewRequestSchema.safeParse({ ...open, url: "http://127.0.0.1:9999/admin" }).success,
  ).toBe(false);
});

test("video bind accepts only a bounded RTC session on an existing render lease", () => {
  const renderId = "a".repeat(32);
  const sessionId = "b".repeat(32);
  const request = {
    type: "amble.preview.render.video",
    ...access,
    renderId,
    sessionId,
  };
  expect(RenderedPreviewRequestSchema.safeParse(request).success).toBe(true);
  expect(RenderedPreviewRequestSchema.safeParse({ ...request, targetId: "other" }).success).toBe(
    false,
  );
  expect(RenderedPreviewRequestSchema.safeParse({ ...request, sessionId: "short" }).success).toBe(
    false,
  );
  expect(
    RenderedPreviewEngineDaemonMessageSchema.safeParse({
      type: "preview.render.engine.video.request",
      requestId: "req",
      renderId,
      sessionId,
    }).success,
  ).toBe(true);
  expect(
    RenderedPreviewVideoAckSchema.safeParse({
      type: "amble.preview.render.video.ack",
      renderId,
    }).success,
  ).toBe(true);
});

test("persistent frames are optional and cannot change the scoped request shape", () => {
  const frame = {
    type: "amble.preview.render.frame",
    ...access,
    renderId: "a".repeat(32),
  };
  expect(RenderedPreviewRequestSchema.safeParse(frame).success).toBe(true);
  expect(RenderedPreviewRequestSchema.safeParse({ ...frame, persistent: true }).success).toBe(true);
  expect(RenderedPreviewRequestSchema.safeParse({ ...frame, persistent: false }).success).toBe(
    false,
  );
  expect(
    RenderedPreviewRequestSchema.safeParse({ ...frame, url: "http://localhost" }).success,
  ).toBe(false);
});

test("IDE engine request carries only a folder and its answer a loopback port and workbench path", () => {
  const renderId = "b".repeat(32);
  const request = {
    type: "preview.render.engine.ide.request",
    requestId: "req",
    renderId,
    folder: "C:Usersdevproject",
  };
  expect(RenderedPreviewEngineDaemonMessageSchema.safeParse(request).success).toBe(true);
  expect(
    RenderedPreviewEngineDaemonMessageSchema.safeParse({ ...request, port: 4300 }).success,
  ).toBe(false);
  expect(
    RenderedPreviewEngineDaemonMessageSchema.safeParse({ ...request, folder: "" }).success,
  ).toBe(false);
  const result = {
    type: "preview.render.engine.result",
    payload: {
      requestId: "req",
      renderId,
      ok: true,
      ide: { port: 4300, runtimeId: "engine-1", path: "/?folder=%2Fc%3A%2Fproject" },
    },
  };
  expect(RenderedPreviewEngineResultSchema.safeParse(result).success).toBe(true);
  expect(
    RenderedPreviewEngineResultSchema.safeParse({
      ...result,
      payload: { ...result.payload, ide: { ...result.payload.ide, path: "http://elsewhere/" } },
    }).success,
  ).toBe(false);
  expect(
    RenderedPreviewEngineResultSchema.safeParse({
      ...result,
      payload: { ...result.payload, ide: { ...result.payload.ide, port: 70000 } },
    }).success,
  ).toBe(false);
});
