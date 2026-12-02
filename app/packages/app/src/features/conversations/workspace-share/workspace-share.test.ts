import type { WorkspaceShareSummary } from "@getpaseo/protocol/workspace-share";
import { describe, expect, it, vi } from "vitest";
import { createSharedChatCloseGuard, type CloseGuardPorts } from "./close-guard";
import { endingSoon, ownerBanner, shareForChat, shareReason } from "./model";
import { createSavedChats } from "./saved-chats";

const HOUR = 60 * 60 * 1000;

function share(patch: Partial<WorkspaceShareSummary> = {}): WorkspaceShareSummary {
  return {
    id: "s1",
    workspaceId: "w1",
    workspaceLabel: "My app",
    agentId: "a1",
    title: "Login fix",
    state: "live",
    createdAt: 0,
    expiresAt: 168 * HOUR,
    participants: [],
    endedReason: null,
    endedAt: null,
    ...patch,
  };
}

function guard(shares: WorkspaceShareSummary[], overrides: Partial<CloseGuardPorts> = {}) {
  const client = {
    listWorkspaceShares: vi.fn(async () => shares),
    revokeWorkspaceShare: vi.fn(async (_id: string) => undefined),
  };
  const ports = {
    client: () => client,
    confirm: vi.fn(async () => true),
    reportFailure: vi.fn(),
    remembered: () => [] as WorkspaceShareSummary[],
    timeoutMs: 20,
    ...overrides,
  };
  return { client, ports, confirmClose: createSharedChatCloseGuard(ports) };
}

const closing = { serverId: "h", agentIds: ["a1"], action: "close" as const };

describe("closing or archiving a shared chat", () => {
  it.each([
    ["close", { agentIds: ["a1"] }, "closeMessage"],
    ["archive", { agentIds: ["a1"] }, "archiveMessage"],
    ["workspace", { workspaceIds: ["w1"] }, "workspaceMessage"],
  ] as const)(
    "warns before %s and ends the share when confirmed",
    async (action, target, message) => {
      const { client, ports, confirmClose } = guard([share()]);
      await expect(confirmClose({ serverId: "h", action, ...target })).resolves.toBe(true);
      expect(ports.confirm).toHaveBeenCalledWith({ message, count: 1 });
      expect(client.revokeWorkspaceShare).toHaveBeenCalledWith("s1");
    },
  );

  it("keeps everything on Cancel", async () => {
    const { client, confirmClose } = guard([share()], { confirm: async () => false });
    await expect(confirmClose(closing)).resolves.toBe(false);
    expect(client.revokeWorkspaceShare).not.toHaveBeenCalled();
  });

  it("warns once for several shared chats", async () => {
    const { client, ports, confirmClose } = guard([share(), share({ id: "s2", agentId: "a2" })]);
    await confirmClose({ ...closing, agentIds: ["a1", "a2", "a3"] });
    expect(ports.confirm).toHaveBeenCalledTimes(1);
    expect(ports.confirm).toHaveBeenCalledWith({ message: "manyMessage", count: 2 });
    expect(client.revokeWorkspaceShare).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["an unshared chat", [share({ agentId: "other" })]],
    ["an ended share", [share({ state: "ended" })]],
  ])("says nothing for %s", async (_name, shares) => {
    const { ports, confirmClose } = guard(shares);
    await expect(confirmClose(closing)).resolves.toBe(true);
    expect(ports.confirm).not.toHaveBeenCalled();
  });

  it("leaves the chat open if sharing cannot be ended", async () => {
    const { client, ports, confirmClose } = guard([share()]);
    client.revokeWorkspaceShare.mockRejectedValue(new Error("offline"));
    await expect(confirmClose(closing)).resolves.toBe(false);
    expect(ports.reportFailure).toHaveBeenCalled();
  });

  it.each([
    ["does not answer", { listWorkspaceShares: () => new Promise<never>(() => {}) }],
    ["fails", { listWorkspaceShares: async () => Promise.reject(new Error("x")) }],
  ])("uses the last list when the computer %s", async (_name, list) => {
    const client = { ...list, revokeWorkspaceShare: vi.fn(async () => Promise.reject()) };
    const { ports, confirmClose } = guard([], {
      client: () => client,
      remembered: () => [share()],
    });
    await expect(confirmClose(closing)).resolves.toBe(false);
    expect(ports.confirm).toHaveBeenCalled();
  });

  it("does not close a remembered shared chat while the computer is disconnected", async () => {
    const { ports, confirmClose } = guard([], {
      client: () => null,
      remembered: () => [share()],
    });
    await expect(confirmClose(closing)).resolves.toBe(false);
    expect(ports.reportFailure).toHaveBeenCalled();
  });
});

describe("warnings", () => {
  it("warns the Owner and guests 24 hours before the link ends", () => {
    expect(ownerBanner(share(), 144 * HOUR - 1)).toMatchObject({
      key: "bannerLink",
      tone: "info",
    });
    expect(ownerBanner(share(), 144 * HOUR)).toMatchObject({
      key: "bannerEnding",
      tone: "warning",
    });
    expect(endingSoon(168 * HOUR, 144 * HOUR - 1)).toBe(false);
    expect(endingSoon(168 * HOUR, 144 * HOUR)).toBe(true);
  });

  it("names who is connected", () => {
    expect(ownerBanner(share({ participants: ["Ada", "Grace"] }), 0)).toMatchObject({
      key: "bannerShared",
      names: "Ada, Grace",
    });
  });

  it("shows how a share ended", () => {
    const ended = (endedReason: string) => share({ state: "ended", endedReason, endedAt: HOUR });
    expect(ownerBanner(ended("expired"), 0).key).toBe("bannerExpired");
    expect(ownerBanner(ended("chat_closed"), 0).key).toBe("bannerClosed");
    expect(ownerBanner(ended("chat_archived"), 0).key).toBe("bannerEnded");
    expect(ownerBanner(ended("too_many_attempts"), 0).key).toBe("bannerAttempts");
  });

  it("keeps an ending visible for a day, unless the Owner stopped it", () => {
    const closed = share({ state: "ended", endedReason: "chat_closed", endedAt: HOUR });
    expect(shareForChat([closed], "a1", 25 * HOUR - 1)).toBe(closed);
    expect(shareForChat([closed], "a1", 25 * HOUR)).toBeNull();
    const stopped = share({ state: "ended", endedReason: "revoked", endedAt: HOUR });
    expect(shareForChat([stopped, closed], "a1", 2 * HOUR)).toBeNull();
    const again = share({ id: "s2" });
    expect(shareForChat([closed, again], "a1", 2 * HOUR)).toBe(again);
  });

  it("explains refusals, keeping the code for unknown ones", () => {
    expect(shareReason("WORKSPACE_SHARE_AGENT_MANAGED").key).toBe("reasonManaged");
    expect(shareReason("WORKSPACE_SHARE_NEW_THING")).toEqual({
      key: "failed",
      code: "WORKSPACE_SHARE_NEW_THING",
    });
  });
});

describe("joined chats on this device", () => {
  it("saves, updates and removes, and ignores damaged storage", async () => {
    let stored: string | null = "{ damaged";
    const chats = createSavedChats({
      read: async () => stored,
      write: async (value) => {
        stored = value;
      },
    });
    await expect(chats.list()).resolves.toEqual([]);
    const saved = {
      shareId: "s",
      secret: "c",
      workspaceLabel: "w",
      title: "t",
      expiresAt: 1,
    };
    await Promise.all([chats.save(saved), chats.update("s", { ended: "expired" })]);
    await expect(chats.list()).resolves.toEqual([{ ...saved, ended: "expired" }]);
    await chats.remove("s");
    await expect(chats.list()).resolves.toEqual([]);
  });

  it("reports storage that cannot keep a link", async () => {
    const chats = createSavedChats({
      read: async () => null,
      write: async () => {
        throw new Error("PAIRING_IDENTITY_STORAGE_UNAVAILABLE");
      },
    });
    await expect(chats.assertWritable()).rejects.toThrow();
  });
});
