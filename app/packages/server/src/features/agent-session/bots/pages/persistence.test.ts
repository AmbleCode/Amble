import { afterEach, describe, expect, it } from "vitest";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { FileBotsPagesPersistence, BotsPagesService, type BotsPagesAccess } from "./index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const directories: string[] = [];
afterEach(async () => {
  for (const directory of directories.splice(0)) await removeTempDir(directory);
});

describe("Bot host metadata persistence", () => {
  it("persists isolated hashed owners and restores links/reviews across service recreation", async () => {
    const directory = await createTempDir("amble-bot-pages-", { cleanup: "manual" });
    directories.push(directory);
    const persistence = new FileBotsPagesPersistence(directory);
    const owner: BotsPagesAccess = {
      ownerId: "../never-a-path",
      actor: "owner",
      authorize: async () => true,
    };
    const service = new BotsPagesService({ persistence });
    await service.execute(owner, {
      action: "link_space",
      spaceId: "space",
      name: "S",
      description: "",
    });
    await service.execute(owner, {
      action: "propose_page",
      requestId: "proposal",
      spaceId: "space",
      title: "T",
      content: "Draft",
      parentId: null,
    });
    const files = await readdir(directory);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^[a-f0-9]{64}\.json$/);
    const restored = new BotsPagesService({ persistence: new FileBotsPagesPersistence(directory) });
    expect(
      await restored.execute(owner, { action: "list_reviews", spaceId: "space" }),
    ).toMatchObject({
      type: "reviews",
      reviews: [{ decision: "pending", draft: { content: "Draft" } }],
    });
    expect(
      await restored.execute({ ...owner, ownerId: "other" }, { action: "list_spaces" }),
    ).toEqual({ type: "spaces", spaces: [] });
  });

  it("preserves invalid JSON bytes and refuses writes instead of silently resetting", async () => {
    const directory = await createTempDir("amble-bot-pages-", { cleanup: "manual" });
    directories.push(directory);
    const owner: BotsPagesAccess = {
      ownerId: "owner",
      actor: "owner",
      authorize: async () => true,
    };
    const service = new BotsPagesService({ persistence: new FileBotsPagesPersistence(directory) });
    await service.execute(owner, {
      action: "link_space",
      spaceId: "space",
      name: "S",
      description: "",
    });
    const target = path.join(directory, (await readdir(directory))[0]!);
    await writeFile(target, "{broken", "utf8");
    await expect(
      service.execute(owner, {
        action: "link_space",
        spaceId: "other",
        name: "Other",
        description: "",
      }),
    ).rejects.toThrow("BOT_PAGES_UNAVAILABLE");
    expect(await readFile(target, "utf8")).toBe("{broken");
    expect(await readdir(directory)).toHaveLength(1);
  });
});
