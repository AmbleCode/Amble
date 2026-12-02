import type {
  DaemonClient,
  FetchAgentTimelinePayload,
} from "@getpaseo/client/internal/daemon-client";
import type { AgentTimelineItem } from "@getpaseo/protocol/agent-types";

export function timelinePage(
  seq = 1,
  item: AgentTimelineItem = { type: "assistant_message", text: "[Report](report.pdf)" },
  patch: Partial<FetchAgentTimelinePayload> = {},
): FetchAgentTimelinePayload {
  return {
    requestId: "request",
    agentId: "agent",
    agent: null,
    direction: "tail",
    projection: "canonical",
    epoch: "epoch",
    reset: false,
    staleCursor: false,
    gap: false,
    window: { minSeq: 1, maxSeq: seq, nextSeq: seq + 1 },
    startCursor: { epoch: "epoch", seq },
    endCursor: { epoch: "epoch", seq },
    hasOlder: false,
    hasNewer: false,
    error: null,
    entries: [
      {
        seqStart: seq,
        seqEnd: seq,
        sourceSeqRanges: [{ startSeq: seq, endSeq: seq }],
        collapsed: [],
        provider: "codex",
        timestamp: new Date(seq * 1000).toISOString(),
        item,
      },
    ],
    ...patch,
  };
}

export function historyPage(
  id = "agent",
  nextCursor: string | null = null,
): Awaited<ReturnType<DaemonClient["fetchAgentHistory"]>> {
  return {
    requestId: "history",
    pageInfo: { hasMore: nextCursor !== null, nextCursor, prevCursor: null },
    entries: [
      {
        agent: {
          id,
          cwd: "/repo",
          workspaceId: "workspace",
          title: "Prepare report",
          archivedAt: "2026-10-01T00:00:00Z",
          provider: "codex",
          model: null,
          createdAt: "2026-10-01T00:00:00Z",
          updatedAt: "2026-10-04T00:00:00Z",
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
          persistence: null,
          labels: {},
        },
        project: {
          projectKey: "harbor",
          projectName: "Harbor",
          workspaceName: "Review",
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
      },
    ],
  };
}
