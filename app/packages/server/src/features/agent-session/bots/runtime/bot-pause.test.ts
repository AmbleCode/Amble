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

  it("ends a timed pause by itself and keeps it across restarts", async () => {
    let now = 1000;
    const store = () => new FileBotPauseStore(directory, () => now);
    await store().set("a", true, 2000);
    await store().set("b", true);
    expect(await store().list()).toEqual(["a", "b"]);
    expect(await store().ends()).toEqual({ a: 2000 });
    now = 2000;
    expect(await store().list()).toEqual(["b"]);
    expect(await store().ends()).toEqual({});
  });
});
