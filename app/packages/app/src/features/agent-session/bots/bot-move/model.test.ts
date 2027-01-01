import { describe, expect, it } from "vitest";
import { settleComputerMoves } from "../computer-move/model";
import type { Dot, DotChat, DotsData } from "../model";
import { botMoveTargets, checkBotMove, createdBotMoves, finishBotMove } from "./model";

function chat(draftId: string, dotId: string, extra: Partial<DotChat> = {}): DotChat {
  return {
    draftId,
    dotId,
    pageId: null,
    title: draftId,
    createdAt: 1,
    serverId: "host",
    workspaceId: "workspace",
    agentId: `agent-${draftId}`,
    ...extra,
  };
}

function data(chats: DotChat[]): DotsData {
  const dots = ["ada", "bo", "nameless"].map(
    (id) => ({ id, name: id === "nameless" ? " " : id }) as Dot,
  );
  return { dots, chats } as DotsData;
}

describe("moving a chat to another Bot", () => {
  it("offers the other named Bots", () => {
    expect(botMoveTargets(data([]), "ada").map((dot) => dot.id)).toEqual(["bo"]);
  });

  it("keeps the old chat until the new one exists, then archives it", () => {
    const unsent = data([
      chat("old", "ada"),
      chat("new", "bo", { continues: "old", agentId: null }),
    ]);
    expect(createdBotMoves(unsent, "bo")).toEqual([]);

    const created = data([chat("old", "ada"), chat("new", "bo", { continues: "old" })]);
    expect(createdBotMoves(created, "bo").map((row) => row.draftId)).toEqual(["new"]);
    const done = finishBotMove({ ...created, lastChatByDot: { ada: "old", bo: "new" } }, "new", 9);
    expect(done.lastChatByDot).toEqual({ bo: "new" });
    expect(done.chats[0]).toMatchObject({ draftId: "old", dotId: "ada", archivedAt: 9 });
    expect(done.chats[1]).not.toHaveProperty("continues");
    expect(createdBotMoves(done, "bo")).toEqual([]);
  });

  it("is left alone by the computer switch settling", () => {
    const created = data([chat("old", "ada"), chat("new", "bo", { continues: "old" })]);
    expect(settleComputerMoves(created).chats).toEqual(created.chats);
  });

  it("stops before anything is written", async () => {
    let reads = 0;
    const ports = {
      busy: () => false,
      online: () => true,
      readHistory: async () => {
        reads += 1;
      },
    };
    expect(await checkBotMove("host", { ...ports, busy: () => true })).toBe("busy");
    expect(await checkBotMove("host", { ...ports, online: () => false })).toBe("source-offline");
    expect(reads).toBe(0);
    expect(
      await checkBotMove("host", {
        ...ports,
        readHistory: () => Promise.reject(new Error("no")),
      }),
    ).toBe("refused");
    expect(await checkBotMove("host", ports)).toBeNull();
  });
});
