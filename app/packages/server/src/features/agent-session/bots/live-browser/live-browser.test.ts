import { describe, expect, it, vi } from "vitest";
import {
  LiveBrowserControl,
  LiveBrowserError,
  LiveBrowserSessionService,
  createLiveBrowserControlGate,
  type LiveBrowserAccess,
  type LiveBrowserChannelPort,
  type LiveFrame,
} from "./index.js";

const frame = (frameId = 1): LiveFrame => ({
  frameId,
  dataBase64: "AAAA",
  mimeType: "image/jpeg" as const,
  width: 10,
  height: 10,
});
const owner = (id = "dev-1"): LiveBrowserAccess => ({ principalId: id, ownerAllowed: () => true });
const denied: LiveBrowserAccess = { principalId: "x", ownerAllowed: () => false };

function setup(opts: { auditFails?: boolean; held?: string[] } = {}) {
  let t = 1000;
  const audit = {
    startRun: vi.fn(async (b: unknown) => {
      if (opts.auditFails) throw new Error("disk");
      return b;
    }),
  };
  const saved: string[][] = [];
  const store = {
    load: async () => opts.held ?? [],
    save: async (ids: string[]) => void saved.push(ids),
  };
  const control = new LiveBrowserControl({ audit, store, now: () => t });
  const stream = { ack: vi.fn(), input: vi.fn(), close: vi.fn() };
  let handlers: { onFrame(f: LiveFrame): void; onClose(r: string): void } | undefined;
  const channel: LiveBrowserChannelPort = {
    interactive: true,
    screenshot: vi.fn(async () => frame()),
    openStream: vi.fn(async (_b, h) => {
      handlers = h;
      return stream;
    }),
  };
  let granted = true;
  const service = new LiveBrowserSessionService({
    control,
    channel,
    grantActive: async () => granted,
  });
  return {
    audit,
    saved,
    control,
    stream,
    channel,
    service,
    handlers: () => handlers!,
    advance: (ms: number) => void (t += ms),
    revokeGrant: () => void (granted = false),
  };
}

const codeOf = async (p: Promise<unknown> | (() => unknown)) => {
  try {
    await (typeof p === "function" ? p() : p);
  } catch (e) {
    return (e as LiveBrowserError).code;
  }
  return null;
};

describe("control state machine", () => {
  it("take audits first, holds, release requires a fresh snapshot", async () => {
    const s = setup();
    await s.control.take("bot1", "dev-1");
    expect(s.audit.startRun).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "live_browser.control_taken",
        initiator: { kind: "person", sourceId: "dev-1" },
        secretRequested: false,
      }),
    );
    expect(() => s.control.assertBotMayAct("bot1", "observe")).toThrow(
      "SONG_LIVE_HUMAN_HAS_CONTROL",
    );
    await s.control.release("bot1", "dev-1");
    expect(() => s.control.assertBotMayAct("bot1", "input")).toThrow("SONG_LIVE_SNAPSHOT_REQUIRED");
    s.control.assertBotMayAct("bot1", "observe");
    s.control.noteFreshSnapshot("bot1");
    s.control.assertBotMayAct("bot1", "input");
  });

  it("refuses take-over when the audit row cannot be written", async () => {
    const s = setup({ auditFails: true });
    expect(await codeOf(s.control.take("bot1", "dev-1"))).toBe("SONG_LIVE_AUDIT_UNAVAILABLE");
    expect(s.control.get("bot1").holder).toBe("bot");
  });

  it("another person cannot take; any Owner can release even if audit fails", async () => {
    const s = setup();
    await s.control.take("bot1", "dev-1");
    expect(await codeOf(s.control.take("bot1", "dev-2"))).toBe("SONG_LIVE_HELD_BY_OTHER");
    s.audit.startRun.mockRejectedValueOnce(new Error("x"));
    // Any Owner may hand back, so a hold left on a closed device can be released elsewhere.
    await s.control.release("bot1", "dev-2");
    expect(await codeOf(s.control.release("bot1", "dev-1"))).toBe("SONG_LIVE_NOT_HOLDER");
    expect(s.control.get("bot1").holder).toBe("bot");
  });

  it("help request waits, becomes taken/completed, and expires after 10 minutes", async () => {
    const s = setup();
    await s.control.requestHelp("bot1", { kind: "schedule", sourceId: "s1" }, "CAPTCHA\n");
    expect(s.control.get("bot1").request).toMatchObject({ status: "waiting", reason: "CAPTCHA " });
    await s.control.take("bot1", "dev-1");
    expect(s.control.get("bot1").request?.status).toBe("taken");
    await s.control.release("bot1", "dev-1");
    expect(s.control.get("bot1").request?.status).toBe("completed");
    await s.control.requestHelp("bot1", { kind: "schedule", sourceId: "s1" }, "login");
    s.advance(10 * 60 * 1000);
    expect(s.control.get("bot1").request?.status).toBe("expired");
  });

  it("interrupt returns control as interrupted and requires recovery", async () => {
    const s = setup();
    await s.control.take("bot1", "dev-1");
    await s.control.interrupt("bot1");
    const st = s.control.get("bot1");
    expect(st).toMatchObject({ holder: "bot", recoveryRequired: true });
    expect(st.request).toBeNull();
    expect(() => s.control.assertBotMayAct("bot1", "observe")).toThrow(
      "SONG_LIVE_RECOVERY_REQUIRED",
    );
    expect(s.saved.at(-1)).toEqual([]);
  });

  it("a persisted hold forces recovery after restart", async () => {
    const s = setup({ held: ["bot9"] });
    await s.control.init();
    expect(s.control.get("bot9")).toMatchObject({ holder: "bot", recoveryRequired: true });
    expect(() => s.control.assertBotMayAct("bot9", "observe")).toThrow(
      "SONG_LIVE_RECOVERY_REQUIRED",
    );
    await s.control.acknowledgeRecovery("bot9");
    expect(() => s.control.assertBotMayAct("bot9", "input")).toThrow("SONG_LIVE_SNAPSHOT_REQUIRED");
  });
});

describe("control gate", () => {
  const input = (command: string, agentId = "a1") =>
    ({ agentId, requestId: "r", command: { command, args: {} } }) as never;

  it("refuses (does not queue) bot actions while a person holds control", async () => {
    const s = setup();
    const execute = vi.fn(async () => ({ requestId: "r", ok: true }) as never);
    const gate = createLiveBrowserControlGate({ execute }, s.control, async (a) =>
      a === "a1" ? "bot1" : null,
    );
    await s.control.take("bot1", "dev-1");
    const res = (await gate.execute(input("click"))) as { ok: boolean; error: { code: string } };
    expect(res.ok).toBe(false);
    expect(res.error.code).toBe("browser_denied");
    expect(execute).not.toHaveBeenCalled();
    await gate.execute(input("list_view_targets"));
    await gate.execute(input("click", "other-agent"));
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("requires a snapshot after hand-back before input", async () => {
    const s = setup();
    const execute = vi.fn(async () => ({ requestId: "r", ok: true }) as never);
    const gate = createLiveBrowserControlGate({ execute }, s.control, async () => "bot1");
    await s.control.take("bot1", "dev-1");
    await s.control.release("bot1", "dev-1");
    expect(((await gate.execute(input("click"))) as { ok: boolean }).ok).toBe(false);
    expect(((await gate.execute(input("snapshot"))) as { ok: boolean }).ok).toBe(true);
    expect(((await gate.execute(input("click"))) as { ok: boolean }).ok).toBe(true);
  });

  it("fails closed when membership cannot be checked", async () => {
    const s = setup();
    const execute = vi.fn();
    const gate = createLiveBrowserControlGate({ execute }, s.control, async () => {
      throw new Error("x");
    });
    expect(((await gate.execute(input("click"))) as { ok: boolean }).ok).toBe(false);
    expect(execute).not.toHaveBeenCalled();
  });
});

describe("session service", () => {
  it("checks Owner access before parsing", async () => {
    const s = setup();
    expect(await codeOf(s.service.screenshot(denied, { junk: 1 }))).toBe("SONG_LIVE_DENIED");
    expect(await codeOf(s.service.screenshot(owner(), { junk: 1 }))).toBe("SONG_LIVE_INVALID");
    expect(await codeOf(() => s.service.state(denied, null))).toBe("SONG_LIVE_DENIED");
  });

  it("passive screenshot needs an active grant", async () => {
    const s = setup();
    expect((await s.service.screenshot(owner(), { botId: "bot1" })).width).toBe(10);
    s.revokeGrant();
    expect(await codeOf(s.service.screenshot(owner(), { botId: "bot1" }))).toBe(
      "SONG_LIVE_REVOKED",
    );
  });

  it("only the holder's session can pull frames and send input; frames honor ack", async () => {
    const s = setup();
    await s.service.take(owner(), "sess-1", { botId: "bot1" });
    s.handlers().onFrame(frame(7));
    expect(await codeOf(s.service.pullFrame(owner(), "sess-2", { botId: "bot1" }))).toBe(
      "SONG_LIVE_NOT_HOLDER",
    );
    expect(await codeOf(s.service.pullFrame(owner("dev-2"), "sess-1", { botId: "bot1" }))).toBe(
      "SONG_LIVE_NOT_HOLDER",
    );
    expect((await s.service.pullFrame(owner(), "sess-1", { botId: "bot1" }))?.frameId).toBe(7);
    expect(await s.service.pullFrame(owner(), "sess-1", { botId: "bot1" })).toBeNull();
    await s.service.ack(owner(), "sess-1", { botId: "bot1" }, 7);
    expect(s.stream.ack).toHaveBeenCalledWith(7);
    await s.service.input(owner(), "sess-1", { botId: "bot1" }, { type: "text", text: "hi" });
    expect(s.stream.input).toHaveBeenCalledWith({ type: "text", text: "hi" });
    // Editing and navigation keys use the same holder and grant checks as text.
    const key = {
      type: "key" as const,
      action: "down" as const,
      key: "Backspace",
      code: "Backspace",
    };
    await s.service.input(owner(), "sess-1", { botId: "bot1" }, key);
    expect(s.stream.input).toHaveBeenCalledWith(key);
    expect(await codeOf(s.service.input(owner(), "sess-2", { botId: "bot1" }, key))).toBe(
      "SONG_LIVE_NOT_HOLDER",
    );
    expect(
      await codeOf(
        s.service.input(owner(), "sess-1", { botId: "bot1" }, { type: "mouse", action: "x" }),
      ),
    ).toBe("SONG_LIVE_INVALID");
  });

  it("revoke closes the stream, drops late frames and interrupts control", async () => {
    const s = setup();
    await s.service.take(owner(), "sess-1", { botId: "bot1" });
    await s.service.revoke("bot1");
    expect(s.stream.close).toHaveBeenCalled();
    s.handlers().onFrame(frame(9));
    expect(await codeOf(s.service.pullFrame(owner(), "sess-1", { botId: "bot1" }))).toBe(
      "SONG_LIVE_NOT_HOLDER",
    );
    expect(s.control.get("bot1")).toMatchObject({ holder: "bot", recoveryRequired: true });
  });

  it("grant lost mid-session revokes on the next call", async () => {
    const s = setup();
    await s.service.take(owner(), "sess-1", { botId: "bot1" });
    s.revokeGrant();
    expect(
      await codeOf(
        s.service.input(owner(), "sess-1", { botId: "bot1" }, { type: "text", text: "a" }),
      ),
    ).toBe("SONG_LIVE_REVOKED");
    expect(s.stream.input).not.toHaveBeenCalled();
    expect(s.stream.close).toHaveBeenCalled();
  });

  it("closing the session or the stream ends the hold; release closes the stream", async () => {
    const s = setup();
    await s.service.take(owner(), "sess-1", { botId: "bot1" });
    await s.service.closeSession("sess-1");
    expect(s.control.get("bot1").holder).toBe("bot");
    await s.service.take(owner(), "sess-1", { botId: "bot1" });
    s.handlers().onClose("net");
    await Promise.resolve();
    await Promise.resolve();
    expect(s.control.get("bot1").holder).toBe("bot");
    await s.service.take(owner(), "sess-1", { botId: "bot1" });
    await s.service.release(owner(), { botId: "bot1" });
    expect(s.stream.close).toHaveBeenCalledTimes(3);
  });

  it("a stream that fails to open rolls the take-over back", async () => {
    const s = setup();
    (s.channel.openStream as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("no chromium"),
    );
    expect(await codeOf(s.service.take(owner(), "sess-1", { botId: "bot1" }))).toBe(
      "SONG_LIVE_UNAVAILABLE",
    );
    expect(s.control.get("bot1").holder).toBe("bot");
  });
});
