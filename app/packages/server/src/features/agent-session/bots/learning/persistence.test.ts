import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { expect, it } from "vitest";
import { FileBotsLearningPersistence } from "./index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

it("retains isolated atomic metadata, never replaces corrupt bytes, and bounds reads", async () => {
  const temporary = await createTempDir("amble-bot-learning-", { cleanup: "manual" });
  try {
    const store = new FileBotsLearningPersistence(path.join(temporary, "metadata"));
    expect(await store.load("owner")).toBeNull();
    const state = { version: 1 as const, configurations: [], skills: [], snapshots: [] };
    await store.save("owner", state);
    expect(await store.load("owner")).toEqual(state);
    expect(await store.load("foreign")).toBeNull();
    const file = path.join(
      temporary,
      "metadata",
      `${createHash("sha256").update("owner").digest("hex")}.json`,
    );
    await writeFile(file, "{broken-json");
    await expect(store.load("owner")).rejects.toThrow("BOT_LEARNING_UNAVAILABLE");
    expect(await readFile(file, "utf8")).toBe("{broken-json");
    await writeFile(file, " ".repeat(16 * 1024 * 1024 + 1));
    await expect(store.load("owner")).rejects.toThrow("BOT_LEARNING_UNAVAILABLE");
  } finally {
    // The resolved target is the exact disposable mkdtemp directory created above.
    await removeTempDir(temporary);
  }
});
