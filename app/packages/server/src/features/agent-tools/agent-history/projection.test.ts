import { describe, expect, it } from "vitest";
import type { FetchAgentHistoryResponseMessage } from "@getpaseo/protocol/messages";
import { FetchAgentHistoryResponseMessageSchema } from "@getpaseo/protocol/messages";
import { projectAgentHistoryEntries } from "./index.js";

type HistoryEntry = FetchAgentHistoryResponseMessage["payload"]["entries"][number];

function entry(id: string): HistoryEntry {
  return {
    agent: {
      id,
      provider: "codex",
      cwd: "/project",
      workspaceId: "workspace",
      model: "model",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-03T00:00:00.000Z",
      lastUserMessageAt: null,
      status: "idle",
      capabilities: {
        supportsStreaming: true,
        supportsSessionPersistence: true,
        supportsDynamicModes: false,
        supportsMcpServers: true,
        supportsReasoningStream: true,
        supportsToolInvocations: true,
      },
      currentModeId: null,
      availableModes: [],
      pendingPermissions: [],
      persistence: {
        provider: "codex",
        sessionId: `session-${id}`,
        nativeHandle: `native-${id}`,
        metadata: { lastPrompt: "provider prompt", nested: { resume: "state" } },
      },
      title: `Conversation ${id}`,
      labels: { scope: "retained" },
      requiresAttention: true,
      attentionReason: "finished",
    },
    project: {
      projectKey: "project-key",
      projectName: "Project",
      workspaceName: "Workspace",
      checkout: {
        cwd: "/project",
        isGit: false,
        currentBranch: null,
        remoteUrl: null,
        worktreeRoot: null,
        isPaseoOwnedWorktree: false,
        mainRepoRoot: null,
      },
    },
    searchScore: 12,
    searchMatches: [{ field: "title", ranges: [{ start: 0, length: 4 }] }],
    syncSeq: 20,
  };
}

function freezeRecursively(value: unknown): void {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freezeRecursively(child);
    Object.freeze(value);
  }
}

function withoutMetadata(rows: readonly HistoryEntry[]): unknown {
  const copy = JSON.parse(JSON.stringify(rows)) as HistoryEntry[];
  for (const row of copy) {
    if (row.agent.persistence) delete row.agent.persistence.metadata;
  }
  return copy;
}

describe("projectAgentHistoryEntries", () => {
  it("accepts both older full replies and compact replies through the existing wire schema", () => {
    const response: FetchAgentHistoryResponseMessage = {
      type: "fetch_agent_history_response",
      payload: {
        requestId: "compatible-history",
        entries: [entry("compatible")],
        pageInfo: { nextCursor: null, prevCursor: null, hasMore: false },
      },
    };
    expect(FetchAgentHistoryResponseMessageSchema.parse(response).payload.entries).toHaveLength(1);
    expect(
      FetchAgentHistoryResponseMessageSchema.safeParse({
        ...response,
        payload: {
          ...response.payload,
          entries: projectAgentHistoryEntries(response.payload.entries),
        },
      }).success,
    ).toBe(true);
  });
  it("preserves live and persisted rows and resume identities without mutating frozen sources", () => {
    const live = entry("live");
    const archived = entry("archived");
    archived.agent.archivedAt = "2026-10-02T00:00:00.000Z";
    archived.agent.providerUnavailable = true;
    archived.agent.persistence = {
      provider: "claude",
      sessionId: "claude-session",
      nativeHandle: "",
      metadata: { resume: ["original"] },
    };
    const noHandle = entry("no-handle");
    noHandle.agent.persistence = { provider: "codex", sessionId: "minimal" };
    const nullHandle = entry("null");
    nullHandle.agent.persistence = null;
    const rows = [live, archived, noHandle, nullHandle];
    const original = JSON.stringify(rows);
    freezeRecursively(rows);

    const projected = projectAgentHistoryEntries(rows);

    expect(projected).toEqual(withoutMetadata(rows));
    expect(JSON.stringify(rows)).toBe(original);
    expect(projected).not.toBe(rows);
    projected.forEach((row, index) => {
      expect(row).not.toBe(rows[index]);
      expect(row.agent).not.toBe(rows[index].agent);
      if (row.agent.persistence) {
        expect(row.agent.persistence).not.toBe(rows[index].agent.persistence);
        expect(row.agent.persistence).not.toHaveProperty("metadata");
      }
    });
    expect(projected[1].agent.persistence?.nativeHandle).toBe("");
    expect(projected[2].agent.persistence).not.toHaveProperty("nativeHandle");
    expect(projected[3].agent.persistence).toBeNull();
  });

  it("removes large provider prompts from a full page while retaining every other row field", () => {
    const rows = Array.from({ length: 200 }, (_, index) => {
      const row = entry(String(index));
      row.agent.persistence!.metadata = { lastPrompt: "x".repeat(20_000) };
      return row;
    });
    const originalBytes = Buffer.byteLength(JSON.stringify(rows));
    const projected = projectAgentHistoryEntries(rows);
    const projectedBytes = Buffer.byteLength(JSON.stringify(projected));

    expect(projected).toEqual(withoutMetadata(rows));
    expect(projected.map((row) => row.agent.id)).toEqual(rows.map((row) => row.agent.id));
    expect(projectedBytes).toBeLessThan(originalBytes * 0.1);
    expect(rows[0].agent.persistence?.metadata?.lastPrompt).toHaveLength(20_000);
  });

  it("returns an empty page without retaining the source array", () => {
    const rows: readonly HistoryEntry[] = Object.freeze([]);
    expect(projectAgentHistoryEntries(rows)).toEqual([]);
    expect(projectAgentHistoryEntries(rows)).not.toBe(rows);
  });
});
