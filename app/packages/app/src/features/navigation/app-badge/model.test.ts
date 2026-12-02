import { describe, expect, it } from "vitest";
import { countAppBadgeChats, type AppBadgeAgent } from "@getpaseo/protocol/app-badge";
import { deriveAgentStateBucket } from "@getpaseo/protocol/agent-state-bucket";
import type { Agent } from "@/stores/session-store";
import { buildActivityItems, collectActivityCounts } from "@/features/navigation/activity/count";
import {
  CLEAR_AFTER_MS,
  countBadge,
  otherComputersCount,
  resolveBadge,
  type BadgeLedger,
  type DeliveredNotification,
} from "./model";

function agent(
  id: string,
  state: Partial<
    Pick<Agent, "status" | "requiresAttention" | "attentionReason" | "parentAgentId" | "archivedAt">
  > & { permissions?: number } = {},
): Agent {
  return {
    serverId: "mac",
    id,
    provider: "claude",
    status: state.status ?? "idle",
    turn:
      state.status === "running"
        ? { phase: "open", turnId: null, startedAt: null, cancellationRequestId: null }
        : { phase: "idle", cancellationRequestId: null },
    pendingPermissions: Array.from({ length: state.permissions ?? 0 }, (_, index) => ({
      id: `${id}-${index}`,
    })),
    requiresAttention: state.requiresAttention,
    attentionReason: state.attentionReason,
    attentionTimestamp: null,
    archivedAt: state.archivedAt ?? null,
    parentAgentId: state.parentAgentId ?? null,
    workspaceId: "ws",
    title: null,
    lastError: null,
    cwd: "/repo",
  } as unknown as Agent;
}

const finished = { requiresAttention: true, attentionReason: "finished" } as const;

/** One of each state, with children that must roll into their parent. */
const fixture: Agent[] = [
  agent("asks", { permissions: 2 }),
  agent("failed", { status: "error", requiresAttention: true, attentionReason: "error" }),
  agent("unseen", finished),
  agent("seen"),
  agent("busy", { status: "running" }),
  agent("parent"),
  agent("child-unseen", { parentAgentId: "parent", ...finished }),
  agent("child-asks", { parentAgentId: "parent", permissions: 1 }),
  agent("unseen-with-busy-child", finished),
  agent("busy-child", { parentAgentId: "unseen-with-busy-child", status: "running" }),
  agent("archived", { archivedAt: new Date(0), ...finished }),
  agent("orphan", { parentAgentId: "gone", ...finished }),
];

function items(agents: Agent[], serverId = "mac") {
  return buildActivityItems([
    { serverId, agents: new Map(agents.map((entry) => [entry.id, entry])), workspaces: new Map() },
  ]);
}

function pushed(
  id: string,
  agentId: string,
  reason: "finished" | "error" | "permission",
  serverId = "mac",
  receivedAt = 0,
): DeliveredNotification {
  return { id, receivedAt, data: { serverId, agentId, reason } };
}

const empty = { ledger: {}, cleared: {}, delivered: [], now: 1_000_000 };

describe("app badge", () => {
  it("counts each top-level chat once, as Activity does", () => {
    const live = resolveBadge({
      ...empty,
      hosts: [{ serverId: "mac", live: true }],
      items: items(fixture),
    });
    // asks, failed, unseen, parent (its child asks). The busy child hides its parent's reply.
    expect(countBadge(live.chats, "unread")).toBe(4);
    expect(countBadge(live.chats, "unread")).toBe(collectActivityCounts(items(fixture)).total);
    // asks, failed, parent
    expect(countBadge(live.chats, "needs_you")).toBe(3);
    expect(countBadge(live.chats, "off")).toBe(0);
  });

  it("matches the number a computer puts on its pushes", () => {
    const hostView: AppBadgeAgent[] = fixture
      .filter((entry) => !entry.archivedAt)
      .map((entry) => ({
        id: entry.id,
        parentAgentId: entry.parentAgentId ?? null,
        bucket: deriveAgentStateBucket({
          status: entry.status,
          pendingPermissionCount: entry.pendingPermissions.length,
          requiresAttention: entry.requiresAttention,
          attentionReason: entry.attentionReason,
        }),
      }));
    const live = resolveBadge({
      ...empty,
      hosts: [{ serverId: "mac", live: true }],
      items: items(fixture),
    });
    for (const mode of ["unread", "needs_you", "off"] as const) {
      expect(countAppBadgeChats(hostView, mode)).toBe(countBadge(live.chats, mode));
    }
  });

  it("keeps an offline computer's last chats and adds the ones pushed since, once each", () => {
    const ledger: BadgeLedger = { mac: [{ agentId: "a", waits: false }] };
    const result = resolveBadge({
      ...empty,
      hosts: [{ serverId: "mac", live: false }],
      items: [],
      ledger,
      delivered: [
        pushed("n1", "a", "permission"),
        pushed("n2", "b", "finished"),
        pushed("n3", "b", "finished"),
        pushed("n4", "c", "finished", "another-computer"),
        { id: "n5", receivedAt: 0, data: { kind: "plugin", serverId: "mac", pluginId: "p" } },
        { id: "n6", receivedAt: 0, data: null },
      ],
    });
    expect(result.chats.mac).toEqual([
      { agentId: "a", waits: true },
      { agentId: "b", waits: false },
    ]);
    // A push is never written down as something the computer confirmed.
    expect(result.ledger).toEqual(ledger);
    expect(countBadge(result.chats, "needs_you")).toBe(1);
  });

  it("does not bring back a chat read elsewhere when its computer goes offline", () => {
    const delivered = [pushed("n1", "read", "finished")];
    const online = resolveBadge({
      ...empty,
      hosts: [{ serverId: "mac", live: true }],
      items: items([agent("read")]),
      delivered,
    });
    expect(countBadge(online.chats, "unread")).toBe(0);
    const offline = resolveBadge({
      ...empty,
      hosts: [{ serverId: "mac", live: false }],
      items: [],
      ledger: online.ledger,
      cleared: online.cleared,
      delivered,
    });
    expect(countBadge(offline.chats, "unread")).toBe(0);
    // A later push for the same chat is a new notification and counts.
    const again = resolveBadge({
      ...empty,
      hosts: [{ serverId: "mac", live: false }],
      items: [],
      ledger: online.ledger,
      cleared: offline.cleared,
      delivered: [...delivered, pushed("n2", "read", "finished")],
    });
    expect(countBadge(again.chats, "unread")).toBe(1);
  });

  it("does not retire a push that arrived moments before the computer reported it", () => {
    const delivered = [pushed("n1", "new", "finished", "mac", 1_000_000)];
    const online = resolveBadge({
      ...empty,
      hosts: [{ serverId: "mac", live: true }],
      items: [],
      delivered,
      now: 1_000_000 + CLEAR_AFTER_MS - 1,
    });
    expect(online.cleared).toEqual({});
  });

  it("drops a removed computer and tells each computer what waits on the others", () => {
    const ledger: BadgeLedger = {
      mac: [{ agentId: "a", waits: true }],
      pc: [
        { agentId: "b", waits: false },
        { agentId: "c", waits: true },
      ],
      removed: [{ agentId: "d", waits: true }],
    };
    const result = resolveBadge({
      ...empty,
      ledger,
      hosts: [
        { serverId: "mac", live: false },
        { serverId: "pc", live: false },
      ],
      items: [],
    });
    expect(Object.keys(result.ledger)).toEqual(["mac", "pc"]);
    expect(countBadge(result.chats, "unread")).toBe(3);
    expect(otherComputersCount(result.chats, "mac", "unread")).toBe(2);
    expect(otherComputersCount(result.chats, "mac", "needs_you")).toBe(1);
    expect(otherComputersCount(result.chats, "pc", "unread")).toBe(1);
    expect(otherComputersCount(result.chats, "pc", "off")).toBe(0);
  });
});
