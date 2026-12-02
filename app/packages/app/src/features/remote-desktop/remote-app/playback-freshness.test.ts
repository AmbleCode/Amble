import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FreshnessState } from "./playback-freshness";
import {
  createFreshnessDriver,
  nativeFreshnessMonitorSource,
  nextFreshnessState,
  readFreshnessSample,
  resolveFreshnessLimits,
  startPlaybackFreshnessMonitor,
} from "./playback-freshness";

const limits = resolveFreshnessLimits({ staleMs: 4_000, cooldownMs: 6_000, maxAttempts: 2 });

describe.each(["module", "authored page"])("bounded recovery await: %s", (engine) => {
  afterEach(() => vi.useRealTimers());
  function fixture(reattach: () => void | Promise<unknown>) {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const create =
      engine === "module"
        ? createFreshnessDriver
        : (new Function(
            `return ${nativeFreshnessMonitorSource()}`,
          )() as typeof createFreshnessDriver);
    let received = 0,
      eligible = true;
    const readStats = vi.fn(async () => report({ framesReceived: ++received }));
    const onState = vi.fn();
    const driver = create({ readStats, reattach, canRecover: () => eligible, onState });
    return {
      driver,
      readStats,
      onState,
      hide: () => {
        eligible = false;
      },
    };
  }
  it("times out never-settling playback and continues sampling within cooldown and budget", async () => {
    const reattach = vi.fn(() => new Promise(() => {}));
    const f = fixture(reattach);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(reattach).toHaveBeenCalledTimes(1);
    const reads = f.readStats.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(f.onState).toHaveBeenLastCalledWith({
      status: "stalled",
      attempts: 1,
      reason: "stalled",
    });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(f.readStats.mock.calls.length).toBeGreaterThan(reads);
    expect(f.onState).toHaveBeenLastCalledWith({
      status: "stalled",
      attempts: 1,
      reason: "cooldown",
    });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(reattach).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(24_000);
    expect(reattach).toHaveBeenCalledTimes(2);
    expect(f.onState).toHaveBeenLastCalledWith({
      status: "exhausted",
      attempts: 2,
      reason: "exhausted",
    });
    f.driver.stop();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("handles asynchronous rejection without replay or refilling the attempt budget", async () => {
    const reattach = vi.fn(() => Promise.reject(new Error("play refused")));
    const f = fixture(reattach);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(reattach).toHaveBeenCalledTimes(1);
    expect(f.onState).toHaveBeenLastCalledWith({
      status: "stalled",
      attempts: 1,
      reason: "stalled",
    });
    await vi.advanceTimersByTimeAsync(14_000);
    expect(reattach).toHaveBeenCalledTimes(1);
    f.driver.stop();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("ignores late completion after timeout, including while a later attempt is pending", async () => {
    let finish!: () => void;
    const reattach = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          if (!finish) finish = resolve;
        }),
    );
    const f = fixture(reattach);
    await vi.advanceTimersByTimeAsync(26_000);
    expect(reattach).toHaveBeenCalledTimes(2);
    const count = f.onState.mock.calls.length,
      timers = vi.getTimerCount();
    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(f.onState).toHaveBeenCalledTimes(count);
    expect(vi.getTimerCount()).toBe(timers);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(f.onState).toHaveBeenLastCalledWith({
      status: "stalled",
      attempts: 2,
      reason: "stalled",
    });
    f.driver.stop();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("stop immediately releases a pending deadline and ignores late rejected completion", async () => {
    let reject!: (error: Error) => void;
    const f = fixture(
      () =>
        new Promise((_resolve, rejectPromise) => {
          reject = rejectPromise;
        }),
    );
    await vi.advanceTimersByTimeAsync(10_000);
    expect(vi.getTimerCount()).toBe(1);
    const publications = f.onState.mock.calls.length,
      reads = f.readStats.mock.calls.length;
    f.driver.stop();
    expect(vi.getTimerCount()).toBe(0);
    reject(new Error("late"));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(f.onState).toHaveBeenCalledTimes(publications);
    expect(f.readStats).toHaveBeenCalledTimes(reads);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("does not publish a timeout result after the owner's visibility/session guard retires", async () => {
    const f = fixture(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(10_000);
    const publications = f.onState.mock.calls.length;
    f.hide();
    await vi.advanceTimersByTimeAsync(12_000);
    expect(f.onState).toHaveBeenCalledTimes(publications);
    f.driver.stop();
    expect(vi.getTimerCount()).toBe(0);
  });
});

const report = (overrides: Record<string, unknown> = {}) => [
  {
    type: "inbound-rtp",
    kind: "video",
    bytesReceived: 1_000,
    framesDecoded: 30,
    ...overrides,
  },
];

describe("playback freshness recovery", () => {
  afterEach(() => vi.useRealTimers());

  it("reads only the two bounded counters it needs", () => {
    expect(
      readFreshnessSample(
        [{ type: "candidate-pair", ip: "private-address" }, ...report({ framesRendered: 30 })],
        1_000,
      ),
    ).toEqual({ atMs: 1_000, frames: 30, bytes: 1_000 });
    expect(readFreshnessSample([], 1_000)).toEqual({ atMs: 1_000 });
    expect(readFreshnessSample(report(), Number.NaN)).toBeNull();
    expect(JSON.stringify(readFreshnessSample(report(), 1_000))).not.toContain("private-address");
  });

  it("clamps every limit to a bounded range", () => {
    expect(resolveFreshnessLimits()).toEqual({
      staleMs: 8_000,
      cooldownMs: 15_000,
      maxAttempts: 2,
    });
    expect(resolveFreshnessLimits({ staleMs: 10, cooldownMs: 10, maxAttempts: 99 })).toEqual({
      staleMs: 2_000,
      cooldownMs: 4_000,
      maxAttempts: 4,
    });
    expect(resolveFreshnessLimits({ maxAttempts: Number.NaN }).maxAttempts).toBe(2);
  });

  it("reads complete received frames without accepting invalid counters", () => {
    expect(readFreshnessSample(report({ framesReceived: 31 }), 1_000)).toEqual({
      atMs: 1_000,
      frames: 30,
      bytes: 1_000,
      receivedFrames: 31,
    });
    expect(readFreshnessSample(report({ framesReceived: -1 }), 1_000)).not.toHaveProperty(
      "receivedFrames",
    );
  });

  it("does not mistake retransmitted bytes without complete frames for a decoder stall", () => {
    let state: FreshnessState | null = null;
    for (let atMs = 0; atMs <= 60_000; atMs += 2_000) {
      const sample = readFreshnessSample(
        report({ bytesReceived: 1_000 + atMs, framesReceived: 30 }),
        atMs,
      )!;
      const decision = nextFreshnessState(state, sample, { limits, canRecover: true });
      expect(decision.status).toBe("fresh");
      expect(decision.attempts).toBe(0);
      state = decision.state;
    }
  });

  it("recovers when complete frames arrive but decoding stops", () => {
    let state: FreshnessState | null = null;
    for (let atMs = 0; atMs <= 6_000; atMs += 2_000) {
      const sample = readFreshnessSample(
        report({
          bytesReceived: 1_000 + atMs,
          framesReceived: 30 + atMs / 100,
        }),
        atMs,
      )!;
      const decision = nextFreshnessState(state, sample, { limits, canRecover: true });
      state = decision.state;
    }
    expect(state?.attempts).toBe(1);
  });

  it("gives the final reattachment its full cooldown before declaring failure", () => {
    const prior: FreshnessState = {
      atMs: 10_000,
      frames: 30,
      bytes: 1_000,
      stallSinceMs: 0,
      attempts: 2,
      lastAttemptMs: 10_000,
    };
    const waiting = nextFreshnessState(
      prior,
      { atMs: 12_000, frames: 30, bytes: 2_000 },
      {
        limits,
        canRecover: true,
      },
    );
    expect(waiting).toMatchObject({ status: "stalled", reason: "cooldown", recover: false });
    expect(
      nextFreshnessState(
        waiting.state,
        { atMs: 16_000, frames: 31, bytes: 3_000 },
        {
          limits,
          canRecover: true,
        },
      ),
    ).toMatchObject({ status: "fresh", reason: "advancing", attempts: 2 });
    expect(
      nextFreshnessState(
        waiting.state,
        { atMs: 16_000, frames: 30, bytes: 3_000 },
        {
          limits,
          canRecover: true,
        },
      ),
    ).toMatchObject({ status: "exhausted", recover: false, attempts: 2 });
  });

  it("does not declare recovery exhausted while the viewer guard is closed", () => {
    expect(
      nextFreshnessState(
        {
          atMs: 10_000,
          frames: 30,
          bytes: 1_000,
          stallSinceMs: 0,
          attempts: 2,
          lastAttemptMs: 10_000,
        },
        { atMs: 30_000, frames: 30, bytes: 3_000 },
        {
          limits,
          canRecover: false,
        },
      ),
    ).toMatchObject({ status: "stalled", reason: "guard", recover: false, attempts: 2 });
  });

  it("resets a changed receive counter without refilling recovery attempts", () => {
    const previous: FreshnessState = {
      atMs: 10_000,
      frames: 30,
      bytes: 1_000,
      receivedFrames: 40,
      stallSinceMs: 0,
      attempts: 1,
      lastAttemptMs: 8_000,
    };
    for (const receivedFrames of [undefined, 10]) {
      expect(
        nextFreshnessState(
          previous,
          {
            atMs: 20_000,
            frames: 30,
            bytes: 2_000,
            receivedFrames,
          },
          { limits, canRecover: true },
        ),
      ).toMatchObject({
        status: "fresh",
        reason: "reset",
        recover: false,
        state: { attempts: 1, lastAttemptMs: 8_000 },
      });
    }
  });

  it.each(["web", "native"])(
    "keeps %s playback alive when only retransmitted bytes arrive",
    async (runtime) => {
      vi.useFakeTimers();
      const create =
        runtime === "web"
          ? createFreshnessDriver
          : (runInNewContext(`(${nativeFreshnessMonitorSource()})`, {
              setTimeout,
              clearTimeout,
              Date,
            }) as typeof createFreshnessDriver);
      let bytes = 1_000;
      let received = 30;
      const reattach = vi.fn();
      const onState = vi.fn();
      const driver = create({
        readStats: async () => report({ bytesReceived: bytes, framesReceived: received }),
        reattach,
        canRecover: () => true,
        onState,
      });
      try {
        for (let sample = 0; sample < 30; sample++) {
          bytes += 1_000;
          await vi.advanceTimersByTimeAsync(2_000);
        }
        expect(reattach).not.toHaveBeenCalled();
        expect(onState.mock.calls.every(([state]) => state.status === "fresh")).toBe(true);
        for (let sample = 0; sample < 6; sample++) {
          bytes += 1_000;
          received += 1;
          await vi.advanceTimersByTimeAsync(2_000);
        }
        expect(reattach).toHaveBeenCalledOnce();
      } finally {
        driver.stop();
      }
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("re-attaches once frames stop while bytes keep arriving, then respects cooldown and budget", () => {
    const box: { current: FreshnessState | null } = { current: null };
    const decide = (atMs: number, frames: number, bytes: number, canRecover = true) => {
      const decision = nextFreshnessState(
        box.current,
        { atMs, frames, bytes },
        { limits, canRecover },
      );
      box.current = decision.state;
      return decision;
    };

    // A healthy stream never asks for recovery.
    expect(decide(0, 30, 1_000).recover).toBe(false);
    expect(decide(2_000, 60, 2_000)).toMatchObject({ status: "fresh", reason: "advancing" });

    // Nothing arriving at all is a transport condition, never a decoder stall.
    expect(decide(4_000, 60, 2_000)).toMatchObject({ status: "fresh", reason: "no-media" });

    // Bytes growing with no new frames for the sustained threshold is a stall.
    expect(decide(6_000, 60, 2_500)).toMatchObject({ status: "fresh", reason: "waiting" });
    expect(decide(8_000, 60, 3_000)).toMatchObject({ status: "fresh", reason: "waiting" });
    expect(decide(10_000, 60, 3_500)).toMatchObject({ status: "recovering", reason: "stalled" });
    expect(box.current?.attempts).toBe(1);

    // Still stalled: the cooldown holds, then the second attempt runs.
    expect(decide(12_000, 60, 4_000)).toMatchObject({ status: "stalled", reason: "cooldown" });
    expect(decide(17_000, 60, 4_500)).toMatchObject({ status: "recovering", attempts: 2 });

    // Budget spent: terminal for the session, never an unbounded retry loop.
    expect(decide(32_000, 60, 5_000)).toMatchObject({ status: "exhausted", reason: "exhausted" });
    expect(decide(62_000, 60, 6_000).recover).toBe(false);
  });

  it("refuses to spend an attempt while the guard is closed", () => {
    const box: { current: FreshnessState | null } = { current: null };
    const decide = (atMs: number, frames: number, bytes: number, canRecover: boolean) => {
      const decision = nextFreshnessState(
        box.current,
        { atMs, frames, bytes },
        { limits, canRecover },
      );
      box.current = decision.state;
      return decision;
    };
    decide(0, 10, 100, true);
    for (let index = 1; index <= 2; index++)
      expect(decide(index * 2_000, 10, 100 + index * 500, false)).toMatchObject({
        status: "fresh",
        reason: "waiting",
      });
    for (let index = 3; index <= 5; index++)
      expect(decide(index * 2_000, 10, 100 + index * 500, false)).toMatchObject({
        status: "stalled",
        reason: "guard",
        recover: false,
      });
    expect(box.current?.attempts).toBe(0);
    // The viewer becomes visible and connected again: recovery still runs.
    expect(decide(12_000, 10, 4_000, true)).toMatchObject({ status: "recovering", attempts: 1 });
  });

  it("restarts its baseline after a counter or stream reset without refilling the budget", () => {
    const box: { current: FreshnessState | null } = { current: null };
    const decide = (atMs: number, frames: number, bytes: number, streamKey?: number) => {
      const decision = nextFreshnessState(
        box.current,
        streamKey === undefined ? { atMs, frames, bytes } : { atMs, frames, bytes, streamKey },
        { limits, canRecover: true },
      );
      box.current = decision.state;
      return decision;
    };
    decide(0, 900, 900, 1);
    for (let index = 1; index <= 3; index++) decide(index * 2_000, 900, 900 + index * 500, 1);
    expect(box.current?.attempts).toBe(1);
    // A new session's counters start from zero: baseline resets, budget does not.
    expect(decide(8_000, 0, 0, 1)).toMatchObject({ status: "fresh", reason: "reset" });
    expect(box.current?.attempts).toBe(1);
    expect(box.current?.lastAttemptMs).toBe(6_000);
    // A new track on the same peer is likewise a reset, not a fresh budget.
    expect(decide(10_000, 5, 5, 2)).toMatchObject({
      status: "fresh",
      reason: "reset",
      attempts: 1,
    });
    // A backwards clock cannot be used to buy a shorter cooldown either.
    expect(decide(2_000, 5, 5, 2)).toMatchObject({ status: "fresh", reason: "reset", attempts: 1 });
    expect(box.current?.attempts).toBe(1);
  });

  it("never lets rare frames buy more than the session attempt budget", () => {
    const box: { current: FreshnessState | null } = { current: null };
    let frames = 10;
    let bytes = 100;
    let at = 0;
    let attempts = 0;
    const decide = () => {
      const decision = nextFreshnessState(
        box.current,
        { atMs: at, frames, bytes },
        { limits, canRecover: true },
      );
      box.current = decision.state;
      if (decision.recover) attempts += 1;
    };
    // A picture that refreshes once per round but freezes in between: each rare
    // frame used to refill the budget, which allowed unbounded re-attaches.
    for (let round = 0; round < 6; round++) {
      for (let sample = 0; sample < 5; sample++) {
        at += 2_000;
        bytes += 500;
        decide();
      }
      at += 2_000;
      bytes += 500;
      frames += 1;
      decide();
    }
    expect(attempts).toBe(limits.maxAttempts);
  });

  it("polls stats, recovers the existing stream and disposes its timer", async () => {
    vi.useFakeTimers();
    let at = 0;
    let bytes = 1_000;
    const reattach = vi.fn();
    const states: string[] = [];
    const stop = startPlaybackFreshnessMonitor({
      readStats: async () => report({ bytesReceived: bytes, framesDecoded: 30 }),
      reattach,
      canRecover: () => true,
      nowMs: () => at,
      staleMs: 4_000,
      cooldownMs: 6_000,
      onState: (update) => states.push(`${update.status}:${update.attempts}`),
    });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(reattach).not.toHaveBeenCalled();
    for (let index = 0; index < 3; index++) {
      at += 2_000;
      bytes += 500;
      await vi.advanceTimersByTimeAsync(2_000);
    }
    expect(reattach).toHaveBeenCalledTimes(1);
    expect(states).toContain("recovering:1");
    stop();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(reattach).toHaveBeenCalledTimes(1);
  });

  it("runs the identical policy through the native page source", async () => {
    vi.useFakeTimers();
    const createNativePlaybackFreshness = new Function(
      `return ${nativeFreshnessMonitorSource()}`,
    )() as typeof createFreshnessDriver;
    let at = 0;
    let bytes = 1_000;
    const reattach = vi.fn();
    const states: string[] = [];
    const driver = createNativePlaybackFreshness({
      readStats: async () => report({ bytesReceived: bytes, framesDecoded: 30 }),
      reattach,
      canRecover: () => true,
      nowMs: () => at,
      staleMs: 4_000,
      cooldownMs: 6_000,
      maxAttempts: 1,
      onState: (update) => states.push(update.status),
    });
    // The documented production budget is two attempts, 15 s apart, after 8 s.
    const defaults = createNativePlaybackFreshness({
      readStats: async () => [],
      reattach: () => {},
      canRecover: () => false,
      onState: () => {},
    });
    expect(defaults.limits).toEqual({ staleMs: 8_000, cooldownMs: 15_000, maxAttempts: 2 });
    defaults.stop();
    for (let index = 0; index < 20; index++) {
      at += 2_000;
      bytes += 500;
      await vi.advanceTimersByTimeAsync(2_000);
    }
    expect(reattach).toHaveBeenCalledTimes(1);
    expect(states).toContain("recovering");
    expect(states).toContain("exhausted");
    driver.stop();
    expect(vi.getTimerCount()).toBe(0);
    expect(driver.limits).toEqual({ staleMs: 4_000, cooldownMs: 6_000, maxAttempts: 1 });
  });

  it("evaluates in an empty page scope with no module globals", async () => {
    vi.useFakeTimers();
    // The authored native page has no imports and no module scope. Evaluating the
    // emitted source in a bare context proves the serialization carries its whole
    // dependency graph; a missing helper would throw ReferenceError here rather
    // than in a test that shares this module's scope.
    const sandbox: Record<string, unknown> = {
      setTimeout: (callback: () => void, delay: number) => setTimeout(callback, delay),
      clearTimeout: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
      Date,
      Math,
      Number,
      Promise,
      Array,
      String,
      Object,
      isRemote: undefined,
    };
    let at = 0;
    let bytes = 1_000;
    const reattach = vi.fn();
    const states: string[] = [];
    const createNativePlaybackFreshness = runInNewContext(
      `(${nativeFreshnessMonitorSource()})`,
      sandbox,
    ) as (config: {
      readStats(): Promise<readonly unknown[]>;
      reattach(): void;
      canRecover(): boolean;
      onState(update: { status: string }): void;
      nowMs(): number;
    }) => { stop(): void; limits: { staleMs: number; cooldownMs: number; maxAttempts: number } };
    const driver = createNativePlaybackFreshness({
      readStats: async () => [
        {
          type: "inbound-rtp",
          kind: "video",
          streamKey: 5,
          bytesReceived: bytes,
          framesDecoded: 30,
          framesRendered: 30,
        },
      ],
      reattach,
      canRecover: () => true,
      onState: (update) => states.push(update.status),
      nowMs: () => at,
    });
    expect(driver.limits).toEqual({ staleMs: 8_000, cooldownMs: 15_000, maxAttempts: 2 });
    // Include the final attempt's full 15-second observation window.
    for (let step = 0; step < 24; step++) {
      at += 2_000;
      bytes += 500;
      await vi.advanceTimersByTimeAsync(2_000);
    }
    // The sample path really executed: a frozen decoder produced two bounded
    // re-attach and then reported the budget as spent.
    expect(reattach).toHaveBeenCalledTimes(2);
    expect(states).toContain("recovering");
    expect(states.at(-1)).toBe("exhausted");
    driver.stop();
  });

  it("keeps a refused re-attach inside the attempt budget", async () => {
    vi.useFakeTimers();
    let at = 0;
    let bytes = 1_000;
    const reattach = vi.fn(() => {
      throw new Error("decoder refused");
    });
    const states: string[] = [];
    const stop = startPlaybackFreshnessMonitor({
      readStats: async () => report({ bytesReceived: bytes, framesDecoded: 30 }),
      reattach,
      canRecover: () => true,
      nowMs: () => at,
      staleMs: 4_000,
      cooldownMs: 6_000,
      maxAttempts: 1,
      onState: (update) => states.push(update.status),
    });
    for (let index = 0; index < 6; index++) {
      at += 2_000;
      bytes += 500;
      await vi.advanceTimersByTimeAsync(2_000);
    }
    expect(reattach).toHaveBeenCalledTimes(1);
    expect(states.at(-1)).toBe("exhausted");
    stop();
  });
});
