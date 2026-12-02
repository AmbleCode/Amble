import { describe, expect, it, vi } from "vitest";
import {
  CROSS_HOST_RESULT_TIMEOUT_MS,
  loadCrossHostWorkerResult,
  loadCrossHostWorkerResults,
  type CrossHostResultClient,
} from "./worker-results";

function fakeClient(overrides: Partial<CrossHostResultClient> = {}): CrossHostResultClient {
  return {
    fetchAgent: vi.fn(async () => ({ agent: { status: "idle", title: "Worker" } })),
    waitForFinish: vi.fn(async () => ({
      status: "idle",
      lastMessage: "Done: updated the parser",
      error: null,
    })),
    getCheckoutDiff: vi.fn(async () => ({
      files: [
        { path: "src/a.ts", additions: 3, deletions: 1 },
        { path: "assets/logo.png", additions: 0, deletions: 0, status: "binary" },
      ],
    })),
    ...overrides,
  };
}

const worker = { serverId: "host-1", agentId: "agent-1", cwd: "/repo" };

describe("loadCrossHostWorkerResult", () => {
  it("collects status, short result, and changed files", async () => {
    const client = fakeClient();
    const result = await loadCrossHostWorkerResult({ worker, client });
    expect(result).toEqual({
      serverId: "host-1",
      agentId: "agent-1",
      reachable: true,
      status: "idle",
      shortResult: "Done: updated the parser",
      files: [{ path: "src/a.ts", additions: 3, deletions: 1 }],
      error: null,
    });
    expect(client.waitForFinish).toHaveBeenCalledWith("agent-1", CROSS_HOST_RESULT_TIMEOUT_MS);
  });

  it("degrades to status-only when the host is offline", async () => {
    const result = await loadCrossHostWorkerResult({ worker, client: null });
    expect(result.reachable).toBe(false);
    expect(result.files).toEqual([]);
    expect(result.shortResult).toBeNull();
  });

  it("reports an errored agent without throwing", async () => {
    const client = fakeClient({
      fetchAgent: vi.fn(async () => {
        throw new Error("boom");
      }),
    });
    const result = await loadCrossHostWorkerResult({ worker, client });
    expect(result).toMatchObject({ status: "error", error: "boom" });
  });

  it("keeps the status row when the result or diff read fails", async () => {
    const client = fakeClient({
      waitForFinish: vi.fn(async () => {
        throw new Error("timeout");
      }),
      getCheckoutDiff: vi.fn(async () => {
        throw new Error("no git");
      }),
    });
    const result = await loadCrossHostWorkerResult({ worker, client });
    expect(result).toMatchObject({ status: "idle", shortResult: null, files: [] });
  });
});

describe("loadCrossHostWorkerResults", () => {
  it("loads every worker in parallel and resolves per-host clients", async () => {
    const results = await loadCrossHostWorkerResults({
      workers: [worker, { serverId: "host-2", agentId: "agent-2", cwd: "/repo2" }],
      resolveClient: (serverId) => (serverId === "host-1" ? fakeClient() : null),
    });
    expect(results).toHaveLength(2);
    expect(results[0]?.reachable).toBe(true);
    expect(results[1]?.reachable).toBe(false);
  });
});
