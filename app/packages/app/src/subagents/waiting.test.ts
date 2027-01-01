import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { i18n } from "@/i18n/i18next";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { deriveEffectiveWorkspaceStatus } from "@/workspace-status";
import { buildWorkspaceAgentActivityIndex } from "@/utils/workspace-agent-activity";
import { selectSubagentsForParent } from "./select";
import {
  buildSubagentPillPresentation,
  buildSubagentRowPresentationData,
  subagentRowStatusText,
} from "./track-presentation";

const SERVER_ID = "server-1";
const card = (title: string) => ({
  id: `browser-press-${title}`,
  provider: "codex" as const,
  name: "browser_press",
  kind: "tool" as const,
  title,
});

function agent(id: string, parentAgentId: string | null, extra: Partial<Agent> = {}): Agent {
  return {
    serverId: SERVER_ID,
    id,
    provider: "codex",
    title: id,
    status: "idle",
    turn: { phase: "idle", cancellationRequestId: null },
    createdAt: new Date("2026-03-08T10:00:00.000Z"),
    updatedAt: new Date("2026-03-08T10:00:00.000Z"),
    pendingPermissions: [],
    requiresAttention: false,
    attentionReason: null,
    attentionTimestamp: null,
    archivedAt: null,
    workspaceId: "workspace-1",
    parentAgentId,
    labels: parentAgentId ? { "amble.parent-agent-id": parentAgentId } : {},
    ...extra,
  } as Agent;
}

function rowsFor(agents: Agent[]) {
  useSessionStore.getState().initializeSession(SERVER_ID, null as unknown as DaemonClient);
  useSessionStore.getState().setAgents(SERVER_ID, new Map(agents.map((a) => [a.id, a])));
  return selectSubagentsForParent(
    useSessionStore.getState(),
    { serverId: SERVER_ID, parentAgentId: "parent" },
    new Set(),
  );
}

afterEach(() => useSessionStore.getState().clearSession(SERVER_ID));

describe("a subagent waiting on the owner", () => {
  beforeAll(async () => {
    if (!i18n.isInitialized) await i18n.init();
    await i18n.changeLanguage("en");
  });

  it("is listed first and says so, whatever its lifecycle reports", () => {
    const rows = rowsFor([
      agent("older", "parent"),
      agent("asks", "parent", {
        createdAt: new Date("2026-03-09T10:00:00.000Z"),
        pendingPermissions: [card("Let this agent run a script on play.google.com?")],
      }),
    ]);
    expect(rows.map((row) => row.id)).toEqual(["asks", "older"]);
    expect(buildSubagentRowPresentationData(rows[0]).statusBucket).toBe("needs_input");
    expect(subagentRowStatusText(i18n.t, rows[0])).toBe(
      "Waiting for you · Let this agent run a script on play.google.com?",
    );
    expect(subagentRowStatusText(i18n.t, rows[1])).toBe("Done");
    expect(buildSubagentPillPresentation(i18n.t, rows).accessibilityLabel).toBe("1 needs input");
  });

  it("points a row at the nested chat that holds the card", () => {
    const [row] = rowsFor([
      agent("child", "parent"),
      agent("grandchild", "child", { pendingPermissions: [card("Sign in?")] }),
    ]);
    expect(row).toMatchObject({
      id: "child",
      waiting: { address: { serverId: SERVER_ID, agentId: "grandchild" }, title: "Sign in?" },
    });
  });

  it("lists a background child only while it holds a card", () => {
    expect(rowsFor([agent("quiet", "parent", { background: true })])).toEqual([]);
    expect(
      rowsFor([
        agent("asks", "parent", { background: true, pendingPermissions: [card("Code?")] }),
      ]).map((row) => row.id),
    ).toEqual(["asks"]);
  });

  it("marks the parent's workspace row even when the host reports it as running", () => {
    const agents = new Map(
      [
        agent("parent", null, { status: "running" }),
        agent("child", "parent", { pendingPermissions: [card("Pay?")] }),
      ].map((a) => [a.id, a]),
    );
    const status = deriveEffectiveWorkspaceStatus({
      serverId: SERVER_ID,
      workspace: { id: "workspace-1", status: "running", statusEnteredAt: null } as never,
      workspaceAgentActivity: buildWorkspaceAgentActivityIndex(agents),
    });
    expect(status.status).toBe("needs_input");
  });
});
