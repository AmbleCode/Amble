// Added by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";
import { accountIsNamed } from "./references.js";

const ID = "cli-account-pool-abc";
let dir: string;
beforeEach(() => {
  dir = createTempDirSync("pool-references-", { cleanup: "manual" });
});
afterEach(() => removeTempDirSync(dir));

const own = { providers: { [ID]: { extends: "claude" } } };
const named = (config: { providers?: Record<string, unknown> } = own) =>
  accountIsNamed({ paseoHome: dir, config, id: ID });

function save(file: string) {
  const target = path.join(dir, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify({ provider: ID }));
}

describe("whether anything saved names an account", () => {
  it("does not count the account's own settings entry", async () => {
    await expect(named()).resolves.toBe(false);
  });

  it("counts a profile or another setting", async () => {
    await expect(named({ ...own, agentProfiles: [{ provider: ID }] } as never)).resolves.toBe(true);
  });

  it.each(["schedules/a.json", "bot/bots/b.json", "agents/.multitask/queue.sqlite"])(
    "counts %s",
    async (file) => {
      save(file);

      await expect(named()).resolves.toBe(true);
    },
  );
});
