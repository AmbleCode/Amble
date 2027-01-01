import { describe, expect, it } from "vitest";
import { emptyDotsData, type Dot, type DotsData } from "../model";
import { inDeviceOrder, moveBotBeside, reorderBotsInDeviceOrder } from "./bot-order";

const dot = (id: string): Dot => ({ id, name: id, instructions: "", spaceId: null });
const data = (patch: Partial<DotsData> = {}): DotsData => ({
  ...emptyDotsData(),
  dots: [dot("a"), dot("b"), dot("c"), dot("d")],
  ...patch,
});

describe("reorderBotsInDeviceOrder", () => {
  it("saves the dragged order of Bots that were all listed", () => {
    const next = reorderBotsInDeviceOrder(
      data({ messageOrder: ["bot:a", "bot:b", "bot:c", "bot:d"] }),
      ["c", "a", "b", "d"],
    );
    expect(next.messageOrder).toEqual(["bot:c", "bot:a", "bot:b", "bot:d"]);
  });

  it("moves only the group's Bots into the places they held, leaving the others where they were", () => {
    const next = reorderBotsInDeviceOrder(
      data({ messageOrder: ["bot:a", "bot:b", "bot:c", "bot:d"] }),
      ["d", "b"],
    );
    expect(next.messageOrder).toEqual(["bot:a", "bot:d", "bot:c", "bot:b"]);
  });

  it("keeps a project's place among the Bots", () => {
    const next = reorderBotsInDeviceOrder(
      data({
        projects: [{ id: "p", name: "P", spaceId: null, dotIds: [] }],
        messageOrder: ["bot:a", "project:p", "bot:b", "bot:c", "bot:d"],
      }),
      ["b", "a"],
    );
    expect(next.messageOrder).toEqual(["bot:b", "project:p", "bot:a", "bot:c", "bot:d"]);
  });

  it("starts from the recency order when the device has saved none", () => {
    const next = reorderBotsInDeviceOrder(data(), ["b", "a"]);
    expect(next.messageOrder).toHaveLength(4);
    expect(next.messageOrder?.indexOf("bot:b")).toBeLessThan(
      next.messageOrder?.indexOf("bot:a") ?? 0,
    );
  });

  it("changes nothing for a Bot this device does not list", () => {
    const start = data({ messageOrder: ["bot:a", "bot:b", "bot:c", "bot:d"] });
    expect(reorderBotsInDeviceOrder(start, ["a", "ghost"])).toBe(start);
  });
});

describe("moving a Home tile beside another", () => {
  const saved = data({ messageOrder: ["bot:a", "bot:b", "bot:c", "bot:d"] });
  const shown = ["a", "b", "c", "d"];
  const tiles = (next: DotsData) => inDeviceOrder(next, next.dots).map((bot) => bot.id);

  it("lands before or after the tile it was let go beside", () => {
    expect(tiles(moveBotBeside(saved, shown, "d", "b", "before"))).toEqual(["a", "d", "b", "c"]);
    expect(tiles(moveBotBeside(saved, shown, "a", "c", "after"))).toEqual(["b", "c", "a", "d"]);
  });

  it("changes nothing for a Bot the tiles do not show", () => {
    expect(moveBotBeside(saved, shown, "a", "x", "after")).toBe(saved);
  });

  it("keeps the given order until the device has saved one", () => {
    expect(inDeviceOrder(data(), [dot("c"), dot("a")]).map((bot) => bot.id)).toEqual(["c", "a"]);
  });
});
