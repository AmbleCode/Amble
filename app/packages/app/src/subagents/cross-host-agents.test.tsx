/**
 * @vitest-environment jsdom
 */
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { useSubagentRowsWithCrossHost } from "./cross-host-agents";
import { toSubagentRow, type SubagentRow } from "./select";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() },
}));

const runtime = vi.hoisted(() => ({
  snapshots: new Map<string, unknown>(),
  demand: vi.fn(() => vi.fn()),
}));

vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getSnapshot: (id: string) => runtime.snapshots.get(id) ?? null,
    getVersion: () => 0,
    subscribeAll: () => () => undefined,
    acquireDirectoryDemand: runtime.demand,
  }),
}));

const T = new Date("2026-11-01T10:00:00.000Z");

function agent(serverId: string, id: string, extra: Partial<Agent> = {}): Agent {
  return {
    serverId,
    id,
    provider: "codex",
    status: "idle",
    turn: { phase: "idle", cancellationRequestId: null },
    createdAt: T,
    updatedAt: T,
    lastActivityAt: T,
    pendingPermissions: [],
    title: id,
    requiresAttention: false,
    archivedAt: null,
    labels: {},
    ...extra,
  } as unknown as Agent;
}

function seed(input: { remoteOnline: boolean; withReceipt: boolean }) {
  const client = {};
  runtime.snapshots.set("remote", {
    connectionStatus: input.remoteOnline ? "online" : "offline",
    client,
    agentDirectoryStatus: "ready",
    hasEverLoadedAgentDirectory: true,
  });
  const link = JSON.stringify({ serverId: "remote", agentId: "child" });
  useSessionStore.setState({
    sessions: {
      local: {
        agents: new Map([
          [
            "chat",
            agent("local", "chat", {
              labels: input.withReceipt ? { "amble.cross-host.child.1": link } : {},
            }),
          ],
        ]),
        agentStreamTail: new Map(),
        agentStreamHead: new Map(),
      },
      remote: {
        client,
        serverInfo: { serverId: "remote", permissions: ["workspace.read", "workspace.write"] },
        agents: new Map([
          ["child", agent("remote", "child")],
          ["other", agent("remote", "other")],
        ]),
      },
    } as never,
  });
}

describe("useSubagentRowsWithCrossHost", () => {
  beforeEach(() => runtime.snapshots.clear());
  afterEach(() => useSessionStore.setState({ sessions: {} }));

  it("lists only the remote children this chat created, not the computer's other agents", () => {
    seed({ remoteOnline: true, withReceipt: true });
    const { result } = renderHook(() => useSubagentRowsWithCrossHost("local", "chat", []));
    expect(result.current.map((row) => row.id)).toEqual(["child"]);
    expect(runtime.demand).toHaveBeenCalledWith("remote");
  });

  it("hides children on an offline computer, including label-derived ones", () => {
    seed({ remoteOnline: false, withReceipt: true });
    const labelRow: SubagentRow = toSubagentRow(agent("remote", "child"));
    const { result } = renderHook(() => useSubagentRowsWithCrossHost("local", "chat", [labelRow]));
    expect(result.current).toEqual([]);
  });

  it("adds nothing without a creation receipt and keeps the local rows untouched", () => {
    seed({ remoteOnline: true, withReceipt: false });
    const rows = [toSubagentRow(agent("local", "mine"))];
    const { result } = renderHook(() => useSubagentRowsWithCrossHost("local", "chat", rows));
    expect(result.current).toBe(rows);
  });

  it("does not duplicate a child already present from labels", () => {
    seed({ remoteOnline: true, withReceipt: true });
    const rows = [toSubagentRow(agent("remote", "child"))];
    const { result } = renderHook(() => useSubagentRowsWithCrossHost("local", "chat", rows));
    expect(result.current).toHaveLength(1);
  });
});
