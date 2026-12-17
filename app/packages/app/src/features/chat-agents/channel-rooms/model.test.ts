import { expect, test } from "vitest";
import { emptyChannelRoom, roomChoices, withRoomBot } from "./model";
import { ChannelRoomSchema } from "@getpaseo/protocol/channel-rooms";

const sales = { name: "Sales", instructions: "Sell." };

test("adding a Bot saves it once; removing the default Bot clears the default", () => {
  const added = withRoomBot(withRoomBot(emptyChannelRoom(), sales, true), sales, true);
  expect(added.bots).toEqual([sales]);
  expect(withRoomBot({ ...added, defaultBot: "Sales" }, sales, false)).toEqual(emptyChannelRoom());
});

test("when-to-speak is absent/off by default and validates its per-channel setting", () => {
  expect(emptyChannelRoom().whenToSpeak).toBeUndefined();
  expect(ChannelRoomSchema.parse(emptyChannelRoom()).whenToSpeak).toBeUndefined();
  expect(
    ChannelRoomSchema.parse({
      ...emptyChannelRoom(),
      whenToSpeak: { mode: "when-needed", guidance: "Answer release questions." },
    }).whenToSpeak,
  ).toEqual({ mode: "when-needed", guidance: "Answer release questions." });
  expect(() =>
    ChannelRoomSchema.parse({
      ...emptyChannelRoom(),
      whenToSpeak: { mode: "always" },
    }),
  ).toThrow();
});

test("choices skip unusable names, duplicates and the channel's own Bot", () => {
  const dots = [sales, { name: "sales", instructions: "" }, { name: " ", instructions: "" }];
  expect(roomChoices(dots)).toEqual([sales]);
  expect(roomChoices(dots, "Sales")).toEqual([]);
});
