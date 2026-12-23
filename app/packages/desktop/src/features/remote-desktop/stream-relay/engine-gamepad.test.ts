import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import type { GamepadViewerMessage } from "@getpaseo/protocol/desktop-gamepad-channel";
import { describe, expect, test, vi } from "vitest";
import type { GamepadHostLink } from "../gamepad/host-link.js";
import { EngineCommandSinkAdapter } from "./engine-command-sink.js";
import { DesktopStreamEngine } from "./engine.js";
import type { StreamCaptureStart } from "./engine.js";

async function rig(options: { gamepad?: boolean; grant?: "view" | "control" } = {}) {
  let time = 50_000;
  const link: GamepadHostLink = {
    message: vi.fn(),
    end: vi.fn(),
    close: vi.fn(),
  };
  let started!: StreamCaptureStart;
  const sendGamepad = vi.fn();
  const engine = new DesktopStreamEngine({
    directory: {
      list: () => [{ sourceId: "display", kind: "command", title: "Display" }],
      has: (id) => id === "display",
    },
    capabilities: { encoders: ["software"], directInput: true as const },
    nowMs: () => time,
    ...(options.gamepad === false ? {} : { gamepad: link }),
    pipeline: {
      start: async (input) => {
        started = input;
        return {
          applyInput: (_event: StreamInputEvent) => ({ status: "accepted" as const }),
          releaseInput: () => {},
          sendGamepad,
          signal: () => true,
          stop: async () => {},
        };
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
    directInput: true as const,
  });
  await Promise.resolve();
  if (opened.status !== "opened") throw new Error("expected session");
  return {
    engine,
    sink,
    link,
    sendGamepad,
    start: () => started,
    lease: (ttlMs: number) =>
      sink.inputLease({
        type: "stream.engine.input.lease",
        sessionId: "daemon-session",
        issuedAtMs: time,
        ttlMs,
      }),
    advance: (ms: number) => {
      time += ms;
    },
  };
}

const probe: GamepadViewerMessage = { type: "gamepad-probe" };

describe("engine gamepad plumbing", () => {
  test("hands the viewer's gamepad messages and a reply path to the host link", async () => {
    const f = await rig();
    expect(f.start().onGamepad).toBeTypeOf("function");
    f.start().onGamepad!(probe);
    expect(f.link.message).toHaveBeenCalledWith(expect.any(String), probe, expect.any(Function));
    const reply = vi.mocked(f.link.message).mock.calls[0]![2];
    reply("text");
    expect(f.sendGamepad).toHaveBeenCalledWith("text");
    await f.engine.close();
  });

  test("a host with no gamepad link leaves the capture start exactly as it was", async () => {
    const f = await rig({ gamepad: false });
    expect(f.start().onGamepad).toBeUndefined();
    await f.engine.close();
  });

  test("a view session never gets a direct channel, so no gamepad path", async () => {
    const f = await rig({ grant: "view" });
    expect(f.start().onGamepad).toBeUndefined();
    await f.engine.close();
  });

  test("authority follows the daemon's lease; a withdrawal ends the pads", async () => {
    const f = await rig();
    f.start().onGamepad!(probe);
    const sessionId = vi.mocked(f.link.message).mock.calls[0]![0];
    expect(f.engine.gamepadAuthorized(sessionId)).toBe(false);
    f.lease(1_000);
    expect(f.engine.gamepadAuthorized(sessionId)).toBe(true);
    f.advance(1_000);
    expect(f.engine.gamepadAuthorized(sessionId)).toBe(false);
    f.lease(1_000);
    f.lease(0);
    expect(f.link.end).toHaveBeenCalledWith(sessionId);
    expect(f.engine.gamepadAuthorized(sessionId)).toBe(false);
    await f.engine.close();
  });

  test("peer loss and session stop end the pads", async () => {
    const f = await rig();
    f.start().onGamepad!(probe);
    const sessionId = vi.mocked(f.link.message).mock.calls[0]![0];
    f.start().onElevatedEnd!();
    expect(f.link.end).toHaveBeenCalledWith(sessionId);
    vi.mocked(f.link.end).mockClear();
    f.sink.stop("daemon-session");
    await Promise.resolve();
    expect(f.link.end).toHaveBeenCalledWith(sessionId);
    await f.engine.close();
  });
});
