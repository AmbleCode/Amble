import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startCloudDesktopCycle, type CloudDesktopCycleEvents } from "./cloud-desktop-cycle";
import { cloudDesktopView } from "./cloud-desktop-model";
import type { BotCloudDesktopPort, BotDesktopStatus } from "./cloud-desktop-model";

const RUNNING: BotDesktopStatus = { state: "running", sessionId: "s1" };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function recorder() {
  const log: string[] = [];
  const state = {
    status: null as BotDesktopStatus | null,
    frame: null as string | null,
    error: null as string | null,
  };
  const events: CloudDesktopCycleEvents = {
    onStatus(status) {
      state.status = status;
      log.push(`status:${status.state}`);
    },
    onFrame(frame) {
      state.frame = frame;
      log.push(`frame:${frame ?? "none"}`);
    },
    onError(code) {
      state.error = code;
      log.push(`error:${code ?? "none"}`);
    },
  };
  return { log, state, events };
}

function fakePort(overrides: Partial<BotCloudDesktopPort> = {}) {
  const port = {
    ensure: vi.fn(async (): Promise<BotDesktopStatus> => ({ state: "starting" })),
    status: vi.fn(async (): Promise<BotDesktopStatus> => RUNNING),
    open: vi.fn(async () => ({ ok: false as const, reason: "NOT_RUNNING" as const })),
    preview: vi.fn(async () => ({ dataBase64: "AAAA" })),
    stop: vi.fn(
      async (): Promise<BotDesktopStatus> => ({ state: "unavailable", reason: "NO_RUNTIME" }),
    ),
    ...overrides,
  };
  return port satisfies BotCloudDesktopPort;
}

async function flush() {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

describe("cloud desktop request cycle", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  // Root cause of the stuck "Starting the bot's cloud desktop" section (2026-11-22): the host's
  // starting request takes longer than the client's request timeout (the control service waits
  // up to 90 s for a machine; the client gave up at 60 s). The old loop treated that single
  // failure as terminal: it never read status again, and the view derived "starting" from an
  // empty status, so a desktop that was running stayed on Starting.
  it("keeps reading status after the starting request fails and reaches running", async () => {
    const port = fakePort({
      ensure: vi.fn(async () => {
        throw new Error("timeout");
      }),
    });
    const { state, events } = recorder();
    const stop = startCloudDesktopCycle(port, events, { intervalMs: 2000 });
    await flush();
    expect(state.status).toEqual(RUNNING);
    expect(state.error).toBeNull();
    expect(port.ensure).toHaveBeenCalledTimes(1);
    expect(port.status).toHaveBeenCalledTimes(1);
    stop();
  });

  it("shows the failure, not Starting, while no status has ever been read", () => {
    const view = cloudDesktopView({
      supported: true,
      online: true,
      status: null,
      error: "SONG_COMPUTER_DESKTOP_UNAVAILABLE",
    });
    expect(view.kind).toBe("unreachable");
    expect(
      cloudDesktopView({ supported: true, online: true, status: null, error: null }).kind,
    ).toBe("starting");
  });

  it("keeps polling after a status read fails and clears the error on the next success", async () => {
    let calls = 0;
    const port = fakePort({
      status: vi.fn(async () => {
        calls += 1;
        if (calls === 1) throw new Error("boom");
        return RUNNING;
      }),
    });
    const { state, events } = recorder();
    const stop = startCloudDesktopCycle(port, events, { intervalMs: 2000 });
    await flush();
    expect(state.error).toBe("SONG_COMPUTER_DESKTOP_UNAVAILABLE");
    await vi.advanceTimersByTimeAsync(2000);
    expect(state.status).toEqual(RUNNING);
    expect(state.error).toBeNull();
    stop();
  });

  it("requests the desktop once and polls status on every later cycle", async () => {
    const port = fakePort({
      status: vi.fn(async (): Promise<BotDesktopStatus> => ({ state: "starting" })),
    });
    const { events } = recorder();
    const stop = startCloudDesktopCycle(port, events, { intervalMs: 2000 });
    await flush();
    await vi.advanceTimersByTimeAsync(6000);
    expect(port.ensure).toHaveBeenCalledTimes(1);
    expect(vi.mocked(port.status).mock.calls.length).toBeGreaterThanOrEqual(3);
    stop();
  });

  it("fetches a preview only while running", async () => {
    const port = fakePort({
      status: vi.fn(async (): Promise<BotDesktopStatus> => ({ state: "starting" })),
    });
    const { events } = recorder();
    const stop = startCloudDesktopCycle(port, events, { intervalMs: 2000 });
    await flush();
    expect(port.preview).not.toHaveBeenCalled();
    stop();
  });

  it("drops late responses after stop (another bot or host, hidden panel)", async () => {
    const ensure = deferred<BotDesktopStatus>();
    const port = fakePort({ ensure: vi.fn(() => ensure.promise) });
    const { log, events } = recorder();
    const stop = startCloudDesktopCycle(port, events, { intervalMs: 2000 });
    stop();
    ensure.resolve(RUNNING);
    await flush();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(log).toEqual([]);
    expect(port.status).not.toHaveBeenCalled();
  });

  it("drops a late preview and stops scheduling once stopped", async () => {
    const preview = deferred<{ dataBase64: string } | null>();
    const port = fakePort({ preview: vi.fn(() => preview.promise) });
    const { state, events } = recorder();
    const stop = startCloudDesktopCycle(port, events, { intervalMs: 2000 });
    await flush();
    stop();
    preview.resolve({ dataBase64: "LATE" });
    await flush();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(state.frame).toBeNull();
    expect(port.status).toHaveBeenCalledTimes(1);
  });

  it("clears the frame when the desktop stops running", async () => {
    const statuses: BotDesktopStatus[] = [RUNNING, { state: "unavailable", reason: "REVOKED" }];
    const port = fakePort({ status: vi.fn(async () => statuses.shift() ?? RUNNING) });
    const { state, events } = recorder();
    const stop = startCloudDesktopCycle(port, events, { intervalMs: 2000 });
    await flush();
    expect(state.frame).toBe("AAAA");
    await vi.advanceTimersByTimeAsync(2000);
    expect(state.status?.state).toBe("unavailable");
    expect(state.frame).toBeNull();
    stop();
  });
});
