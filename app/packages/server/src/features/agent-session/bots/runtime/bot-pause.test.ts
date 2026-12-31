import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
import { FileBotPauseStore } from "./bot-pause.js";

describe("per-Bot pause store", () => {
  let directory: string;
  beforeEach(async () => {
    directory = await createTempDir("bot-pause-");
  });
  afterEach(async () => {
    await removeTempDir(directory);
  });

  it("keeps a pause across restarts and lifts it", async () => {
    await new FileBotPauseStore(directory).set("bot-a", true);
    const restarted = new FileBotPauseStore(directory);
    expect(await restarted.list()).toEqual(["bot-a"]);
    expect(await restarted.set("bot-a", false)).toEqual([]);
  });

  it("refuses a damaged file instead of lifting pauses", async () => {
    await writeFile(path.join(directory, "paused-bots.json"), "not json");
    await expect(new FileBotPauseStore(directory).list()).rejects.toThrow();
  });
});
