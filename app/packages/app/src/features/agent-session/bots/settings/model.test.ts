import { describe, expect, test } from "vitest";
import { emptyDotsData, type Dot } from "../model";
import { duplicateBot, duplicateName, orderRosterBots } from "./model";

function bot(id: string, patch: Partial<Dot> = {}): Dot {
  return { id, name: id, instructions: "", spaceId: null, ...patch };
}

describe("duplicateBot", () => {
  test("copies the description and look, and nothing host-owned", () => {
    const source = bot("scout", {
      name: "Scout",
      instructions: "Find things",
      identity: "Researcher",
      mascot: "fox",
      policy: { research: true, memory: false, connectedApps: false, learning: false },
      spaceId: "space-1",
      authorizedSpaceIds: ["space-1"],
      modelBinding: { serverId: "studio", provider: "claude", model: "sonnet" },
      computerBinding: { serverId: "studio", workspaceId: "work", source: null },
    });
    const data = { ...emptyDotsData(), dots: [source], chats: [] };
    const next = duplicateBot(data, "copy", source);
    expect(next.dots.map((dot) => dot.id)).toEqual(["scout", "copy"]);
    const copy = next.dots[1]!;
    expect(copy).toMatchObject({
      name: "Scout copy",
      instructions: "Find things",
      identity: "Researcher",
      mascot: "fox",
      spaceId: null,
    });
    expect(copy.policy).toEqual(source.policy);
    expect(copy.policy).not.toBe(source.policy);
    expect(copy.modelBinding).toBeUndefined();
    expect(copy.computerBinding).toBeUndefined();
    expect(copy.authorizedSpaceIds).toBeUndefined();
    expect(next.chats).toEqual([]);
  });

  test("names an unnamed Bot rather than copying an empty name", () => {
    const source = bot("draft", { name: "   " });
    const data = { ...emptyDotsData(), dots: [source] };
    expect(duplicateBot(data, "copy", source).dots[1]!.name).toBe("Untitled bot copy");
  });

  test("keeps the copy inside the 160-character name limit", () => {
    expect(duplicateName("x".repeat(200))).toHaveLength(160);
    expect(duplicateName("Scout")).toBe("Scout copy");
  });
});

describe("orderRosterBots", () => {
  test("pinned Bots first, each group in the list's own order", () => {
    const bots = [bot("a"), bot("b"), bot("c")];
    expect(orderRosterBots(bots, { c: true }).map((entry) => entry.id)).toEqual(["c", "a", "b"]);
    expect(orderRosterBots(bots, {}).map((entry) => entry.id)).toEqual(["a", "b", "c"]);
  });
});
