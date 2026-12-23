import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BotHandoffRuleService } from "./service.js";
import { FileBotHandoffRuleStore } from "./store.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

let directory: string;
let service: BotHandoffRuleService;
const owner = { actor: "owner", current: () => true };
const set = (mode: string, botIds: string[] = []) => ({
  action: "set_handoff_rule",
  botId: "dot-a",
  rule: { mode, botIds },
});

beforeEach(async () => {
  directory = await createTempDir("handoff-rules-", { cleanup: "manual" });
  service = new BotHandoffRuleService(new FileBotHandoffRuleStore(directory));
});
afterEach(async () => {
  await removeTempDir(directory);
});

describe("BotHandoffRuleService", () => {
  it("saves a rule and drops it again on Default", async () => {
    await service.execute(owner, set("only", ["dot-b", "dot-b"]));
    expect(await service.rules()).toEqual({ "dot-a": { mode: "only", botIds: ["dot-b"] } });
    await service.execute(owner, set("default", ["dot-b"]));
    expect(await service.rules()).toEqual({});
  });

  it("is Owner-only", async () => {
    for (const access of [null, { ...owner, actor: "agent" }, { ...owner, current: () => false }])
      await expect(service.execute(access, set("none"))).rejects.toThrow("BOTS_DENIED");
    expect(await service.rules()).toEqual({});
  });

  it("never replaces a damaged file", async () => {
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, "handoff-rules.json"), "{ nope");
    await expect(service.rules()).rejects.toThrow();
    await expect(service.execute(owner, set("default"))).rejects.toThrow("BOTS_UNAVAILABLE");
    await expect(service.rules()).rejects.toThrow();
  });
});
