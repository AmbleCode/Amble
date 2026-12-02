import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import type {
  FetchAgentHistoryOptions,
  FetchAgentsEntry,
} from "@getpaseo/client/internal/daemon-client";
import {
  archivedChatsListingQueryKey,
  archivedChatsQueryKey,
  collectArchivedChats,
  fetchArchivedChatsPage,
  isHiddenChat,
  type ArchivedChatsClient,
} from "./history";
import { openArchivedChat } from "./navigation";

describe("opening retained history", () => {
  it("remembers the selected host's archived detail before navigation can reconcile tabs", () => {
    const saved = entry({ id: "archived-original", workspaceId: "original-workspace" });
    const order: string[] = [];
    openArchivedChat(saved, "chosen-host", {
      rememberDetail: (detail) => {
        expect(detail.id).toBe(saved.agent.id);
        expect(detail.workspaceId).toBe(saved.agent.workspaceId);
        expect(detail.serverId).toBe("chosen-host");
        expect(detail.archivedAt?.getTime()).toBe(new Date(saved.agent.archivedAt!).getTime());
        order.push("remember");
      },
      navigate: (agentId, workspaceId) => {
        expect(order).toEqual(["remember"]);
        expect(agentId).toBe(saved.agent.id);
        expect(workspaceId).toBe(saved.agent.workspaceId);
        order.push("navigate");
      },
    });
    expect(order).toEqual(["remember", "navigate"]);
    expect(saved.agent.archivedAt).toBe("2026-09-19T12:00:00Z");
  });

  it("does not remember or navigate history without a selected host", () => {
    const calls: string[] = [];
    openArchivedChat(entry({ id: "archived" }), null, {
      rememberDetail: () => calls.push("remember"),
      navigate: () => calls.push("navigate"),
    });
    expect(calls).toEqual([]);
  });
});

type HistoryPayload = Awaited<ReturnType<ArchivedChatsClient["fetchAgentHistory"]>>;

interface EntryOptions {
  id: string;
  workspaceId?: string;
  cwd?: string;
  archivedAt?: string | null;
  provider?: string;
  title?: string;
  providerUnavailable?: boolean;
}

function entry(options: EntryOptions): FetchAgentsEntry {
  const cwd = options.cwd ?? "/project";
  return {
    agent: {
      id: options.id,
      provider: options.provider ?? "codex",
      cwd,
      workspaceId: options.workspaceId,
      title: options.title ?? options.id,
      archivedAt: options.archivedAt === undefined ? "2026-09-19T12:00:00Z" : options.archivedAt,
      providerUnavailable: options.providerUnavailable,
      status: "closed",
      createdAt: "2026-09-18T12:00:00Z",
      updatedAt: "2026-09-19T12:00:00Z",
      lastUserMessageAt: null,
      model: null,
      thinkingOptionId: null,
      capabilities: {
        supportsStreaming: false,
        supportsSessionPersistence: false,
        supportsDynamicModes: false,
        supportsMcpServers: false,
        supportsReasoningStream: false,
        supportsToolInvocations: false,
      },
      currentModeId: null,
      availableModes: [],
      pendingPermissions: [],
      persistence: null,
      labels: {},
    },
    project: {
      projectKey: "project-key",
      projectName: "Project",
      workspaceName: "Main workspace",
      checkout: {
        cwd,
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

function payload(entries: FetchAgentsEntry[], nextCursor: string | null = null): HistoryPayload {
  return {
    requestId: "history-request",
    entries,
    pageInfo: { nextCursor, prevCursor: null, hasMore: nextCursor !== null },
  };
}

function fakeClient(pages: HistoryPayload[]) {
  const calls: FetchAgentHistoryOptions[] = [];
  const client: ArchivedChatsClient = {
    fetchAgentHistory: async (options) => {
      calls.push(options ?? {});
      const page = pages.shift();
      if (!page) throw new Error("Unexpected history request");
      return page;
    },
  };
  return { client, calls };
}

describe("archived chat history", () => {
  it("retains active hidden chats while respecting workspace scope and legacy search", async () => {
    const hidden = entry({ id: "hidden", archivedAt: null, workspaceId: "ws", title: "Invoice" });
    const { client, calls } = fakeClient([
      payload(
        [
          hidden,
          entry({ id: "other", archivedAt: null, workspaceId: "other", title: "Invoice" }),
          entry({ id: "unrelated", archivedAt: null, workspaceId: "ws" }),
        ],
        "older",
      ),
    ]);
    const page = await fetchArchivedChatsPage({
      client,
      cursor: null,
      includeActive: true,
      workspaceId: "ws",
      search: "invoice",
      supportsSearch: false,
    });
    expect(page).toEqual({ entries: [hidden], nextCursor: "older" });
    expect(calls[0]).not.toHaveProperty("search");
    const scope = { serverId: "host", search: "", supportsSearch: false };
    expect(archivedChatsListingQueryKey({ ...scope, includeActive: true })).not.toEqual(
      archivedChatsListingQueryKey(scope),
    );
  });

  it("matches hidden ids only on their own host/workspace and excludes moved views", () => {
    const chat = entry({ id: "chat", archivedAt: null, workspaceId: "ws" });
    const hidden = { "host-a:ws": new Set(["chat"]), "host-b:other": new Set(["chat"]) };
    expect(isHiddenChat(chat, "host-a", hidden, {})).toBe(true);
    expect(isHiddenChat(chat, "host-b", hidden, {})).toBe(false);
    expect(isHiddenChat(chat, null, hidden, {})).toBe(false);
    expect(isHiddenChat(entry({ id: "chat" }), "host-a", hidden, {})).toBe(false);
    expect(isHiddenChat(chat, "host-a", hidden, { "host-a:ws": new Set(["chat"]) })).toBe(false);
    expect(isHiddenChat(chat, "host-a", {}, {})).toBe(false);
  });

  it("opens an unarchived hidden chat without importing or changing its history", () => {
    const chat = entry({ id: "hidden", archivedAt: null, workspaceId: "ws" });
    const events: string[] = [];
    openArchivedChat(chat, "host", {
      rememberDetail: (detail) => {
        expect(detail.id).toBe("hidden");
        expect(detail.archivedAt).toBeFalsy();
        events.push("remember");
      },
      navigate: (id, workspaceId) => {
        expect([id, workspaceId]).toEqual(["hidden", "ws"]);
        events.push("open");
      },
    });
    expect(events).toEqual(["remember", "open"]);
    expect(chat.agent.archivedAt).toBeNull();
  });

  it("includes retained chats for every provider, including unavailable and nonpersistent providers", async () => {
    const archived = [
      entry({ id: "codex" }),
      entry({ id: "claude", provider: "claude" }),
      entry({ id: "custom", provider: "removed-custom-provider", providerUnavailable: true }),
    ];
    const { client, calls } = fakeClient([
      payload([...archived, entry({ id: "active", archivedAt: null })]),
    ]);

    const page = await fetchArchivedChatsPage({
      client,
      cursor: null,
      search: "",
      supportsSearch: true,
    });

    expect(page).toEqual({ entries: archived, nextCursor: null });
    expect(calls).toEqual([
      {
        filter: { includeArchived: true },
        sort: [{ key: "updated_at", direction: "desc" }],
        page: { limit: 200 },
      },
    ]);
  });

  it("uses exact workspace identity even when other workspaces share its directory", async () => {
    const owned = entry({ id: "owned", workspaceId: "workspace-a" });
    const { client } = fakeClient([
      payload([
        owned,
        entry({ id: "sibling", workspaceId: "workspace-b" }),
        entry({ id: "legacy-without-workspace" }),
      ]),
    ]);

    const page = await fetchArchivedChatsPage({
      client,
      cursor: null,
      workspaceId: "workspace-a",
      cwd: "/project",
      search: "",
      supportsSearch: true,
    });

    expect(page.entries).toEqual([owned]);
  });

  it("uses cwd only when the caller has no workspace identity", async () => {
    const owned = entry({ id: "legacy" });
    const { client } = fakeClient([
      payload([owned, entry({ id: "other-directory", cwd: "/other-project" })]),
    ]);

    const page = await fetchArchivedChatsPage({
      client,
      cursor: null,
      cwd: "/project",
      search: "",
      supportsSearch: true,
    });

    expect(page.entries).toEqual([owned]);
  });

  it("keeps older archived chats reachable through pages containing only active or out-of-scope agents", async () => {
    const older = entry({ id: "older", workspaceId: "workspace-a" });
    const { client, calls } = fakeClient([
      payload(
        [
          entry({ id: "active", workspaceId: "workspace-a", archivedAt: null }),
          entry({ id: "other", workspaceId: "workspace-b" }),
        ],
        "older-cursor",
      ),
      payload([older]),
    ]);
    const options = { client, workspaceId: "workspace-a", search: "", supportsSearch: true };

    const first = await fetchArchivedChatsPage({ ...options, cursor: null });
    expect(first).toEqual({ entries: [], nextCursor: "older-cursor" });
    const second = await fetchArchivedChatsPage({ ...options, cursor: first.nextCursor });

    expect(collectArchivedChats([first, second])).toEqual([older]);
    expect(second.nextCursor).toBeNull();
    expect(calls[1]?.page).toEqual({ limit: 200, cursor: "older-cursor" });
  });

  it("sends search only to hosts that support it and filters loaded pages on older hosts", async () => {
    const match = entry({ id: "found", title: "Recover invoice discussion" });
    const modern = fakeClient([payload([match])]);
    const legacy = fakeClient([payload([match, entry({ id: "unrelated" })])]);
    const request = { cursor: null, search: "  INVOICE  " };

    const modernPage = await fetchArchivedChatsPage({
      ...request,
      client: modern.client,
      supportsSearch: true,
    });
    const legacyPage = await fetchArchivedChatsPage({
      ...request,
      client: legacy.client,
      supportsSearch: false,
    });

    expect(modern.calls[0]?.search).toBe("INVOICE");
    expect(legacy.calls[0]).not.toHaveProperty("search");
    expect(modernPage.entries).toEqual([match]);
    expect(legacyPage.entries).toEqual([match]);
  });

  it("does not duplicate a chat that appears on two pages", () => {
    const newest = entry({ id: "moving", title: "Current title" });
    const older = entry({ id: "older" });

    expect(
      collectArchivedChats([
        { entries: [newest], nextCursor: "next" },
        { entries: [entry({ id: "moving", title: "Stale title" }), older], nextCursor: null },
      ]),
    ).toEqual([newest, older]);
  });

  it("propagates failed history reads so the surface can offer a retry", async () => {
    const failure = new Error("History unavailable");
    const client: ArchivedChatsClient = {
      fetchAgentHistory: async () => {
        throw failure;
      },
    };

    await expect(
      fetchArchivedChatsPage({ client, cursor: null, search: "", supportsSearch: true }),
    ).rejects.toBe(failure);
  });

  it("keeps late responses in their own host, workspace and search cache", async () => {
    const cache = new QueryClient();
    const scope = {
      workspaceId: "workspace-a",
      cwd: "/project",
      search: "invoice",
      supportsSearch: true,
    };
    const firstKey = archivedChatsListingQueryKey({ ...scope, serverId: "host-a" });
    const secondKey = archivedChatsListingQueryKey({ ...scope, serverId: "host-b" });
    let finishFirst: (value: HistoryPayload) => void = () => {
      throw new Error("History request not started");
    };
    const delayed: ArchivedChatsClient = {
      fetchAgentHistory: () =>
        new Promise((resolve) => {
          finishFirst = resolve;
        }),
    };
    const firstEntry = entry({
      id: "shared-id",
      workspaceId: "workspace-a",
      title: "Host A invoice",
    });
    const secondEntry = entry({
      id: "shared-id",
      workspaceId: "workspace-a",
      title: "Host B invoice",
    });
    const secondClient = fakeClient([payload([secondEntry])]).client;
    try {
      const first = cache.fetchQuery({
        queryKey: firstKey,
        queryFn: () => fetchArchivedChatsPage({ ...scope, client: delayed, cursor: null }),
      });
      await cache.fetchQuery({
        queryKey: secondKey,
        queryFn: () => fetchArchivedChatsPage({ ...scope, client: secondClient, cursor: null }),
      });
      finishFirst(payload([firstEntry]));
      await first;

      expect(cache.getQueryData(firstKey)).toEqual({ entries: [firstEntry], nextCursor: null });
      expect(cache.getQueryData(secondKey)).toEqual({ entries: [secondEntry], nextCursor: null });
      expect(
        cache.getQueryData(
          archivedChatsListingQueryKey({
            ...scope,
            serverId: "host-a",
            workspaceId: "workspace-b",
          }),
        ),
      ).toBeUndefined();
      expect(
        cache.getQueryData(
          archivedChatsListingQueryKey({ ...scope, serverId: "host-a", search: "another topic" }),
        ),
      ).toBeUndefined();
      expect(cache.getQueriesData({ queryKey: archivedChatsQueryKey("host-a") })).toHaveLength(1);
    } finally {
      cache.clear();
    }
  });
});
