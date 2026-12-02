import { expect, test, vi } from "vitest";
import {
  BOT_LOOK_UNAVAILABLE,
  readHostBotLook,
  writeHostBotLook,
  type BotLookHost,
} from "./look-transport";

const host = (songBots: BotLookHost["songBots"]): BotLookHost => ({ songBots });

test("a read asks only for the look and keeps the value", async () => {
  const songBots = vi.fn(async () => ({ type: "look" as const, look: "orb" }));
  expect(await readHostBotLook(host(songBots))).toBe("orb");
  expect(songBots).toHaveBeenCalledExactlyOnceWith({ action: "look" });
});

test("no stored look is null, not a default and not an error", async () => {
  expect(
    await readHostBotLook(host(vi.fn(async () => ({ type: "look" as const, look: null })))),
  ).toBeNull();
});

test("a write asks for the exact value and returns what the computer accepted", async () => {
  const songBots = vi.fn(async () => ({ type: "look" as const, look: "orb" }));
  expect(await writeHostBotLook(host(songBots), "orb")).toBe("orb");
  expect(songBots).toHaveBeenCalledExactlyOnceWith({ action: "set_look", look: "orb" });
});

test("an unknown id the computer already holds passes through unchanged", async () => {
  const songBots = vi.fn(async () => ({ type: "look" as const, look: "a-later-look" }));
  expect(await readHostBotLook(host(songBots))).toBe("a-later-look");
});

test("a refused, missing or malformed answer is one bare code", async () => {
  const answers = [
    vi.fn(async () => {
      throw new Error("SONG_BOTS_DENIED with service text");
    }),
    vi.fn(async () => ({ type: "document", generation: 1, document: {} })),
    vi.fn(async () => null),
  ] as unknown as BotLookHost["songBots"][];
  for (const songBots of answers) {
    await expect(readHostBotLook(host(songBots))).rejects.toThrow(BOT_LOOK_UNAVAILABLE);
  }
  await expect(
    writeHostBotLook(host(vi.fn(async () => ({ type: "look" as const, look: null }))), "orb"),
  ).rejects.toThrow(BOT_LOOK_UNAVAILABLE);
});

test("an invalid look never reaches the computer", async () => {
  const songBots = vi.fn(async () => ({ type: "look" as const, look: "orb" }));
  await expect(writeHostBotLook(host(songBots), "")).rejects.toThrow(BOT_LOOK_UNAVAILABLE);
  await expect(writeHostBotLook(host(songBots), "x".repeat(65))).rejects.toThrow(
    BOT_LOOK_UNAVAILABLE,
  );
  expect(songBots).not.toHaveBeenCalled();
});
