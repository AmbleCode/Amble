import { describe, expect, it, vi } from "vitest";
import type { HostWakeStatus } from "@/features/host-presence/host-wake/trigger";
import { runWakeAndConnect, type WakeConnectPhase } from "./wake-connect";

function harness(options: {
  status: HostWakeStatus | Error;
  connectAfterPolls?: number;
  alreadyConnected?: boolean;
}) {
  const phases: WakeConnectPhase["kind"][] = [];
  let polls = 0;
  const wake = vi.fn(async () => {
    if (options.status instanceof Error) throw options.status;
    return options.status;
  });
  const run = (extra: { waitMs?: number; signal?: AbortSignal } = {}) =>
    runWakeAndConnect({
      wake,
      isConnected: () => {
        if (options.alreadyConnected) return true;
        polls += 1;
        return options.connectAfterPolls !== undefined && polls > options.connectAfterPolls;
      },
      onPhase: (phase) => phases.push(phase.kind),
      sleep: async () => undefined,
      pollMs: 1_000,
      ...extra,
    });
  return { phases, wake, run };
}

describe("runWakeAndConnect", () => {
  it("does not send a packet when the computer is already connected", async () => {
    const h = harness({ status: { status: "sent", count: 1 }, alreadyConnected: true });
    expect((await h.run()).kind).toBe("connected");
    expect(h.wake).not.toHaveBeenCalled();
  });

  it("wakes, waits and reports connected", async () => {
    const h = harness({ status: { status: "sent", count: 2 }, connectAfterPolls: 3 });
    expect((await h.run()).kind).toBe("connected");
    expect(h.phases).toEqual(["waking", "waiting", "connected"]);
    expect(h.wake).toHaveBeenCalledTimes(1);
  });

  it("keeps waiting after the trigger reports no response", async () => {
    const h = harness({ status: { status: "no-response" }, connectAfterPolls: 5 });
    expect((await h.run()).kind).toBe("connected");
  });

  it("gives up after the bounded wait", async () => {
    const h = harness({ status: { status: "sent", count: 1 } });
    expect((await h.run({ waitMs: 5_000 })).kind).toBe("timed-out");
    expect(h.phases.at(-1)).toBe("timed-out");
  });

  it("passes the typed denial code through and never waits", async () => {
    const h = harness({
      status: { status: "denied", code: "WAKE_PERMISSION_DENIED", message: "Not set up." },
    });
    const result = await h.run();
    expect(result).toEqual({ kind: "denied", code: "WAKE_PERMISSION_DENIED" });
    expect(h.phases).toEqual(["waking", "denied"]);
  });

  it("treats a throwing sender as a denial", async () => {
    const h = harness({ status: new Error("boom") });
    expect((await h.run()).kind).toBe("denied");
  });

  it("stops quietly when cancelled", async () => {
    const controller = new AbortController();
    const h = harness({ status: { status: "sent", count: 1 } });
    const pending = h.run({ signal: controller.signal });
    controller.abort();
    expect((await pending).kind).toBe("idle");
    expect(h.phases).not.toContain("timed-out");
    expect(h.phases).not.toContain("connected");
  });
});
