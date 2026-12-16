import { describe, expect, test } from "vitest";
import { addDot } from "../actions";
import { bindDotChats } from "../chat-bindings";
import { emptyDotsData, readDotsData, type DotChat, type DotsData } from "../model";
import {
  cancelComputerMove,
  checkComputerMove,
  settleComputerMoves,
  type ComputerMovePorts,
} from "./model";

const chat = (patch: Partial<DotChat> & Pick<DotChat, "draftId">): DotChat => ({
  dotId: "writer",
  pageId: null,
  title: "Launch notes",
  createdAt: 10,
  serverId: "laptop",
  workspaceId: "old-workspace",
  agentId: "old-agent",
  ...patch,
});
const old = chat({ draftId: "old" });
const other = chat({ draftId: "other", agentId: "other-agent", title: "Other" });
const pending = chat({
  draftId: "new",
  continues: "old",
  createdAt: 99,
  serverId: "desktop",
  workspaceId: null,
  agentId: null,
});
function device(chats: DotChat[]): DotsData {
  return { ...addDot(emptyDotsData(), "writer"), chats };
}

describe("switching the chat to its continuation", () => {
  test("nothing changes until the new computer has created the chat", () => {
    const data = device([old, other, pending]);
    expect(settleComputerMoves(data)).toBe(data);
  });

  test("a receipt without an agent (failed create) loses nothing", () => {
    const data = device([old, other, pending]);
    const after = bindDotChats(data, [
      { draftId: "new", lifecycle: "failed", serverId: "desktop", agentId: null },
    ]);
    expect(after.chats).toEqual([old, other, pending]);
  });

  test("the created agent takes over the same row, in place", () => {
    const after = bindDotChats(device([old, other, pending]), [
      {
        draftId: "new",
        lifecycle: "sent",
        serverId: "desktop",
        workspaceId: "new-workspace",
        agentId: "new-agent",
      },
    ]);
    expect(after.chats).toEqual([
      {
        ...old,
        draftId: "new",
        serverId: "desktop",
        workspaceId: "new-workspace",
        agentId: "new-agent",
      },
      other,
    ]);
  });

  test("the old agent is remembered, so discovery does not list it again", () => {
    const after = settleComputerMoves(
      device([old, { ...pending, workspaceId: "new-workspace", agentId: "new-agent" }]),
    );
    expect(after.hostBotImports).toContain(JSON.stringify(["laptop", "old-agent"]));
  });

  test("a continuation whose old chat was deleted meanwhile stays as its own chat", () => {
    const after = settleComputerMoves(
      device([{ ...pending, workspaceId: "new-workspace", agentId: "new-agent" }]),
    );
    expect(after.chats).toHaveLength(1);
    expect(after.chats[0]).not.toHaveProperty("continues");
  });

  test("a pending continuation survives a restart", () => {
    const restored = readDotsData(JSON.parse(JSON.stringify(device([old, pending]))));
    expect(restored.chats[1]?.continues).toBe("old");
  });
});

describe("cancelling", () => {
  test("drops only the continuation and its hold on the composer", () => {
    const data = device([old, other, pending]);
    data.dots[0]!.composerDraftId = "new";
    const after = cancelComputerMove(data, "new");
    expect(after.chats).toEqual([old, other]);
    expect(after.dots[0]).not.toHaveProperty("composerDraftId");
  });

  test("clears the hold when no row was written yet", () => {
    const data = device([old]);
    data.dots[0]!.composerDraftId = "new";
    expect(cancelComputerMove(data, "new").dots[0]).not.toHaveProperty("composerDraftId");
  });

  test("never removes a chat that already exists", () => {
    const data = device([old]);
    expect(cancelComputerMove(data, "old").chats).toEqual([old]);
  });
});

describe("checks before a move", () => {
  const from = { serverId: "laptop", agentId: "old-agent" };
  function ports(patch: Partial<ComputerMovePorts> = {}) {
    const read: string[] = [];
    return {
      read,
      value: {
        online: () => true,
        busy: () => false,
        hasModel: async () => true,
        readHistory: async (serverId: string, agentId: string) => {
          read.push(`${serverId}/${agentId}`);
        },
        ...patch,
      },
    };
  }

  test("reads the history from the old computer's agent", async () => {
    const all = ports();
    expect(await checkComputerMove(from, "desktop", all.value)).toBeNull();
    expect(all.read).toEqual(["laptop/old-agent"]);
  });

  test.each([
    ["busy", { busy: () => true }],
    ["target-offline", { online: (id: string) => id !== "desktop" }],
    ["source-offline", { online: (id: string) => id !== "laptop" }],
    ["no-model", { hasModel: async (): Promise<boolean> => false }],
    [
      "target-offline",
      {
        hasModel: async (): Promise<boolean> => {
          throw new Error("disconnected");
        },
      },
    ],
  ] as const)("%s stops before the history is read", async (problem, patch) => {
    const all = ports(patch);
    expect(await checkComputerMove(from, "desktop", all.value)).toBe(problem);
    expect(all.read).toEqual([]);
  });

  test("a refused fork is reported", async () => {
    const all = ports({
      readHistory: async () => {
        throw new Error("refused");
      },
    });
    expect(await checkComputerMove(from, "desktop", all.value)).toBe("refused");
  });
});
