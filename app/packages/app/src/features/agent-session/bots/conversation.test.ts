import { expect, test, vi } from "vitest";
import {
  continueBotsPageConversation,
  hasBotsComposerTarget,
  hasBotsConversationReference,
  openDotConversation,
  openBotsSourceConversation,
  stageBotsConversationContext,
  type DotConversationOperations,
} from "./conversation";
import type { DotChat } from "./model";

const chat: DotChat = {
  draftId: "draft",
  dotId: "dot",
  pageId: null,
  title: "Question",
  createdAt: 1,
  serverId: "host",
  workspaceId: "workspace",
  agentId: "agent",
};

test("removed specialist/chat references and changed exact targets retire embedded conversations", () => {
  const dot = { id: "dot", name: "Writer", instructions: "", spaceId: null };
  const target = {
    dotId: "dot",
    draftId: "draft",
    serverId: "host",
    workspaceId: "workspace",
    target: { kind: "agent" as const, agentId: "agent" },
  };
  expect(hasBotsConversationReference({ dots: [dot], chats: [chat] }, target)).toBe(true);
  expect(hasBotsConversationReference({ dots: [], chats: [chat] }, target)).toBe(false);
  expect(hasBotsConversationReference({ dots: [dot], chats: [] }, target)).toBe(false);
  expect(
    hasBotsConversationReference(
      { dots: [dot], chats: [{ ...chat, agentId: "replacement" }] },
      target,
    ),
  ).toBe(false);
  expect(
    hasBotsConversationReference(
      { dots: [dot], chats: [{ ...chat, workspaceId: "other" }] },
      target,
    ),
  ).toBe(false);
  expect(
    hasBotsConversationReference({ dots: [dot], chats: [{ ...chat, serverId: "other" }] }, target),
  ).toBe(false);
  expect(
    hasBotsConversationReference(
      { dots: [dot], chats: [{ ...chat, agentId: null, workspaceId: null, serverId: null }] },
      { ...target, workspaceId: null, target: null },
    ),
  ).toBe(true);
});
function fixture() {
  const client = { fetchAgent: vi.fn(async () => ({ agent: { workspaceId: "workspace" } })) };
  const ops: DotConversationOperations = {
    hasDraft: vi.fn(() => false),
    openDraft: vi.fn(),
    getClient: vi.fn(() => client),
    isConnected: vi.fn(() => true),
    isCurrent: vi.fn(() => true),
    navigate: vi.fn(),
  };
  return { client, ops };
}
test("reopens only the exact host-authorized agent/workspace and retains unresolved drafts", async () => {
  const { ops, client } = fixture();
  expect(await openDotConversation(chat, ops)).toBe("opened");
  expect(client.fetchAgent).toHaveBeenCalledWith({ agentId: "agent", timeout: 10000 });
  expect(ops.navigate).toHaveBeenCalledWith({
    serverId: "host",
    workspaceId: "workspace",
    target: { kind: "agent", agentId: "agent" },
  });
  const pending = { ...chat, serverId: null, workspaceId: null, agentId: null };
  expect(await openDotConversation(pending, ops)).toBe("unresolved");
  vi.mocked(ops.hasDraft).mockReturnValue(true);
  expect(await openDotConversation(pending, ops)).toBe("opened");
  expect(ops.openDraft).toHaveBeenCalledWith("draft");
  expect(client.fetchAgent).toHaveBeenCalledTimes(1);
});
test.each([
  "offline",
  "wrong-workspace",
  "denied",
  "revoked",
  "selection-changed",
  "connection-changed",
])("does not navigate for %s", async (reason) => {
  const { client, ops } = fixture();
  if (reason === "offline") vi.mocked(ops.isConnected).mockReturnValue(false);
  if (reason === "wrong-workspace")
    client.fetchAgent.mockResolvedValue({ agent: { workspaceId: "other" } });
  if (reason === "denied") client.fetchAgent.mockRejectedValue(new Error("private host detail"));
  if (reason === "revoked")
    vi.mocked(ops.isConnected).mockReturnValueOnce(true).mockReturnValue(false);
  if (reason === "selection-changed")
    vi.mocked(ops.isCurrent).mockReturnValueOnce(true).mockReturnValue(false);
  if (reason === "connection-changed")
    vi.mocked(ops.getClient).mockReturnValueOnce(client).mockReturnValue(null);
  expect(await openDotConversation(chat, ops)).toBe(
    reason === "selection-changed" ? "stale" : "unavailable",
  );
  expect(ops.navigate).not.toHaveBeenCalled();
  expect(ops.openDraft).not.toHaveBeenCalled();
});

test("the newer chat request wins even when the older fetch completes first", async () => {
  const { client, ops } = fixture();
  let finishA!: (value: { agent: { workspaceId: string } }) => void;
  let finishB!: (value: { agent: { workspaceId: string } }) => void;
  client.fetchAgent
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishA = resolve;
        }),
    )
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishB = resolve;
        }),
    );
  let generation = 0;
  const open = (agentId: string) => {
    const request = ++generation;
    return openDotConversation(
      { ...chat, agentId },
      { ...ops, isCurrent: () => request === generation },
    );
  };
  const a = open("older");
  const b = open("newer");
  finishA({ agent: { workspaceId: "workspace" } });
  expect(await a).toBe("stale");
  finishB({ agent: { workspaceId: "workspace" } });
  expect(await b).toBe("opened");
  expect(ops.navigate).toHaveBeenCalledExactlyOnceWith({
    serverId: "host",
    workspaceId: "workspace",
    target: { kind: "agent", agentId: "newer" },
  });
});

test("page continuation checkpoints current page then stages exact current context before navigation", async () => {
  const { ops } = fixture();
  const effects: string[] = [];
  const dot = { id: "dot", name: "Writer", instructions: "", spaceId: "space" };
  const page = {
    id: "page",
    spaceId: "space",
    parentId: null,
    title: "Current brief",
    content: "New content",
    revision: 9,
    updatedAt: 10,
  };
  const stage = vi.fn(
    async ({ serverId, agentId, text }: { serverId: string; agentId: string; text: string }) => {
      expect({ serverId, agentId }).toEqual({ serverId: "host", agentId: "agent" });
      expect(text).toContain('"revision":9');
      expect(text).toContain("New content");
      effects.push("stage");
    },
  );
  const result = await continueBotsPageConversation(
    { chat: { ...chat, pageId: "page" }, dot, page, task: "Revise" },
    {
      ...ops,
      saveSong: async () => {
        effects.push("save");
      },
      stage,
      navigate: () => {
        effects.push("navigate");
      },
    },
  );
  expect(result).toBe("opened");
  expect(effects).toEqual(["save", "stage", "navigate"]);
});
test.each(["revoked", "wrong-page", "wrong-specialist", "stale", "save-failed"])(
  "page continuation never stages for %s",
  async (reason) => {
    const { ops } = fixture();
    const dot = { id: "dot", name: "Writer", instructions: "", spaceId: "space" };
    const page = {
      id: "page",
      spaceId: "space",
      parentId: null,
      title: "Brief",
      content: "Keep",
      revision: 1,
      updatedAt: 1,
    };
    const stage = vi.fn(async () => {});
    const input = { chat: { ...chat, pageId: "page" }, dot, page, task: "Revise" };
    if (reason === "wrong-page") input.chat.pageId = "other";
    if (reason === "wrong-specialist") input.chat.dotId = "other";
    if (reason === "revoked") vi.mocked(ops.isConnected).mockReturnValue(false);
    if (reason === "stale") vi.mocked(ops.isCurrent).mockReturnValue(false);
    const result = continueBotsPageConversation(input, {
      ...ops,
      stage,
      saveSong: async () => {
        if (reason === "save-failed") throw new Error("DOTS_SAVE_REQUIRED");
      },
    });
    if (["wrong-page", "wrong-specialist", "save-failed"].includes(reason))
      await expect(result).rejects.toThrow();
    else await result;
    expect(stage).not.toHaveBeenCalled();
    expect(ops.navigate).not.toHaveBeenCalled();
  },
);
test("source conversation resolves only canonical current authorized workspace", async () => {
  const { ops } = fixture();
  expect(
    await openBotsSourceConversation(
      { serverId: "host", agentId: "agent", kind: "conversation-export" },
      ops,
    ),
  ).toBe("opened");
  expect(ops.navigate).toHaveBeenCalledWith({
    serverId: "host",
    workspaceId: "workspace",
    target: { kind: "agent", agentId: "agent" },
  });
  vi.mocked(ops.navigate).mockClear();
  expect(
    await openBotsSourceConversation(
      { serverId: "host", agentId: "agent", workspaceId: "other" },
      ops,
    ),
  ).toBe("unavailable");
  expect(ops.navigate).not.toHaveBeenCalled();
});

test("exact-target context appends once, preserves attachments and checkpoints before an authorized unsent edit", async () => {
  const target = {
    serverId: "host",
    workspaceId: "workspace",
    agentId: "agent",
    dotId: "dot",
    draftId: "draft",
  };
  const attachments = [{ id: "existing-file" }];
  let draft = { text: "Existing unsent question", attachments };
  const effects: string[] = [];
  const client = {
    fetchAgent: vi.fn(async () => {
      effects.push("authorize");
      return { agent: { id: "agent", workspaceId: "workspace" } };
    }),
  };
  const ops = {
    isCurrent: () => true,
    hasTarget: () => true,
    getClient: () => client,
    isConnected: () => true,
    saveSong: async () => {
      effects.push("song");
    },
    hydrate: async () => {
      effects.push("hydrate");
    },
    readDraft: () => draft,
    writeText: vi.fn((_target: unknown, text: string) => {
      effects.push("draft");
      draft = { ...draft, text };
    }),
    flushDraft: async () => {
      effects.push("flush");
    },
  };
  const input = { target, text: "Reviewed source result", marker: "[receipt:one]" };
  expect(await stageBotsConversationContext(input, ops)).toBe("staged");
  expect(effects).toEqual(["song", "hydrate", "authorize", "draft", "flush"]);
  expect(draft.text).toBe("Existing unsent question\n\n[receipt:one]\nReviewed source result");
  expect(draft.attachments).toBe(attachments);
  expect(await stageBotsConversationContext(input, ops)).toBe("already-staged");
  expect(ops.writeText).toHaveBeenCalledOnce();
  expect(effects.at(-1)).toBe("flush");
  expect(
    hasBotsComposerTarget(
      { dots: [{ id: "dot", name: "Writer", instructions: "", spaceId: null }], chats: [chat] },
      target,
    ),
  ).toBe(true);
  expect(
    hasBotsComposerTarget(
      {
        dots: [{ id: "dot", name: "Writer", instructions: "", spaceId: null }],
        chats: [{ ...chat, workspaceId: "other" }],
      },
      target,
    ),
  ).toBe(false);
});

test.each([
  "wrong-workspace",
  "archived",
  "disconnected",
  "changed-while-hydrating",
  "missing-binding",
  "save-failed",
])("unsent context denies %s without replacing any draft", async (reason) => {
  let current = true;
  const client = {
    fetchAgent: vi.fn(async () => ({
      agent: {
        workspaceId: reason === "wrong-workspace" ? "other" : "workspace",
        archivedAt: reason === "archived" ? 1 : null,
      },
    })),
  };
  const writeText = vi.fn();
  const flushDraft = vi.fn(async () => {});
  await expect(
    stageBotsConversationContext(
      {
        target: { serverId: "host", workspaceId: "workspace", agentId: "agent", dotId: "dot" },
        text: "Private context",
      },
      {
        isCurrent: () => current,
        hasTarget: () => reason !== "missing-binding",
        getClient: () => client,
        isConnected: () => reason !== "disconnected",
        saveSong: async () => {
          if (reason === "save-failed") throw new Error("DOTS_SAVE_REQUIRED");
        },
        hydrate: async () => {
          if (reason === "changed-while-hydrating") current = false;
        },
        readDraft: () => ({ text: "Keep", attachments: [] }),
        writeText,
        flushDraft,
      },
    ),
  ).rejects.toThrow();
  expect(writeText).not.toHaveBeenCalled();
  expect(flushDraft).not.toHaveBeenCalled();
});

test("a lost draft-flush acknowledgement retries the same receipt block without appending twice", async () => {
  let text = "Preserved question";
  const writeText = vi.fn((_target: unknown, next: string) => {
    text = next;
  });
  const flushDraft = vi.fn(async () => {}).mockRejectedValueOnce(new Error("storage"));
  const input = {
    target: { serverId: "host", workspaceId: "workspace", agentId: "agent", dotId: "dot" },
    text: "Stored service result",
    marker: "[receipt:one]",
  };
  const ops = {
    isCurrent: () => true,
    hasTarget: () => true,
    getClient: () => client,
    isConnected: () => true,
    saveSong: async () => {},
    hydrate: async () => {},
    readDraft: () => ({ text, attachments: [] }),
    writeText,
    flushDraft,
  };
  const client = { fetchAgent: async () => ({ agent: { workspaceId: "workspace" } }) };
  await expect(stageBotsConversationContext(input, ops)).rejects.toThrow("storage");
  expect(await stageBotsConversationContext(input, ops)).toBe("already-staged");
  expect(writeText).toHaveBeenCalledOnce();
  expect(flushDraft).toHaveBeenCalledTimes(2);
  expect(text).toBe("Preserved question\n\n[receipt:one]\nStored service result");
});
