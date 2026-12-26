import { describe, expect, it } from "vitest";
import {
  buildBotsPageLink,
  emptyDotsData,
  readBotsLocation,
  readLinkedAsk,
  selectBotsLocation,
  type DotsData,
  readLinkedAgentAddress,
} from "./model";
import { botConversationRouteFor } from "./notification-route";

const data: DotsData = {
  ...emptyDotsData(),
  dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
  spaces: [{ id: "notes", name: "Notes" } as DotsData["spaces"][number]],
  pages: [{ id: "plan", spaceId: "notes", title: "Plan" } as DotsData["pages"][number]],
  chats: [
    {
      draftId: "chat 1",
      dotId: "writer",
      pageId: null,
      title: "Saved",
      createdAt: 1,
      serverId: "host",
      workspaceId: "workspace",
      agentId: "agent",
    },
  ],
};

describe("/dots links", () => {
  it("reads a Bot, a Space and a page from the query", () => {
    expect(readBotsLocation("/dots?specialist=writer")).toEqual({ dotId: "writer" });
    expect(readBotsLocation("/dots?space=notes")).toEqual({ spaceId: "notes" });
    expect(readBotsLocation("/dots?space=notes&page=plan")).toEqual({
      spaceId: "notes",
      pageId: "plan",
    });
    // A Space link wins over a Bot in the same link.
    expect(readBotsLocation("/dots?space=notes&specialist=writer")).toEqual({ spaceId: "notes" });
  });

  it("round-trips a page link with characters that need escaping", () => {
    const link = buildBotsPageLink("my notes", "a&b");
    expect(link).toBe("/dots?space=my%20notes&page=a%26b");
    expect(readBotsLocation(link)).toEqual({ spaceId: "my notes", pageId: "a&b" });
  });

  it("ignores other paths, empty links, a page without its Space and oversized ids", () => {
    for (const href of [
      "/settings/bots?specialist=writer",
      "/dots",
      "/dots?page=plan",
      "/dots?specialist=",
      `/dots?specialist=${"x".repeat(121)}`,
      "https://example.com/elsewhere?space=notes",
    ])
      expect(readBotsLocation(href)).toBeNull();
  });

  it("opens only a Bot, Space or page that exists on this device", () => {
    expect(selectBotsLocation(data, { dotId: "writer" })).toMatchObject({
      tab: "dots",
      selectedDotId: "writer",
      selectedPageId: null,
    });
    expect(selectBotsLocation(data, { spaceId: "notes", pageId: "plan" })).toMatchObject({
      tab: "spaces",
      selectedSpaceId: "notes",
      selectedPageId: "plan",
      query: "",
    });
    // Unknown destinations leave the saved selection exactly as it was.
    expect(selectBotsLocation(data, { dotId: "missing" })).toBe(data);
    expect(selectBotsLocation(data, { spaceId: "missing" })).toBe(data);
  });

  it("links a Bot's notification to its conversation's computer panel", () => {
    const route = botConversationRouteFor(data, { serverId: "host", agentId: "agent" });
    expect(route).toBe("/dots?specialist=writer&panel=computer&conversation=chat%201");
    expect(readBotsLocation(route!)).toEqual({ dotId: "writer" });
    expect(botConversationRouteFor(data, { serverId: "other", agentId: "agent" })).toBeNull();
  });
});

describe("links that open a Bot with words ready", () => {
  it("takes `bot` as another name for the Bot's id", () => {
    expect(readBotsLocation("/dots?bot=writer&ask=hello")).toEqual({ dotId: "writer" });
    expect(readBotsLocation("/dots?specialist=a&bot=b")).toEqual({ dotId: "a" });
  });

  it("keeps the words, up to a limit, and ignores blank ones", () => {
    expect(readLinkedAsk("Sum up my week")).toBe("Sum up my week");
    expect(readLinkedAsk("  ")).toBeNull();
    expect(readLinkedAsk(undefined)).toBeNull();
    expect(readLinkedAsk("a".repeat(9000))).toHaveLength(8000);
  });
});

it("takes only a plain web address for an outside agent", () => {
  expect(readLinkedAgentAddress(" https://agent.example/run ")).toBe("https://agent.example/run");
  for (const value of [
    undefined,
    "",
    "agent.example",
    "javascript:alert(1)",
    "https://user:secret@agent.example/",
    "https://agent.example/#x",
    `https://agent.example/${"a".repeat(2100)}`,
  ])
    expect(readLinkedAgentAddress(value), String(value)).toBeNull();
});
