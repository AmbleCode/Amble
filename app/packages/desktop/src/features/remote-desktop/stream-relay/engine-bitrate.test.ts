import { expect, test, vi } from "vitest";
import { DesktopStreamEngine } from "./engine.js";
import { EngineCommandSinkAdapter } from "./engine-command-sink.js";
import type { StreamBitrateResult } from "@getpaseo/protocol/remote-desktop";

async function rig(capable = true) {
  let allowed = true,
    sourceAlive = true;
  const updateBitrate = vi.fn(
    async (maxBitrateKbps: number | null): Promise<StreamBitrateResult> => ({
      status: "applied",
      maxBitrateKbps,
      effectiveMaxBitrateKbps: maxBitrateKbps ?? 50_000,
    }),
  );
  const stop = vi.fn(async () => {});
  const start = vi.fn(async () => ({
    updateBitrate,
    stop,
    signal: () => true,
    applyInput: () => ({ status: "accepted" as const }),
  }));
  const engine = new DesktopStreamEngine({
    directory: { list: () => [], has: () => sourceAlive },
    capabilities: {
      encoders: ["software"],
      ...(capable ? { liveBitrateUpdate: true as const } : {}),
    },
    bitrateAllowed: () => allowed,
    pipeline: { supportsLiveBitrate: () => capable, start },
  });
  const sink = new EngineCommandSinkAdapter(engine);
  const opened = await sink.open({
    type: "stream.engine.open.request",
    requestId: "o",
    sessionId: "remote",
    sourceId: "screen",
    grant: "view",
  });
  if (opened.status !== "opened") throw new Error("expected open");
  await Promise.resolve();
  return {
    engine,
    sink,
    opened,
    updateBitrate,
    stop,
    start,
    lock: () => {
      allowed = false;
    },
    sourceLost: () => {
      sourceAlive = false;
    },
  };
}

test("mapped view session tunes its existing capture while input remains denied", async () => {
  const f = await rig();
  try {
    expect(f.opened.liveBitrateUpdate).toBe(true);
    expect(
      await f.sink.updateBitrate({
        type: "stream.engine.bitrate.request",
        requestId: "b",
        sessionId: "remote",
        maxBitrateKbps: 4_000,
      }),
    ).toMatchObject({ status: "applied" });
    expect(f.updateBitrate).toHaveBeenCalledWith(4_000);
    expect(
      (
        await f.sink.input({
          type: "stream.engine.input.request",
          requestId: "i",
          sessionId: "remote",
          event: { kind: "key", key: "a" },
        })
      ).status,
    ).toBe("denied");
    expect(f.start).toHaveBeenCalledOnce();
    expect(f.stop).not.toHaveBeenCalled();
  } finally {
    await f.engine.close();
  }
});

test("unknown mapping and old capture capabilities dispatch nothing", async () => {
  const f = await rig(false);
  try {
    expect(f.opened.liveBitrateUpdate).toBeUndefined();
    for (const sessionId of ["remote", "other"])
      expect(
        (
          await f.sink.updateBitrate({
            type: "stream.engine.bitrate.request",
            requestId: "b",
            sessionId,
            maxBitrateKbps: 4_000,
          })
        ).status,
      ).toBe("denied");
    expect(f.updateBitrate).not.toHaveBeenCalled();
  } finally {
    await f.engine.close();
  }
});

test.each(["lock", "sourceLost", "stop"] as const)(
  "local %s fences pending tuning completion",
  async (action) => {
    const f = await rig();
    let finish!: (result: StreamBitrateResult) => void;
    f.updateBitrate.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    try {
      const pending = f.sink.updateBitrate({
        type: "stream.engine.bitrate.request",
        requestId: "b",
        sessionId: "remote",
        maxBitrateKbps: 4_000,
      });
      expect(
        await f.sink.updateBitrate({
          type: "stream.engine.bitrate.request",
          requestId: "c",
          sessionId: "remote",
          maxBitrateKbps: 5_000,
        }),
      ).toMatchObject({ reason: "busy" });
      if (action === "stop") f.sink.stop("remote");
      else f[action]();
      finish({ status: "applied", maxBitrateKbps: 4_000, effectiveMaxBitrateKbps: 4_000 });
      expect(await pending).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    } finally {
      await f.engine.close();
    }
  },
);
