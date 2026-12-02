import { describe, expect, it, vi } from "vitest";
import { MainThreadActivity, startMainThreadStallMonitor } from "./index.js";

function harness(options: { cpuMs?: () => number; probeFs?: () => Promise<unknown> } = {}) {
  let clock = 0;
  let tick: (() => void) | undefined;
  const warn = vi.fn();
  const activity = new MainThreadActivity(() => clock);
  const monitor = startMainThreadStallMonitor({
    logger: { warn },
    activity,
    intervalMs: 100,
    thresholdMs: 500,
    now: () => clock,
    cpuMs: options.cpuMs ?? (() => 0),
    probeFs: options.probeFs ?? null,
    timers: {
      setInterval: (fn) => {
        tick = fn;
        return 1;
      },
      clearInterval: () => {
        tick = undefined;
      },
    },
    observeGc: false,
  });
  return {
    warn,
    activity,
    monitor,
    advance(ms: number) {
      clock += ms;
      tick?.();
    },
    setClock(ms: number) {
      clock = ms;
    },
    get stopped() {
      return tick === undefined;
    },
  };
}

describe("main-thread stall monitor", () => {
  it("stays silent while the loop keeps up", () => {
    const h = harness();
    for (let i = 0; i < 20; i += 1) h.advance(110);
    expect(h.warn).not.toHaveBeenCalled();
  });

  it("logs one stall with the requests that were running and finished in it", () => {
    const h = harness();
    h.advance(100);
    const endUsage = h.activity.begin("usage.list_reports.request");
    h.activity.begin("provider.install.status.request");
    h.setClock(150);
    endUsage();
    h.advance(1_950); // tick lands at 2_100: 1_900 ms late
    expect(h.warn).toHaveBeenCalledTimes(1);
    const [fields, msg] = h.warn.mock.calls[0]!;
    expect(msg).toBe("main_thread_stall");
    expect(fields.stallMs).toBe(1_900);
    expect(fields.activeRequests).toEqual({ "provider.install.status.request": 1 });
    expect(fields.finishedDuringStall).toEqual(["usage.list_reports.request"]);
  });

  it("never records request values, only the labels it is given", () => {
    const h = harness();
    h.activity.begin("send_agent_message_request");
    h.advance(900);
    expect(JSON.stringify(h.warn.mock.calls[0]![0])).not.toMatch(/requestId|payload/);
  });

  it("keeps a bounded history and cleans up finished labels", () => {
    const h = harness();
    for (let i = 0; i < 500; i += 1) h.activity.begin(`type-${i % 3}`)();
    expect(h.activity.snapshot(0).active).toEqual({});
    expect(h.activity.snapshot(0).finished.length).toBeLessThanOrEqual(8);
  });

  it("a second end call does not undercount another in-flight request", () => {
    const h = harness();
    const end = h.activity.begin("x");
    h.activity.begin("x");
    end();
    end();
    expect(h.activity.snapshot(0).active).toEqual({ x: 1 });
  });

  it("reports the CPU time the process used during the stall", () => {
    let cpu = 0;
    const h = harness({ cpuMs: () => cpu });
    h.advance(100);
    cpu = 40;
    h.advance(1_000);
    expect(h.warn.mock.calls[0]![0].cpuMs).toBe(40);
  });

  it("logs a file-system probe that waited, with the main thread responsive", async () => {
    let finish: (() => void) | undefined;
    const probeFs = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const h = harness({ probeFs });
    h.activity.begin("provider.install.status.request");
    for (let i = 0; i < 10; i += 1) h.advance(100); // the tenth tick starts the probe
    for (let i = 0; i < 20; i += 1) h.advance(100);
    expect(probeFs).toHaveBeenCalledTimes(1); // one probe at a time
    finish!();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.warn).toHaveBeenCalledTimes(1);
    const [fields, msg] = h.warn.mock.calls[0]!;
    expect(msg).toBe("fs_probe_slow");
    expect(fields).toMatchObject({
      waitMs: 2_000,
      loopStallMs: 0,
      activeRequests: { "provider.install.status.request": 1 },
    });
  });

  it("stays silent when the file-system probe returns quickly, even if it fails", async () => {
    const probeFs = vi.fn(() => Promise.reject(new Error("gone")));
    const h = harness({ probeFs });
    for (let i = 0; i < 10; i += 1) h.advance(100);
    await Promise.resolve();
    await Promise.resolve();
    h.advance(100);
    expect(probeFs).toHaveBeenCalledTimes(1);
    expect(h.warn).not.toHaveBeenCalled();
  });

  it("stops its timer", () => {
    const h = harness();
    h.monitor.stop();
    expect(h.stopped).toBe(true);
  });
});
