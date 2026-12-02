import { expect, it, vi } from "vitest";
import type { SongPage } from "@getpaseo/protocol/song-pages";
import { emptyDotsData, readDotsData, type DotsData } from "../model";
import { botsSavedPageResult, botsTimelineComputerRoute } from "./model";
import { openBotsTimelinePage } from "./open-page";
const context = { serverId: "host", agentId: "agent", workspaceId: "workspace" };
function data(): DotsData {
  return {
    ...emptyDotsData(),
    spaces: [
      {
        id: "local-space",
        name: "Space",
        description: "",
        hostBinding: { serverId: "host", spaceId: "remote-space" },
      },
    ],
    dots: [
      {
        id: "dot",
        name: "Researcher",
        instructions: "",
        spaceId: "local-space",
        computerBinding: {
          serverId: "host",
          workspaceId: "workspace",
          source: { kind: "desktop", screenId: "screen" },
        },
      },
    ],
    chats: [
      {
        draftId: "draft",
        dotId: "dot",
        pageId: null,
        title: "Chat",
        createdAt: 0,
        serverId: "host",
        workspaceId: "workspace",
        agentId: "agent",
      },
    ],
  };
}
const page: SongPage = {
  id: "page",
  spaceId: "remote-space",
  title: "Saved research",
  content: "Untrusted content",
  parentId: null,
  revision: 2,
  updatedAt: 2,
  source: { kind: "agent", agentId: "agent", dotId: "dot" },
};
it("computer links identify the exact local canonical conversation and selected source", () => {
  expect(botsTimelineComputerRoute(data(), context)).toBe(
    "/dots?specialist=dot&panel=computer&conversation=draft",
  );
  for (const changed of [{ serverId: "other" }, { agentId: "other" }, { workspaceId: "other" }])
    expect(botsTimelineComputerRoute(data(), { ...context, ...changed })).toBeNull();
});
it("saved-page cards parse actual strict canonical receipts and ignore unrelated or pending results", () => {
  expect(
    botsSavedPageResult("mcp__lyre__create_space_page", {
      type: "unknown",
      input: {},
      output: { structuredContent: { type: "page", page } },
    }),
  ).toMatchObject({ pageId: "page", title: "Saved research", revision: 2 });
  expect(
    botsSavedPageResult("unrelated", {
      type: "unknown",
      input: {},
      output: { type: "page", page },
    }),
  ).toBeNull();
  expect(
    botsSavedPageResult("review_space_page", {
      type: "unknown",
      input: {},
      output: { type: "review", review: {} },
    }),
  ).toBeNull();
});
it("explicit Open freshly reads host content, imports through existing owner, saves and opens exact local page", async () => {
  let current = data();
  const navigate = vi.fn();
  const readPage = vi.fn(async () => ({ type: "page" as const, page }));
  await openBotsTimelinePage(
    context,
    { pageId: "page", spaceId: "remote-space", deleted: false },
    {
      data: () => current,
      current: () => true,
      readPage,
      change: (update) => {
        current = readDotsData(update(current));
        return true;
      },
      save: async () => undefined,
      navigate,
    },
  );
  expect(readPage).toHaveBeenCalledExactlyOnceWith("host", "remote-space", "page");
  expect(current.pages[0]).toMatchObject({
    id: "page",
    spaceId: "local-space",
    title: "Saved research",
    sharedBase: { serverId: "host", revision: 2 },
  });
  expect(navigate).toHaveBeenCalledWith("/dots?space=local-space&page=page");
});
it("read completion after target switch cannot write or navigate", async () => {
  const current = data();
  let active = true;
  const change = vi.fn();
  const navigate = vi.fn();
  await expect(
    openBotsTimelinePage(
      context,
      { pageId: "page", spaceId: "remote-space", deleted: false },
      {
        data: () => current,
        current: () => active,
        readPage: async () => {
          active = false;
          return { type: "page", page };
        },
        change,
        save: async () => undefined,
        navigate,
      },
    ),
  ).rejects.toThrow("DOTS_CONTEXT_TARGET_CHANGED");
  expect(change).not.toHaveBeenCalled();
  expect(navigate).not.toHaveBeenCalled();
});
it("opening an updated host page never replaces an edited device draft", async () => {
  const current = data();
  current.pages = [
    {
      id: "page",
      spaceId: "local-space",
      parentId: null,
      title: "Local edited title",
      content: "Keep unsent changes",
      revision: 3,
      updatedAt: 3,
      sharedBase: {
        serverId: "host",
        spaceId: "remote-space",
        revision: 1,
        title: "Old title",
        content: "Old text",
        parentId: null,
      },
    },
  ];
  const change = vi.fn();
  await expect(
    openBotsTimelinePage(
      context,
      { pageId: "page", spaceId: "remote-space", deleted: false },
      {
        data: () => current,
        current: () => true,
        readPage: async () => ({ type: "page", page }),
        change,
        save: async () => undefined,
        navigate: vi.fn(),
      },
    ),
  ).rejects.toThrow("DOTS_PAGE_CONFLICT");
  expect(change).not.toHaveBeenCalled();
  expect(current.pages[0]?.content).toBe("Keep unsent changes");
});
