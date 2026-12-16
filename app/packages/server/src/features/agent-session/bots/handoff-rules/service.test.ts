import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BotHandoffRuleService } from "./service.js";
import { FileBotHandoffRuleStore } from "./store.js";

let directory: string;
let service: BotHandoffRuleService;
const owner = { actor: "owner", current: () => true };
const set = (mode: string, botIds: string[] = []) => ({
  action: "set_handoff_rule",
  botId: "dot-a",
  rule: { mode, botIds },
});

beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "handoff-rules-"));
  service = new BotHandoffRuleService(new FileBotHandoffRuleStore(directory));
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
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
