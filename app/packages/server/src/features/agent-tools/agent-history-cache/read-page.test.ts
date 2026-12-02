import { describe, expect, it, vi } from "vitest";
import type { AgentTimelineFetchResult } from "../../../server/agent/agent-timeline-store-types.js";
import { readCachedAgentHistoryPage } from "./read-page.js";

const record = {
  provider: "codex",
  cwd: "/project",
  workspaceId: "workspace-1",
  persistence: { provider: "codex", sessionId: "thread-1" },
};
const snapshot: AgentTimelineFetchResult = {
  epoch: "e",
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
const cached = { snapshot, cachedAt: "2026-10-07T00:00:00.000Z" };
function setup() {
  return {
    agentId: "agent-1",
    cache: { read: vi.fn(async () => cached), capture: vi.fn(() => () => true) },
    readRecord: vi.fn<() => Promise<typeof record | null>>(async () => record),
    resolveProjectId: vi.fn(async () => "project-1"),
    isActive: vi.fn(() => true),
  };
}

describe("cached history record admission", () => {
  it("returns the verified current record with its display snapshot", async () => {
    const ports = setup();
    expect(await readCachedAgentHistoryPage(ports)).toMatchObject({ ...cached, record });
    expect(ports.cache.read).toHaveBeenCalledWith(
      "agent-1",
      expect.objectContaining({ projectId: "project-1", workspaceId: "workspace-1" }),
    );
  });

  it("does not touch storage for an unauthorized or cleaned-up session", async () => {
    const ports = setup();
    ports.isActive.mockReturnValue(false);
    expect(await readCachedAgentHistoryPage(ports)).toBeNull();
    expect(ports.cache.read).not.toHaveBeenCalled();
    expect(ports.readRecord).not.toHaveBeenCalled();
  });

  it("discards snapshots after deletion during the disk read", async () => {
    const ports = setup();
    ports.readRecord.mockResolvedValueOnce(record).mockResolvedValueOnce(null);
    expect(await readCachedAgentHistoryPage(ports)).toBeNull();
  });

  it("discards snapshots after a project grant or provider context changes", async () => {
    const ports = setup();
    ports.resolveProjectId
      .mockResolvedValueOnce("project-1")
      .mockResolvedValueOnce("other-project");
    expect(await readCachedAgentHistoryPage(ports)).toBeNull();
    const changed = setup();
    changed.readRecord.mockResolvedValueOnce(record).mockResolvedValueOnce({
      ...record,
      persistence: { provider: "codex", sessionId: "other-thread" },
    });
    expect(await readCachedAgentHistoryPage(changed)).toBeNull();
  });

  it("checks session revocation after a delayed snapshot read", async () => {
    const ports = setup();
    ports.cache.read.mockImplementationOnce(async () => {
      ports.isActive.mockReturnValue(false);
      return cached;
    });
    expect(await readCachedAgentHistoryPage(ports)).toBeNull();
  });

  it("rejects invalidation during the final asynchronous project lookup", async () => {
    const ports = setup();
    let current = true;
    ports.cache.capture.mockReturnValue(() => current);
    let release!: (project: string) => void;
    ports.resolveProjectId.mockResolvedValueOnce("project-1").mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const reading = readCachedAgentHistoryPage(ports);
    await vi.waitFor(() => expect(ports.resolveProjectId).toHaveBeenCalledTimes(2));
    current = false;
    ports.readRecord.mockResolvedValue(null);
    release("project-1");
    expect(await reading).toBeNull();
  });
});
