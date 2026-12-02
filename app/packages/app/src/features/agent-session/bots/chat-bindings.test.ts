import { expect, test } from "vitest";
import { emptyDotsData } from "./model";
import { bindDotChats } from "./chat-bindings";
import { dotsAccessState } from "./access-policy";

test("binds only exact successful creation receipts and keeps unknown outcomes pending", () => {
  const data = {
    ...emptyDotsData(),
    chats: [
      {
        draftId: "draft",
        dotId: "dot",
        pageId: null,
        title: "Task",
        createdAt: 1,
        serverId: null,
        workspaceId: null,
        agentId: null,
      },
    ],
  };
  expect(
    bindDotChats(data, [
      { draftId: "other", lifecycle: "sent", agentId: "a", workspaceId: "w", serverId: "s" },
    ]),
  ).toBe(data);
  expect(
    bindDotChats(data, [
      { draftId: "draft", lifecycle: "active", agentId: "a", workspaceId: "w", serverId: "s" },
    ]),
  ).toBe(data);
  expect(
    bindDotChats(data, [{ draftId: "draft", lifecycle: "sent", agentId: "a", serverId: "s" }]),
  ).toBe(data);
  const bound = bindDotChats(data, [
    { draftId: "draft", lifecycle: "sent", agentId: "a", workspaceId: "w", serverId: "s" },
  ]);
  expect(bound.chats[0]).toMatchObject({ agentId: "a", workspaceId: "w", serverId: "s" });
  expect(
    bindDotChats(bound, [
      {
        draftId: "draft",
        lifecycle: "sent",
        agentId: "replacement",
        workspaceId: "wrong",
        serverId: "other",
      },
    ]),
  ).toBe(bound);
});
test("app-only and unavailable access do not admit the local document surface", () => {
  const input = {
    registryLoaded: true,
    hostCount: 0,
    bridge: true,
    read: "ready" as const,
    savedAppCount: 1,
  };
  expect(dotsAccessState(input)).toBe("viewer");
  expect(dotsAccessState({ ...input, read: "loading" })).toBe("loading");
  expect(dotsAccessState({ ...input, read: "unavailable" })).toBe("unavailable");
  expect(dotsAccessState({ ...input, savedAppCount: 0 })).toBe("allowed");
  expect(dotsAccessState({ ...input, hostCount: 1 })).toBe("allowed");
  expect(dotsAccessState({ ...input, registryLoaded: false, hostCount: 1 })).toBe("loading");
});
