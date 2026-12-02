import { expect, test, vi } from "vitest";
import { observeDotChatBindings } from "./binding-observer";
import { createDotsRepository } from "./repository";
import { emptyDotsData } from "./model";
import type { CompletedDotCreation } from "./chat-bindings";

test("retains an exact sent receipt across reload and transient create-flow cleanup", async () => {
  const data = {
    ...emptyDotsData(),
    chats: [
      {
        draftId: "draft",
        dotId: "dot",
        pageId: null,
        title: "Question",
        createdAt: 1,
        serverId: null,
        workspaceId: null,
        agentId: null,
      },
    ],
  };
  let stored = JSON.stringify(data);
  const storage = {
    getItem: vi.fn(async () => stored),
    setItem: vi.fn(async (_key: string, value: string) => {
      stored = value;
    }),
    removeItem: vi.fn(),
  };
  const repository = createDotsRepository(storage);
  await repository.load();
  let pendingByDraftId: Record<string, CompletedDotCreation> = {};
  const listeners = new Set<() => void>();
  const stop = observeDotChatBindings(repository, {
    getState: () => ({ pendingByDraftId }),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  });
  let finish!: (value: string) => void;
  storage.getItem.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const reload = repository.reloadSaved();
  expect(repository.getSnapshot().ready).toBe(false);
  pendingByDraftId = {
    draft: {
      draftId: "draft",
      lifecycle: "sent",
      serverId: "host",
      workspaceId: "workspace",
      agentId: "agent",
    },
  };
  for (const listener of listeners) listener();
  pendingByDraftId = {};
  for (const listener of listeners) listener();
  finish(stored);
  await reload;
  await repository.flush();
  expect(repository.getSnapshot().data.chats[0]).toMatchObject({
    serverId: "host",
    workspaceId: "workspace",
    agentId: "agent",
  });
  expect(JSON.parse(stored).chats[0].agentId).toBe("agent");
  stop();
  expect(listeners.size).toBe(0);
});

test.each(["write-failure", "conflict"])(
  "retains receipt through %s and explicit saved-version reload",
  async (failure) => {
    const data = {
      ...emptyDotsData(),
      chats: [
        {
          draftId: "draft",
          dotId: "dot",
          pageId: null,
          title: "Question",
          createdAt: 1,
          serverId: null,
          workspaceId: null,
          agentId: null,
        },
      ],
    };
    let stored = JSON.stringify(data);
    const storage = {
      getItem: vi.fn(async () => stored),
      setItem: vi.fn(async (_key: string, value: string) => {
        stored = value;
      }),
      removeItem: vi.fn(),
    };
    const repository = createDotsRepository(storage);
    await repository.load();
    let pendingByDraftId: Record<string, CompletedDotCreation> = {};
    const listeners = new Set<() => void>();
    const stop = observeDotChatBindings(repository, {
      getState: () => ({ pendingByDraftId }),
      subscribe: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    });
    try {
      if (failure === "write-failure")
        storage.setItem.mockRejectedValueOnce(new Error("disk failed"));
      else stored = JSON.stringify({ ...data, query: "another window" });
      pendingByDraftId = {
        draft: {
          draftId: "draft",
          lifecycle: "sent",
          serverId: "host",
          workspaceId: "workspace",
          agentId: "agent",
        },
      };
      for (const listener of listeners) listener();
      pendingByDraftId = {};
      for (const listener of listeners) listener();
      await vi.waitFor(() =>
        expect(repository.getSnapshot().status).toBe(failure === "conflict" ? "conflict" : "error"),
      );
      expect(JSON.parse(stored).chats[0].agentId).toBeNull();
      expect(repository.getSnapshot().data.chats[0].agentId).toBe("agent");
      await repository.reloadSaved();
      await repository.flush();
      expect(repository.getSnapshot().status).toBe("saved");
      expect(JSON.parse(stored).chats[0]).toMatchObject({
        agentId: "agent",
        serverId: "host",
        workspaceId: "workspace",
      });
    } finally {
      stop();
    }
  },
);
