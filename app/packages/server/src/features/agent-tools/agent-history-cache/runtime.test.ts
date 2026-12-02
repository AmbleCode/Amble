import { describe, expect, it, vi } from "vitest";
import type { AgentTimelineFetchResult } from "../../../server/agent/agent-timeline-store-types.js";
import { createAgentHistoryCacheRuntime } from "./runtime.js";
import type { AgentHistoryCache } from "./store.js";

const agent = {
  id: "chat-1",
  provider: "codex",
  cwd: "/project",
  persistence: { provider: "codex", sessionId: "thread-1" },
};
const page: AgentTimelineFetchResult = {
  epoch: "epoch-1",
  direction: "tail",
  reset: false,
  staleCursor: false,
  gap: false,
  window: { minSeq: 0, maxSeq: 0, nextSeq: 1 },
  startSeq: null,
  endSeq: null,
  hasOlder: false,
  hasNewer: false,
  rows: [],
};
function setup() {
  const cache: AgentHistoryCache = {
    capture: vi.fn(() => () => true),
    read: vi.fn(async () => null),
    put: vi.fn(async () => {}),
    delete: vi.fn(async () => {}),
    prune: vi.fn(async () => {}),
    flush: vi.fn(async () => {}),
    dispose: vi.fn(async () => {}),
  };
  const readRecord = vi.fn(async () => agent);
  const resolveProjectId = vi.fn(async () => "project-1");
  return { cache, readRecord, resolveProjectId };
}

describe("chat snapshot callback lifetime", () => {
  it("prunes at startup and hourly, and releases its cleanup timer", async () => {
    vi.useFakeTimers();
    const ports = setup();
    const runtime = createAgentHistoryCacheRuntime(ports);
    try {
      expect(ports.cache.prune).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
      expect(ports.cache.prune).toHaveBeenCalledTimes(2);
      await runtime.dispose();
      await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
      expect(ports.cache.prune).toHaveBeenCalledTimes(2);
    } finally {
      await runtime.dispose();
      vi.useRealTimers();
    }
  });
  it("coalesces streaming snapshots and flushes only the latest page", async () => {
    const ports = setup();
    const runtime = createAgentHistoryCacheRuntime({ ...ports, delayMs: 60000 });
    runtime.onTimelineSnapshot(agent, page);
    const latest = { ...page, epoch: "epoch-2" };
    runtime.onTimelineSnapshot(agent, latest);
    await runtime.flush();
    expect(ports.cache.put).toHaveBeenCalledOnce();
    expect(ports.cache.put).toHaveBeenCalledWith(agent.id, expect.anything(), latest);
    await runtime.dispose();
  });

  it("does not resurrect a deleted snapshot after asynchronous scope resolution", async () => {
    const ports = setup();
    let complete!: (value: string) => void;
    ports.resolveProjectId.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const runtime = createAgentHistoryCacheRuntime(ports);
    runtime.onTimelineSnapshot(agent, page);
    const flushing = runtime.flush();
    runtime.onTimelineInvalidated(agent.id);
    complete("project-1");
    await flushing;
    expect(ports.cache.delete).toHaveBeenCalledWith(agent.id);
    expect(ports.cache.put).not.toHaveBeenCalled();
    await runtime.dispose();
  });

  it("drops a queued save after the persisted provider context changes", async () => {
    const ports = setup();
    ports.readRecord.mockResolvedValue({
      ...agent,
      persistence: { provider: "codex", sessionId: "other-thread" },
    });
    const runtime = createAgentHistoryCacheRuntime(ports);
    runtime.onTimelineSnapshot(agent, page);
    await runtime.dispose();
    expect(ports.cache.put).not.toHaveBeenCalled();
  });

  it("flushes on disposal and rejects subsequent snapshots", async () => {
    const ports = setup();
    const runtime = createAgentHistoryCacheRuntime(ports);
    runtime.onTimelineSnapshot(agent, page);
    await runtime.dispose();
    runtime.onTimelineSnapshot(agent, page);
    expect(ports.cache.put).toHaveBeenCalledOnce();
    expect(ports.cache.dispose).toHaveBeenCalledOnce();
  });

  it("keeps cache I/O failure separate from authoritative chat state", async () => {
    const ports = setup();
    vi.mocked(ports.cache.put).mockRejectedValueOnce(new Error("disk unavailable"));
    const onError = vi.fn();
    const runtime = createAgentHistoryCacheRuntime({ ...ports, onError });
    runtime.onTimelineSnapshot(agent, page);
    await runtime.dispose();
    expect(onError).toHaveBeenCalledWith("save");
  });
});
