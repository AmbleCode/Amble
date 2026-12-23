// Amble keeps its client message queue (ADR-0416). The queue drains when the directory sees an
// agent stop running, so the replica must report that and still write the device cache.
import { describe, expect, it } from "vitest";
import type { DaemonClient, FetchAgentsEntry } from "@getpaseo/client/internal/daemon-client";
import type { AgentSnapshotPayload } from "@getpaseo/protocol/messages";
import { useSessionStore } from "@/stores/session-store";
import type { DirectoryReplicaMutation } from "@/runtime/replica-cache";
import { AgentDirectoryReplica } from "./agent-replica";

function entry(status: AgentSnapshotPayload["status"]): FetchAgentsEntry {
  return {
    agent: {
      id: "agent",
      provider: "codex",
      cwd: "/repo",
      model: null,
      createdAt: "2026-07-17T00:00:00.000Z",
      updatedAt: "2026-07-17T00:01:00.000Z",
      lastUserMessageAt: null,
      status,
      ...(status === "running"
        ? { activeTurn: { turnId: "turn-1", startedAt: "2026-07-17T00:01:00.000Z" } }
        : {}),
      capabilities: {
        supportsStreaming: true,
        supportsSessionPersistence: true,
        supportsDynamicModes: true,
        supportsMcpServers: true,
        supportsReasoningStream: true,
        supportsToolInvocations: true,
      },
      currentModeId: null,
      availableModes: [],
      pendingPermissions: [],
      persistence: null,
      title: "agent",
      labels: {},
    },
    project: {
      projectKey: "/repo",
      projectName: "repo",
      checkout: {
        cwd: "/repo",
        isGit: false,
        currentBranch: null,
        remoteUrl: null,
        worktreeRoot: null,
        isPaseoOwnedWorktree: false,
        mainRepoRoot: null,
      },
    },
  };
}

function open(serverId: string) {
  useSessionStore.getState().initializeSession(serverId, null as unknown as DaemonClient);
  const commits: DirectoryReplicaMutation[][] = [];
  const stopped: string[] = [];
  const replica = new AgentDirectoryReplica(
    serverId,
    (mutations) => commits.push([...mutations]),
    undefined,
    (agentId) => stopped.push(agentId),
  );
  return { replica, commits, stopped };
}

describe("AgentDirectoryReplica in Amble", () => {
  it("reports an agent that stops running on a stream close, and writes it to the cache", () => {
    const serverId = "amble-replica-stream-stop";
    const { replica, commits, stopped } = open(serverId);
    replica.commitSnapshot([entry("idle")], []);
    expect(commits.at(-1)).toEqual([expect.objectContaining({ kind: "agent", id: "agent" })]);
    replica.applyTurnLiveness("agent", {
      type: "stream_open",
      turn: { turnId: "turn-1", startedAt: new Date("2026-08-31T12:00:00.000Z") },
    });
    expect(stopped).toEqual([]);
    replica.applyTurnLiveness("agent", { type: "stream_close", turnId: "turn-1" });
    expect(stopped).toEqual(["agent"]);
    useSessionStore.getState().clearSession(serverId);
  });

  it("reports an agent a snapshot shows as stopped", () => {
    const serverId = "amble-replica-snapshot-stop";
    const { replica, stopped } = open(serverId);
    replica.commitSnapshot([entry("running")], []);
    replica.commitSnapshot([entry("idle")], []);
    expect(stopped).toEqual(["agent"]);
    useSessionStore.getState().clearSession(serverId);
  });
});
