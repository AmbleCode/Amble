import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { describe, expect, test, vi } from "vitest";
import { EngineCommandSinkAdapter } from "./engine-command-sink.js";
import { DesktopStreamEngine } from "./engine.js";
import type { StreamCaptureStart } from "./engine.js";

interface RigOptions {
  supports?: boolean;
  asks?: boolean;
  grant?: "view" | "control";
}

/** The daemon's side of the bridge: commands in through the real sink and engine. */
async function rig(options: RigOptions = {}) {
  let locked = false;
  let time = 50_000;
  const applyInput = vi.fn((_event: StreamInputEvent) => ({ status: "accepted" as const }));
  const releaseInput = vi.fn();
  let started!: StreamCaptureStart;
  const engine = new DesktopStreamEngine({
    directory: {
      list: () => [{ sourceId: "display", kind: "command", title: "Display" }],
      has: (id) => id === "display",
    },
    capabilities: {
      encoders: ["software"],
      ...(options.supports === false ? {} : { directInput: true as const }),
    },
    inputAllowed: (_source, allowLockedDesktop) => !locked || allowLockedDesktop,
    nowMs: () => time,
    pipeline: {
      start: async (input) => {
        started = input;
        return { applyInput, releaseInput, signal: () => true, stop: async () => {} };
      },
    },
  });
  const sink = new EngineCommandSinkAdapter(engine);
  const opened = await sink.open({
    type: "stream.engine.open.request",
    requestId: "r",
    sessionId: "daemon-session",
    sourceId: "display",
    grant: options.grant ?? "control",
    ...(options.asks === false ? {} : { directInput: true as const }),
  });
  await Promise.resolve();
  if (opened.status !== "opened") throw new Error("expected session");
  const lease = (ttlMs: number, allowLockedDesktop?: boolean) =>
    sink.inputLease({
      type: "stream.engine.input.lease",
      sessionId: "daemon-session",
      issuedAtMs: time,
      ttlMs,
      ...(allowLockedDesktop ? { allowLockedDesktop } : {}),
    });
  return {
    engine,
    sink,
    opened,
    applyInput,
    releaseInput,
    lease,
    start: () => started,
    send: (event: StreamInputEvent = { kind: "key", key: "a", down: true }) =>
      started.onInput?.(event),
    lock: () => {
      locked = true;
    },
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe("host direct input", () => {
  test("applies channel input only while the daemon's confirmation holds", async () => {
    const f = await rig();
    expect(f.opened).toMatchObject({ status: "opened", directInput: true });
    expect(f.start().directInput).toBe(true);
    f.send();
    expect(f.applyInput).not.toHaveBeenCalled();
    f.lease(1_000);
    expect(f.applyInput).toHaveBeenCalledOnce();
    f.send();
    expect(f.applyInput).toHaveBeenCalledTimes(2);
    f.advance(1_000);
    f.send();
    expect(f.applyInput).toHaveBeenCalledTimes(2);
    await f.engine.close();
  });

  test("the local lock check still runs for every direct event", async () => {
    const f = await rig();
    f.lease(1_000);
    f.lock();
    f.send();
    expect(f.applyInput).not.toHaveBeenCalled();
    f.lease(1_000, true);
    f.send();
    expect(f.applyInput).toHaveBeenCalledOnce();
    await f.engine.close();
  });

  test("a withdrawal releases held input", async () => {
    const f = await rig();
    f.lease(1_000);
    f.send();
    f.lease(0);
    expect(f.releaseInput).toHaveBeenCalledOnce();
    f.send();
    expect(f.applyInput).toHaveBeenCalledOnce();
    await f.engine.close();
  });

  test("a stopped or revoked session ignores late input and confirmations", async () => {
    for (const end of ["stop", "revoke"] as const) {
      const f = await rig();
      f.lease(1_000);
      if (end === "stop") f.sink.stop("daemon-session");
      else f.engine.revokeDevice("engine-bridge");
      f.lease(1_000);
      f.send();
      expect(f.applyInput).not.toHaveBeenCalled();
      await f.engine.close();
    }
  });

  test.each([
    ["the engine cannot take it", { supports: false }],
    ["the daemon does not ask", { asks: false }],
    ["the session only views", { grant: "view" as const }],
  ])("no direct input when %s", async (_name, options) => {
    const f = await rig(options);
    expect(f.opened).not.toHaveProperty("directInput");
    expect(f.start().directInput).toBeUndefined();
    expect(f.start().onInput).toBeUndefined();
    f.lease(1_000);
    expect(f.applyInput).not.toHaveBeenCalled();
    await f.engine.close();
  });
});
