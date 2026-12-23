import { describe, expect, it, vi } from "vitest";
import {
  loadAllowed,
  pausedBy,
  revokeAllowed,
  type ApprovalsChat,
  type ApprovalsPorts,
} from "./model";

const target = { agentId: "agent", workspaceId: "/w", dotId: "bot" };
const chats: ApprovalsChat[] = [
  { botId: "bot", target, computer: { serverId: "host", ...target } },
];

function ports(overrides: Partial<Record<string, unknown>> = {}) {
  const sent: Array<{ action: string }> = [];
  const fake: ApprovalsPorts = {
    connections: vi.fn(async (request) => {
      sent.push(request);
      if (request.action === "snapshot")
        return {
          type: "snapshot",
          snapshot: {
            binding: {},
            servers: [{ name: "mail", enabled: true, toolCount: 2 }],
            standing: {
              entries: [
                { id: "s1", scope: "always", serverName: "mail", toolName: "send", kind: "send" },
              ],
            },
          },
        } as never;
      if (request.action === "read_catalog")
        return {
          type: "catalog",
          catalog: {
            revision: 7,
            tools: [
              { name: "list", enabled: true, requiresApproval: false },
              { name: "send", enabled: true, requiresApproval: true },
            ],
          },
        } as never;
      return {} as never;
    }),
    computer: vi.fn(async (request) => {
      sent.push(request);
      return { standing: [{ id: "c1", host: "a.test", verb: "click", kind: "post" }] } as never;
    }),
    access: vi.fn(async (request) => {
      sent.push(request);
      return {
        access: {
          revision: "r1",
          host: { mode: "ask" },
          bots: [{ dotId: "bot", mode: "allowed", connections: [] }],
        },
      } as never;
    }),
    ...overrides,
  };
  return { fake, sent };
}

describe("what the Owner allowed", () => {
  it("gathers modes, saved answers and tools that run without asking", async () => {
    const { fake } = ports();
    const list = await loadAllowed(chats, fake);
    expect(list.incomplete).toBe(false);
    expect(list.items.map((item) => item.key)).toEqual([
      "mode:bot",
      "connection:s1",
      "tool:bot:mail:list",
      "computer:c1",
    ]);
  });

  it("says the list is incomplete when a read fails", async () => {
    const { fake } = ports({
      computer: vi.fn(async () => {
        throw new Error("BOT_COMPUTER_UNAVAILABLE");
      }),
    });
    expect((await loadAllowed(chats, fake)).incomplete).toBe(true);
  });

  it("turns each row off with the owner's existing request", async () => {
    const { fake, sent } = ports();
    const { items } = await loadAllowed(chats, fake);
    sent.length = 0;
    for (const item of items) await revokeAllowed(item, fake);
    expect(sent.map((request) => request.action)).toEqual([
      "access_read",
      "access_set_bot",
      "revoke_standing",
      "read_catalog",
      "set_tool",
      "policy_revoke_standing",
    ]);
    expect(sent[4]).toMatchObject({ requiresApproval: true, expectedRevision: 7, enabled: true });
    expect(sent[1]).toMatchObject({ mode: "ask", expectedRevision: "r1" });
  });

  it("marks what a kind set to ask every time holds back", async () => {
    const { fake } = ports();
    const { items } = await loadAllowed(chats, fake);
    const held = (kinds: Parameters<typeof pausedBy>[1]) =>
      items.filter((item) => pausedBy(item, kinds)).map((item) => item.key);
    expect(held([])).toEqual([]);
    expect(held(["send", "other"])).toEqual(["connection:s1", "tool:bot:mail:list"]);
    expect(held(["post"])).toEqual(["computer:c1"]);
  });
});
