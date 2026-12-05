import { describe, expect, it } from "vitest";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import type { DotChat } from "../model";
import {
  backupContext,
  buildBackups,
  botChatRows,
  chatToOpen,
  currentChat,
  earlierChats,
  modelStatus,
  buildProviderCatalog,
  scopedBackupRows,
  taskListChat,
} from "./data";
import type { RoutingRowModel } from "@/features/routing/amble-routing";

const t = (key: string) => key;
const row = (provider: string, label: string, modelId: string, modelLabel: string) => ({
  favoriteKey: `${provider}:${modelId}`,
  provider,
  providerLabel: label,
  modelId,
  modelLabel,
});
const account = (id: string, label: string, home: string): ProviderSelectorProvider => ({
  id,
  label,
  cliAccountSource: "codex",
  cliAccountKey: home,
  modelSelection: {
    kind: "models",
    rows: [row(id, label, "gpt", "GPT"), row(id, label, "mini", "Mini")],
  },
});
const providers: ProviderSelectorProvider[] = [
  {
    id: "claude",
    label: "Claude Code",
    modelSelection: { kind: "models", rows: [row("claude", "Claude Code", "opus", "Opus")] },
  },
  account("cli-account-codex-work", "Codex (Work)", "w"),
  account("cli-account-codex-team", "Codex (Team)", "t"),
  {
    id: "direct-key-deepseek-1",
    label: "DeepSeek key",
    directKeySource: "deepseek",
    modelSelection: {
      kind: "models",
      rows: [row("direct-key-deepseek-1", "DeepSeek key", "chat", "Chat")],
    },
  },
  { id: "gemini", label: "Gemini", modelSelection: { kind: "error", message: "Sign in first." } },
  { id: "pi", label: "Pi", modelSelection: { kind: "loading" } },
  {
    id: "amble-routing",
    label: "Amble Routing",
    modelSelection: {
      kind: "models",
      rows: [row("amble-routing", "Amble Routing", "", "Amble Routing")],
    },
  },
];

const chat = (draftId: string, dotId: string, createdAt: number): DotChat => ({
  draftId,
  dotId,
  pageId: null,
  title: draftId,
  createdAt,
  serverId: "s",
  workspaceId: "w",
  agentId: "a",
});

describe("buildProviderCatalog", () => {
  const build = (options: { connectionSwitching: boolean } = { connectionSwitching: true }) =>
    buildProviderCatalog(providers, options, t);

  it("groups keys of one sign-in source under one provider and leaves the rest alone", () => {
    const { providers: result } = build();
    expect(result.map((entry) => entry.id)).toEqual([
      "claude",
      "cli:codex",
      "deepseek",
      "gemini",
      "pi",
    ]);
    const codex = result.find((entry) => entry.id === "cli:codex")!;
    expect(codex.label).toBe("Codex");
    expect(codex.keys.map((key) => [key.id, key.kind])).toEqual([
      ["cli-account-codex-work", "account"],
      ["cli-account-codex-team", "account"],
    ]);
    expect(codex.keys[0].models.map((model) => model.id)).toEqual(["gpt", "mini"]);
    // One key: the selector skips the key step. A saved API key reads as one.
    expect(result.find((entry) => entry.id === "claude")!.keys).toHaveLength(1);
    expect(result.find((entry) => entry.id === "deepseek")!.keys[0].kind).toBe("api-key");
  });

  it("gives every provider exactly one key when the host cannot switch connections", () => {
    const { providers: result } = build({ connectionSwitching: false });
    expect(result.every((entry) => entry.keys.length === 1)).toBe(true);
    expect(result.map((entry) => entry.id)).toContain("cli-account-codex-work");
  });

  it("lists unavailable providers with the reason and never offers Amble Routing", () => {
    const { providers: result } = build();
    expect(result.find((entry) => entry.id === "gemini")).toMatchObject({
      available: false,
      unavailableReason: "Sign in first.",
    });
    expect(result.find((entry) => entry.id === "pi")?.available).toBe(false);
    expect(result.some((entry) => entry.id === "amble-routing")).toBe(false);
  });

  it("maps each key to its provider", () => {
    const { providerOfKey } = build();
    expect(providerOfKey.get("cli-account-codex-team")).toEqual({
      id: "cli:codex",
      label: "Codex",
    });
  });
});

describe("backups", () => {
  const base = {
    hostSupportsRouting: true,
    routingOptIn: true,
    load: "loaded" as const,
    entries: [],
    t,
  };
  it("keeps the Bot's own backup order and drops ids the host no longer has", () => {
    const rows = [
      { entry: { id: "k1" } },
      { entry: { id: "k2" } },
      { entry: { id: "k3" } },
    ] as RoutingRowModel[];
    expect(
      scopedBackupRows(rows, {
        "lyre.routing.backups": JSON.stringify(["k3", "gone", "k1"]),
      }).map((entry) => entry.entry.id),
    ).toEqual(["k3", "k1"]);
    expect(scopedBackupRows(rows, {}).map((entry) => entry.entry.id)).toEqual([
      "k1",
      "k2",
      "k3",
    ]);
  });

  it("shows which failover is on from the host display labels", () => {
    expect(backupContext({ "lyre.keys.autoFailover": "true" }).kind).toBe("automatic");
    expect(backupContext({ "lyre.routing.enabled": "true", "lyre.routing.entry": "e1" })).toEqual({
      kind: "routing",
      entryId: "e1",
    });
    // Automatic wins if a stale label set says both: they are mutually exclusive.
    expect(
      backupContext({ "lyre.keys.autoFailover": "true", "lyre.routing.enabled": "true" }).kind,
    ).toBe("automatic");
    expect(backupContext(undefined).kind).toBe("none");
  });

  it("never offers to turn Routing on for an existing chat", () => {
    for (const context of [
      { kind: "none" },
      { kind: "automatic" },
      { kind: "routing", entryId: null },
    ] as const) {
      expect(buildBackups({ ...base, context }).canEnableRouting).toBe(false);
    }
  });

  it("says when the Bot uses its own backup order", () => {
    expect(
      buildBackups({
        ...base,
        context: { kind: "routing", entryId: null },
        ownScope: true,
      }),
    ).toMatchObject({
      scope: "bot",
      reason: expect.stringContaining("own backup order"),
    });
    expect(buildBackups({ ...base, context: { kind: "routing", entryId: null } })).toMatchObject({
      scope: "host",
    });
  });

  it("says why backups are unavailable", () => {
    const none = { kind: "none" } as const;
    expect(buildBackups({ ...base, context: none, hostSupportsRouting: false })).toMatchObject({
      mode: "unavailable",
      reason: expect.stringContaining("host update"),
    });
    expect(buildBackups({ ...base, context: none, routingOptIn: false })).toMatchObject({
      mode: "unavailable",
      reason: expect.stringContaining("Experiments"),
    });
    expect(buildBackups({ ...base, context: none }).mode).toBe("off");
  });
});

describe("chats", () => {
  const chats = [
    chat("a", "bot", 1),
    chat("b", "bot", 3),
    chat("c", "bot", 2),
    chat("x", "other", 9),
  ];
  it("opens the open chat when it belongs to the bot, else the newest", () => {
    expect(currentChat(chats, "bot", "c")?.draftId).toBe("c");
    expect(currentChat(chats, "bot", "x")?.draftId).toBe("b");
    expect(currentChat(chats, "bot", null)?.draftId).toBe("b");
    expect(currentChat(chats, "nobody", null)).toBeNull();
  });
  it("opens the newest saved chat when a bot is selected, or the one already on screen", () => {
    expect(chatToOpen(chats, "bot", undefined)?.draftId).toBe("b");
    expect(chatToOpen(chats, "bot", "a")?.draftId).toBe("a");
    expect(chatToOpen(chats, "bot", "x")).toBeUndefined();
    expect(chatToOpen(chats, "empty", null)).toBeUndefined();
  });
  it("keeps a task list while the open task has not been sent yet", () => {
    const unsent = { ...chat("draft", "bot", 10), serverId: null, agentId: null };
    const sent = { ...chat("sent", "bot", 5), serverId: "host", agentId: "agent" };
    const archived = { ...sent, draftId: "old", createdAt: 1, archivedAt: 2 };
    expect(taskListChat([unsent, sent], "bot", "draft")?.draftId).toBe("sent");
    expect(taskListChat([unsent, sent], "bot", "sent")?.draftId).toBe("sent");
    // Only archived tasks are still tasks: the list can show them.
    expect(taskListChat([unsent, archived], "bot", "draft")?.draftId).toBe("old");
    expect(taskListChat([unsent], "bot", "draft")).toBeNull();
    expect(taskListChat([sent], "other", null)).toBeNull();
  });
  it("lists every other saved chat of the bot as earlier, deleting none", () => {
    expect(earlierChats(chats, "bot", "b").map((entry) => entry.id)).toEqual(["a", "c"]);
    expect(earlierChats(chats, "bot", null)).toHaveLength(3);
  });
});

describe("bot chat rows", () => {
  const withPlacement = {
    ...chat("newest", "bot", 5),
    agentId: "agent-new",
  };
  const archived = {
    ...chat("old", "bot", 2),
    agentId: "agent-old",
  };
  const agentFor = (serverId: string, agentId: string) => {
    if (agentId === "agent-new")
      return {
        archivedAt: null,
        projectPlacement: {
          projectName: "Amble",
          workspaceName: "Integration",
          checkout: { isGit: true, currentBranch: "feat/cloud-environments" },
        },
      };
    if (agentId === "agent-old") return { archivedAt: new Date(10) };
    return undefined;
  };
  const rows = botChatRows({
    chats: [withPlacement, archived, chat("middle", "bot", 3), chat("other", "other", 9)],
    dotId: "bot",
    currentDraftId: "middle",
    agentFor,
    hostLabel: (serverId) => `host ${serverId}`,
  });

  it("lists the current chat first, then newest, with branch and workspace facts", () => {
    expect(rows.map((entry) => entry.id)).toEqual(["middle", "newest", "old"]);
    expect(rows[1]).toMatchObject({
      current: false,
      branch: "feat/cloud-environments",
      workspaceLabel: "Integration",
    });
    expect(rows[2]).toMatchObject({ archived: true, hostLabel: "host s" });
    expect(rows[0]).toMatchObject({ current: true, branch: null, workspaceLabel: null });
  });

  it("keeps the bot's chats only and lets a local archive hide one", () => {
    expect(rows.some((entry) => entry.id === "other")).toBe(false);
    const localArchive = botChatRows({
      chats: [{ ...chat("hidden", "bot", 4), archivedAt: 1 }],
      dotId: "bot",
      currentDraftId: null,
    });
    expect(localArchive[0].archived).toBe(true);
  });

  it("does not select an archived newest chat when opening the bot", () => {
    expect(chatToOpen([{ ...chat("archived", "bot", 9), archivedAt: 1 }], "bot", null)).toBe(
      undefined,
    );
  });
});

describe("modelStatus", () => {
  it("maps the chat lifecycle to the panel words", () => {
    expect(modelStatus({ status: "idle", pendingPermissions: 0 })).toBe("ready");
    expect(modelStatus({ status: "running", pendingPermissions: 0 })).toBe("working");
    expect(modelStatus({ status: "idle", pendingPermissions: 1 })).toBe("attention");
    expect(modelStatus({ status: "error", pendingPermissions: 0 })).toBe("attention");
    expect(modelStatus({ status: undefined, pendingPermissions: 0 })).toBe("unavailable");
  });
});
