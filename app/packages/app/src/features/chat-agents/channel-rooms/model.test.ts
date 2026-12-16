import { expect, test } from "vitest";
import { emptyChannelRoom, roomChoices, withRoomBot } from "./model";

const sales = { name: "Sales", instructions: "Sell." };

test("adding a Bot saves it once; removing the default Bot clears the default", () => {
  const added = withRoomBot(withRoomBot(emptyChannelRoom(), sales, true), sales, true);
  expect(added.bots).toEqual([sales]);
  expect(withRoomBot({ ...added, defaultBot: "Sales" }, sales, false)).toEqual(emptyChannelRoom());
});

test("choices skip unusable names, duplicates and the channel's own Bot", () => {
  const dots = [sales, { name: "sales", instructions: "" }, { name: " ", instructions: "" }];
  expect(roomChoices(dots)).toEqual([sales]);
  expect(roomChoices(dots, "Sales")).toEqual([]);
});
