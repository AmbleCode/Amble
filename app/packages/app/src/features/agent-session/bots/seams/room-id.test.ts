// A team chat's conversation id, and the chat stand-ins: a person is never held out of a computer
// they own, a group is not started from a list, and one Bot opens that Bot through the frame.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/data/query-client", () => ({ queryClient: { invalidateQueries: vi.fn() } }));

import { router, sharedNavigation } from "../kit/compat/expo-router";
import { roomConversationId, roomProjectOf } from "./room-id";
import { heldOut, homeView, openConversationWith, shownConversation, WIDE } from "./stand-ins";
import { bindSeamHost, type SeamClient } from "./host";

afterEach(() => sharedNavigation.reset());

describe("team chat ids", () => {
  it("name a project, and a Bot's own chat link is never taken for one", () => {
    expect(roomConversationId("p1")).toBe("room:p1");
    expect(roomProjectOf("room:p1")).toBe("p1");
    expect(roomProjectOf("chat-1")).toBeNull();
    expect(roomProjectOf("xroom:p1")).toBeNull();
  });
});

describe("the Chats list's stand-ins", () => {
  it("hold nobody out, and lay the list out as one column", () => {
    expect(heldOut({ required: true, met: false })).toBe(false);
    expect(homeView(true, "anything")).toBe("working");
    expect(homeView(false)).toBe("signed-out");
    expect(shownConversation()).toBeNull();
    expect(WIDE).toBe(Number.POSITIVE_INFINITY);
  });

  it("open a group as the team chat of the project the frame makes for it", async () => {
    const pushed: unknown[] = [];
    const push = vi.spyOn(router, "push").mockImplementation((href) => {
      pushed.push(href);
    });
    const startGroup = vi.fn(() => "p1");
    bindSeamHost({ serverId: "host", client: {} as SeamClient, startGroup });
    await openConversationWith(["writer", "scout"], true);
    expect(startGroup).toHaveBeenCalledWith(["writer", "scout"]);
    expect(pushed).toEqual([{ pathname: "/conversation", params: { channelId: "room:p1" } }]);
    bindSeamHost(null);
    push.mockRestore();
  });

  it("open one Bot's chat through the frame, and refuse a group with no frame to make it", async () => {
    const pushed: unknown[] = [];
    const push = vi.spyOn(router, "push").mockImplementation((href) => {
      pushed.push(href);
    });
    await openConversationWith("writer", true);
    expect(pushed).toEqual([{ pathname: "/bot", params: { botId: "writer", fresh: "1" } }]);
    await expect(openConversationWith(["writer", "scout"], true)).rejects.toMatchObject({
      status: 501,
    });
    await expect(openConversationWith([], true)).rejects.toMatchObject({ status: 501 });
    expect(pushed).toHaveLength(1);
    push.mockRestore();
  });
});
