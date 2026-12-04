import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FileLiveFrameStore,
  LIVE_FRAME_RETENTION_MS,
  LiveBrowserControl,
  LiveBrowserHelp,
  LiveBrowserSessionService,
  BotsLiveBrowserHost,
  createLiveBrowserControlGate,
  createLiveFrameRecorder,
  createBotsLiveBrowserWiring,
  type LiveBrowserAccess,
  type LiveFrame,
} from "./index.js";

const frame = (id = 1): LiveFrame => ({
  frameId: id,
  dataBase64: "AAAA",
  mimeType: "image/png",
  width: 10,
  height: 10,
});
const owner: LiveBrowserAccess = { principalId: "dev-1", ownerAllowed: () => true };
const tmp = () => mkdtempSync(path.join(tmpdir(), "live-browser-"));

function control(now: () => number = () => Date.now()) {
  return new LiveBrowserControl({
    audit: { startRun: vi.fn(async () => "run") },
    store: { load: async () => [], save: async () => undefined },
    now,
  });
}

afterEach(() => vi.useRealTimers());

describe("help request (agent: I need you)", () => {
  const initiator = { kind: "agent", sourceId: "run-1" } as const;

  it("returns handed_back and requires a fresh snapshot afterwards", async () => {
    const c = control();
    const help = new LiveBrowserHelp({ control: c, announce: vi.fn() });
    const pending = help.request("bot1", initiator, "CAPTCHA");
    await Promise.resolve();
    await c.take("bot1", "dev-1");
    await c.release("bot1", "dev-1");
    expect((await pending).status).toBe("handed_back");
    expect(() => c.assertBotMayAct("bot1", "input")).toThrow("SONG_LIVE_SNAPSHOT_REQUIRED");
  });

  it("an unhandled request stops that step at 10 minutes with exactly one notice", async () => {
    vi.useFakeTimers();
    let t = 0;
    const c = control(() => t);
    const announce = vi.fn(async () => undefined);
    const help = new LiveBrowserHelp({ control: c, announce });
    const pending = help.request("bot1", initiator, "login");
    await vi.advanceTimersByTimeAsync(0);
    t = 10 * 60 * 1000;
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    const result = await pending;
    expect(result.status).toBe("expired");
    expect(result.instruction).toMatch(/Stop this step/);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(c.get("bot1").request?.status).toBe("expired");
  });

  it("raises Owner attention once and clears it when the person takes over", async () => {
    const c = control();
    const attention = vi.fn(async () => undefined);
    const clearAttention = vi.fn(async () => undefined);
    const help = new LiveBrowserHelp({
      control: c,
      announce: vi.fn(),
      attention,
      clearAttention,
    });
    const pending = help.request("bot1", initiator, "CAPTCHA");
    await vi.waitFor(() => expect(attention).toHaveBeenCalledTimes(1));
    // It carries only the Bot id: the free-text reason never reaches the notification owner.
    expect(attention).toHaveBeenCalledWith("bot1");
    // A second waiter joins the same request instead of raising a second notification.
    const second = help.request("bot1", initiator, "CAPTCHA");
    await Promise.resolve();
    expect(attention).toHaveBeenCalledTimes(1);
    await c.take("bot1", "dev-1");
    await vi.waitFor(() => expect(clearAttention).toHaveBeenCalledWith("bot1"));
    await c.release("bot1", "dev-1");
    await expect(pending).resolves.toMatchObject({ status: "handed_back" });
    await expect(second).resolves.toMatchObject({ status: "handed_back" });
  });

  it("clears Owner attention when the request expires", async () => {
    vi.useFakeTimers();
    let t = 0;
    const c = control(() => t);
    const clearAttention = vi.fn(async () => undefined);
    const help = new LiveBrowserHelp({
      control: c,
      announce: vi.fn(async () => undefined),
      attention: vi.fn(async () => undefined),
      clearAttention,
    });
    const pending = help.request("bot1", initiator, "login");
    await vi.advanceTimersByTimeAsync(0);
    t = 10 * 60 * 1000;
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    await expect(pending).resolves.toMatchObject({ status: "expired" });
    expect(clearAttention).toHaveBeenCalledWith("bot1");
  });

  it("an interrupted take-over stops the step; abort rejects the wait", async () => {
    const c = control();
    const help = new LiveBrowserHelp({ control: c, announce: vi.fn() });
    const pending = help.request("bot1", initiator, "x");
    await Promise.resolve();
    await c.take("bot1", "dev-1");
    await c.interrupt("bot1");
    expect((await pending).status).toBe("interrupted");
    const ctl = new AbortController();
    const second = help.request("bot2", initiator, "y", ctl.signal);
    await Promise.resolve();
    ctl.abort();
    await expect(second).rejects.toThrow("SONG_LIVE_UNAVAILABLE");
  });
});

describe("stored frames", () => {
  it("returns the nearest frame in the window and nothing for another bot", async () => {
    let t = 1_000_000;
    const store = new FileLiveFrameStore(tmp(), () => t);
    await store.save("bot1", frame(1));
    expect((await store.nearest("bot1", t))?.frameId).toBe(1);
    expect(await store.nearest("bot2", t)).toBeNull();
    t += 120_000;
    expect(await store.nearest("bot1", t)).toBeNull();
  });

  it("expires after 30 days and rejects oversize frames", async () => {
    let t = 1_000_000;
    const store = new FileLiveFrameStore(tmp(), () => t);
    await store.save("bot1", frame(1));
    t += LIVE_FRAME_RETENTION_MS + 1;
    expect(await store.nearest("bot1", t)).toBeNull();
    await store.save("bot1", { ...frame(2), dataBase64: "A".repeat(6 * 1024 * 1024) });
    t += 10;
    expect(await store.nearest("bot1", t)).toBeNull();
  });

  it("recorder skips capture while a person holds control or recovery is pending", async () => {
    const c = control();
    const save = vi.fn(async () => undefined);
    const capture = vi.fn(async () => frame());
    const record = createLiveFrameRecorder({
      store: { save, nearest: async () => null },
      capture,
      captureBlocked: (id) => {
        const s = c.get(id);
        return s.holder === "human" || s.recoveryRequired;
      },
    });
    await record("bot1");
    expect(save).toHaveBeenCalledTimes(1);
    await c.take("bot1", "dev-1");
    await record("bot1");
    expect(capture).toHaveBeenCalledTimes(1);
    // A take-over that lands while the screenshot is in flight discards the frame.
    await c.release("bot1", "dev-1");
    capture.mockImplementationOnce(async () => {
      await c.take("bot1", "dev-1");
      return frame();
    });
    await record("bot1");
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("the gate records only after non-typing actions", async () => {
    const c = control();
    const record = vi.fn(async () => undefined);
    const execute = vi.fn(async () => ({ requestId: "r", ok: true }) as never);
    const gate = createLiveBrowserControlGate({ execute }, c, async () => "bot1", record);
    const call = (command: string) =>
      gate.execute({ agentId: "a", command: { command, args: {} } } as never);
    await call("click");
    await call("fill");
    await call("type");
    await call("keypress");
    expect(record).toHaveBeenCalledTimes(1);
  });
});

describe("RPC host", () => {
  function host(opts: { granted?: boolean } = {}) {
    const c = control();
    const channel = {
      interactive: false,
      screenshot: vi.fn(async () => frame(5)),
      openStream: vi.fn(),
    };
    const granted = opts.granted ?? true;
    const frames = { save: vi.fn(), nearest: vi.fn(async () => frame(9)) };
    const session = new LiveBrowserSessionService({
      control: c,
      channel,
      grantActive: async () => granted,
    });
    return {
      channel,
      host: new BotsLiveBrowserHost({
        session,
        control: c,
        frames,
        grantActive: async () => granted,
      }),
    };
  }

  it("checks Owner before parsing, then validates", async () => {
    const h = host();
    const denied = { principalId: "x", ownerAllowed: () => false };
    await expect(h.host.request(denied, { junk: 1 }, "s")).rejects.toThrow("SONG_LIVE_DENIED");
    await expect(h.host.request(owner, { action: "nope" }, "s")).rejects.toThrow(
      "SONG_LIVE_INVALID",
    );
  });

  it("passive channel: screenshot works, take is a hold without a stream", async () => {
    const h = host();
    const shot = await h.host.request(owner, { action: "screenshot", botId: "bot1" }, "s");
    expect(shot.frame?.frameId).toBe(5);
    expect(shot.interactive).toBe(false);
    const taken = await h.host.request(owner, { action: "take", botId: "bot1" }, "s");
    expect(taken.state.holder).toBe("human");
    expect(taken.heldByYou).toBe(true);
    expect(h.channel.openStream).not.toHaveBeenCalled();
    const released = await h.host.request(owner, { action: "release", botId: "bot1" }, "s");
    expect(released.state).toMatchObject({ holder: "bot", resumeSnapshotRequired: true });
  });

  it("stored frames need a granted tab; revoked grants are refused", async () => {
    const ok = host();
    const stored = await ok.host.request(
      owner,
      { action: "stored_frame", botId: "bot1", at: 1 },
      "s",
    );
    expect(stored.frame?.frameId).toBe(9);
    const revoked = host({ granted: false });
    await expect(
      revoked.host.request(owner, { action: "stored_frame", botId: "bot1", at: 1 }, "s"),
    ).rejects.toThrow("SONG_LIVE_REVOKED");
    await expect(
      revoked.host.request(owner, { action: "screenshot", botId: "bot1" }, "s"),
    ).rejects.toThrow("SONG_LIVE_REVOKED");
  });
});

describe("wiring", () => {
  const base = () => ({
    paseoHome: tmp(),
    audit: { startRun: vi.fn() },
    isBotAgent: async () => true,
    initiator: () => ({ kind: "agent" as const, sourceId: null }),
    announce: async () => undefined,
  });

  it("advertises the live view only while a host can produce pixels", () => {
    let commands = new Set<string>();
    const wiring = createBotsLiveBrowserWiring({
      ...base(),
      broker: {
        execute: vi.fn(),
        supportsCommand: (command: string) => commands.has(command),
      } as never,
      grant: async () => null,
    });
    expect(wiring.channelAvailable()).toBe(false);
    // A view-only host (lists and focuses targets) is not a live view.
    commands = new Set(["list_view_targets", "focus_view"]);
    expect(wiring.channelAvailable()).toBe(false);
    commands = new Set(["screenshot"]);
    expect(wiring.channelAvailable()).toBe(true);
    commands = new Set(["live_frame", "live_input"]);
    expect(wiring.channelAvailable()).toBe(true);
  });

  it("fails a help request at once when no interactive channel exists", async () => {
    const wiring = createBotsLiveBrowserWiring({
      ...base(),
      broker: {
        execute: vi.fn(),
        supportsCommand: (command: string) => command === "screenshot",
      } as never,
      grant: async () => null,
    });
    // No live_frame/live_input: a person could look but not act, so the Bot must not wait.
    expect(wiring.helpAvailable()).toBe(false);
    expect(() => wiring.requestHelp("bot1", "Sign in")).toThrow("SONG_LIVE_UNAVAILABLE");
    // Nothing was left waiting for a person whose view cannot open.
    expect(wiring.control.get("bot1").request).toBeNull();
  });

  it("accepts the help request when the desktop tab channel is interactive", async () => {
    const wiring = createBotsLiveBrowserWiring({
      ...base(),
      broker: {
        execute: vi.fn(),
        supportsCommand: (command: string) => command === "live_frame" || command === "live_input",
      } as never,
      grant: async () => null,
    });
    expect(wiring.helpAvailable()).toBe(true);
    const waiting = wiring.requestHelp("bot1", "Sign in");
    await vi.waitFor(() => expect(wiring.control.get("bot1").request?.status).toBe("waiting"));
    wiring.control.cancel("bot1");
    await expect(waiting).resolves.toMatchObject({ status: "cancelled" });
  });

  it("the passive channel fails closed without an active grant", async () => {
    const execute = vi.fn();
    const wiring = createBotsLiveBrowserWiring({
      ...base(),
      broker: { execute, getRegisteredClientCount: () => 1 } as never,
      grant: async () => ({ browserId: "b", workspaceId: "w", active: false }),
    });
    await expect(
      wiring.host.request(owner, { action: "screenshot", botId: "bot1" }, "s"),
    ).rejects.toThrow("SONG_LIVE_REVOKED");
    expect(execute).not.toHaveBeenCalled();
  });
});
