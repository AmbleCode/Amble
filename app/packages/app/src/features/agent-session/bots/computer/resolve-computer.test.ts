import { describe, expect, it } from "vitest";
import { emptyDotsData, readDotsData } from "../model";
import {
  effectiveComputerBinding,
  resolveBotsSettingsServerId,
  resolveBotsSurfaceServerId,
  resolveDotComputerServerId,
} from "./resolve-computer";

const dot = { id: "d1" } as Parameters<typeof resolveDotComputerServerId>[0] & object;
const chat = (dotId: string, serverId: string | null, createdAt = 1) => ({
  dotId,
  serverId,
  createdAt,
});

describe("resolveDotComputerServerId", () => {
  it("prefers the newest chat with a host for this dot", () => {
    const chats = [chat("d1", "old"), chat("d1", "new"), chat("d2", "other"), chat("d1", null)];
    expect(
      resolveDotComputerServerId(
        { ...dot, modelBinding: { serverId: "m", provider: "p", model: "x" } },
        chats,
      ),
    ).toBe("new");
  });
  it("falls back to the model binding, then the legacy binding, then null", () => {
    const computerBinding = { serverId: "legacy", workspaceId: null, source: null };
    const modelBinding = { serverId: "model", provider: "p", model: "x" };
    expect(resolveDotComputerServerId({ ...dot, modelBinding, computerBinding }, [])).toBe("model");
    expect(resolveDotComputerServerId({ ...dot, computerBinding }, [chat("d2", "z")])).toBe(
      "legacy",
    );
    expect(resolveDotComputerServerId(dot, [])).toBeNull();
    expect(resolveDotComputerServerId(null, [])).toBeNull();
  });
});

describe("a move made in the Bot's settings", () => {
  const runsOn = { d1: { serverId: "moved", at: 100 } };
  it("wins over earlier chats", () => {
    expect(resolveDotComputerServerId(dot, [chat("d1", "old", 50)], runsOn)).toBe("moved");
  });
  it("is overtaken by a chat created after it", () => {
    expect(
      resolveDotComputerServerId(dot, [chat("d1", "old", 50), chat("d1", "newer", 200)], runsOn),
    ).toBe("newer");
  });
  it("ignores another Bot's chats and another Bot's move", () => {
    expect(resolveDotComputerServerId(dot, [chat("d2", "x", 500)], runsOn)).toBe("moved");
    expect(resolveDotComputerServerId(dot, [chat("d1", "old", 50)], { d2: runsOn.d1 })).toBe("old");
  });
});

describe("resolveBotsSurfaceServerId", () => {
  it("follows the open Space's computer on the Spaces tab", () => {
    const data = {
      ...emptyDotsData(),
      tab: "spaces" as const,
      selectedSpaceId: "s",
      spaces: [{ id: "s", name: "S", description: "", hostBinding: { serverId: "space-host" } }],
    };
    expect(resolveBotsSurfaceServerId(data)).toBe("space-host");
  });
  it("follows the open Bot's computer, then its profile host", () => {
    const withDot = (extra: Record<string, unknown>) =>
      readDotsData({
        ...emptyDotsData(),
        selectedDotId: "d1",
        dots: [{ id: "d1", name: "D", instructions: "", spaceId: null, ...extra }],
      });
    expect(
      resolveBotsSurfaceServerId(
        withDot({ computerBinding: { serverId: "bot-host", workspaceId: null, source: null } }),
      ),
    ).toBe("bot-host");
    expect(
      resolveBotsSurfaceServerId(
        withDot({ profileBinding: { serverId: "profile-host", profileId: "p" } }),
      ),
    ).toBe("profile-host");
  });
  it("has no computer on the overview", () => {
    expect(resolveBotsSurfaceServerId(emptyDotsData())).toBeNull();
  });
});

describe("resolveBotsSettingsServerId", () => {
  const dataWithDot = (extra: Record<string, unknown>) =>
    readDotsData({
      ...emptyDotsData(),
      selectedDotId: "d1",
      dots: [{ id: "d1", name: "D", instructions: "", spaceId: null, ...extra }],
    });
  it("reads the selected Bot's own computer before it has a chat", () => {
    expect(
      resolveBotsSettingsServerId(
        dataWithDot({ computerBinding: { serverId: "bot-host", workspaceId: null, source: null } }),
        null,
        [],
      ),
    ).toBe("bot-host");
  });
  it("honours a move and its profile host", () => {
    expect(
      resolveBotsSettingsServerId(
        {
          ...dataWithDot({ computerBinding: { serverId: "old", workspaceId: null, source: null } }),
          runsOn: { d1: { serverId: "moved", at: 100 } },
        },
        null,
        [],
      ),
    ).toBe("moved");
    expect(
      resolveBotsSettingsServerId(
        dataWithDot({ profileBinding: { serverId: "profile-host", profileId: "p" } }),
        null,
        [],
      ),
    ).toBe("profile-host");
  });
  it("falls back to the profile host, a saved chat, then a reachable computer", () => {
    expect(resolveBotsSettingsServerId(emptyDotsData(), "profile", [])).toBe("profile");
    const withChats = readDotsData({
      ...emptyDotsData(),
      chats: [
        {
          draftId: "x",
          dotId: "d1",
          pageId: null,
          title: "first",
          createdAt: 1,
          serverId: "chat-host",
          workspaceId: null,
          agentId: null,
        },
        {
          draftId: "y",
          dotId: "d1",
          pageId: null,
          title: "second",
          createdAt: 2,
          serverId: "newer-chat",
          workspaceId: null,
          agentId: null,
        },
      ],
    });
    expect(resolveBotsSettingsServerId(withChats, null, [])).toBe("newer-chat");
    expect(
      resolveBotsSettingsServerId(emptyDotsData(), null, [
        { serverId: "offline", available: false },
        { serverId: "online", available: true },
      ]),
    ).toBe("online");
    expect(resolveBotsSettingsServerId(emptyDotsData(), null, [])).toBeNull();
  });
});

describe("effectiveComputerBinding", () => {
  const saved = { serverId: "a", workspaceId: "w", source: null };
  it("keeps a saved destination on the resolved computer", () => {
    expect(effectiveComputerBinding({ computerBinding: saved }, "a")).toBe(saved);
  });
  it("treats a destination on another computer as unselected without changing it", () => {
    expect(effectiveComputerBinding({ computerBinding: saved }, "b")).toEqual({
      serverId: "b",
      workspaceId: null,
      source: null,
    });
    expect(saved.workspaceId).toBe("w");
  });
  it("is null without a computer", () => {
    expect(effectiveComputerBinding({ computerBinding: saved }, null)).toBeNull();
  });
});
