import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { expect, it } from "vitest";
import { FileBotsKnowledgePersistence, BotsKnowledgeService } from "./index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

it("atomically retains isolated metadata, rejects corrupt bytes without reset, and bounds disk reads", async () => {
  const temporary = await createTempDir("amble-bot-knowledge-", { cleanup: "manual" });
  try {
    const directory = path.join(temporary, "metadata");
    const persistence = new FileBotsKnowledgePersistence(directory);
    expect(await persistence.load("owner")).toBeNull();
    const state = {
      version: 1 as const,
      generation: 0,
      lastCleanup: null,
      bindings: [],
      captures: [],
      memories: [],
      proposals: [],
    };
    await persistence.save("owner", state);
    expect(await persistence.load("owner")).toEqual(state);
    expect(await persistence.load("other-owner")).toBeNull();
    const file = path.join(directory, `${createHash("sha256").update("owner").digest("hex")}.json`);
    await writeFile(file, "{invalid-json", "utf8");
    const service = new BotsKnowledgeService({
      persistence,
      resolveBinding: async (_access, agentId) => ({
        agentId,
        dotId: "dot",
        revision: 1,
        spaceIds: ["s"],
      }),
    });
    await expect(
      service.execute(
        {
          ownerId: "owner",
          actor: "owner",
          authorize: async () => true,
          authorizeAgent: async () => true,
        },
        { action: "snapshot", agentId: "agent" },
      ),
    ).rejects.toThrow("BOT_KNOWLEDGE_UNAVAILABLE");
    expect(await readFile(file, "utf8")).toBe("{invalid-json");
    await writeFile(file, " ".repeat(16 * 1024 * 1024 + 1));
    await expect(persistence.load("owner")).rejects.toThrow("BOT_KNOWLEDGE_UNAVAILABLE");
    const nonDirectory = path.join(temporary, "file");
    await writeFile(nonDirectory, "unchanged");
    await expect(new FileBotsKnowledgePersistence(nonDirectory).load("owner")).rejects.toThrow(
      "BOT_KNOWLEDGE_UNAVAILABLE",
    );
    await mkdir(path.join(temporary, "unrelated"));
  } finally {
    await removeTempDir(temporary);
  }
});
