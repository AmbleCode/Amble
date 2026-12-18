/**
 * @vitest-environment jsdom
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDesktopWatching, useTakeControlFromAgent } from "./watch";

const host = vi.hoisted(() => ({
  client: null as null | { stopComputerControl: (agentId: string) => Promise<unknown> },
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => host.client,
}));

const stop = vi.fn<(agentId: string) => Promise<unknown>>();

async function take(agentId: string | undefined) {
  const hook = renderHook(() => useTakeControlFromAgent("server", agentId));
  let taken: boolean | undefined;
  await act(async () => {
    taken = await hook.result.current.takeControl();
  });
  return { taken, hook };
}

describe("taking control of a computer an agent is using", () => {
  beforeEach(() => {
    stop.mockReset();
    host.client = { stopComputerControl: stop };
  });

  it("stops that agent's computer control before answering yes", async () => {
    let release!: (value: unknown) => void;
    stop.mockReturnValue(new Promise((resolve) => (release = resolve)));
    const hook = renderHook(() => useTakeControlFromAgent("server", "agent-1"));
    const settled = vi.fn();
    const markSettled = () => settled();
    let pending!: Promise<boolean>;
    await act(async () => {
      pending = hook.result.current.takeControl();
      void pending.finally(markSettled);
    });
    expect(settled).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalledExactlyOnceWith("agent-1");
    let taken: boolean | undefined;
    await act(async () => {
      release({ error: null });
      taken = await pending;
    });
    expect(taken).toBe(true);
    expect(hook.result.current.failed).toBe(false);
  });

  it("stays view only when the computer answers the Stop with an error", async () => {
    stop.mockResolvedValue({ error: "COMPUTER_CONTROL_UNAVAILABLE" });
    const { taken, hook } = await take("agent-1");
    expect(taken).toBe(false);
    expect(hook.result.current.failed).toBe(true);
  });

  it("stays view only when the Stop request fails", async () => {
    stop.mockRejectedValue(new Error("disconnected"));
    const { taken, hook } = await take("agent-1");
    expect(taken).toBe(false);
    expect(hook.result.current.failed).toBe(true);
  });

  it("stays view only when there is no connection to send the Stop on", async () => {
    host.client = null;
    const { taken, hook } = await take("agent-1");
    expect(taken).toBe(false);
    expect(hook.result.current.failed).toBe(true);
  });

  it("clears an earlier failure once a later Stop arrives", async () => {
    stop.mockRejectedValueOnce(new Error("disconnected")).mockResolvedValue({ error: null });
    const { hook } = await take("agent-1");
    expect(hook.result.current.failed).toBe(true);
    let taken: boolean | undefined;
    await act(async () => {
      taken = await hook.result.current.takeControl();
    });
    expect(taken).toBe(true);
    expect(hook.result.current.failed).toBe(false);
  });

  it("has nothing to stop when Remote Desktop was not opened from an agent's chat", async () => {
    const { taken } = await take(undefined);
    expect(taken).toBe(true);
    expect(stop).not.toHaveBeenCalled();
  });
});

describe("open watching viewers", () => {
  it("counts each viewer until it closes", () => {
    const first = useDesktopWatching.getState().begin();
    const second = useDesktopWatching.getState().begin();
    expect(useDesktopWatching.getState().open).toBe(2);
    first();
    expect(useDesktopWatching.getState().open).toBe(1);
    second();
    expect(useDesktopWatching.getState().open).toBe(0);
  });
});
