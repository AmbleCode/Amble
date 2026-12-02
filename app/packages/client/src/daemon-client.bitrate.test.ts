import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";

function rig() {
  const client = Object.create(DaemonClient.prototype) as DaemonClient;
  const transport = {};
  const send = vi.fn();
  const sessions = new Map<string, object>();
  Object.assign(client, {
    transport,
    connectionState: { status: "connected" },
    desktopBitrateSessions: sessions,
    desktopBitrateUpdates: new Map(),
    sendNamespacedCorrelatedSessionRequest: send,
  });
  const opened = (capable = true) => ({
    requestId: "open",
    result: {
      status: "opened",
      session: {
        sessionId: "s",
        protocol: "native",
        grant: "desktop-view",
        ...(capable ? { liveBitrateUpdate: true } : {}),
      },
    },
  });
  return { client, transport, send, sessions, opened };
}

test("only the exact transport's admitted capability enables the new discriminator", async () => {
  const f = rig();
  await expect(
    f.client.updateDesktopBitrate({ sessionId: "s", maxBitrateKbps: 2_000 }),
  ).rejects.toThrow("STREAM_UNAVAILABLE");
  expect(f.send).not.toHaveBeenCalled();
  f.send.mockResolvedValueOnce(f.opened(false));
  await f.client.openDesktopSession({ grant: "desktop-view" });
  f.send.mockClear();
  await expect(
    f.client.updateDesktopBitrate({ sessionId: "s", maxBitrateKbps: 2_000 }),
  ).rejects.toThrow();
  expect(f.send).not.toHaveBeenCalled();
  f.send.mockResolvedValueOnce(f.opened());
  await f.client.openDesktopSession({ grant: "desktop-view" });
  f.send.mockResolvedValueOnce({
    requestId: "b",
    result: { status: "applied", maxBitrateKbps: null, effectiveMaxBitrateKbps: 8_000 },
  });
  expect(
    (await f.client.updateDesktopBitrate({ sessionId: "s", maxBitrateKbps: null })).result,
  ).toMatchObject({ status: "applied", effectiveMaxBitrateKbps: 8_000 });
  expect(f.send).toHaveBeenLastCalledWith({
    message: { type: "stream.desktop.bitrate.request", sessionId: "s", maxBitrateKbps: null },
  });
  Object.assign(f.client, { transport: {} });
  f.send.mockClear();
  await expect(
    f.client.updateDesktopBitrate({ sessionId: "s", maxBitrateKbps: 2_000 }),
  ).rejects.toThrow();
  expect(f.send).not.toHaveBeenCalled();
});

test("rapid choices keep only one in flight and the latest queued update", async () => {
  const f = rig();
  f.sessions.set("s", f.transport);
  let finish!: (value: unknown) => void;
  f.send.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  f.send.mockResolvedValue({
    requestId: "last",
    result: { status: "applied", maxBitrateKbps: 4_000, effectiveMaxBitrateKbps: 4_000 },
  });
  const first = f.client.updateDesktopBitrate({ sessionId: "s", maxBitrateKbps: 2_000 });
  const skipped = f.client.updateDesktopBitrate({ sessionId: "s", maxBitrateKbps: 3_000 });
  const last = f.client.updateDesktopBitrate({ sessionId: "s", maxBitrateKbps: 4_000 });
  expect((await skipped).result).toMatchObject({ status: "denied", reason: "busy" });
  expect(f.send).toHaveBeenCalledOnce();
  finish({
    requestId: "first",
    result: { status: "applied", maxBitrateKbps: 2_000, effectiveMaxBitrateKbps: 2_000 },
  });
  await first;
  expect((await last).result).toMatchObject({ maxBitrateKbps: 4_000 });
  expect(f.send).toHaveBeenCalledTimes(2);
});

test("stopped/disconnected sessions reject queued work without retrying unknown results", async () => {
  for (const action of ["stop", "disconnect", "unknown"] as const) {
    const f = rig();
    f.sessions.set("s", f.transport);
    let finish!: (value: unknown) => void;
    f.send.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const first = f.client.updateDesktopBitrate({ sessionId: "s", maxBitrateKbps: 2_000 });
    const last = f.client.updateDesktopBitrate({ sessionId: "s", maxBitrateKbps: 4_000 });
    const caughtFirst = first.catch(() => undefined),
      caughtLast = last.catch(() => undefined);
    if (action === "stop") f.sessions.delete("s");
    if (action === "disconnect")
      Object.assign(f.client, { connectionState: { status: "disconnected" } });
    finish({
      requestId: "first",
      result: { status: "denied", code: "STREAM_UNAVAILABLE", reason: "unknown" },
    });
    await Promise.all([caughtFirst, caughtLast]);
    expect(f.send).toHaveBeenCalledOnce();
  }
});

test("malformed and out-of-range updates never enter transport", async () => {
  const f = rig();
  f.sessions.set("s", f.transport);
  for (const value of [999, 50_001, NaN, 1_000.5, undefined])
    await expect(
      f.client.updateDesktopBitrate({ sessionId: "s", maxBitrateKbps: value! }),
    ).rejects.toThrow();
  expect(f.send).not.toHaveBeenCalled();
});
