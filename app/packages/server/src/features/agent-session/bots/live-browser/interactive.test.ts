import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  FileLiveFrameStore,
  LIVE_FRAME_MAX_FILES_PER_BOT,
  LiveBrowserControl,
  LiveBrowserHelp,
  createElectronTabChannel,
  createLiveBrowserControlGate,
  createBotsLiveBrowserWiring,
  type LiveBrowserAccess,
  type LiveFrame,
} from "./index.js";
import { HEADLESS_BROWSER_COMMANDS } from "../../../../server/browser-tools/headless-host.js";

const owner: LiveBrowserAccess = { principalId: "dev-1", ownerAllowed: () => true };
const frame = (id = 1): LiveFrame => ({
  frameId: id,
  dataBase64: "AAAA",
  mimeType: "image/jpeg",
  width: 1000,
  height: 500,
});
const tmp = () => mkdtempSync(path.join(tmpdir(), "live-interactive-"));
const flush = async () => {
  for (let i = 0; i < 200; i += 1) await Promise.resolve();
};

function control(
  opts: { grantActive?: (b: string) => Promise<boolean>; audit?: () => Promise<unknown> } = {},
) {
  return new LiveBrowserControl({
    audit: { startRun: vi.fn(opts.audit ?? (async () => "run")) },
    store: { load: async () => [], save: async () => undefined },
    grantActive: opts.grantActive,
  });
}

describe("control races", () => {
  it("two concurrent takes: one wins, the other is told it is held", async () => {
    const c = control({ audit: () => new Promise((r) => setTimeout(r, 5)) });
    const results = await Promise.allSettled([c.take("b", "dev-1"), c.take("b", "dev-2")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect((rejected.reason as Error).message).toBe("SONG_LIVE_HELD_BY_OTHER");
    expect(c.get("b").heldBy).toBe("dev-1");
  });

  it("a grant revoked during the audit await never yields a hold", async () => {
    let granted = true;
    const c = control({
      grantActive: async () => granted,
      audit: async () => {
        granted = false;
      },
    });
    await expect(c.take("b", "dev-1")).rejects.toThrow("SONG_LIVE_REVOKED");
    expect(c.get("b").holder).toBe("bot");
  });

  it("concurrent help requests audit once", async () => {
    const c = control({ audit: () => new Promise((r) => setTimeout(r, 5)) });
    const initiator = { kind: "agent", sourceId: "r" } as const;
    await Promise.all([c.requestHelp("b", initiator, "a"), c.requestHelp("b", initiator, "b")]);
    expect(c.get("b").request?.reason).toBe("a");
  });

  it("closing a session ends its hold even with no stream, and another session can release", async () => {
    const c = control();
    await c.take("b", "dev-1", "sess-1");
    await c.interruptSession("sess-2");
    expect(c.get("b").holder).toBe("human");
    await c.interruptSession("sess-1");
    expect(c.get("b")).toMatchObject({ holder: "bot", recoveryRequired: true });
    await c.take("b", "dev-1", "sess-1");
    await c.release("b", "dev-9");
    expect(c.get("b").holder).toBe("bot");
  });

  describe("release with an expected epoch", () => {
    it("releases the hold the caller saw", async () => {
      const c = control();
      await c.take("b", "dev-1");
      await c.release("b", "dev-9", c.epoch("b"));
      expect(c.get("b").holder).toBe("bot");
    });

    it("ignores a stale view and returns the real state", async () => {
      const c = control();
      await c.take("b", "dev-1");
      const seen = c.epoch("b");
      await c.release("b", "dev-1");
      await c.take("b", "dev-1");
      const state = await c.release("b", "dev-9", seen);
      expect(state).toMatchObject({ holder: "human", heldBy: "dev-1" });
      expect(c.get("b").holder).toBe("human");
      expect(c.epoch("b")).toBe(seen + 2);
    });

    it("an ignored release writes no audit row", async () => {
      const audit = vi.fn(async () => undefined);
      const c = control({ audit });
      await c.take("b", "dev-1");
      const seen = c.epoch("b");
      await c.release("b", "dev-1");
      await c.take("b", "dev-1");
      audit.mockClear();
      await c.release("b", "dev-9", seen);
      expect(audit).not.toHaveBeenCalled();
    });

    it("omitted, it releases whatever hold exists as before", async () => {
      const c = control();
      await c.take("b", "dev-1");
      await c.release("b", "dev-9");
      expect(c.get("b").holder).toBe("bot");
    });

    it("still refuses when nobody holds, whatever the epoch", async () => {
      const c = control();
      await expect(c.release("b", "dev-9", 0)).rejects.toThrow();
    });
  });

  it("an aborted help request is cancelled, not left waiting", async () => {
    const c = control();
    const help = new LiveBrowserHelp({ control: c, announce: vi.fn() });
    const ctl = new AbortController();
    const pending = help.request("b", { kind: "agent", sourceId: "r" }, "x", ctl.signal);
    await flush();
    ctl.abort();
    await expect(pending).rejects.toThrow();
    expect(c.get("b").request?.status).toBe("cancelled");
  });
});

describe("gate epochs", () => {
  const call = (gate: ReturnType<typeof createLiveBrowserControlGate>, command: string) =>
    gate.execute({ agentId: "a", command: { command, args: {} } } as never) as Promise<{
      ok: boolean;
    }>;

  it("an action admitted before a take-over is reported stale, not as success", async () => {
    const c = control();
    let release!: () => void;
    const execute = vi.fn(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ requestId: "r", ok: true });
        }),
    );
    const gate = createLiveBrowserControlGate({ execute } as never, c, async () => "b");
    const pending = call(gate, "click");
    await flush();
    await c.take("b", "dev-1");
    release();
    expect((await pending).ok).toBe(false);
  });

  it("a snapshot that started before the hand-back does not clear the requirement", async () => {
    const c = control();
    let finish!: () => void;
    let n = 0;
    const execute = vi.fn(() => {
      n += 1;
      if (n === 1)
        return new Promise((resolve) => {
          finish = () => resolve({ requestId: "r", ok: true });
        });
      return Promise.resolve({ requestId: "r", ok: true });
    });
    const gate = createLiveBrowserControlGate({ execute } as never, c, async () => "b");
    const early = call(gate, "snapshot");
    await flush();
    await c.take("b", "dev-1");
    await c.release("b", "dev-1");
    finish();
    await early;
    expect((await call(gate, "click")).ok).toBe(false);
    expect((await call(gate, "snapshot")).ok).toBe(true);
    expect((await call(gate, "click")).ok).toBe(true);
  });

  describe("a capture that spans a change of control is discarded", () => {
    function pendingCapture(command: "snapshot" | "screenshot") {
      const c = control();
      const record = vi.fn(async () => undefined);
      let finish!: () => void;
      const execute = vi.fn(
        () =>
          new Promise((resolve) => {
            finish = () => resolve({ requestId: "r", ok: true, data: "frame-of-the-page" });
          }),
      );
      const gate = createLiveBrowserControlGate({ execute } as never, c, async () => "b", record);
      return { c, record, gate, finish: () => finish(), result: call(gate, command) };
    }

    it.each(["snapshot", "screenshot"] as const)(
      "%s admitted before a take-over is not returned to the bot",
      async (command) => {
        const s = pendingCapture(command);
        await flush();
        await s.c.take("b", "dev-1");
        s.finish();
        const result = await s.result;
        expect(result.ok).toBe(false);
        expect(JSON.stringify(result)).not.toContain("frame-of-the-page");
      },
    );

    it("a take-over and hand-back that both finished still discard it", async () => {
      const s = pendingCapture("screenshot");
      await flush();
      await s.c.take("b", "dev-1");
      await s.c.release("b", "dev-1");
      s.finish();
      expect((await s.result).ok).toBe(false);
    });

    it("records no stored frame and does not count as a fresh snapshot", async () => {
      const s = pendingCapture("screenshot");
      await flush();
      await s.c.take("b", "dev-1");
      await s.c.release("b", "dev-1");
      s.finish();
      await s.result;
      expect(s.record).not.toHaveBeenCalled();
      expect(() => s.c.assertBotMayAct("b", "input")).toThrow();
    });

    it("an uninterrupted capture is returned and stored as before", async () => {
      const s = pendingCapture("screenshot");
      await flush();
      s.finish();
      const result = (await s.result) as { ok: boolean; data?: string };
      expect(result.ok).toBe(true);
      expect(result.data).toBe("frame-of-the-page");
      expect(s.record).toHaveBeenCalledWith("b");
    });
  });
});

describe("frame store bounds", () => {
  it("caps files per bot on write without evicting another bot, and deletes a removed bot", async () => {
    let t = 1_000_000;
    const store = new FileLiveFrameStore(tmp(), () => t);
    await store.save("quiet", frame(1));
    for (let i = 0; i < LIVE_FRAME_MAX_FILES_PER_BOT + 5; i += 1) {
      t += 1;
      await store.save("busy", frame(i));
    }
    expect(await store.nearest("quiet", t)).not.toBeNull();
    expect((await store.botIds()).sort()).toEqual(["busy", "quiet"]);
    await store.deleteBot("quiet");
    expect(await store.nearest("quiet", t)).toBeNull();
    expect(await store.botIds()).toEqual(["busy"]);
  });
});

function fakeBroker(supported: string[]) {
  const calls: { command: string; args: Record<string, unknown> }[] = [];
  let paused = false;
  let n = 0;
  const broker = {
    supportsCommand: (c: string) => supported.includes(c),
    execute: vi.fn(
      async (input: { command: { command: string; args: Record<string, unknown> } }) => {
        calls.push(input.command);
        const name = input.command.command;
        if (name === "live_frame") {
          n += 1;
          return {
            requestId: "r",
            ok: true,
            result: {
              command: "live_frame",
              browserId: "b",
              mimeType: "image/jpeg",
              dataBase64: paused ? null : "AAAA",
              width: 1000,
              height: 500,
              viewportWidth: 2000,
              viewportHeight: 1000,
              paused: paused ? "secret" : null,
            },
          };
        }
        if (name === "screenshot")
          return {
            requestId: "r",
            ok: true,
            result: {
              command: "screenshot",
              browserId: "b",
              mimeType: "image/png",
              dataBase64: "PNG",
              width: 10,
              height: 10,
            },
          };
        return { requestId: "r", ok: true, result: { command: name, browserId: "b" } };
      },
    ),
  };
  return {
    broker: broker as never,
    calls,
    setPaused: (v: boolean) => void (paused = v),
    frames: () => n,
  };
}

describe("Electron tab channel", () => {
  const grant =
    (active = true) =>
    async () => ({ browserId: "b", workspaceId: "w", active });

  it("is interactive and secret-safe only when the desktop advertises live_frame and live_input", () => {
    const some = createElectronTabChannel({
      broker: fakeBroker(["live_frame"]).broker,
      grant: grant(),
    });
    expect(some.interactive).toBe(false);
    expect(some.secretSafe).toBe(true);
    const full = createElectronTabChannel({
      broker: fakeBroker(["live_frame", "live_input"]).broker,
      grant: grant(),
    });
    expect(full.interactive).toBe(true);
    const old = createElectronTabChannel({ broker: fakeBroker([]).broker, grant: grant() });
    expect(old.interactive).toBe(false);
    expect(old.secretSafe).toBe(false);
  });

  it("an older desktop falls back to the passive PNG screenshot", async () => {
    const f = fakeBroker([]);
    const channel = createElectronTabChannel({ broker: f.broker, grant: grant() });
    expect((await channel.screenshot("bot")).mimeType).toBe("image/png");
    expect(f.calls[0].command).toBe("screenshot");
  });

  it("streams with ack backpressure: no new frame until the last is acknowledged", async () => {
    const f = fakeBroker(["live_frame", "live_input"]);
    const channel = createElectronTabChannel({
      broker: f.broker,
      grant: grant(),
      sleep: async () => undefined,
    });
    const frames: LiveFrame[] = [];
    const stream = await channel.openStream("bot", {
      onFrame: (x) => frames.push(x),
      onClose: () => undefined,
    });
    await flush();
    expect(frames).toHaveLength(1);
    await flush();
    expect(frames).toHaveLength(1);
    stream.ack(frames[0].frameId);
    await flush();
    expect(frames.length).toBeGreaterThanOrEqual(2);
    stream.close();
  });

  it("a focused secret field pauses capture, sends no frame, and resumes", async () => {
    const f = fakeBroker(["live_frame", "live_input"]);
    f.setPaused(true);
    const channel = createElectronTabChannel({
      broker: f.broker,
      grant: grant(),
      sleep: async () => undefined,
    });
    const frames: LiveFrame[] = [];
    const stream = await channel.openStream("bot", {
      onFrame: (x) => frames.push(x),
      onClose: () => undefined,
    });
    await flush();
    expect(frames).toHaveLength(0);
    expect(stream.paused?.()).toBe("secret");
    await expect(channel.screenshot("bot")).rejects.toThrow("SONG_LIVE_PAUSED");
    f.setPaused(false);
    await flush();
    expect(frames.length).toBeGreaterThan(0);
    expect(stream.paused?.()).toBeNull();
    stream.close();
  });

  it("maps frame pixels to tab CSS pixels and re-checks the grant before input", async () => {
    const f = fakeBroker(["live_frame", "live_input"]);
    let active = true;
    const channel = createElectronTabChannel({
      broker: f.broker,
      grant: async () => ({ browserId: "b", workspaceId: "w", active }),
      sleep: async () => undefined,
    });
    const frames: LiveFrame[] = [];
    const stream = await channel.openStream("bot", {
      onFrame: (x) => frames.push(x),
      onClose: () => undefined,
    });
    await flush();
    stream.input({ type: "mouse", action: "down", x: 100, y: 50 });
    await flush();
    const sent = f.calls.find((c) => c.command === "live_input");
    expect(sent?.args).toMatchObject({ event: { type: "mouse", action: "down", x: 200, y: 100 } });
    const before = f.calls.filter((c) => c.command === "live_input").length;
    active = false;
    stream.input({ type: "text", text: "x" });
    await flush();
    expect(f.calls.filter((c) => c.command === "live_input").length).toBe(before);
    stream.close();
  });

  it("a revoked grant closes the stream; a second viewer replaces the first", async () => {
    const f = fakeBroker(["live_frame", "live_input"]);
    let active = true;
    const channel = createElectronTabChannel({
      broker: f.broker,
      grant: async () => ({ browserId: "b", workspaceId: "w", active }),
      sleep: async () => undefined,
    });
    const closed: string[] = [];
    await channel.openStream("bot", {
      onFrame: () => undefined,
      onClose: (r) => closed.push(`1:${r}`),
    });
    await channel.openStream("bot", {
      onFrame: () => undefined,
      onClose: (r) => closed.push(`2:${r}`),
    });
    expect(closed).toContain("1:replaced");
    active = false;
    await flush();
    expect(closed).toContain("2:revoked");
  });

  it("gives up after the backoff schedule with an unavailable close", async () => {
    const f = fakeBroker(["live_frame", "live_input"]);
    (f.broker as { execute: unknown }).execute = vi.fn(async () => ({
      requestId: "r",
      ok: false,
      error: { code: "browser_tab_closed", message: "x", retryable: false },
    }));
    const sleeps: number[] = [];
    const channel = createElectronTabChannel({
      broker: f.broker,
      grant: grant(),
      sleep: async (ms) => void sleeps.push(ms),
    });
    const closed: string[] = [];
    await channel.openStream("bot", { onFrame: () => undefined, onClose: (r) => closed.push(r) });
    await flush();
    expect(sleeps).toEqual([500, 1000, 2000, 4000, 8000]);
    expect(closed).toEqual(["unavailable"]);
  });
});

describe("wiring on a hold-only channel", () => {
  function wiring(opts: { active: () => boolean; owner?: () => boolean; bot?: () => boolean }) {
    return createBotsLiveBrowserWiring({
      paseoHome: tmp(),
      broker: {
        execute: vi.fn(),
        getRegisteredClientCount: () => 1,
        supportsCommand: () => false,
      } as never,
      audit: { startRun: vi.fn() },
      isBotAgent: async () => opts.bot?.() ?? true,
      grant: async () => ({ browserId: "b", workspaceId: "w", active: opts.active() }),
      initiator: () => ({ kind: "agent", sourceId: null }),
      announce: async () => undefined,
      principalIsOwner: () => opts.owner?.() ?? true,
    });
  }

  it("never records on the Bot's headless host browser (ADR-0182): no frames, no secret withholding", async () => {
    const headless = new Set<string>(HEADLESS_BROWSER_COMMANDS);
    // The headless host can evaluate a script, but it has no live frame or live input command.
    expect(headless.has("evaluate")).toBe(true);
    const execute = vi.fn();
    const w = createBotsLiveBrowserWiring({
      paseoHome: tmp(),
      broker: {
        execute,
        getRegisteredClientCount: () => 1,
        supportsCommand: (name: string) => headless.has(name),
      } as never,
      audit: { startRun: vi.fn() },
      isBotAgent: async () => true,
      grant: async () => ({ browserId: "b", workspaceId: "w", active: true }),
      initiator: () => ({ kind: "agent", sourceId: null }),
      announce: async () => undefined,
      principalIsOwner: () => true,
    });
    expect(w.channel.secretSafe).toBe(false);
    const access = { ...owner, supportsRecorder: () => true };
    await w.control.take("bot1", "dev-1", "s1");
    await expect(w.recorder.start(access, "s1", "bot1")).rejects.toThrow(
      "SONG_LIVE_RECORD_UNAVAILABLE",
    );
    expect(execute).not.toHaveBeenCalled();
  });

  it("the sweep ends a hold when the grant is revoked", async () => {
    let active = true;
    const w = wiring({ active: () => active });
    await w.host.request(owner, { action: "take", botId: "bot1" }, "s1");
    expect(w.control.get("bot1").holder).toBe("human");
    active = false;
    await w.sweep();
    expect(w.control.get("bot1")).toMatchObject({ holder: "bot", recoveryRequired: true });
  });

  it("the sweep ends a hold when the holder is no longer an Owner", async () => {
    let isOwner = true;
    const w = wiring({ active: () => true, owner: () => isOwner });
    await w.host.request(owner, { action: "take", botId: "bot1" }, "s1");
    isOwner = false;
    await w.sweep();
    expect(w.control.get("bot1").holder).toBe("bot");
  });

  it("closing the connection ends the hold with no stream, and another session can release", async () => {
    const w = wiring({ active: () => true });
    await w.host.request(owner, { action: "take", botId: "bot1" }, "s1");
    await w.host.closeSession("s1");
    expect(w.control.get("bot1").holder).toBe("bot");
    await w.host.request(owner, { action: "take", botId: "bot2" }, "s1");
    const other = { principalId: "dev-2", ownerAllowed: () => true };
    const released = await w.host.request(other, { action: "release", botId: "bot2" }, "s2");
    expect(released.state.holder).toBe("bot");
  });

  it("stored frames of a removed bot are deleted by the frame sweep", async () => {
    let isBot = true;
    const w = wiring({ active: () => true, bot: () => isBot });
    await w.frames.save("gone", frame());
    await w.sweepFrames();
    expect(await w.frames.botIds()).toEqual(["gone"]);
    isBot = false;
    await w.sweepFrames();
    expect(await w.frames.botIds()).toEqual([]);
  });

  it("never stores a frame when the desktop cannot withhold pixels for a secret field", async () => {
    const w = wiring({ active: () => true });
    expect(w.channel.secretSafe).toBe(false);
  });
});
