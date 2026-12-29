import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BotExtrasSyncService, FileBotExtrasStore } from "./service.js";

const owner = { actor: "owner", current: () => true };
let directory: string;
let service: BotExtrasSyncService;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "bot-extras-"));
  service = new BotExtrasSyncService(new FileBotExtrasStore(directory));
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

const save = (expectedGeneration: number, changes: Record<string, unknown>) =>
  service.execute(owner, { action: "save_extras", expectedGeneration, changes });

describe("BotExtrasSyncService", () => {
  it("starts empty and keeps what is saved", async () => {
    await expect(service.execute(owner, { action: "extras" })).resolves.toEqual({
      type: "extras",
      generation: 0,
      items: {},
    });
    await save(0, { "team-text/p1": "Write in English." });
    const reopened = new BotExtrasSyncService(new FileBotExtrasStore(directory));
    await expect(reopened.current()).resolves.toEqual({ "team-text/p1": "Write in English." });
  });

  it("changes only the named items and keeps kinds it does not know", async () => {
    await save(0, { "later-kind/a": { anything: true }, "team-text/p1": "one" });
    await expect(save(1, { "team-text/p1": null })).resolves.toEqual({
      type: "extras",
      generation: 2,
      items: { "later-kind/a": { anything: true } },
    });
  });

  it("answers a save made against an old generation with a conflict", async () => {
    await save(0, { "team-text/p1": "one" });
    await expect(save(0, { "team-text/p1": "two" })).resolves.toEqual({
      type: "conflict",
      generation: 1,
    });
    await expect(service.current()).resolves.toEqual({ "team-text/p1": "one" });
  });

  it("refuses anyone but the Owner", async () => {
    for (const access of [null, { actor: "agent", current: () => true }])
      await expect(service.execute(access, { action: "extras" })).rejects.toThrow("BOTS_DENIED");
  });

  it("refuses an oversized item and a key that is not an item key", async () => {
    await expect(save(0, { "team-text/p1": "x".repeat(300_000) })).rejects.toThrow("BOTS_LIMIT");
    await expect(save(0, { __proto_: 1 })).rejects.toThrow("BOTS_INVALID");
    await expect(service.current()).resolves.toEqual({});
  });

  it("never writes over a file it cannot read", async () => {
    await writeFile(path.join(directory, "extras.json"), "not json");
    await expect(save(0, { "team-text/p1": "one" })).rejects.toThrow("BOTS_UNAVAILABLE");
    await expect(readFile(path.join(directory, "extras.json"), "utf8")).resolves.toBe("not json");
  });
});
