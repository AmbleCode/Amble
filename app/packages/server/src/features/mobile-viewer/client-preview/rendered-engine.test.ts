import { describe, expect, it, vi } from "vitest";
import type { RenderedPreviewEngineDaemonMessage } from "@getpaseo/protocol/rendered-preview";
import { RenderedPreviewEngineBridge } from "./rendered-engine.js";

const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("RenderedPreviewEngineBridge", () => {
  it("negotiates authentication explicitly and carries only captured intent and fixed signals", async () => {
    const commands: RenderedPreviewEngineDaemonMessage[] = [];
    const bridge = new RenderedPreviewEngineBridge();
    bridge.register((message) => commands.push(message));
    expect(bridge.supportsAuthentication()).toBe(false);
    const unregister = bridge.register((message) => commands.push(message), true);
    expect(bridge.supportsAuthentication()).toBe(true);
    const opening = bridge.open({
      port: 4321,
      width: 800,
      height: 600,
      signal: new AbortController().signal,
    });
    await nextTurn();
    const opened = commands.at(-1)!;
    if (opened.type !== "preview.render.engine.open.request") throw new Error("missing open");
    bridge.result({
      type: "preview.render.engine.result",
      payload: { requestId: opened.requestId, renderId: opened.renderId, ok: true },
    });
    const browser = await opening;
    const pending = browser.authenticationIntent!();
    await nextTurn();
    const status = commands.at(-1)!;
    if (status.type !== "preview.render.engine.auth.status.request")
      throw new Error("missing auth status");
    const intent = {
      providerId: "google",
      appAttemptId: "a".repeat(32),
      documentId: "d".repeat(32),
    };
    bridge.result({
      type: "preview.render.engine.result",
      payload: {
        requestId: status.requestId,
        renderId: status.renderId,
        ok: true,
        authIntent: intent,
      },
    });
    expect(await pending).toEqual(intent);
    const signal = {
      version: 1 as const,
      appAttemptId: intent.appAttemptId,
      documentId: intent.documentId,
      deadline: { issuedAt: Date.now(), expiresAt: Date.now() + 179000 },
      outcome: "returned" as const,
      completion: { mode: "event" as const, path: "/complete" },
    };
    const delivery = browser.completeAuthentication!(signal);
    await nextTurn();
    const complete = commands.at(-1)!;
    if (complete.type !== "preview.render.engine.auth.complete.request")
      throw new Error("missing completion");
    expect(complete.signal).toEqual(signal);
    bridge.result({
      type: "preview.render.engine.result",
      payload: { requestId: complete.requestId, renderId: complete.renderId, ok: true },
    });
    await delivery;
    unregister();
    expect(browser.closedSignal.aborted).toBe(true);
    expect(bridge.supportsAuthentication()).toBe(false);
  });
  it("announces actual registration and retires availability with the owner", () => {
    const bridge = new RenderedPreviewEngineBridge();
    expect(bridge.available()).toBe(false);
    const unregister = bridge.register(() => {});
    expect(bridge.available()).toBe(true);
    unregister();
    expect(bridge.available()).toBe(false);
  });
  it("sends only the resolved port, bounds frames, and closes on lease revoke", async () => {
    const commands: RenderedPreviewEngineDaemonMessage[] = [];
    const bridge = new RenderedPreviewEngineBridge();
    bridge.register((message) => commands.push(message));
    const controller = new AbortController();
    const opening = bridge.open({ port: 4321, width: 800, height: 600, signal: controller.signal });
    await nextTurn();
    const open = commands[0];
    expect(open).toMatchObject({
      type: "preview.render.engine.open.request",
      port: 4321,
      width: 800,
      height: 600,
    });
    if (!open || open.type !== "preview.render.engine.open.request")
      throw new Error("missing open");
    bridge.result({
      type: "preview.render.engine.result",
      payload: {
        requestId: open.requestId,
        renderId: open.renderId,
        ok: true,
      },
    });
    const browser = await opening;
    const frame = browser.capture();
    await nextTurn();
    const frameCommand = commands[1];
    if (!frameCommand || frameCommand.type !== "preview.render.engine.frame.request")
      throw new Error("missing frame");
    bridge.result({
      type: "preview.render.engine.result",
      payload: {
        requestId: frameCommand.requestId,
        renderId: frameCommand.renderId,
        ok: true,
        jpegBase64: Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64"),
      },
    });
    expect([...(await frame)]).toEqual([0xff, 0xd8, 0xff, 0xd9]);
    controller.abort();
    expect(commands.at(-1)).toMatchObject({
      type: "preview.render.engine.close",
      renderId: open.renderId,
    });
    await expect(browser.capture()).rejects.toThrow("PREVIEW_ACCESS_REVOKED");
  });

  it("asks the owner desktop for an IDE only after it reports support", async () => {
    const commands: RenderedPreviewEngineDaemonMessage[] = [];
    const bridge = new RenderedPreviewEngineBridge();
    bridge.register((message) => commands.push(message));
    expect(bridge.ideAvailable()).toBe(false);
    await expect(bridge.ensureIde("/work/project")).rejects.toThrow("PREVIEW_ACCESS_UNAVAILABLE");
    expect(commands).toHaveLength(0);

    bridge.register((message) => commands.push(message), false, true);
    expect(bridge.ideAvailable()).toBe(true);
    const ensuring = bridge.ensureIde("/work/project");
    await nextTurn();
    const request = commands.at(-1)!;
    if (request.type !== "preview.render.engine.ide.request") throw new Error("missing ide");
    expect(request.folder).toBe("/work/project");
    bridge.result({
      type: "preview.render.engine.result",
      payload: {
        requestId: request.requestId,
        renderId: request.renderId,
        ok: true,
        ide: { port: 4300, runtimeId: "engine-one", path: "/?folder=%2Fwork%2Fproject" },
      },
    });
    expect(await ensuring).toEqual({
      port: 4300,
      runtimeId: "engine-one",
      path: "/?folder=%2Fwork%2Fproject",
    });
  });

  it("fails an IDE request the owner declines or a replaced owner never answers", async () => {
    const commands: RenderedPreviewEngineDaemonMessage[] = [];
    const bridge = new RenderedPreviewEngineBridge();
    bridge.register((message) => commands.push(message), false, true);
    const declined = bridge.ensureIde("/work/project");
    await nextTurn();
    const request = commands.at(-1)!;
    if (request.type !== "preview.render.engine.ide.request") throw new Error("missing ide");
    bridge.result({
      type: "preview.render.engine.result",
      payload: { requestId: request.requestId, renderId: request.renderId, ok: false },
    });
    await expect(declined).rejects.toThrow("PREVIEW_ACCESS_UNAVAILABLE");

    const orphaned = bridge.ensureIde("/work/project");
    await nextTurn();
    bridge.register((message) => commands.push(message));
    await expect(orphaned).rejects.toThrow("PREVIEW_ACCESS_UNAVAILABLE");
    expect(bridge.ideAvailable()).toBe(false);
  });

  it("rejects pending requests when the trusted owner disconnects", async () => {
    const commands: RenderedPreviewEngineDaemonMessage[] = [];
    const bridge = new RenderedPreviewEngineBridge();
    const unregister = bridge.register((message) => commands.push(message));
    const opening = bridge.open({
      port: 80,
      width: 320,
      height: 240,
      signal: new AbortController().signal,
    });
    await nextTurn();
    unregister();
    await expect(opening).rejects.toThrow("PREVIEW_ACCESS_UNAVAILABLE");
  });
});

it("host cancellation and IPC timeout retire the exact queued completion request", async () => {
  for (const reason of ["expiry", "timeout"]) {
    const commands: RenderedPreviewEngineDaemonMessage[] = [];
    const bridge = new RenderedPreviewEngineBridge();
    bridge.register((message) => commands.push(message), true);
    const opening = bridge.open({
      port: 4321,
      width: 800,
      height: 600,
      signal: new AbortController().signal,
    });
    const opened = commands.at(-1)!;
    if (opened.type !== "preview.render.engine.open.request") throw new Error("missing open");
    bridge.result({
      type: "preview.render.engine.result",
      payload: { requestId: opened.requestId, renderId: opened.renderId, ok: true },
    });
    const browser = await opening;
    const delivery = new AbortController();
    if (reason === "timeout") vi.useFakeTimers();
    try {
      const pending = browser.completeAuthentication!(
        {
          version: 1,
          appAttemptId: "a".repeat(32),
          outcome: "returned",
          deadline: { issuedAt: Date.now(), expiresAt: Date.now() + 179000 },
          completion: { mode: "event", path: "/complete" },
        },
        delivery.signal,
      );
      const complete = commands.at(-1)!;
      if (complete.type !== "preview.render.engine.auth.complete.request")
        throw new Error("missing completion");
      const rejected = expect(pending).rejects.toThrow(
        reason === "expiry" ? "PREVIEW_AUTH_EXPIRED" : "PREVIEW_CLIENT_UNAVAILABLE",
      );
      if (reason === "expiry") delivery.abort(new Error("PREVIEW_AUTH_EXPIRED"));
      else await vi.advanceTimersByTimeAsync(8000);
      await rejected;
      expect(commands.at(-1)).toEqual({
        type: "preview.render.engine.auth.abort",
        requestId: complete.requestId,
        renderId: complete.renderId,
      });
      bridge.result({
        type: "preview.render.engine.result",
        payload: { requestId: complete.requestId, renderId: complete.renderId, ok: true },
      });
    } finally {
      vi.useRealTimers();
      await browser.close();
    }
  }
});
